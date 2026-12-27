"use client";

import { listSurface, quantityGroup } from "@/lib/ui-styles";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Feedback, Placeholder } from "@/components/ui/feedback";
import { Input } from "@/components/ui/input";
import { Field, Label } from "@/components/ui/field";
import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { Check, LoaderCircle, Pencil, Trash2, X } from "lucide-react";

import { deleteEntryAction, updateEntryAction } from "@/app/actions";
import { EntryDateField } from "@/components/entry-date-field";
import { SearchableItemSelect } from "@/components/searchable-item-select";
import { initialActionState } from "@/lib/action-state";
import { formatEntryDateTime } from "@/lib/entry-dates";
import { isTablet } from "@/lib/medications";
import type { InventoryItem, StockEntry } from "@/lib/types";
import { formatDate, formatQuantity, isCountUnit, unitLabel } from "@/lib/units";

function DeleteButton() {
  const { pending } = useFormStatus();

  return (
    <Button variant="outline" className="min-h-11 px-2 text-xs text-destructive" type="submit" disabled={pending}>
      {pending ? (
        <LoaderCircle className="animate-spin" aria-hidden="true" size={16} />
      ) : (
        <Trash2 aria-hidden="true" size={16} />
      )}
      {pending ? "Excluindo" : "Excluir"}
    </Button>
  );
}

function EditableEntryRow({ entry, items }: { entry: StockEntry; items: InventoryItem[] }) {
  const [editing, setEditing] = useState(false);
  const [selectedItemId, setSelectedItemId] = useState(entry.itemId);
  const [actionState, formAction, pending] = useActionState(updateEntryAction, initialActionState);
  const state = actionState ?? initialActionState;
  const selectedItem = items.find((item) => item.id === selectedItemId);
  const availableItems = items.filter((item) => item.kind === entry.kind);
  const countUnit = selectedItem ? isCountUnit(selectedItem.unit) : false;
  const adjustment = entry.entryType === "adjustment";
  const tabletAdjustment = adjustment && selectedItem?.kind === "medicamento" && selectedItem.unit === "unidade"
    && selectedItem.medication && isTablet(selectedItem.medication);

  return (
    <article className="min-w-0">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
        <div className="col-span-full sm:col-span-1 [&>p]:text-sm [&>p]:text-muted-foreground">
          <h3 className="font-bold wrap-anywhere">{entry.itemName}</h3>
          {adjustment && (
            <Badge className="my-1 mr-1 rounded-lg border-blue-200 bg-blue-50 text-blue-900">Ajuste de estoque</Badge>
          )}
          {entry.kind === "medicamento" && (
            <Badge className="my-1 mr-1 rounded-lg bg-secondary text-secondary-foreground">Medicamento</Badge>
          )}
          {entry.scheduled && (
            <Badge className="my-1 mr-1 rounded-lg border-amber-200 bg-amber-50 text-amber-900">
              {adjustment ? "Agendado" : "Agendada"}
            </Badge>
          )}
          <p>
            <time dateTime={entry.createdAt}>{formatDate(entry.createdAt)}</time>
            {!adjustment && entry.remainingQuantity !== null && (
              <>
                {" · Restavam "}
                {formatQuantity(entry.remainingQuantity, entry.unit)}{" "}
                {unitLabel(entry.unit, "short", entry.remainingQuantity)}
              </>
            )}
          </p>
        </div>
        <p className="text-sm font-bold text-primary tabular-nums wrap-anywhere">
          {adjustment ? "Saldo: " : "+"}
          {formatQuantity(adjustment ? (entry.remainingQuantity ?? 0) : entry.quantity, entry.unit)}{" "}
          {unitLabel(entry.unit, "short", adjustment ? (entry.remainingQuantity ?? 0) : entry.quantity)}
        </p>
        <div className="ml-auto flex items-center gap-1.5">
          <Button
            variant="outline"
            className="min-h-11 px-2 text-xs text-muted-foreground"
            type="button"
            onClick={() => setEditing((current) => !current)}
            aria-expanded={editing}
          >
            {editing ? <X aria-hidden="true" size={16} /> : <Pencil aria-hidden="true" size={16} />}
            {editing ? "Cancelar" : "Editar"}
          </Button>
          <form
            action={deleteEntryAction}
            onSubmit={(event) => {
              if (
                !window.confirm(
                  adjustment
                    ? "Excluir este ajuste? O saldo será recalculado pelo histórico restante. Essa ação não pode ser desfeita."
                    : "Excluir esta entrada? Essa ação não pode ser desfeita.",
                )
              ) {
                event.preventDefault();
              }
            }}
          >
            <input type="hidden" name="entryId" value={entry.id} />
            <DeleteButton />
          </form>
        </div>
      </div>

      {editing && (
        <form
          action={formAction}
          onReset={(event) => event.preventDefault()}
          className="grid gap-4 border-t border-border bg-[#f8faf7] p-4"
        >
          <input type="hidden" name="entryId" value={entry.id} />
          <input type="hidden" name="kind" value={entry.kind} />
          <input type="hidden" name="entryType" value={entry.entryType ?? "purchase"} />

          <Field>
            <Label htmlFor={`item-${entry.id}`}>{entry.kind === "medicamento" ? "Medicamento" : "Item"}</Label>
            <SearchableItemSelect
              id={`item-${entry.id}`}
              items={availableItems}
              label={entry.kind === "medicamento" ? "Medicamento" : "Item"}
              selectedId={selectedItemId}
              onSelect={setSelectedItemId}
              disabled={pending}
            />
          </Field>

          <EntryDateField
            id={`date-${entry.id}`}
            defaultValue={formatEntryDateTime(entry.createdAt)}
            disabled={pending}
            adjustment={adjustment}
          />

          <div className="grid grid-cols-2 gap-3">
            {adjustment ? (
              <input type="hidden" name="quantity" value="0" />
            ) : (
              <Field>
                <Label htmlFor={`quantity-${entry.id}`}>Comprado</Label>
                <div className={quantityGroup}>
                  <Input
                    id={`quantity-${entry.id}`}
                    name="quantity"
                    type="number"
                    inputMode="decimal"
                    defaultValue={entry.quantity}
                    min={countUnit ? "1" : "0.001"}
                    step={countUnit ? "1" : "0.001"}
                    disabled={pending}
                    required
                  />
                  <span>{selectedItem ? unitLabel(selectedItem.unit) : ""}</span>
                </div>
              </Field>
            )}

            <Field>
              <Label htmlFor={`remaining-${entry.id}`}>{adjustment ? "Saldo total em estoque" : "Ainda tinha"}</Label>
              <div className={quantityGroup}>
                <Input
                  id={`remaining-${entry.id}`}
                  name="remainingQuantity"
                  type="number"
                  inputMode="decimal"
                  defaultValue={entry.remainingQuantity ?? 0}
                  min="0"
                  step={countUnit && !tabletAdjustment ? "1" : "0.001"}
                  disabled={pending}
                  required
                />
                <span>{selectedItem ? unitLabel(selectedItem.unit) : ""}</span>
              </div>
            </Field>
          </div>

          {state.message && (
            <Feedback status={state.status} role="status">
              {state.status === "success" && <Check aria-hidden="true" size={18} />}
              {state.message}
            </Feedback>
          )}

          <Button variant="default" type="submit" disabled={pending}>
            {pending && <LoaderCircle className="animate-spin" aria-hidden="true" size={18} />}
            {pending ? "Salvando..." : "Salvar alteração"}
          </Button>
        </form>
      )}
    </article>
  );
}

export function EntryHistory({ entries, items }: { entries: StockEntry[]; items: InventoryItem[] }) {
  if (entries.length === 0) {
    return <Placeholder>Nenhuma entrada registrada ainda.</Placeholder>;
  }

  return (
    <div className={listSurface}>
      {entries.map((entry) => (
        <EditableEntryRow entry={entry} items={items} key={entry.id} />
      ))}
    </div>
  );
}
