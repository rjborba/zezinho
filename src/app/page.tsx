import { errorNotice, itemAvatar, listSurface, sectionHeading } from "@/lib/ui-styles";
import { Button } from "@/components/ui/button";
import { Placeholder } from "@/components/ui/feedback";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, Boxes, Sparkles } from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { HomeMedicationStockSection } from "@/components/home-medication-stock-section";
import { ItemStockBalance } from "@/components/item-stock-balance";
import { ScheduledEntryRefresh } from "@/components/scheduled-entry-refresh";
import { TodaySummary } from "@/components/today-summary";
import { SetupNotice } from "@/components/setup-notice";
import { getShowGeneralItems } from "@/lib/display-preferences";
import { getInventory } from "@/lib/inventory";
import { medicationTitle } from "@/lib/medications";
import { formatDateOnly, formatQuantity, unitLabel } from "@/lib/units";

export default function Home() {
  return (
    <AppShell>
      <Suspense fallback={<Placeholder role="status">Carregando estoque...</Placeholder>}>
        <HomeContent />
      </Suspense>
    </AppShell>
  );
}

async function HomeContent() {
  const showGeneralItems = await getShowGeneralItems();
  const { items, archivedItems, configured, error, nextScheduledEntryAt } =
    await getInventory(showGeneralItems ? undefined : "medicamento");
  const medications = items.filter((item) => item.kind === "medicamento");
  const generalItems = items.filter((item) => item.kind === "item");
  const disabled = !configured || error;

  return (
    <>
      <ScheduledEntryRefresh at={nextScheduledEntryAt} />
      {!configured && <SetupNotice />}
      {error && (
        <div className={errorNotice} role="alert">
          Não foi possível carregar o estoque agora. Tente novamente em alguns instantes.
        </div>
      )}

      <section aria-labelledby="today-title">
        <div className={sectionHeading}>
          <h1 id="today-title" className="text-2xl font-bold tracking-tight">
            Hoje
          </h1>
        </div>
        <div className="grid gap-3">
          {!error && (
            <TodaySummary
              items={medications.map(
                ({ id, name, kind, medication, requiresSpecialControl, archivedAt }) => ({
                  id,
                  name,
                  kind,
                  medication,
                  requiresSpecialControl,
                  archivedAt,
                }),
              )}
            />
          )}
          {showGeneralItems && (
            <Link
              className="grid min-h-[76px] grid-cols-[auto_1fr_auto] items-center gap-3 rounded-2xl border border-border bg-card p-4 shadow-xs transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring"
              href="/itens"
            >
              <span className="grid size-11 place-items-center rounded-xl bg-secondary text-primary">
                <Boxes aria-hidden="true" size={24} />
              </span>
              <strong>Itens gerais</strong>
              <ArrowRight aria-hidden="true" size={20} className="text-primary" />
            </Link>
          )}
        </div>
      </section>

      <HomeMedicationStockSection
        items={medications}
        archivedItems={archivedItems.filter((item) => item.kind === "medicamento")}
        disabled={disabled}
      />

      {showGeneralItems && (
        <section aria-labelledby="items-stock-title">
          <div className={sectionHeading}>
            <div>
              <h2 id="items-stock-title">Itens</h2>
              <p>Saldo manual</p>
            </div>
            <Link href="/itens" aria-label="Ver cadastro de itens">Ver cadastro</Link>
          </div>

          {generalItems.length > 0 ? (
            <div className={listSurface}>
              {generalItems.map((item) => (
                <article className="flex min-h-[76px] items-center gap-3 p-4" key={item.id}>
                  <div className={itemAvatar} aria-hidden="true">
                    {item.name.charAt(0).toLocaleUpperCase("pt-BR")}
                  </div>
                  <div className="min-w-0 flex-1 wrap-anywhere [&>h3]:font-bold [&>p]:mt-1 [&>p]:text-xs [&>p]:text-muted-foreground">
                    <h3>{medicationTitle(item.name, item.medication)}</h3>
                    <p>
                      {item.lastRestockedAt ? (
                        <>
                          Última reposição:{" "}
                          <time dateTime={item.lastRestockedAt}>{formatDateOnly(item.lastRestockedAt)}</time>
                        </>
                      ) : (
                        "Sem reposição"
                      )}
                    </p>
                    {item.averagePerDay !== null && (
                      <p>Consumo médio: {formatQuantity(item.averagePerDay, item.unit)} {unitLabel(item.unit, "short", item.averagePerDay)}/dia</p>
                    )}
                  </div>
                  <ItemStockBalance item={item} disabled={disabled} />
                </article>
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3 rounded-[22px] border border-dashed border-input bg-card p-6 text-center [&>h3]:font-bold [&>p]:max-w-sm [&>p]:text-sm [&>p]:text-muted-foreground">
              <span className="grid size-11 place-items-center rounded-xl bg-secondary text-primary">
                <Sparkles aria-hidden="true" size={24} />
              </span>
              <h3>Comece cadastrando um item</h3>
              <Button asChild variant="secondary">
                <Link href="/itens#novo-item">Cadastrar primeiro item</Link>
              </Button>
            </div>
          )}
        </section>
      )}
    </>
  );
}
