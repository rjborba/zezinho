"use client";

import { detailTrigger, itemAvatar } from "@/lib/ui-styles";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useState } from "react";
import { useFormStatus } from "react-dom";
import { Archive, ArchiveRestore, LoaderCircle, Pencil, Pill } from "lucide-react";

import { setItemArchivedAction } from "@/app/actions";
import { ItemForm } from "@/components/item-form";
import { ItemStockBalance } from "@/components/item-stock-balance";
import { MedicationDetailsDialog } from "@/components/medication-details-dialog";
import { MedicationCommercialNames } from "@/components/medication-commercial-names";
import { SpecialControlBadge } from "@/components/special-control-badge";
import { calendarNow } from "@/lib/medication-calendar";
import { useCurrentTime } from "@/lib/use-current-time";
import { medicationStockPerDose } from "@/lib/medication-stock";
import { isTablet, intakeLabel, medicationTitle, periodStatus } from "@/lib/medications";
import type { InventoryItem } from "@/lib/types";
import { formatDateOnly, unitLabel } from "@/lib/units";

export type EditableItem = Pick<
  InventoryItem,
  | "id"
  | "name"
  | "unit"
  | "kind"
  | "medication"
  | "requiresSpecialControl"
  | "lastRestockedAt"
  | "archivedAt"
  | "total"
  | "hasEntries"
  | "stockReferenceAt"
  | "medicationHistory"
  | "projectionCheckpoints"
  | "scheduledStockAdjustment"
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
    <Button
      variant="outline"
      size={compact ? "icon" : "default"}
      className={archived ? "text-primary" : "text-muted-foreground"}
      type="submit"
      disabled={disabled || pending}
      aria-label={`${label} ${item.name}`}
      title={`${label} ${item.name}`}
    >
      {pending ? (
        <LoaderCircle className="animate-spin" aria-hidden="true" size={17} />
      ) : (
        <Icon aria-hidden="true" size={17} />
      )}
      <span className={compact ? "sr-only" : undefined}>{label}</span>
    </Button>
  );
}

export function ItemRow({ item, disabled = false }: { item: EditableItem; disabled?: boolean }) {
  const [editing, setEditing] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const now = useCurrentTime();
  const isMedication = item.kind === "medicamento";
  const editId = `edit-item-${item.id}`;
  const editForm = editing && <ItemForm item={item} disabled={disabled} onCancel={() => setEditing(false)} />;

  return (
    <article className="relative has-[[aria-haspopup=dialog]:hover]:bg-secondary">
      <div
        className={
          isMedication
            ? "grid grid-cols-[42px_minmax(0,1fr)_auto] items-center gap-3 p-4"
            : "flex flex-wrap items-center gap-3 p-4"
        }
      >
        {isMedication ? (
          <div
            className="grid size-[42px] place-items-center rounded-xl border border-primary/10 bg-secondary text-secondary-foreground"
            aria-hidden="true"
          >
            <Pill size={22} strokeWidth={1.8} />
          </div>
        ) : (
          <div className={itemAvatar} aria-hidden="true">
            {item.name.charAt(0).toLocaleUpperCase("pt-BR")}
          </div>
        )}
        <div className="min-w-0 grow basis-44 wrap-anywhere [&>h3]:font-bold [&>p]:mt-1 [&>p]:text-xs [&>p]:text-muted-foreground">
          <h3>
            {isMedication ? (
              <button
                className={detailTrigger}
                type="button"
                aria-label={`Ver detalhes de ${item.name}`}
                aria-haspopup="dialog"
                onClick={() => setDetailsOpen(true)}
              >
                {medicationTitle(item.name, item.medication)}
              </button>
            ) : (
              medicationTitle(item.name, item.medication)
            )}
          </h3>
          {item.medication && <MedicationCommercialNames medication={item.medication} />}
          {item.medication && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-sm">
              {now !== null && (
                <Badge variant="secondary">{periodStatus(item.medication.period, calendarNow(now).date)}</Badge>
              )}
              {item.medication.intake && <span className="font-medium">{intakeLabel(item.medication)}</span>}
              {item.unit === "unidade" && isTablet(item.medication) && !medicationStockPerDose(item.medication, item.unit) && (
                <span className="font-semibold text-amber-900">Quantidade por tomada não informada</span>
              )}
            </div>
          )}
          {item.kind === "medicamento" && item.requiresSpecialControl && (
            <div className="mt-1 flex flex-wrap gap-1">
              <SpecialControlBadge required={item.requiresSpecialControl} />
            </div>
          )}
          <p>
            {isMedication && "Estoque em "}
            {unitLabel(item.unit, "long")} ·{" "}
            {item.lastRestockedAt ? (
              <>
                Última reposição: <time dateTime={item.lastRestockedAt}>{formatDateOnly(item.lastRestockedAt)}</time>
              </>
            ) : item.hasEntries ? (
              "Saldo ajustado"
            ) : (
              "Sem reposição"
            )}
          </p>
        </div>
        <div className="relative z-1 ml-auto flex shrink-0 items-center gap-1.5">
          {!isMedication && <ItemStockBalance item={item} disabled={disabled || editing} />}
          {!isMedication && (
            <Button
              variant="outline"
              className="min-h-11 px-2 text-xs text-muted-foreground"
              type="button"
              disabled={disabled || editing}
              aria-label={`Editar ${item.name}`}
              aria-expanded={editing}
              aria-controls={editId}
              onClick={() => setEditing(true)}
            >
              <Pencil aria-hidden="true" size={17} />
              Editar
            </Button>
          )}
          <form action={setItemArchivedAction}>
            <input type="hidden" name="itemId" value={item.id} />
            <input type="hidden" name="shouldArchive" value={String(item.archivedAt === null)} />
            <ArchiveButton item={item} disabled={disabled || editing} compact={isMedication} />
          </form>
        </div>
      </div>
      {editing && <div id={editId}>{editForm}</div>}
      {detailsOpen && <MedicationDetailsDialog item={item} disabled={disabled} onClose={() => setDetailsOpen(false)} />}
    </article>
  );
}
