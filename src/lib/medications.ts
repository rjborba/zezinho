import type { DosageComponent, MedicationDetails } from "@/lib/types";

export const ADMINISTRATION_ROUTES = [
  { value: "oral", label: "Oral" },
  { value: "orodispersivel", label: "Orodispersível" },
  { value: "sublingual", label: "Sublingual" },
  { value: "topica", label: "Tópica" },
  { value: "inalatoria", label: "Inalatória" },
  { value: "injetavel", label: "Injetável" },
  { value: "retal", label: "Retal" },
  { value: "outra", label: "Outra" },
] as const;

export const TABLET_DOSAGE_UNITS = ["g", "mg", "mcg"];
export const MAX_DOSAGE_COMPONENTS = 10;

export const WEEKDAYS = [
  { value: 1, label: "Seg", full: "Segunda-feira" },
  { value: 2, label: "Ter", full: "Terça-feira" },
  { value: 3, label: "Qua", full: "Quarta-feira" },
  { value: 4, label: "Qui", full: "Quinta-feira" },
  { value: 5, label: "Sex", full: "Sexta-feira" },
  { value: 6, label: "Sáb", full: "Sábado" },
  { value: 0, label: "Dom", full: "Domingo" },
] as const;

export function dosageComponents(medication: MedicationDetails): DosageComponent[] {
  if (!medication.dosage) return [];
  return "components" in medication.dosage ? medication.dosage.components : [medication.dosage];
}

export function dosageLabel(medication: MedicationDetails, includeIngredients = false): string {
  const format = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
  return dosageComponents(medication).map((component) => {
    const strength = `${format.format(component.amount)} ${component.unit}`;
    return includeIngredients && component.ingredient ? `${component.ingredient}: ${strength}` : strength;
  }).join(" + ");
}

export function medicationTitle(name: string, medication: MedicationDetails | null): string {
  return medication?.dosage ? `${name} ${dosageLabel(medication)}` : name;
}

export function posologyLabel(medication: MedicationDetails): string {
  const posology = medication.posology;
  if (posology.type === "free") return posology.instructions;
  const frequency = `${posology.timesPerDay} ${posology.timesPerDay === 1 ? "vez" : "vezes"} ao dia`;
  const days = posology.type === "weekly"
    ? ` · ${WEEKDAYS.filter((day) => posology.daysOfWeek.includes(day.value)).map((day) => day.label).join(", ")}`
    : "";
  const times = posology.times?.length ? ` · Horários: ${posology.times.join(", ")}` : "";
  return `${frequency}${days}${times}${posology.notes ? ` · ${posology.notes}` : ""}`;
}

export function routeLabel(medication: MedicationDetails): string {
  return medication.administrationRoute === "outra"
    ? medication.customRoute
    : ADMINISTRATION_ROUTES.find((route) => route.value === medication.administrationRoute)?.label ?? medication.administrationRoute;
}

export function periodLabel(medication: MedicationDetails): string {
  if (medication.period.type === "indefinite") return "Por tempo indeterminado";
  const formatDate = (date: string) => date.split("-").reverse().join("/");
  return `${formatDate(medication.period.startDate)} a ${formatDate(medication.period.endDate)}`;
}

export function medicationQuantityLabel(amount: number, unit: string) {
  const singular = unit.toLowerCase() === "gotas" ? unit.slice(0, -1) : unit;
  const plural = (amount === 0 || amount > 1)
    && !["ml", "mg", "g", "mcg", "ui"].includes(singular.toLowerCase())
    && !singular.endsWith("s");
  const label = plural ? (singular === "aplicação" ? "aplicações" : singular + "s") : singular;
  return `${amount.toLocaleString("pt-BR")} ${label}`;
}

function displayableIntake(intake: MedicationDetails["intake"]) {
  // Persisted legacy JSON may be incomplete or may predate the structured dose.
  if (typeof intake?.amount !== "number" || !Number.isFinite(intake.amount) || intake.amount <= 0
    || typeof intake.unit !== "string" || !intake.unit.trim()) return undefined;
  return { amount: intake.amount, unit: intake.unit.trim() };
}

export function intakeLabel({ intake }: MedicationDetails) {
  const dose = displayableIntake(intake);
  return dose ? medicationQuantityLabel(dose.amount, dose.unit) : "";
}

// In compact views, the explicit dose can already identify the product form.
export function distinctProductForm({ productForm, intake }: MedicationDetails) {
  if (!productForm) return "";
  const dose = displayableIntake(intake);
  if (!dose) return productForm;
  const drops = productForm.trim().toLowerCase() === "gotas" && /^gotas?$/i.test(dose.unit);
  return drops || formIntakeUnit(productForm) === dose.unit ? "" : productForm;
}

export function periodStatus(period: MedicationDetails["period"], today: string) {
  if (period.type === "indefinite") return "Uso contínuo";
  if (today < period.startDate) return "Ainda não começou";
  if (today > period.endDate) return "Encerrado";
  if (period.startDate === period.endDate) return "Só hoje";
  if (today === period.startDate) return "Começa hoje";
  if (today === period.endDate) return "Termina hoje";
  return "Em uso";
}

export const PRODUCT_FORMS = ["Comprimido", "Cápsula", "Solução", "Suspensão", "Xarope", "Creme", "Pomada", "Spray", "Pó"];

// Compare whole names only. Never normalize the stored label or infer from strength.
export function formIntakeUnit(form: string) {
  switch (form.trim().toLowerCase().normalize("NFC")) {
    case "comprimido":
    case "comprimidos": return "comprimido";
    case "capsula":
    case "capsulas":
    case "cápsula":
    case "cápsulas": return "cápsula";
    default: return "";
  }
}

// A nonempty custom form is not evidence that the product is a tablet.
// The inventory unit and the ingredient strength never classify a product.
export function isTablet(medication: Pick<MedicationDetails, "productForm" | "intake">) {
  const form = medication.productForm?.trim();
  return form ? formIntakeUnit(form) === "comprimido" : medication.intake?.unit === "comprimido";
}

export function validAmount(value: number | undefined): value is number {
  return typeof value === "number" && value >= 0.001 && value <= 999999999 && value === Math.round(value * 1000) / 1000;
}
