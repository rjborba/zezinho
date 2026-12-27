import { errorNotice, itemAvatar, listSurface, sectionHeading } from "@/lib/ui-styles";
import { Button } from "@/components/ui/button";
import { Placeholder } from "@/components/ui/feedback";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, Boxes, PackagePlus, Pill, Sparkles } from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { HomeMedicationStockList } from "@/components/home-medication-stock-list";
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
  const { items, configured, error, nextScheduledEntryAt } = await getInventory(showGeneralItems ? undefined : "medicamento");
  const stockSections = [
    {
      id: "medications-stock-title",
      title: "Medicamentos",
      singular: "medicamento",
      href: "/medicamentos",
      createHref: "/medicamentos#novo-medicamento",
      items: items.filter((item) => item.kind === "medicamento"),
    },
    {
      id: "items-stock-title",
      title: "Itens",
      singular: "item",
      href: "/itens",
      createHref: "/itens#novo-item",
      items: items.filter((item) => item.kind === "item"),
    },
  ];

  return (
    <>
      <ScheduledEntryRefresh at={nextScheduledEntryAt} />
      {!configured && <SetupNotice />}
      {error && (
        <div className={errorNotice} role="alert">
          Não foi possível carregar o estoque agora. Tente novamente em alguns instantes.
        </div>
      )}

      <section aria-labelledby="quick-actions-title">
        <div className={sectionHeading}>
          <h1 id="quick-actions-title" className="text-2xl font-bold tracking-tight">
            Hoje
          </h1>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {!error && (
            <TodaySummary
              items={stockSections[0].items.map(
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
          <Link
            className="grid min-h-[76px] grid-cols-[auto_1fr_auto] items-center gap-3 rounded-[20px] bg-primary p-4 text-white shadow-sm transition-transform active:scale-[0.985] [&_small]:block [&_small]:text-white/80"
            href="/entradas"
          >
            <span className="grid size-11 place-items-center rounded-xl bg-white/15">
              <PackagePlus aria-hidden="true" size={24} strokeWidth={2.2} />
            </span>
            <span>
              <strong>Registrar entrada</strong>
              <small>Adicionar ao estoque</small>
            </span>
            <ArrowRight aria-hidden="true" size={20} />
          </Link>
          {showGeneralItems && (
            <Link
              className="grid min-h-[76px] grid-cols-[auto_1fr_auto] items-center gap-3 rounded-2xl border border-border bg-card p-4 shadow-xs transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring sm:col-span-2"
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

      {stockSections.filter((section) => showGeneralItems || section.singular === "medicamento").map((section) => (
        <section aria-labelledby={section.id} key={section.id}>
          <div className={sectionHeading}>
            <div>
              <h2 id={section.id}>{section.title}</h2>
              <p>
                {section.singular === "medicamento"
                  ? "Estimativas por urgência de reposição"
                  : "Compra mais recente + o que ainda restava"}
              </p>
            </div>
            <Link href={section.href} aria-label={`Ver cadastro de ${section.title.toLocaleLowerCase("pt-BR")}`}>
              Ver cadastro
            </Link>
          </div>

          {section.items.length > 0 ? (
            section.singular === "medicamento" ? (
              <HomeMedicationStockList items={section.items} disabled={!configured || error} />
            ) : (
              <div className={listSurface}>
                {section.items.map((item) => (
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
                      <p>
                        {item.averagePerDay !== null
                          ? `Consumo médio: ${formatQuantity(item.averagePerDay, item.unit)} ${unitLabel(item.unit, "short", item.averagePerDay)}/dia`
                          : "Média disponível após a próxima compra"}
                      </p>
                    </div>
                    <p className="grid max-w-28 text-right text-primary tabular-nums wrap-anywhere [&>strong]:text-xl [&>span]:text-xs">
                      <strong>{item.hasEntries ? formatQuantity(item.total, item.unit) : "—"}</strong>
                      <span>{item.hasEntries ? unitLabel(item.unit, "short", item.total) : "sem entrada"}</span>
                    </p>
                  </article>
                ))}
              </div>
            )
          ) : (
            <div className="flex flex-col items-center gap-3 rounded-[22px] border border-dashed border-input bg-card p-6 text-center [&>h3]:font-bold [&>p]:max-w-sm [&>p]:text-sm [&>p]:text-muted-foreground">
              <span className="grid size-11 place-items-center rounded-xl bg-secondary text-primary">
                {section.singular === "medicamento" ? (
                  <Pill aria-hidden="true" size={24} />
                ) : (
                  <Sparkles aria-hidden="true" size={24} />
                )}
              </span>
              <h3>Comece cadastrando um {section.singular}</h3>
              <p>Cadastre o primeiro {section.singular} para depois registrar as entradas.</p>
              <Button asChild variant="secondary">
                <Link href={section.createHref}>Cadastrar primeiro {section.singular}</Link>
              </Button>
            </div>
          )}
        </section>
      ))}
    </>
  );
}
