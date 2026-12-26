import { errorNotice } from "@/lib/ui-styles";
import { Suspense } from "react";

import { MedicationCalendar } from "@/components/medication-calendar";
import { SetupNotice } from "@/components/setup-notice";
import { ScheduledEntryRefresh } from "@/components/scheduled-entry-refresh";
import { getInventory } from "@/lib/inventory";

export function CalendarSchedule() {
  return (
    <Suspense
      fallback={
        <div className="grid h-full place-items-center text-muted-foreground" role="status">
          Carregando agenda...
        </div>
      }
    >
      <CalendarData />
    </Suspense>
  );
}

async function CalendarData() {
  const { items, configured, error, nextScheduledEntryAt } = await getInventory();
  const medications = items.filter((item) => item.kind === "medicamento");

  return (
    <>
      <ScheduledEntryRefresh at={nextScheduledEntryAt} />
      {!configured && <SetupNotice />}
      {error ? (
        <div className={errorNotice} role="alert">
          Não foi possível carregar os medicamentos. Atualize a página para tentar novamente.
        </div>
      ) : (
        <MedicationCalendar items={medications} disabled={!configured} />
      )}
    </>
  );
}
