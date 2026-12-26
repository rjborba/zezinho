import { dosageComponents } from "@/lib/medications";
import type { InventoryItem } from "@/lib/types";

export type MedicationEditSection = "name" | "form" | "names" | "specialControl" | "posology" | "route" | "period" | "dosage" | "stock";

const sectionFields: Record<MedicationEditSection, string[]> = {
  name: ["name"],
  form: ["productForm", "confirmForm"],
  names: ["otherNames"],
  specialControl: ["requiresSpecialControl"],
  posology: ["posologyType", "timesPerDay", "doseTimes", "daysOfWeek", "posologyNotes", "posologyInstructions"],
  route: ["administrationRoute", "customRoute"],
  period: ["periodType", "startDate", "endDate"],
  dosage: ["dosageIngredient", "dosageAmount", "dosageUnit", "customDosageUnit"],
  stock: ["unit", "stockPerDose", "intakeAmount", "intakeUnit", "stockMode"],
};

// Section editors use the same validation and save action as the complete form.
// Keep every untouched field, including repeated values and legacy strengths.
export function medicationEditFormData(
  item: Pick<InventoryItem, "id" | "name" | "kind" | "unit" | "medication" | "requiresSpecialControl">,
  section: MedicationEditSection,
  changes: FormData,
): FormData {
  const medication = item.medication;
  if (!medication) throw new Error("Cadastro de medicamento incompleto.");
  const data = new FormData();
  const set = (key: string, value: string | number) => data.append(key, String(value));
  set("itemId", item.id);
  set("kind", item.kind);
  set("name", item.name);
  set("unit", item.unit);
  set("previousUnit", item.unit);
  set("previousMedication", JSON.stringify(medication));
  if (medication.productForm) set("productForm", medication.productForm);
  if (medication.intake) {
    set("intakeAmount", medication.intake.amount);
    set("intakeUnit", medication.intake.unit);
    set("stockMode", medication.intake.stockMode);
  }
  set("requiresSpecialControl", String(item.requiresSpecialControl));
  for (const name of medication.otherNames ?? []) set("otherNames", name);
  if (medication.stockPerDose !== undefined) set("stockPerDose", medication.stockPerDose);
  set("posologyType", medication.posology.type);
  if (medication.posology.type === "free") {
    set("posologyInstructions", medication.posology.instructions);
  } else {
    if (section !== "posology" && !medication.posology.times) set("preserveMissingTimes", "true");
    set("timesPerDay", medication.posology.timesPerDay);
    for (const time of medication.posology.times ?? []) set("doseTimes", time);
    if (medication.posology.type === "weekly") {
      for (const day of medication.posology.daysOfWeek) set("daysOfWeek", day);
    }
    set("posologyNotes", medication.posology.notes);
  }
  set("administrationRoute", medication.administrationRoute);
  set("customRoute", medication.customRoute);
  set("periodType", medication.period.type);
  if (medication.period.type === "range") {
    set("startDate", medication.period.startDate);
    set("endDate", medication.period.endDate);
  }
  for (const component of dosageComponents(medication)) {
    set("dosageIngredient", component.ingredient ?? "");
    set("dosageAmount", component.amount);
    set("dosageUnit", "outra");
    set("customDosageUnit", component.unit);
  }
  const fields = [...sectionFields[section]];
  // Only the combined editor submits both the schedule and the stock mapping.
  if (section === "posology" && changes.has("unit")) fields.push(...sectionFields.stock);
  if (medication.stockPerDose === undefined && !fields.includes("stockPerDose")) set("preserveMissingStock", "true");
  for (const key of fields) {
    data.delete(key);
    for (const value of changes.getAll(key)) data.append(key, value);
  }
  return data;
}
