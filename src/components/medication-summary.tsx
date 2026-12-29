import { dosageLabel, intakeLabel, periodLabel, posologyLabel, routeLabel } from "@/lib/medications";
import type { MedicationDetails } from "@/lib/types";

export function MedicationSummary({ medication }: { medication: MedicationDetails }) {
  const dose = intakeLabel(medication);
  return (
    <dl className="grid grid-cols-2 gap-2 text-sm [&_dt]:text-muted-foreground [&_dd]:font-medium">
      {medication.dosage && (
        <div className="col-span-full">
          <dt>Concentração</dt>
          <dd>{dosageLabel(medication, true)}</dd>
        </div>
      )}
      {dose && (
        <div>
          <dt>Dose</dt>
          <dd>{dose}</dd>
        </div>
      )}
      <div>
        <dt>Via de administração</dt>
        <dd>{routeLabel(medication)}</dd>
      </div>
      <div className="col-span-full">
        <dt>Posologia</dt>
        <dd>{posologyLabel(medication)}</dd>
      </div>
      <div className="col-span-full">
        <dt>Período de uso</dt>
        <dd>{periodLabel(medication)}</dd>
      </div>
    </dl>
  );
}
