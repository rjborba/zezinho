"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";

import { updateStockBalanceAction } from "@/app/actions";
import { Feedback } from "@/components/ui/feedback";
import { Field, FieldDescription, Label } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { initialActionState, type ActionState } from "@/lib/action-state";
import { allowsFractionalStockBalance } from "@/lib/stock-entry-validation";
import type { InventoryItem } from "@/lib/types";
import { unitLabel } from "@/lib/units";
import { refreshCurrentTime } from "@/lib/use-current-time";

export function StockBalanceForm({
  item,
  formId,
  disabled,
  onPendingChange,
  onSuccess,
}: {
  item: Pick<InventoryItem, "id" | "kind" | "unit" | "medication">;
  formId: string;
  disabled?: boolean;
  onPendingChange: (pending: boolean) => void;
  onSuccess: (message: string) => void;
}) {
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [balance, setBalance] = useState("");
  const fractional = allowsFractionalStockBalance(item);

  useEffect(() => {
    const frame = requestAnimationFrame(() => input.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, []);

  const [state, action, pending] = useActionState(async (previous: ActionState, formData: FormData) => {
    onPendingChange(true);
    try {
      const result = await updateStockBalanceAction(previous, formData);
      if (result.status === "success") {
        refreshCurrentTime();
        onSuccess(result.message);
      }
      return result;
    } finally {
      onPendingChange(false);
    }
  }, initialActionState);

  return (
    <form id={formId} action={action} className="grid gap-4" aria-label="Editar saldo">
      <input type="hidden" name="itemId" value={item.id} />
      <input type="hidden" name="unit" value={item.unit} />
      <Field>
        <Label htmlFor={inputId}>Saldo contado agora ({unitLabel(item.unit, "long")})</Label>
        <Input
          ref={input}
          id={inputId}
          name="balance"
          type="text"
          inputMode={fractional ? "decimal" : "numeric"}
          required
          disabled={disabled || pending}
          value={balance}
          onChange={(event) => setBalance(event.target.value)}
          aria-describedby={`${inputId}-hint`}
        />
        <FieldDescription id={`${inputId}-hint`}>
          Informe o total que tem em estoque agora. {fractional ? "Use até três casas decimais." : "Use números inteiros."}
          {item.kind === "medicamento" && " A contagem atualiza a referência do estoque. Não confirma que as doses foram administradas."}
        </FieldDescription>
      </Field>
      {state.message && state.status === "error" && <Feedback status="error" role="alert">{state.message}</Feedback>}
    </form>
  );
}
