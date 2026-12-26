import type { MedicationDetails } from "@/lib/types";

export function MedicationCommercialNames({ medication }: { medication: MedicationDetails }) {
  if (!medication.otherNames?.length) return null;
  return (
    <p className="mt-1 text-sm font-medium text-muted-foreground wrap-anywhere" data-slot="medication-commercial-names">
      <span className="sr-only">Nomes comerciais: </span>
      {medication.otherNames.join(" · ")}
    </p>
  );
}
