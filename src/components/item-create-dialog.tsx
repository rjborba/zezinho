"use client";

import { Button } from "@/components/ui/button";
import { Feedback } from "@/components/ui/feedback";
import { useState } from "react";
import { Check, Plus } from "lucide-react";
import { ItemForm } from "@/components/item-form";
import { Modal } from "@/components/modal";
import type { RecordKind } from "@/lib/types";

export function ItemCreateDialog({ kind, disabled }: { kind: RecordKind; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  return (
    <div className="contents">
      <Button
        id={kind === "medicamento" ? "novo-medicamento" : "novo-item"}
        variant={kind === "medicamento" ? "secondary" : "default"}
        type="button"
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={() => {
          setMessage("");
          setOpen(true);
        }}
      >
        <Plus aria-hidden="true" size={20} />
        {kind === "medicamento" ? "Novo medicamento" : "Adicionar"}
      </Button>
      {message && (
        <Feedback status="success" className="basis-full" role="status">
          <Check aria-hidden="true" size={18} />
          {message}
        </Feedback>
      )}
      {open && (
        <Modal
          variant={kind === "medicamento" ? "create" : "default"}
          title={kind === "medicamento" ? "Novo medicamento" : "Novo item"}
          busy={busy}
          onClose={() => setOpen(false)}
        >
          <ItemForm
            kind={kind}
            disabled={disabled}
            onCancel={() => setOpen(false)}
            onPendingChange={setBusy}
            onSuccess={(result) => {
              setMessage(result);
              setOpen(false);
            }}
          />
        </Modal>
      )}
    </div>
  );
}
