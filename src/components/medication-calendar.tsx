"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, Pill } from "lucide-react";

import { MedicationDetailsDialog } from "@/components/medication-details-dialog";
import type { EditableItem } from "@/components/item-row";
import { SpecialControlBadge } from "@/components/special-control-badge";
import {
  addCalendarDays,
  calendarDateLabel,
  calendarDates,
  calendarDurationLabel,
  calendarGroupTiming,
  calendarNow,
  getMedicationCalendar,
  getNextMedicationGroup,
  isCalendarDate,
  type CalendarView,
} from "@/lib/medication-calendar";
import { getMedicationStockEstimate } from "@/lib/medication-stock";
import { distinctProductForm, dosageLabel, formIntakeUnit, intakeLabel, isTablet, medicationQuantityLabel, routeLabel } from "@/lib/medications";
import type { MedicationDetails } from "@/lib/types";
import { useCurrentTime } from "@/lib/use-current-time";
import { formatQuantity, unitLabel } from "@/lib/units";

const MIN_DATE = "0001-01-08";
const MAX_DATE = "9999-12-24";
const fullDate = (date: string) =>
  calendarDateLabel(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
type CalendarSelection = {
  itemId: string;
  date: string;
  time: string | null;
  reason?: string;
};

const timeHeading =
  "mb-2.5 flex flex-wrap items-center gap-2 [&_h3]:flex [&_h3]:items-center [&_h3]:gap-1.5 [&_h3]:font-bold [&_h3]:text-secondary-foreground [&_h3]:tabular-nums [&>span]:text-xs [&>span]:text-muted-foreground";
const viewButton =
  "min-h-11 min-w-11 rounded-xl px-2 text-sm font-semibold text-muted-foreground aria-pressed:bg-primary aria-pressed:text-white sm:px-3";
const eventColors = [
  "border-[#c8ddcf] border-l-[#40825b] bg-[#e4f0e8] text-[#215338]",
  "border-[#c9d9e8] border-l-[#527fa4] bg-[#e8f0f8] text-[#2b5579]",
  "border-[#e5d5b7] border-l-[#b58940] bg-[#f8f0de] text-[#77591f]",
  "border-[#dacfea] border-l-[#8c6daf] bg-[#f0eaf7] text-[#664586]",
];

function currentBalanceLabel(item: EditableItem, date: Date) {
  const { medication, total, unit, hasEntries, scheduledStockAdjustment } = item;
  const confirmedTablets = unit === "unidade" && formIntakeUnit(medication?.productForm ?? "") === "comprimido";
  const quantityLabel = (quantity: number) => confirmedTablets
    ? medicationQuantityLabel(quantity, "comprimido")
    : `${formatQuantity(quantity, unit)} ${unitLabel(unit)}`;
  const hasBalance = hasEntries && Number.isFinite(total) && total >= 0;
  if (medication && isTablet(medication) && medication.posology.type !== "free") {
    if (unit !== "unidade" && hasBalance) return `Saldo de referência: ${quantityLabel(total)}`;
    const estimate = getMedicationStockEstimate(item, date);
    if (estimate.status === "estimated") {
      return `Saldo estimado: ${quantityLabel(estimate.remaining)}`;
    }
    if (hasEntries) {
      return estimate.reason === "countRequired" ? "Saldo físico a confirmar" : "Sem estimativa de estoque";
    }
  } else if (hasBalance) {
    return `Saldo: ${quantityLabel(total)}`;
  }
  return scheduledStockAdjustment ? "Saldo agendado" : "Saldo não informado";
}

function CalendarMedicationCard({
  name,
  medication,
  requiresSpecialControl,
  balance,
  timeLabel,
  color,
  onSelect,
}: {
  name: string;
  medication: MedicationDetails | null;
  requiresSpecialControl: boolean;
  balance: string | undefined;
  timeLabel: string;
  color?: number;
  onSelect: () => void;
}) {
  const dosage = medication && dosageLabel(medication, true);
  const intake = medication && intakeLabel(medication);
  const dose = intake ? `Dose: ${intake}` : "";
  const form = medication && distinctProductForm(medication);
  const concentration = dosage ? `Concentração: ${dosage}` : medication ? "" : "Cadastro incompleto";
  const administrationRoute = medication ? routeLabel(medication).trim() : "";

  return (
    <button
      type="button"
      className={`flex min-h-16 w-full items-center justify-between gap-3 rounded-xl border border-l-[3px] p-3 text-left text-sm leading-normal wrap-anywhere hover:brightness-95 group-data-[calendar-state=past]/time:border-[#d8ded8] group-data-[calendar-state=past]/time:border-l-[#a3ada5] group-data-[calendar-state=past]/time:bg-[#f2f4f1] group-data-[calendar-state=past]/time:text-[#59655c] [&>svg]:shrink-0 [&>svg]:opacity-65 ${color === undefined ? "border-dashed border-input bg-card text-muted-foreground" : eventColors[color]}`}
      aria-label={`${[timeLabel, name, medication?.otherNames?.join(", "), dose, form, concentration, balance, administrationRoute ? `Via: ${administrationRoute}` : null, requiresSpecialControl ? "Controle especial" : null].filter(Boolean).join(", ")}. Ver detalhes`}
      aria-haspopup="dialog"
      onClick={onSelect}
    >
      <span className="grid min-w-0 flex-1 gap-2 sm:group-data-[view=day]/view:flex sm:group-data-[view=day]/view:flex-wrap sm:group-data-[view=day]/view:items-center [&>span]:max-w-full">
        <span className="grid min-w-0 flex-[1_1_240px] gap-1">
          <strong>{name}</strong>
          {!!medication?.otherNames?.length && (
            <span className="text-[0.82rem] font-semibold">{medication.otherNames.join(" · ")}</span>
          )}
          {(administrationRoute || requiresSpecialControl) && (
            <span data-slot="event-badges" className="flex flex-wrap items-center gap-1.5">
              {administrationRoute && (
                <Badge
                  variant="outline"
                  className="max-w-full rounded-md border-black/25 bg-white/60 text-[0.68rem] font-semibold whitespace-normal"
                  data-badge="route"
                >
                  {administrationRoute}
                </Badge>
              )}
              <SpecialControlBadge required={requiresSpecialControl} />
            </span>
          )}
        </span>
        <span className="grid gap-0.5 text-sm tabular-nums">
          {dose && <strong>{dose}</strong>}
          {form && <span>{form}</span>}
          {concentration && <span>{concentration}</span>}
          <span className="text-xs font-semibold">{balance}</span>
        </span>
      </span>
      <ChevronRight size={18} aria-hidden="true" />
    </button>
  );
}

export function MedicationCalendar({
  items,
  disabled = false,
  inline = false,
}: {
  items: EditableItem[];
  disabled?: boolean;
  inline?: boolean;
}) {
  const now = useCurrentTime();
  return now === null ? (
    <div
      className={cn("grid place-items-center text-muted-foreground", inline ? "min-h-48" : "h-full")}
      role="status"
    >
      Carregando agenda...
    </div>
  ) : (
    <CalendarContent items={items} now={now} disabled={disabled} inline={inline} />
  );
}

function CalendarContent({
  items, now, disabled, inline,
}: { items: EditableItem[]; now: number; disabled: boolean; inline: boolean }) {
  const calendarId = useId();
  const today = calendarNow(now);
  const currentDate = new Date(now);
  // A week's cards all share one current balance per medication.
  const balances = new Map(items.map((item) => [item.id, currentBalanceLabel(item, currentDate)]));
  const [view, setView] = useState<CalendarView>("day");
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<CalendarSelection | null>(null);
  const selectedItem = selectedEvent ? items.find((item) => item.id === selectedEvent.itemId) : undefined;
  const [focusRequest, setFocusRequest] = useState(0);
  const date = selectedDate ?? today.date;
  const dates = calendarDates(date, view);
  const { days, unscheduled } = getMedicationCalendar(items, dates);
  const events = days.flatMap((day) => day.events);
  const nextGroup = getNextMedicationGroup(items, today);
  const showNextSummary = dates.includes(today.date);
  const nextDayLabel =
    !nextGroup || nextGroup.date === today.date
      ? ""
      : nextGroup.date === addCalendarDays(today.date, 1)
        ? "amanhã "
        : `${calendarDateLabel(nextGroup.date, { day: "numeric", month: "short", year: nextGroup.date.slice(0, 4) !== today.date.slice(0, 4) ? "numeric" : undefined })} `;
  const nextLabel = nextGroup
    ? `${nextGroup.minutesUntil === 0 ? "Agora" : "Próximo"}: ${nextDayLabel}${nextGroup.time}${nextGroup.minutesUntil > 0 ? ` · em ${calendarDurationLabel(nextGroup.minutesUntil)}` : ""}`
    : "Sem próximos horários";
  const nextMedicationCount = new Set(nextGroup?.events.map((event) => event.itemId)).size;
  const gridStyle = {
    "--calendar-days": days.length,
    "--calendar-column-width": view === "week" ? "260px" : "0px",
  } as CSSProperties;
  const scrollRef = useRef<HTMLDivElement>(null);
  const lastScroll = useRef("");
  const focusDay = useRef(false);
  const scrollKey = `${date}-${view}-${focusRequest}`;

  useEffect(() => {
    const viewport = scrollRef.current;
    if (!viewport || lastScroll.current === scrollKey) return;
    lastScroll.current = scrollKey;
    const column = viewport.querySelector<HTMLElement>('[data-calendar-focus-day="true"]');
    const timeGroups = column?.querySelectorAll<HTMLElement>("[data-calendar-state]");
    const target =
      column?.querySelector<HTMLElement>('[data-calendar-next="true"], [data-calendar-state="now"]') ??
      (column?.dataset.today === "true" ? timeGroups?.[timeGroups.length - 1] : null);
    const stickyHeaderHeight =
      viewport.querySelector<HTMLElement>("[data-calendar-header]")?.getBoundingClientRect().height ?? 0;
    viewport.scrollTo({
      top: target
        ? Math.max(
            0,
            target.getBoundingClientRect().top -
              viewport.getBoundingClientRect().top +
              viewport.scrollTop -
              stickyHeaderHeight -
              12,
          )
        : 0,
      left: column?.offsetLeft ?? 0,
      behavior: "instant",
    });
    if (focusDay.current) {
      focusDay.current = false;
      viewport.focus({ preventScroll: true });
    }
  }, [scrollKey]);

  const moveDate = (direction: number) => {
    const next = addCalendarDays(date, direction * (view === "week" ? 7 : 1));
    if (isCalendarDate(next) && next >= MIN_DATE && next <= MAX_DATE) setSelectedDate(next);
  };
  const rangeLabel =
    view === "day"
      ? calendarDateLabel(date, { weekday: "short", day: "numeric", month: "short", year: "numeric" })
      : `${calendarDateLabel(dates[0], { day: "numeric", month: "short", year: dates[0].slice(0, 4) !== dates[6].slice(0, 4) ? "numeric" : undefined })} – ${calendarDateLabel(dates[6], { day: "numeric", month: "short", year: "numeric" })}`;

  return (
    <>
      <section
        className={cn(
          "flex min-w-0 flex-col overflow-hidden bg-card [&_button:focus-visible]:-outline-offset-3",
          inline
            ? "h-[clamp(25rem,66dvh,42rem)] rounded-2xl border border-border shadow-xs"
            : "min-h-[480px] flex-[1_0_100%]",
        )}
        aria-label="Agenda de medicamentos"
      >
        <header
          className={cn(
            "grid items-center gap-2 px-3 py-2",
            inline ? "sm:grid-cols-[minmax(0,1fr)_auto]" : "min-[800px]:grid-cols-[minmax(0,1fr)_auto] min-[800px]:pr-16",
          )}
        >
          <div
            className={cn(
              "min-w-0 [&_h2]:text-lg [&_h2]:font-bold [&_h2]:tracking-tight",
              !inline && "max-[800px]:pr-11",
            )}
          >
            <h2 aria-live="polite">
              <label className="relative inline-flex min-h-10 max-w-full items-center gap-2 rounded-lg focus-within:ring-2 focus-within:ring-ring [&>svg]:shrink-0">
                <span>{rangeLabel}</span>
                <CalendarDays size={16} aria-hidden="true" />
                <span className="sr-only">Escolher data</span>
                <input
                  className="absolute inset-0 size-full cursor-pointer opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:size-full"
                  type="date"
                  aria-label="Escolher data"
                  min={MIN_DATE}
                  max={MAX_DATE}
                  value={date}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (isCalendarDate(value) && value >= MIN_DATE && value <= MAX_DATE) setSelectedDate(value);
                  }}
                />
              </label>
            </h2>
            <p
              data-live={showNextSummary}
              className="group/meta flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"
            >
              {showNextSummary ? (
                nextGroup ? (
                  <button
                    type="button"
                    className="flex flex-wrap items-center gap-1 text-left font-semibold text-primary"
                    aria-label={`${nextLabel} · ${nextMedicationCount} ${nextMedicationCount === 1 ? "medicamento" : "medicamentos"}. Ver horário`}
                    onClick={() => {
                      setSelectedDate(nextGroup.date === today.date ? null : nextGroup.date);
                      setFocusRequest((value) => value + 1);
                    }}
                  >
                    <span>{nextLabel}</span>
                    <span className="hidden sm:inline">
                      · {nextMedicationCount} {nextMedicationCount === 1 ? "medicamento" : "medicamentos"}
                    </span>
                  </button>
                ) : (
                  <span>{nextLabel}</span>
                )
              ) : (
                <span>
                  {events.length} {events.length === 1 ? "dose prevista" : "doses previstas"}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 tabular-nums max-sm:group-data-[live=true]/meta:hidden [&>span]:size-2 [&>span]:rounded-full [&>span]:bg-primary">
                <span aria-hidden="true" /> Agora, {today.time} <small>Recife</small>
              </span>
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-1 sm:gap-3">
            <div className="flex gap-0.5 rounded-xl bg-canvas p-0.5" role="group" aria-label="Visualização da agenda">
              <button className={viewButton} type="button" aria-pressed={view === "day"} onClick={() => setView("day")}>
                Dia
              </button>
              <button
                className={viewButton}
                type="button"
                aria-pressed={view === "week"}
                onClick={() => setView("week")}
              >
                Semana
              </button>
            </div>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label={view === "day" ? "Dia anterior" : "Semana anterior"}
                disabled={addCalendarDays(date, view === "week" ? -7 : -1) < MIN_DATE}
                onClick={() => moveDate(-1)}
              >
                <ChevronLeft size={20} aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 px-3"
                onClick={() => {
                  setSelectedDate(null);
                  setFocusRequest((value) => value + 1);
                }}
              >
                Hoje
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label={view === "day" ? "Próximo dia" : "Próxima semana"}
                disabled={addCalendarDays(date, view === "week" ? 7 : 1) > MAX_DATE}
                onClick={() => moveDate(1)}
              >
                <ChevronRight size={20} aria-hidden="true" />
              </Button>
            </div>
          </div>
        </header>

        {!events.length && !unscheduled.length && (
          <div
            className="flex flex-wrap items-center gap-3 bg-secondary p-4 text-sm text-secondary-foreground [&_p]:flex-1 [&_span]:block [&>a]:font-semibold"
            role="status"
          >
            <Pill size={20} aria-hidden="true" />
            <p>
              <strong>
                {items.length ? "Nenhuma dose com horário neste período." : "Sua agenda começa com um medicamento."}
              </strong>
              <span>
                {items.length
                  ? "Confira outra data ou os horários no cadastro."
                  : "Cadastre os dias e horários para ver as doses aqui."}
              </span>
            </p>
            {!inline && <Link href="/#medicamentos">Ver medicamentos em Hoje</Link>}
          </div>
        )}

        <div
          data-view={view}
          className={cn(
            "group/view relative min-h-0 flex-1 scroll-pt-14 overflow-auto border-y border-border data-[view=day]:scroll-pt-3",
            inline ? "overscroll-x-contain" : "overscroll-contain",
          )}
          ref={scrollRef}
          tabIndex={0}
          role="region"
          aria-label={`Doses agrupadas por horário e medicamentos com horário não definido, ${view === "day" ? "neste dia" : "nesta semana"}. Horários de Recife. Role para ver todos os horários${view === "week" ? " e dias" : ""}.`}
          style={gridStyle}
        >
          <div className="min-w-[calc(var(--calendar-days)*var(--calendar-column-width))]">
            <div
              data-calendar-header
              className="sticky top-0 z-5 grid h-11 grid-cols-[repeat(var(--calendar-days),minmax(0,1fr))] border-b border-border bg-card group-data-[view=day]/view:hidden"
            >
              {days.map((day) => (
                <button
                  type="button"
                  key={day.date}
                  className="flex items-center justify-center gap-2 border-r border-border last:border-0 aria-[current=date]:bg-secondary aria-[current=date]:text-secondary-foreground [&>small]:text-xs [&>small]:font-bold [&>span]:text-xs [&>span]:uppercase"
                  aria-current={day.date === today.date ? "date" : undefined}
                  aria-label={`Ver ${fullDate(day.date)}`}
                  onClick={() => {
                    focusDay.current = true;
                    setSelectedDate(day.date === today.date ? null : day.date);
                    setView("day");
                  }}
                >
                  <span>{calendarDateLabel(day.date, { weekday: "short" })}</span>
                  <strong>{Number(day.date.slice(8))}</strong>
                  {day.date === today.date && <small>Hoje</small>}
                </button>
              ))}
            </div>
            <div className="relative grid grid-cols-[repeat(var(--calendar-days),minmax(0,1fr))]">
              {days.map((day) => (
                <section
                  key={day.date}
                  aria-label={fullDate(day.date)}
                  data-calendar-focus-day={day.date === date || undefined}
                  data-today={day.date === today.date}
                  className="min-w-0 space-y-6 border-r border-border p-3 last:border-0 data-[today=true]:bg-[#f4f9f3] sm:p-4"
                >
                  {!day.groups.length && !day.unscheduled.length && (
                    <p className="my-3 text-sm text-muted-foreground">Nenhuma dose neste dia.</p>
                  )}
                  {day.groups.map((group) => {
                    const timing = calendarGroupTiming(day.date, group.minute, today, nextGroup);
                    return (
                      <section
                        key={group.time}
                        className={cn(
                          "group/time",
                          (timing.state === "now" || timing.state === "next") && "-mx-1 rounded-2xl border-2 p-3",
                          timing.state === "now" && "border-[#b58017] bg-[#fff8e6]",
                          timing.state === "next" && "border-[#40825b] bg-[#f0f8f1]",
                        )}
                        data-calendar-state={timing.state}
                        data-calendar-next={
                          (day.date === nextGroup?.date && group.time === nextGroup?.time) || undefined
                        }
                        aria-labelledby={`${calendarId}-dose-time-${day.date}-${group.minute}`}
                      >
                        <div className={timeHeading}>
                          <h3 id={`${calendarId}-dose-time-${day.date}-${group.minute}`}>
                            <Clock3 size={16} aria-hidden="true" />
                            <time dateTime={`${day.date}T${group.time}:00-03:00`}>{group.time}</time>
                          </h3>
                          <span>
                            {group.events.length} {group.events.length === 1 ? "dose" : "doses"}
                          </span>
                          <small className="rounded-md bg-[#edf0eb] px-2 py-1 text-[0.68rem] font-bold text-[#536057] group-data-[calendar-state=now]/time:bg-[#8a5a00] group-data-[calendar-state=now]/time:text-white group-data-[calendar-state=next]/time:bg-primary group-data-[calendar-state=next]/time:text-white">
                            {timing.label}
                          </small>
                        </div>
                        <ul className="grid gap-2">
                          {group.events.map((event) => (
                            <li key={event.id}>
                              <CalendarMedicationCard
                                name={event.name}
                                medication={event.medication}
                                requiresSpecialControl={event.requiresSpecialControl}
                                balance={balances.get(event.itemId)}
                                timeLabel={event.time}
                                color={event.color}
                                onSelect={() =>
                                  setSelectedEvent({ itemId: event.itemId, date: event.date, time: event.time })
                                }
                              />
                            </li>
                          ))}
                        </ul>
                      </section>
                    );
                  })}
                  {day.unscheduled.length > 0 && (
                    <section aria-labelledby={`${calendarId}-dose-time-${day.date}-unscheduled`}>
                      <div className={timeHeading}>
                        <h3 id={`${calendarId}-dose-time-${day.date}-unscheduled`}>
                          <Clock3 size={16} aria-hidden="true" />
                          Horário não definido
                        </h3>
                        <span>
                          {day.unscheduled.length} {day.unscheduled.length === 1 ? "medicamento" : "medicamentos"}
                        </span>
                      </div>
                      <ul className="grid gap-2">
                        {day.unscheduled.map(({ item, reason }) => (
                          <li key={item.id}>
                            <CalendarMedicationCard
                              name={item.name}
                              medication={item.medication}
                              requiresSpecialControl={item.requiresSpecialControl}
                              balance={balances.get(item.id)}
                              timeLabel="Horário não definido"
                              onSelect={() => setSelectedEvent({ itemId: item.id, date: day.date, time: null, reason })}
                            />
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}
                </section>
              ))}
            </div>
          </div>
        </div>
      </section>

      {selectedEvent && selectedItem && (
        <MedicationDetailsDialog
          item={selectedItem}
          disabled={disabled}
          fallbackFocus={scrollRef}
          doseContext={selectedEvent}
          onClose={() => setSelectedEvent(null)}
        />
      )}
    </>
  );
}
