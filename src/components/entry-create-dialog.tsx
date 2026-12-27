"use client";

import { Button } from "@/components/ui/button";
import { Feedback } from "@/components/ui/feedback";
import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, ArrowRight, Check, Plus, SlidersHorizontal } from "lucide-react";
import { EntryForm } from "@/components/entry-form";
import { Modal } from "@/components/modal";
import { RecordTypeChoice } from "@/components/record-type-choice";
import type { InventoryItem, RecordKind, StockEntryType } from "@/lib/types";

export function EntryCreateDialog({
  items,
  disabled,
  showGeneralItems,
}: {
  items: InventoryItem[];
  disabled: boolean;
  showGeneralItems: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [entryType, setEntryType] = useState<StockEntryType>("purchase");
  const [chosenKind, setKind] = useState<RecordKind | null>(null);
  const kind = showGeneralItems ? chosenKind : "medicamento";
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const availableItems = items.filter((item) => item.kind === kind && !item.archivedAt);

  return (
    <div className="contents">
      <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto max-sm:[&>button]:px-1">
        <Button
          variant="default"
          type="button"
          disabled={disabled}
          onClick={() => {
            setEntryType("purchase");
            setKind(null);
            setMessage("");
            setOpen(true);
          }}
        >
          <Plus aria-hidden="true" size={20} /> Nova entrada
        </Button>
        <Button
          variant="secondary"
          type="button"
          disabled={disabled}
          onClick={() => {
            setEntryType("adjustment");
            setKind(null);
            setMessage("");
            setOpen(true);
          }}
        >
          <SlidersHorizontal aria-hidden="true" size={18} /> Ajustar estoque
        </Button>
      </div>
      {message && (
        <Feedback status="success" className="basis-full" role="status">
          <Check aria-hidden="true" size={18} />
          {message}
        </Feedback>
      )}
      {open && (
        <Modal
          title={
            entryType === "adjustment"
              ? "Ajustar estoque"
              : kind === "medicamento"
                ? "Entrada de medicamento"
                : kind === "item"
                  ? "Entrada de item"
                  : "Nova entrada"
          }
          busy={busy}
          onClose={() => setOpen(false)}
        >
          {kind ? (
            <>
              {showGeneralItems && (
                <Button
                  variant="ghost"
                  className="min-h-11 px-1 text-muted-foreground"
                  type="button"
                  disabled={busy}
                  onClick={() => setKind(null)}
                >
                  <ArrowLeft aria-hidden="true" size={18} /> Alterar tipo
                </Button>
              )}
              {availableItems.length ? (
                <EntryForm
                  key={`${kind}-${entryType}`}
                  kind={kind}
                  entryType={entryType}
                  items={availableItems}
                  disabled={disabled}
                  onCancel={() => setOpen(false)}
                  onPendingChange={setBusy}
                  onSuccess={(result) => {
                    setMessage(result);
                    setOpen(false);
                  }}
                />
              ) : (
                <div className="grid gap-4 rounded-2xl bg-secondary p-4 text-sm [&>a]:flex [&>a]:items-center [&>a]:gap-2 [&>a]:font-bold [&>a]:text-primary">
                  <p>
                    {kind === "medicamento"
                      ? "Cadastre ou desarquive um medicamento antes de registrar uma entrada."
                      : "Cadastre ou desarquive um item antes de registrar uma entrada."}
                  </p>
                  <Link
                    href={kind === "medicamento" ? "/medicamentos#novo-medicamento" : "/itens#novo-item"}
                    onClick={() => setOpen(false)}
                  >
                    Ir para o cadastro <ArrowRight aria-hidden="true" size={18} />
                  </Link>
                </div>
              )}
            </>
          ) : (
            <RecordTypeChoice onSelect={setKind} />
          )}
        </Modal>
      )}
    </div>
  );
}
