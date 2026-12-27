import { errorNotice } from "@/lib/ui-styles";
import { Placeholder } from "@/components/ui/feedback";
import { Suspense } from "react";

import { AppShell } from "@/components/app-shell";
import { CatalogList } from "@/components/catalog-list";
import { ItemCreateDialog } from "@/components/item-create-dialog";
import { ScheduledEntryRefresh } from "@/components/scheduled-entry-refresh";
import { SetupNotice } from "@/components/setup-notice";
import { getInventory } from "@/lib/inventory";

export function CatalogPage() {
  return (
    <AppShell>
      <Suspense
        fallback={
          <Placeholder role="status">Carregando itens...</Placeholder>
        }
      >
        <CatalogContent />
      </Suspense>
    </AppShell>
  );
}

async function CatalogContent() {
  const { items, archivedItems, configured, error, nextScheduledEntryAt } = await getInventory("item");

  return (
    <>
      <ScheduledEntryRefresh at={nextScheduledEntryAt} />
      <header className="flex flex-wrap items-center justify-between gap-3 px-0.5">
        <div>
          <p className="mb-1.5 text-xs font-bold tracking-widest text-primary uppercase">Cadastro</p>
          <h1 className="text-[clamp(1.7rem,7vw,2.2rem)] leading-tight font-bold tracking-[-0.045em]">
            Itens
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:justify-between">
          <ItemCreateDialog kind="item" disabled={!configured || error} />
        </div>
      </header>

      {!configured && <SetupNotice />}
      {error && (
        <div className={errorNotice} role="alert">
          Não foi possível carregar os itens.
        </div>
      )}

      <CatalogList
        items={items}
        archivedItems={archivedItems}
        disabled={!configured || error}
      />
    </>
  );
}
