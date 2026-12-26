"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { Archive, ArchiveRestore, LoaderCircle, Pencil, Pill } from "lucide-react";

import { setItemArchivedAction } from "@/app/actions";
import { ItemForm } from "@/components/item-form";
import { MedicationDetailsDialog } from "@/components/medication-details-dialog";
import { MedicationCommercialNames } from "@/components/medication-commercial-names";
import { SpecialControlBadge } from "@/components/special-control-badge";
import { Badge } from "@/components/ui/badge";
import { calendarNow } from "@/lib/medication-calendar";
import { useCurrentTime } from "@/lib/use-current-time";
import { intakeLabel, medicationTitle, periodStatus } from "@/lib/medications";
import type { InventoryItem } from "@/lib/types";
import { formatDateOnly, unitLabel } from "@/lib/units";

export type EditableItem = Pick<
  InventoryItem,
  "id" | "name" | "unit" | "kind" | "medication" | "requiresSpecialControl" | "lastRestockedAt" | "archivedAt"
  | "total" | "hasEntries" | "stockReferenceAt" | "medicationHistory" | "scheduledStockAdjustment"
>;

function ArchiveButton({
  item,
  disabled,
  compact = false,
}: {
  item: EditableItem;
  disabled: boolean;
  compact?: boolean;
}) {
  const { pending } = useFormStatus();
  const archived = item.archivedAt !== null;
  const Icon = archived ? ArchiveRestore : Archive;
  const label = archived ? "Desarquivar" : "Arquivar";

  return (
    <button
      className={`archive-button${archived ? " restore-button" : ""}${compact ? " archive-button-icon" : ""}`}
      type="submit"
      disabled={disabled || pending}
      aria-label={`${label} ${item.name}`}
      title={`${label} ${item.name}`}
    >
      {pending ? (
        <LoaderCircle className="spin" aria-hidden="true" size={17} />
      ) : (
        <Icon aria-hidden="true" size={17} />
      )}
      <span className={compact ? "sr-only" : undefined}>{label}</span>
    </button>
  );
}

export function ItemRow({
  item,
  disabled = false,
}: {
  item: EditableItem;
  disabled?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const now = useCurrentTime();
  const isMedication = item.kind === "medicamento";
  const editId = `edit-item-${item.id}`;
  const editForm = editing && (
    <ItemForm
      item={item}
      disabled={disabled}
      onCancel={() => setEditing(false)}
    />
  );

  return (
    <article className={`item-card${isMedication ? " medication-card" : ""}`}>
      <div className="simple-row item-row">
        {isMedication ? (
          <div className="medication-list-icon" aria-hidden="true"><Pill size={22} strokeWidth={1.8} /></div>
        ) : (
          <div className="item-avatar" aria-hidden="true">
            {item.name.charAt(0).toLocaleUpperCase("pt-BR")}
          </div>
        )}
        <div className="item-row-info">
          <h3>{isMedication ? (
            <button className="medication-detail-trigger" type="button" aria-label={`Ver detalhes de ${item.name}`} aria-haspopup="dialog" onClick={() => setDetailsOpen(true)}>
              {medicationTitle(item.name, item.medication)}
            </button>
          ) : medicationTitle(item.name, item.medication)}</h3>
          {item.medication && <MedicationCommercialNames medication={item.medication} />}
          {item.medication && <div className="mt-2 flex flex-wrap items-center gap-1.5 text-sm">
            {now !== null && <Badge variant="secondary">{periodStatus(item.medication.period, calendarNow(now).date)}</Badge>}
            {item.medication.intake && <span className="font-medium">{intakeLabel(item.medication)}</span>}
            {item.medication.stockPerDose === undefined && <span className="font-semibold text-amber-900">Confirme a quantidade por tomada</span>}
          </div>}
          {item.kind === "medicamento" && item.requiresSpecialControl && (
            <div className="medication-badges">
              <SpecialControlBadge required={item.requiresSpecialControl} />
            </div>
          )}
          <p>
            {isMedication && "Estoque em "}{unitLabel(item.unit, "long")} · {" "}
            {item.lastRestockedAt ? (
              <>
                Última reposição: {" "}
                <time dateTime={item.lastRestockedAt}>
                  {formatDateOnly(item.lastRestockedAt)}
                </time>
              </>
            ) : (
              item.hasEntries ? "Saldo ajustado" : "Sem reposição"
            )}
          </p>
        </div>
        <div className="item-row-actions">
          {!isMedication && <button
            className="archive-button"
            type="button"
            disabled={disabled || editing}
            aria-label={`Editar ${item.name}`}
            aria-expanded={editing}
            aria-controls={editId}
            onClick={() => setEditing(true)}
          >
            <Pencil aria-hidden="true" size={17} />
            Editar
          </button>}
          <form action={setItemArchivedAction}>
            <input type="hidden" name="itemId" value={item.id} />
            <input
              type="hidden"
              name="shouldArchive"
              value={String(item.archivedAt === null)}
            />
            <ArchiveButton item={item} disabled={disabled || editing} compact={isMedication} />
          </form>
        </div>
      </div>
      {editing && <div id={editId}>{editForm}</div>}
      {detailsOpen && <MedicationDetailsDialog item={item} disabled={disabled} onClose={() => setDetailsOpen(false)} />}
    </article>
  );
}
