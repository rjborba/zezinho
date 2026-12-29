"use client";

import { formActions } from "@/lib/ui-styles";
import { Button } from "@/components/ui/button";
import { Feedback } from "@/components/ui/feedback";
import { Input } from "@/components/ui/input";
import { Field, Label, FieldDescription } from "@/components/ui/field";
import { useActionState, useEffect, useId, useRef, useState, type RefObject } from "react";
import { Check, LoaderCircle } from "lucide-react";

import { createItemAction, updateItemAction } from "@/app/actions";
import { MedicationFields } from "@/components/medication-fields";
import { MedicationNamesField } from "@/components/medication-names-field";
import { initialActionState, type ActionState } from "@/lib/action-state";
import { normalizeMedicationNames } from "@/lib/medication-names";
import { medicationEditFormData, type MedicationEditSection } from "@/lib/medication-edit-form";
import type { InventoryItem, RecordKind, StockUnit } from "@/lib/types";
import { refreshCurrentTime } from "@/lib/use-current-time";

export function ItemForm({
  item,
  kind = item?.kind ?? "item",
  disabled = false,
  onCancel,
  onSuccess,
  onPendingChange,
  section,
  formId,
  hideActions = false,
  nameRef,
}: {
  item?: Pick<InventoryItem, "id" | "name" | "unit" | "kind" | "medication" | "requiresSpecialControl">;
  kind?: RecordKind;
  disabled?: boolean;
  onCancel?: () => void;
  onSuccess?: (message: string) => void;
  onPendingChange?: (pending: boolean) => void;
  section?: MedicationEditSection;
  formId?: string;
  hideActions?: boolean;
  nameRef?: RefObject<HTMLInputElement | null>;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (section) formRef.current?.querySelector<HTMLElement>('input:not([type="hidden"]), select, textarea')?.focus();
  }, [section]);
  const showSection = (field: MedicationEditSection) => !section || section === field;
  const [name, setName] = useState(item?.name ?? "");
  const [otherNames, setOtherNames] = useState(item?.medication?.otherNames ?? []);
  const [otherNameDraft, setOtherNameDraft] = useState("");
  const [requiresSpecialControl, setRequiresSpecialControl] = useState(item?.requiresSpecialControl ?? false);
  // Radio defaults follow the draft so form resets preserve it after errors.
  const [unit, setUnit] = useState<StockUnit>(item?.unit ?? "unidade");
  const saveItem = item ? updateItemAction : createItemAction;
  const [actionState, formAction, pending] = useActionState(async (previousState: ActionState, formData: FormData) => {
    onPendingChange?.(true);
    try {
      if (item && section) formData = medicationEditFormData(item, section, formData);
      const result = await saveItem(previousState, formData);
      if (result.status === "success") {
        setName(String(formData.get("name") ?? "").trim());
        setOtherNames(
          normalizeMedicationNames(formData.getAll("otherNames").map(String), String(formData.get("name") ?? "")),
        );
        setOtherNameDraft("");
        if (section) refreshCurrentTime();
        onSuccess?.(result.message);
      }
      return result;
    } finally {
      onPendingChange?.(false);
    }
  }, initialActionState);
  // A restored editor must remain usable when a save finished after navigation
  // and its action feedback is no longer present.
  const state = actionState ?? initialActionState;
  const nameId = useId();

  const nameField = (
    <Field>
      <Label htmlFor={nameId}>{kind === "medicamento" ? "Nome de identificação" : "Nome do item"}</Label>
      <Input
        id={nameId}
        name="name"
        type="text"
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder={kind === "medicamento" ? "Nome ou associação" : "Ex.: Sabonete"}
        autoComplete="off"
        ref={nameRef}
        minLength={2}
        maxLength={80}
        required
        disabled={disabled || pending}
      />
    </Field>
  );

  return (
    <form
      id={formId}
      ref={formRef}
      action={formAction}
      // A resolved validation error also triggers React's automatic form reset.
      // Keep the draft; successful creation closes its modal explicitly.
      onReset={(event) => event.preventDefault()}
      className={item && kind === "item" ? "grid gap-4 border-t border-border bg-[#f8faf7] p-4" : "grid min-w-0 gap-4"}
      aria-label={item ? `Editar ${item.name}` : kind === "medicamento" ? "Novo medicamento" : "Novo item"}
    >
      {item && <input type="hidden" name="itemId" value={item.id} />}
      <input type="hidden" name="kind" value={kind} />

      {kind === "medicamento" ? (
        <MedicationFields
          medication={item?.medication}
          existingUnit={item?.unit}
          disabled={disabled || pending}
          section={section}
          identification={showSection("name") && nameField}
        >
          {showSection("names") && (
            <MedicationNamesField
              names={otherNames}
              draft={otherNameDraft}
              mainName={name}
              disabled={disabled || pending}
              onChange={setOtherNames}
              onDraftChange={setOtherNameDraft}
            />
          )}

          {showSection("specialControl") && (
            <Field>
              <input type="hidden" name="requiresSpecialControl" value="false" disabled={disabled || pending} />
              <Label className="flex min-h-11 items-center gap-3">
                <input
                  className="size-5 accent-primary"
                  type="checkbox"
                  name="requiresSpecialControl"
                  value="true"
                  checked={requiresSpecialControl}
                  onChange={(event) => setRequiresSpecialControl(event.target.checked)}
                  disabled={disabled || pending}
                  aria-describedby={`${nameId}-special-control-hint`}
                />
                <span>Controle especial</span>
              </Label>
              <FieldDescription id={`${nameId}-special-control-hint`}>
                Marque quando o medicamento for sujeito a controle especial. A exigência de receita, por si só, não
                indica controle especial.
              </FieldDescription>
            </Field>
          )}
        </MedicationFields>
      ) : (
        <>
          {nameField}
          <fieldset className="grid min-w-0 gap-2">
            <legend className="mb-1 text-sm font-semibold">Como ele é medido?</legend>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ["unidade", "Unidade", "10 un."],
                  ["ml", "Mililitros", "500 ml"],
                  ["kg", "Quilos", "2,5 kg"],
                ] as const
              ).map(([value, label, example]) => (
                <Label key={value}>
                  <input
                    className="peer sr-only"
                    type="radio"
                    name="unit"
                    value={value}
                    defaultChecked={unit === value}
                    onChange={() => setUnit(value)}
                    disabled={disabled || pending}
                  />
                  <span className="grid h-full cursor-pointer gap-1 rounded-xl border border-border p-2 text-center text-sm peer-checked:border-primary peer-checked:bg-secondary peer-checked:text-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring">
                    <strong>{label}</strong>
                    <small>Ex.: {example}</small>
                  </span>
                </Label>
              ))}
            </div>
            {item && <FieldDescription>Alterar a unidade mantém os valores das entradas existentes.</FieldDescription>}
          </fieldset>
        </>
      )}

      {state.message && (
        <Feedback status={state.status} role="status">
          {state.status === "success" && <Check aria-hidden="true" size={18} />}
          {state.message}
        </Feedback>
      )}

      {!hideActions && (
        <div className={formActions}>
          <Button className="h-12 rounded-xl font-semibold" type="submit" disabled={disabled || pending}>
            {pending && <LoaderCircle className="animate-spin" aria-hidden="true" size={20} />}
            {pending
              ? "Salvando..."
              : item
                ? "Salvar alteração"
                : kind === "medicamento"
                  ? "Cadastrar medicamento"
                  : "Cadastrar item"}
          </Button>
          {onCancel && (
            <Button variant="secondary" className="h-12 rounded-xl" type="button" disabled={pending} onClick={onCancel}>
              {state.status === "success" ? "Fechar" : "Cancelar"}
            </Button>
          )}
        </div>
      )}
    </form>
  );
}
