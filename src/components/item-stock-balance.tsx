"use client";

import { useId, useState } from "react";
import { Pencil } from "lucide-react";

import type { EditableItem } from "@/components/item-row";
import { Modal } from "@/components/modal";
import { StockBalanceForm } from "@/components/stock-balance-form";
import { Button } from "@/components/ui/button";
import { formatQuantity, unitLabel } from "@/lib/units";

export function ItemStockBalance({ item, disabled }: { item: EditableItem; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const formId = useId();

  return (
    <div className="relative z-1 flex items-center gap-1">
      <div className="max-w-28 text-right text-xs text-muted-foreground wrap-anywhere">
        <span className="block">Saldo</span>
        <strong className="block text-sm text-primary tabular-nums">
          {item.hasEntries ? `${formatQuantity(item.total, item.unit)} ${unitLabel(item.unit, "short", item.total)}` : "—"}
        </strong>
      </div>
      <Button
        variant="ghost"
        size="icon"
        className="size-11 text-secondary-foreground"
        type="button"
        aria-label={`Editar saldo de ${item.name}`}
        aria-haspopup="dialog"
        disabled={disabled || item.archivedAt !== null}
        onClick={() => {
          setMessage("");
          setOpen(true);
        }}
      >
        <Pencil size={16} aria-hidden="true" />
      </Button>
      {message && <span role="status" className="sr-only">{message}</span>}
      {open && (
        <Modal title={`Saldo de ${item.name}`} busy={busy} onClose={() => setOpen(false)}>
          <StockBalanceForm
            item={item}
            formId={formId}
            disabled={disabled}
            onPendingChange={setBusy}
            onSuccess={(result) => {
              setMessage(result);
              setOpen(false);
            }}
          />
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" type="button" disabled={busy} onClick={() => setOpen(false)}>Cancelar</Button>
            <Button type="submit" form={formId} disabled={disabled || busy}>{busy ? "Salvando..." : "Salvar"}</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
