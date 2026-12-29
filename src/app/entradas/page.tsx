import { errorNotice, sectionHeading } from "@/lib/ui-styles";
import { Placeholder } from "@/components/ui/feedback";
import { History } from "lucide-react";
import { Suspense } from "react";

import { AppShell } from "@/components/app-shell";
import { EntryCreateDialog } from "@/components/entry-create-dialog";
import { EntryHistory } from "@/components/entry-history";
import { ScheduledEntryRefresh } from "@/components/scheduled-entry-refresh";
import { SetupNotice } from "@/components/setup-notice";
import { getShowGeneralItems } from "@/lib/display-preferences";
import { getInventory } from "@/lib/inventory";

export default function EntriesPage() {
  return (
    <AppShell>
      <Suspense fallback={<Placeholder role="status">Carregando entradas...</Placeholder>}>
        <EntriesContent />
      </Suspense>
    </AppShell>
  );
}

async function EntriesContent() {
  const showGeneralItems = await getShowGeneralItems();
  const { items, archivedItems, recentEntries, configured, error, nextScheduledEntryAt } =
    await getInventory(showGeneralItems ? undefined : "medicamento");

  return (
    <>
      <ScheduledEntryRefresh at={nextScheduledEntryAt} />
      <header className="flex flex-wrap items-center justify-between gap-3 px-0.5">
        <div>
          <p className="mb-1.5 text-xs font-bold tracking-widest text-primary uppercase">Movimentação</p>
          <h1 className="text-[clamp(1.7rem,7vw,2.2rem)] leading-tight font-bold tracking-[-0.045em]">Entradas</h1>
        </div>
        <EntryCreateDialog
          key={String(showGeneralItems)}
          items={items}
          disabled={!configured || error}
          showGeneralItems={showGeneralItems}
        />
      </header>

      {!configured && <SetupNotice />}
      {error && (
        <div className={errorNotice} role="alert">
          Não foi possível carregar os dados.
        </div>
      )}

      <details className="rounded-2xl border border-primary/15 bg-secondary p-4 text-secondary-foreground [&>p]:mt-2 [&>p]:text-sm">
        <summary className="cursor-pointer text-sm font-semibold">Como funcionam as compras e os ajustes?</summary>
        <p>
          A compra soma a quantidade nova ao que restava. Comparando compras, o Zezinho estima o consumo médio diário.
        </p>
        <p>
          O ajuste registra o saldo total, inclusive zero. Preserva o histórico e interrompe o cálculo da média entre
          compras.
        </p>
        <p>
          Movimentos agendados entram em vigor no horário escolhido. A previsão de comprimidos pode usar um ajuste de hoje como
          referência quando ainda não há saldo.
        </p>
        <p>A previsão usa a quantidade por dose e os horários da posologia de comprimidos em estoque em unidades. A previsão não registra administração de doses.</p>
      </details>

      <section aria-labelledby="history-title">
        <div className={sectionHeading}>
          <div>
            <h2 id="history-title">Histórico e agendamentos</h2>
            <p>Compras e ajustes por data, incluindo agendamentos</p>
          </div>
          <History aria-hidden="true" size={21} />
        </div>

        <EntryHistory entries={recentEntries} items={[...items, ...archivedItems]} />
      </section>
    </>
  );
}
