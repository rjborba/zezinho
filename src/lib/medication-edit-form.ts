import { isTablet } from "@/lib/medications";
import type { InventoryItem } from "@/lib/types";

export type MedicationEditSection = "name" | "form" | "names" | "specialControl" | "posology" | "route" | "period" | "dosage";

const sectionFields: Record<MedicationEditSection, string[]> = {
  name: ["name"],
  form: ["productForm", "confirmForm"],
  names: ["otherNames"],
  specialControl: ["requiresSpecialControl"],
  posology: ["posologyType", "timesPerDay", "doseTimes", "daysOfWeek", "posologyNotes", "posologyInstructions"],
  route: ["administrationRoute", "customRoute"],
  period: ["periodType", "startDate", "endDate"],
  dosage: ["dosageIngredient", "dosageAmount", "dosageUnit", "customDosageUnit", "association", "confirmRemoval"],
};

// Section editors use the same validation and save action as the complete form.
// Keep every untouched field, including repeated values and legacy strengths.
export function medicationEditFormData(
  item: Pick<InventoryItem, "id" | "name" | "kind" | "unit" | "medication" | "requiresSpecialControl">,
  section: MedicationEditSection,
  changes: FormData,
  { patchSchedule = false } = {},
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
  set("requiresSpecialControl", String(item.requiresSpecialControl));
  for (const name of medication.otherNames ?? []) set("otherNames", name);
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
  // The server retains the original JSON for sections outside this edit.
  set("section", section);
  const fields = [...sectionFields[section]];
  if (section === "posology" && isTablet(medication)) {
    fields.push("intakeAmount");
  }
  for (const key of fields) {
    if (patchSchedule && section === "posology" && !changes.has(key)) continue;
    data.delete(key);
    for (const value of changes.getAll(key)) data.append(key, value);
  }
  return data;
}
