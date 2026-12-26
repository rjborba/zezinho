import { History } from "lucide-react";
import { Suspense } from "react";

import { AppShell } from "@/components/app-shell";
import { EntryCreateDialog } from "@/components/entry-create-dialog";
import { EntryHistory } from "@/components/entry-history";
import { ScheduledEntryRefresh } from "@/components/scheduled-entry-refresh";
import { SetupNotice } from "@/components/setup-notice";
import { getInventory } from "@/lib/inventory";

export default function EntriesPage() {
  return (
    <AppShell>
      <Suspense fallback={<p className="list-placeholder" role="status">Carregando entradas...</p>}>
        <EntriesContent />
      </Suspense>
    </AppShell>
  );
}

async function EntriesContent() {
  const { items, archivedItems, recentEntries, configured, error, nextScheduledEntryAt } =
    await getInventory();

  return (
    <>
      <ScheduledEntryRefresh at={nextScheduledEntryAt} />
      <header className="page-header page-header-with-action">
        <div>
          <p className="eyebrow">Movimentação</p>
          <h1 className="page-title">Entradas</h1>
        </div>
        <EntryCreateDialog items={items} disabled={!configured || error} />
      </header>

      {!configured && <SetupNotice />}
      {error && (
        <div className="notice notice-error" role="alert">
          Não foi possível carregar os dados.
        </div>
      )}

      <details className="consumption-tip">
        <summary className="cursor-pointer text-sm font-semibold">Como funcionam as compras e os ajustes?</summary>
        <p>A compra soma a quantidade nova ao que restava. Comparando compras, o Zezinho estima o consumo médio diário.</p>
        <p>O ajuste registra o saldo total, inclusive zero. Preserva o histórico e interrompe o cálculo da média entre compras.</p>
        <p>Movimentos agendados entram em vigor no horário escolhido. A previsão pode usar um ajuste de hoje como referência quando ainda não há saldo.</p>
        <p>Os horários dos medicamentos geram estimativas. Nenhuma tomada é registrada automaticamente.</p>
      </details>

      <section aria-labelledby="history-title">
        <div className="section-heading">
          <div>
            <h2 id="history-title">Histórico e agendamentos</h2>
            <p>Compras e ajustes por data, incluindo agendamentos</p>
          </div>
          <History aria-hidden="true" size={21} />
        </div>

        <EntryHistory
          entries={recentEntries}
          items={[...items, ...archivedItems]}
        />
      </section>
    </>
  );
}
