import { errorNotice } from "@/lib/ui-styles";
import { Button } from "@/components/ui/button";
import { Placeholder } from "@/components/ui/feedback";
import { Suspense } from "react";
import Link from "next/link";
import { Printer } from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { CatalogList } from "@/components/catalog-list";
import { ItemCreateDialog } from "@/components/item-create-dialog";
import type { EditableItem } from "@/components/item-row";
import { ScheduledEntryRefresh } from "@/components/scheduled-entry-refresh";
import { SetupNotice } from "@/components/setup-notice";
import { getInventory } from "@/lib/inventory";
import type { RecordKind } from "@/lib/types";

export function CatalogPage({ kind }: { kind: RecordKind }) {
  return (
    <AppShell>
      <Suspense
        fallback={
          <Placeholder role="status">Carregando {kind === "medicamento" ? "medicamentos" : "itens"}...</Placeholder>
        }
      >
        <CatalogContent kind={kind} />
      </Suspense>
    </AppShell>
  );
}

async function CatalogContent({ kind }: { kind: RecordKind }) {
  const { items, archivedItems, configured, error, nextScheduledEntryAt } = await getInventory();
  const plural = kind === "medicamento" ? "medicamentos" : "itens";
  const catalogItems = (records: typeof items): EditableItem[] =>
    records
      .filter((item) => item.kind === kind)
      .map((item) => ({
        id: item.id,
        name: item.name,
        unit: item.unit,
        kind: item.kind,
        medication: item.medication,
        requiresSpecialControl: item.requiresSpecialControl,
        lastRestockedAt: item.lastRestockedAt,
        archivedAt: item.archivedAt,
        total: item.total,
        hasEntries: item.hasEntries,
        stockReferenceAt: item.stockReferenceAt,
        medicationHistory: item.medicationHistory,
        projectionCheckpoints: item.projectionCheckpoints,
        scheduledStockAdjustment: item.scheduledStockAdjustment,
      }));

  return (
    <>
      <ScheduledEntryRefresh at={nextScheduledEntryAt} />
      <header className="flex flex-wrap items-center justify-between gap-3 px-0.5">
        <div>
          <p className="mb-1.5 text-xs font-bold tracking-widest text-primary uppercase">Cadastro</p>
          <h1 className="text-[clamp(1.7rem,7vw,2.2rem)] leading-tight font-bold tracking-[-0.045em]">
            {kind === "medicamento" ? "Medicamentos" : "Itens"}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:justify-between">
          {kind === "medicamento" && !error && items.some((item) => item.kind === "medicamento") && (
            <Button asChild variant="secondary">
              <Link href="/medicamentos/imprimir">
                <Printer size={18} aria-hidden="true" /> Imprimir A4
              </Link>
            </Button>
          )}
          <ItemCreateDialog kind={kind} disabled={!configured || error} />
        </div>
      </header>

      {!configured && <SetupNotice />}
      {error && (
        <div className={errorNotice} role="alert">
          Não foi possível carregar os {plural}.
        </div>
      )}

      <CatalogList
        items={catalogItems(items)}
        archivedItems={catalogItems(archivedItems)}
        kind={kind}
        disabled={!configured || error}
      />
    </>
  );
}
