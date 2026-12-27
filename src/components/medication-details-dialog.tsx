"use client";

import { detailIcon, detailNote } from "@/lib/ui-styles";
import { Button } from "@/components/ui/button";
import { Feedback } from "@/components/ui/feedback";
import { FieldDescription } from "@/components/ui/field";
import { useId, useRef, useState, type RefObject } from "react";
import {
  ArrowLeft,
  CalendarDays,
  Check,
  Clock3,
  LoaderCircle,
  Package,
  Pencil,
  Pill,
  ShieldCheck,
  Signpost,
  Tag,
  type LucideIcon,
} from "lucide-react";

import { ItemArchiveForm } from "@/components/item-archive-form";
import { ItemForm } from "@/components/item-form";
import { MedicationCalculatedStock } from "@/components/medication-calculated-stock";
import { StockBalanceForm } from "@/components/stock-balance-form";
import { Modal } from "@/components/modal";
import type { EditableItem } from "@/components/item-row";
import type { MedicationEditSection } from "@/lib/medication-edit-form";
import { useCurrentTime } from "@/lib/use-current-time";
import { calendarDateLabel, calendarNow } from "@/lib/medication-calendar";
import {
  dosageLabel,
  formIntakeUnit,
  intakeLabel,
  isTablet,
  periodLabel,
  periodStatus,
  routeLabel,
  WEEKDAYS,
} from "@/lib/medications";
import { formatDateOnly } from "@/lib/units";

type DetailSection = MedicationEditSection | "balance";

type DetailField = {
  section: MedicationEditSection;
  label: string;
  shortLabel?: string;
  value: string;
  icon: LucideIcon;
  wide?: boolean;
  note?: string;
};

export function MedicationDetailsDialog({
  item,
  disabled,
  doseContext,
  onClose,
  canArchive = false,
  fallbackFocus,
}: {
  item: EditableItem;
  disabled: boolean;
  doseContext?: { date: string; time: string | null; reason?: string };
  onClose: () => void;
  canArchive?: boolean;
  fallbackFocus?: RefObject<HTMLElement | null>;
}) {
  const [editing, setEditing] = useState<DetailSection | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const buttons = useRef<Partial<Record<DetailSection, HTMLButtonElement | null>>>({});
  const editorFormId = useId();
  const now = useCurrentTime();
  const medication = item.medication;
  const posology = medication?.posology;
  const tablet = medication && isTablet(medication);
  const derived = formIntakeUnit(medication?.productForm ?? "");

  function finishEditing(result = "") {
    const previous = editing;
    setEditing(null);
    setMessage(result);
    requestAnimationFrame(() => {
      if (previous) (buttons.current[previous] ?? buttons.current.form)?.focus();
    });
  }

  const fields: DetailField[] = [
    { section: "name", label: "Identificação", value: item.name, icon: Pill },
    {
      section: "form",
      label: "Forma farmacêutica",
      shortLabel: "Forma",
      value: medication?.productForm || "Não informada",
      icon: Pill,
    },
    {
      section: "dosage",
      label: "Concentração",
      value: medication?.dosage ? dosageLabel(medication, true) : "Não informada",
      icon: Pill,
    },
    {
      section: "posology",
      label: "Posologia",
      note: medication
        ? intakeLabel(medication) || (tablet ? "Quantidade por tomada não informada" : undefined)
        : undefined,
      value: !posology
        ? "Não informada"
        : posology.type === "free"
          ? "Uso conforme orientação"
          : `${posology.timesPerDay} ${posology.timesPerDay === 1 ? "vez" : "vezes"} ao dia`,
      icon: Clock3,
      wide: true,
    },
    {
      section: "route",
      label: "Via de administração",
      shortLabel: "Via",
      value: medication ? routeLabel(medication) : "Não informada",
      icon: Signpost,
    },
    {
      section: "period",
      label: "Período de uso",
      shortLabel: "Período",
      note: medication && now !== null ? periodStatus(medication.period, calendarNow(now).date) : undefined,
      value: medication ? periodLabel(medication) : "Não informado",
      icon: CalendarDays,
    },
    {
      section: "names",
      label: "Nomes comerciais",
      value: medication?.otherNames?.join(" · ") || "Não informados",
      icon: Tag,
      wide: true,
    },
    {
      section: "specialControl",
      label: "Controle especial",
      value: item.requiresSpecialControl ? "Sim" : "Não",
      icon: ShieldCheck,
    },
  ];
  const editingBalance = editing === "balance";
  const selected = fields.find((field) => field.section === editing);
  const editorLabel = editingBalance ? "Saldo" : selected?.label;
  const SelectedIcon = editingBalance ? Package : (selected?.icon ?? Pencil);
  const balanceDisabled = disabled || item.archivedAt !== null;

  function editButton(section: DetailSection, label: string, unavailable: boolean) {
    const editLabel = `Editar ${label.toLocaleLowerCase("pt-BR")}`;
    return (
      <button
        ref={(button) => {
          buttons.current[section] = button;
        }}
        type="button"
        className="-my-2 -mr-2 ml-auto grid size-11 shrink-0 place-items-center rounded-lg text-secondary-foreground hover:bg-secondary disabled:opacity-50"
        aria-label={editLabel}
        title={editLabel}
        disabled={unavailable || busy}
        onClick={() => {
          setMessage("");
          setEditing(section);
        }}
      >
        <Pencil size={16} aria-hidden="true" />
      </button>
    );
  }

  return (
    <Modal title={item.name} variant="details" busy={busy} onClose={onClose} fallbackFocus={fallbackFocus}>
      {editorLabel ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="shrink-0 border-b border-border px-4 pt-1 pb-3 sm:px-6">
            <Button
              variant="ghost"
              className="min-h-11 px-1 text-muted-foreground"
              type="button"
              disabled={busy}
              onClick={() => finishEditing()}
            >
              <ArrowLeft size={17} aria-hidden="true" /> Voltar aos detalhes
            </Button>
            <div className="flex items-center gap-3 [&_h3]:text-lg [&_h3]:font-bold [&_p]:text-xs [&_p]:text-muted-foreground">
              <span className={detailIcon}>
                <SelectedIcon size={21} aria-hidden="true" />
              </span>
              <div>
                <p>Editar</p>
                <h3>{editorLabel}</h3>
              </div>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:p-6">
            {editingBalance ? (
              <StockBalanceForm
                item={item}
                formId={editorFormId}
                disabled={balanceDisabled}
                onPendingChange={setBusy}
                onSuccess={finishEditing}
              />
            ) : (
              <>
                {!medication && (
                  <FieldDescription>Complete os dados obrigatórios para salvar este cadastro.</FieldDescription>
                )}
                <ItemForm
                  key={editing}
                  item={item}
                  formId={editorFormId}
                  hideActions
                  section={medication ? selected?.section : undefined}
                  disabled={disabled}
                  onPendingChange={setBusy}
                  onSuccess={finishEditing}
                />
              </>
            )}
          </div>
          <div className="flex shrink-0 justify-end gap-2 border-t border-border bg-card px-4 py-3 sm:px-6 max-sm:[&>button]:flex-1 sm:[&>button]:min-w-36">
            <Button variant="secondary" type="button" disabled={busy} onClick={() => finishEditing()}>
              Cancelar
            </Button>
            <Button variant="default" type="submit" form={editorFormId} disabled={(editingBalance ? balanceDisabled : disabled) || busy}>
              {busy ? (
                <LoaderCircle className="animate-spin" size={17} aria-hidden="true" />
              ) : (
                <Check size={17} aria-hidden="true" />
              )}
              {busy ? "Salvando..." : "Salvar"}
            </Button>
          </div>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3.5 sm:p-5 [&>[role=status]]:mb-3">
          {message && (
            <Feedback status="success" role="status">
              <Check aria-hidden="true" size={18} />
              {message}
            </Feedback>
          )}
          {doseContext && (
            <div
              className="mb-3 flex items-start gap-2.5 rounded-xl border border-border p-3 text-xs text-muted-foreground [&_strong]:my-1 [&_strong]:block [&_strong]:text-sm [&_strong]:text-foreground"
              aria-label="Dose selecionada"
            >
              <span className={detailIcon}>
                <CalendarDays size={18} aria-hidden="true" />
              </span>
              <div>
                <p>
                  {calendarDateLabel(doseContext.date, {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}
                </p>
                <strong>{doseContext.time ? `${doseContext.time} · Recife` : "Horário não definido"}</strong>
                {doseContext.reason &&
                  doseContext.reason !== (posology?.type === "free" ? posology.instructions : null) && (
                    <p>{doseContext.reason}</p>
                  )}
              </div>
            </div>
          )}
          <MedicationCalculatedStock item={item} editButton={editButton("balance", "Saldo", balanceDisabled)} />
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-6 sm:gap-3">
            {fields
              .filter((field) => field.section !== "dosage" || tablet || medication?.dosage)
              .map(({ section, label, shortLabel, value, icon: Icon, wide, note }) => (
                <section
                  className={`min-w-0 rounded-2xl border border-border p-3 sm:p-3.5 ${section === "name" ? "col-span-full bg-secondary [&>p]:text-xl [&>p]:text-secondary-foreground [&_span]:bg-card" : wide ? "col-span-full bg-[#fafcf9] sm:col-span-4" : "bg-[#fafcf9] sm:col-span-2 max-sm:[&>div>span]:hidden"}`}
                  aria-label={label}
                  key={section}
                >
                  <div className="mb-2 flex items-center gap-1 sm:gap-2 [&>h3]:min-w-0 [&>h3]:flex-1 [&>h3]:text-xs [&>h3]:font-semibold [&>h3]:text-muted-foreground [&>h3]:wrap-anywhere">
                    <span className={detailIcon}>
                      <Icon size={18} aria-hidden="true" />
                    </span>
                    <h3>{shortLabel ?? label}</h3>
                    {editButton(section, label, disabled)}
                  </div>
                  <p className="text-sm font-semibold whitespace-pre-wrap wrap-anywhere sm:text-base">{value}</p>
                  {section === "form" && derived && medication?.intake && medication.intake.unit !== derived && (
                    <p className="mt-2 text-xs font-semibold text-amber-900">
                      Unidade registrada diferente da forma. Confira a posologia.
                    </p>
                  )}
                  {note && <p className={detailNote}>{note}</p>}
                  {section === "posology" &&
                    posology &&
                    (posology.type === "free" ? (
                      <p className={detailNote}>{posology.instructions}</p>
                    ) : (
                      <>
                        {!!posology.times?.length && (
                          <div
                            className="mt-2.5 flex flex-wrap gap-1.5 text-xs font-semibold text-secondary-foreground tabular-nums [&>span]:inline-flex [&>span]:items-center [&>span]:gap-1 [&>span]:rounded-lg [&>span]:border [&>span]:border-border [&>span]:bg-card [&>span]:px-2 [&>span]:py-1"
                            aria-label="Horários das doses"
                          >
                            {posology.times.map((time, index) => (
                              <span key={`${time}-${index}`}>
                                <Clock3 size={13} aria-hidden="true" />
                                {time}
                              </span>
                            ))}
                          </div>
                        )}
                        {!posology.times && <p className={detailNote}>Horários não informados.</p>}
                        {posology.type === "weekly" && (
                          <p className={detailNote}>
                            {WEEKDAYS.filter((day) => posology.daysOfWeek.includes(day.value))
                              .map((day) => day.full)
                              .join(" · ")}
                          </p>
                        )}
                        {posology.notes && <p className={detailNote}>{posology.notes}</p>}
                      </>
                    ))}
                </section>
              ))}
          </div>
          <p className="mt-4 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <Package size={14} aria-hidden="true" />
            Última reposição:{" "}
            {item.lastRestockedAt ? (
              <time dateTime={item.lastRestockedAt}>{formatDateOnly(item.lastRestockedAt)}</time>
            ) : (
              "Sem reposição"
            )}
          </p>
          {canArchive && (
            <div className="mt-4 flex justify-end border-t border-border pt-3">
              <ItemArchiveForm item={item} disabled={disabled} onPendingChange={setBusy} />
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
