"use client";

import { useId, useRef, useState } from "react";
import { ArrowLeft, CalendarDays, Check, Clock3, LoaderCircle, Package, Pencil, Pill, ShieldCheck, Signpost, Tag, type LucideIcon } from "lucide-react";

import { ItemForm } from "@/components/item-form";
import { MedicationCalculatedStock } from "@/components/medication-calculated-stock";
import { Modal } from "@/components/modal";
import type { EditableItem } from "@/components/item-row";
import type { MedicationEditSection } from "@/lib/medication-edit-form";
import { useCurrentTime } from "@/lib/use-current-time";
import { calendarDateLabel, calendarNow } from "@/lib/medication-calendar";
import { dosageLabel, intakeLabel, periodLabel, periodStatus, routeLabel, WEEKDAYS } from "@/lib/medications";
import { formatDateOnly, formatQuantity, unitLabel } from "@/lib/units";

type DetailField = {
  section: MedicationEditSection;
  label: string;
  shortLabel?: string;
  value: string;
  icon: LucideIcon;
  wide?: boolean;
  note?: string;
};

export function MedicationDetailsDialog({ item, disabled, doseContext, onClose }: {
  item: EditableItem;
  disabled: boolean;
  doseContext?: { date: string; time: string | null; reason?: string };
  onClose: () => void;
}) {
  const [editing, setEditing] = useState<MedicationEditSection | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const buttons = useRef<Partial<Record<MedicationEditSection, HTMLButtonElement | null>>>({});
  const editorFormId = useId();
  const now = useCurrentTime();
  const medication = item.medication;
  const posology = medication?.posology;

  function finishEditing(result = "") {
    const previous = editing;
    setEditing(null);
    setMessage(result);
    requestAnimationFrame(() => { if (previous) buttons.current[previous]?.focus(); });
  }

  const fields: DetailField[] = [
    { section: "name", label: "Identificação", value: item.name, icon: Pill },
    { section: "form", label: "Forma farmacêutica", shortLabel: "Forma", value: medication?.productForm || "Não informada", icon: Pill },
    { section: "dosage", label: "Concentração", value: medication ? dosageLabel(medication, true) : "Não informada", icon: Pill },
    { section: "posology", label: "Posologia", note: medication ? intakeLabel(medication) || "Quantidade por tomada não informada" : undefined, value: !posology ? "Não informada" : posology.type === "free" ? "Uso conforme orientação"
      : `${posology.timesPerDay} ${posology.timesPerDay === 1 ? "vez" : "vezes"} ao dia`, icon: Clock3, wide: true },
    { section: "route", label: "Via de administração", shortLabel: "Via", value: medication ? routeLabel(medication) : "Não informada", icon: Signpost },
    { section: "period", label: "Período de uso", shortLabel: "Período", note: medication && now !== null ? periodStatus(medication.period, calendarNow(now).date) : undefined, value: medication ? periodLabel(medication) : "Não informado", icon: CalendarDays },
    { section: "stock", label: "Estoque por dose", value: medication?.stockPerDose !== undefined
      ? `${formatQuantity(medication.stockPerDose, item.unit)} ${unitLabel(item.unit, "short", medication.stockPerDose)} por dose`
      : "Confirme a quantidade por tomada", note: medication?.intake?.stockMode === "manual" ? "Desconto manual" : `Estoque em ${unitLabel(item.unit, "long")}`, wide: true, icon: Package },
    { section: "names", label: "Nomes comerciais", value: medication?.otherNames?.join(" · ") || "Não informados", icon: Tag, wide: true },
    { section: "specialControl", label: "Controle especial", value: item.requiresSpecialControl ? "Sim" : "Não", icon: ShieldCheck },
  ];
  const selected = fields.find((field) => field.section === editing);
  const SelectedIcon = selected?.icon ?? Pencil;

  return (
    <Modal title={item.name} className="medication-dialog" busy={busy} onClose={onClose}>
      {selected ? (
        <div className="medication-editor">
          <div className="medication-editor-header">
            <button className="medication-editor-back" type="button" disabled={busy} onClick={() => finishEditing()}>
              <ArrowLeft size={17} aria-hidden="true" /> Voltar aos detalhes
            </button>
            <div className="medication-editor-title">
              <span className="medication-detail-icon"><SelectedIcon size={21} aria-hidden="true" /></span>
              <div><p>Editar</p><h3>{selected.label}</h3></div>
            </div>
          </div>
          <div className="medication-editor-content">
            {!medication && <p className="field-hint">Complete os dados obrigatórios para salvar este cadastro.</p>}
            <ItemForm key={editing} item={item} formId={editorFormId} hideActions section={medication ? selected.section : undefined} disabled={disabled} onPendingChange={setBusy} onSuccess={finishEditing} />
          </div>
          <div className="medication-editor-actions">
            <button className="button button-secondary" type="button" disabled={busy} onClick={() => finishEditing()}>Cancelar</button>
            <button className="button button-primary" type="submit" form={editorFormId} disabled={disabled || busy}>
              {busy ? <LoaderCircle className="spin" size={17} aria-hidden="true" /> : <Check size={17} aria-hidden="true" />}
              {busy ? "Salvando..." : "Salvar"}
            </button>
          </div>
        </div>
      ) : (
        <div className="medication-overview">
          {message && <p className="form-message success" role="status"><Check aria-hidden="true" size={18} />{message}</p>}
          {doseContext && <div className="medication-dose-context" aria-label="Dose selecionada">
            <span className="medication-detail-icon"><CalendarDays size={18} aria-hidden="true" /></span>
            <div>
              <p>{calendarDateLabel(doseContext.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
              <strong>{doseContext.time ? `${doseContext.time} · Recife` : "Horário não definido"}</strong>
              {doseContext.reason && doseContext.reason !== (posology?.type === "free" ? posology.instructions : null) && <p>{doseContext.reason}</p>}
            </div>
          </div>}
          <MedicationCalculatedStock item={item} />
          <div className="medication-detail-grid">
            {fields.map(({ section, label, shortLabel, value, icon: Icon, wide, note }) => (
              <section className={`medication-detail-tile${wide ? " medication-detail-tile-wide" : ""}${section === "name" ? " medication-detail-identity" : ""}`} aria-label={label} key={section}>
                <div className="medication-detail-tile-header">
                  <span className="medication-detail-icon"><Icon size={18} aria-hidden="true" /></span>
                  <h3>{shortLabel ?? label}</h3>
                  <button
                    ref={(button) => { buttons.current[section] = button; }}
                    type="button"
                    className="medication-field-edit"
                    aria-label={`Editar ${label.toLocaleLowerCase("pt-BR")}`}
                    title={`Editar ${label.toLocaleLowerCase("pt-BR")}`}
                    disabled={disabled}
                    onClick={() => { setMessage(""); setEditing(section); }}
                  ><Pencil size={16} aria-hidden="true" /></button>
                </div>
                <p className="medication-detail-value">{value}</p>
                {note && <p className="medication-detail-note">{note}</p>}
                {section === "posology" && posology && (posology.type === "free" ? (
                  <p className="medication-detail-note">{posology.instructions}</p>
                ) : (
                  <>
                    {!!posology.times?.length && <div className="medication-dose-times" aria-label="Horários das doses">{posology.times.map((time, index) => <span key={`${time}-${index}`}><Clock3 size={13} aria-hidden="true" />{time}</span>)}</div>}
                    {posology.type === "weekly" && <p className="medication-detail-note">{WEEKDAYS.filter((day) => posology.daysOfWeek.includes(day.value)).map((day) => day.full).join(" · ")}</p>}
                    {posology.notes && <p className="medication-detail-note">{posology.notes}</p>}
                  </>
                ))}
              </section>
            ))}
          </div>
          <p className="medication-detail-reference"><Package size={14} aria-hidden="true" />Última reposição: {item.lastRestockedAt ? <time dateTime={item.lastRestockedAt}>{formatDateOnly(item.lastRestockedAt)}</time> : "Sem reposição"}</p>
        </div>
      )}
    </Modal>
  );
}
