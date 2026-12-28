import { medicationEditFormData } from "@/lib/medication-edit-form";
import { isTablet } from "@/lib/medications";
import type { InventoryItem } from "@/lib/types";
import { check, schedule, type Inputs } from "./contracts";

// Only validated contract fields enter this adapter. No client-provided previous snapshot.
export function fields(values: Record<string, unknown>, data = new FormData()) {
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) continue;
    if (key === "components" && Array.isArray(value)) {
      for (const part of value) {
        fields(
          {
            dosageIngredient: part.ingredient,
            dosageAmount: part.amount,
            dosageUnit: part.unit,
            customDosageUnit: "",
          },
          data,
        );
      }
    } else if (Array.isArray(value)) {
      if (key === "doseTimes") data.set("timesPerDay", String(value.length));
      for (const v of value) data.append(key, String(v));
    } else if (typeof value === "object" && value !== null) {
      fields({ ...value }, data);
    } else data.append(key, String(value));
  }
  return data;
}
type Editable = Pick<InventoryItem, "id" | "name" | "medication" | "unit" | "kind" | "requiresSpecialControl">;
export function sectionForm(item: Editable, { change }: Inputs["editar_medicamento"]) {
  const med = item.medication;
  check(med && item.kind === "medicamento", "Escolha um medicamento.");
  const data = fields(change);
  if (change.section === "posology") {
    check(change.schedule || change.intakeAmount !== undefined, "Informe uma mudança na posologia.");
    check(change.intakeAmount === undefined || isTablet(med), "Tomada em comprimidos incompatível com a forma.");
    if (change.schedule && change.schedule.posologyType !== med.posology.type) {
      check(schedule.safeParse(change.schedule).success, "Informe a posologia completa ao mudar o tipo.");
    } else {
      return medicationEditFormData(item, change.section, data, { patchSchedule: true });
    }
  }
  return medicationEditFormData(item, change.section, data);
}
