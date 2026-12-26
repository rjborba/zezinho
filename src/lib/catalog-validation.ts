import { ADMINISTRATION_ROUTES, dosageComponents, isTablet, TABLET_DOSAGE_UNITS, validAmount, MAX_DOSAGE_COMPONENTS } from "@/lib/medications";
import { medicationStockPerDose } from "@/lib/medication-stock";
import { isCountUnit } from "@/lib/units";
import { medicationNamesError, normalizeMedicationNames } from "@/lib/medication-names";
import { MEDICATION_STOCK_UNITS, UNITS, type DosageComponent, type MedicationDetails, type RecordKind, type StockUnit } from "@/lib/types";

type CatalogRecord = {
  name: string;
  unit: StockUnit;
  kind: RecordKind;
  medication: MedicationDetails | null;
  requires_special_control?: boolean;
};

type CatalogResult = { data: CatalogRecord; initialStock?: number } | { error: string };

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function parseCatalogForm(formData: FormData, { preserveMissingTimes = false } = {}): CatalogResult {
  const field = (name: string) => String(formData.get(name) ?? "").trim();
  const name = field("name");
  const kind = field("kind") || "item";
  const unit = field("unit");

  if (name.length < 2 || name.length > 80) return { error: "Informe um nome entre 2 e 80 caracteres." };
  if (kind !== "item" && kind !== "medicamento") return { error: "Escolha Item ou Medicamento." };
  const units: readonly string[] = kind === "item" ? UNITS : MEDICATION_STOCK_UNITS;
  if (!units.includes(unit)) return { error: "Escolha uma unidade de estoque válida." };
  if (kind === "item") return { data: { name, kind, unit: unit as StockUnit, medication: null } };

  // Older open forms omit this field; preserve their existing database flag.
  // The hidden false value also makes unchecking the checkbox an explicit edit.
  const specialControlValues = formData.getAll("requiresSpecialControl");
  if (specialControlValues.some((value) => value !== "true" && value !== "false")) {
    return { error: "Informe uma opção válida para controle especial." };
  }
  const specialControl = specialControlValues.length
    ? { requires_special_control: specialControlValues.includes("true") }
    : {};

  const otherNamesValues = formData.getAll("otherNames").map(String);
  const otherNames = normalizeMedicationNames(otherNamesValues, name);
  const namesError = medicationNamesError(otherNames);
  if (namesError) return { error: namesError };
  if (otherNamesValues.join("\n").length > 1000) return { error: "Use até 1.000 caracteres nos nomes comerciais." };

  let previous: MedicationDetails | undefined;
  if (formData.has("previousMedication")) {
    try {
      previous = JSON.parse(field("previousMedication"));
      if (!previous || typeof previous !== "object" || field("previousUnit") !== unit
        || (previous.productForm !== undefined && typeof previous.productForm !== "string")
        || (previous.dosage && !Array.isArray(dosageComponents(previous)))) throw new Error();
    } catch {
      return { error: "Cadastro inválido. Atualize a página e tente novamente." };
    }
  }
  const section = field("section");
  const posologyType = field("posologyType");
  let posology: MedicationDetails["posology"];
  if (posologyType === "free") {
    const instructions = field("posologyInstructions");
    if (!instructions || instructions.length > 1000) return { error: "Descreva a posologia em até 1.000 caracteres." };
    posology = { type: "free", instructions };
  } else if (posologyType === "daily" || posologyType === "weekly") {
    const timesPerDay = Number(field("timesPerDay"));
    const notes = field("posologyNotes");
    if (!Number.isInteger(timesPerDay) || timesPerDay < 1 || timesPerDay > 99) return { error: "Informe a frequência por dia, de 1 a 99 vezes." };
    const times = formData.getAll("doseTimes").map((time) => String(time).trim());
    const previousSchedule = previous?.posology;
    const keepsUnspecifiedTimes = section === "posology" && previousSchedule?.type === posologyType
      && previousSchedule.times === undefined && previousSchedule.timesPerDay === timesPerDay
      && times.every((time) => time === "");
    const missingTimes = (preserveMissingTimes && times.length === 0) || keepsUnspecifiedTimes;
    if (!missingTimes && (times.length !== timesPerDay || times.some((time) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)))) {
      return { error: "Informe um horário válido para cada dose." };
    }
    if (notes.length > 1000) return { error: "Use até 1.000 caracteres nas instruções da posologia." };
    if (posologyType === "weekly") {
      const rawDays = formData.getAll("daysOfWeek").map(String);
      if (!rawDays.length || rawDays.some((day) => !/^[0-6]$/.test(day))) return { error: "Escolha pelo menos um dia da semana." };
      posology = { type: "weekly", timesPerDay, ...(missingTimes ? {} : { times }), daysOfWeek: [...new Set(rawDays.map(Number))], notes };
    } else {
      posology = { type: "daily", timesPerDay, ...(missingTimes ? {} : { times }), notes };
    }
  } else {
    return { error: "Escolha como informar a posologia." };
  }

  const administrationRoute = field("administrationRoute");
  const customRoute = administrationRoute === "outra" ? field("customRoute") : "";
  if (!ADMINISTRATION_ROUTES.some((route) => route.value === administrationRoute)) return { error: "Escolha a via de administração." };
  if (administrationRoute === "outra" && (!customRoute || customRoute.length > 120)) return { error: "Descreva a via de administração em até 120 caracteres." };

  const periodType = field("periodType");
  let period: MedicationDetails["period"];
  if (periodType === "indefinite") {
    period = { type: "indefinite" };
  } else if (periodType === "range") {
    const startDate = field("startDate");
    const endDate = field("endDate");
    if (!isCalendarDate(startDate) || !isCalendarDate(endDate)) return { error: "Informe as datas de início e fim do período." };
    if (startDate > endDate) return { error: "A data final deve ser igual ou posterior à data inicial." };
    period = { type: "range", startDate, endDate };
  } else {
    return { error: "Escolha um período ou tempo indeterminado." };
  }

  const rawForm = String(formData.get("productForm") ?? "");
  const unchanged = rawForm === (previous?.productForm ?? "");
  if (previous && !unchanged && (section !== "form" || field("confirmForm") !== "true")) {
    return { error: "Confirme a troca de forma mantendo a tomada e o estoque registrados." };
  }
  const productForm = unchanged ? rawForm : rawForm.trim();
  if (!previous && !productForm) return { error: "Informe a forma farmacêutica." };
  if (rawForm && !productForm) return { error: "Informe a forma personalizada." };
  if (!unchanged && productForm.length > 60) return { error: "Informe a forma em até 60 caracteres." };

  // The update action compares the full previous snapshot and unit with the row.
  // Keep untouched legacy JSON verbatim, including missing and scalar fields.
  const medication: MedicationDetails = previous
    ? { ...previous }
    : { otherNames, posology, administrationRoute, customRoute, period };
  if (section === "names") medication.otherNames = otherNames;
  if (section === "posology") medication.posology = posology;
  if (section === "route") Object.assign(medication, { administrationRoute, customRoute });
  if (section === "period") medication.period = period;
  if (!unchanged) {
    if (productForm) medication.productForm = productForm;
    else delete medication.productForm;
    if (previous && !isTablet(previous) && isTablet(medication) && previous.intake?.unit === "comprimido") {
      medication.stockReviewRequired = true;
    }
  }
  const tablet = isTablet(medication);
  if (!previous || section === "dosage") {
    const values = (key: string) => formData.getAll(key).map((value) => String(value).trim());
    const amounts = values("dosageAmount");
    const unitsForDosage = formData.getAll("dosageUnit").map(String);
    const ingredients = values("dosageIngredient");
    const customUnits = values("customDosageUnit");
    const legacyForm = ingredients.length === 0 && amounts.length === 1;
    const original = previous ? dosageComponents(previous) : [];
    if (amounts.length < original.length && field("confirmRemoval") !== "true") {
      return { error: "Confirme a remoção dos componentes da concentração." };
    }
    if (amounts.length > MAX_DOSAGE_COMPONENTS || unitsForDosage.length !== amounts.length
      || (!legacyForm && (ingredients.length !== amounts.length || customUnits.length !== amounts.length))
      || (legacyForm && customUnits.length > 1) || (field("association") === "true" && amounts.length < 2)) {
      return { error: "Confira os componentes e informe uma concentração para cada princípio ativo." };
    }
    const components: DosageComponent[] = [];
    const legacyUnits = original.map(component => component.unit);
    for (let index = 0; index < amounts.length; index++) {
      const ingredient = (ingredients[index] ?? "").replace(/\s+/g, " ");
      const amount = Number(amounts[index].replace(",", "."));
      const chosenUnit = unitsForDosage[index];
      const dosageUnit = chosenUnit === "outra" && customUnits[index] ? customUnits[index] : chosenUnit;
      if (ingredient.length > 80 || (amounts.length > 1 && !ingredient)) return { error: "Informe o princípio ativo de cada componente em até 80 caracteres." };
      if (!validAmount(amount)) return { error: "Informe uma concentração maior que zero, com até 3 casas decimais." };
      if (!tablet || !TABLET_DOSAGE_UNITS.includes(dosageUnit)) {
        const legacy = legacyUnits.indexOf(dosageUnit);
        if (legacy < 0) return { error: "Para novas concentrações de comprimidos, use g, mg ou mcg." };
        legacyUnits.splice(legacy, 1);
      }
      components.push({ ...(ingredient ? { ingredient } : {}), amount, unit: dosageUnit });
    }
    const sameDosage = components.length === original.length && components.every((component, index) => {
      const old = original[index];
      return component.amount === old.amount && component.unit === old.unit
        && (component.ingredient ?? "") === (old.ingredient ?? "").trim().replace(/\s+/g, " ");
    });
    if (!sameDosage) {
      if (components.length) medication.dosage = { components };
      else delete medication.dosage;
    }
  }

  const submitted = ["intakeAmount", "intakeUnit", "stockMode", "stockPerDose"].some(key => formData.has(key));
  if (submitted && (!tablet || (previous && section !== "posology"))) {
    return { error: "Revise a forma e a posologia. O estoque manual é atualizado em Entradas." };
  }
  if (tablet && (!previous || submitted)) {
    const amount = Number(field("intakeAmount").replace(",", "."));
    const mode = field("stockMode") || "tablet";
    const manual = mode === "manual";
    if (!validAmount(amount) || (field("intakeUnit") && field("intakeUnit") !== "comprimido")) {
      return { error: "Informe a quantidade de comprimidos por tomada, com até 3 casas decimais." };
    }
    if (!manual && mode !== "same" && mode !== "tablet") return { error: "Revise o desconto por tomada." };
    if (previous && (!medicationStockPerDose(previous, unit as StockUnit) || (previous.intake?.stockMode === "manual" && !manual))
      && field("confirmMapping") !== "true") {
      return { error: "Confirme a revisão da tomada e do desconto registrados." };
    }
    const rawStock = field("stockPerDose");
    const loss = Number(rawStock.replace(",", "."));
    if (manual) {
      if (!validAmount(loss)) return { error: "Informe o desconto total por tomada, incluindo perdas." };
      const unchangedDiscount = previous?.intake?.stockMode === "manual" && previous.intake.unit === "comprimido"
        && previous.intake.amount === amount && previous.stockPerDose === loss;
      if (unit === "unidade" && loss < amount && !unchangedDiscount) {
        return { error: "O desconto total não pode ser menor que a quantidade por tomada." };
      }
      medication.stockPerDose = loss;
    } else {
      if (unit !== "unidade" || (rawStock && (mode !== "same" || loss !== amount))) {
        return { error: "Unidades ou quantidades diferentes exigem desconto explícito." };
      }
      // Respect older clients and preserve an unchanged, consistent legacy mirror.
      if (mode === "same" || (previous?.intake?.stockMode === "same" && amount === previous.intake.amount
        && amount === previous.stockPerDose)) medication.stockPerDose = amount;
      else delete medication.stockPerDose;
    }
    medication.intake = { amount, unit: "comprimido", stockMode: manual ? "manual" : medication.stockPerDose ? "same" : "tablet" };
    delete medication.stockReviewRequired;
  }

  const data: CatalogRecord = { name, kind, unit: unit as StockUnit, ...specialControl, medication };
  const balance = field("initialStock");
  if (!balance) return { data };
  const initialStock = Number(balance.replace(",", "."));
  if ((initialStock !== 0 && !validAmount(initialStock)) || (isCountUnit(data.unit) && !Number.isInteger(initialStock))) {
    return { error: "Confira o saldo inicial. Use valores inteiros para unidades e gotas." };
  }
  return { data, initialStock };
}
