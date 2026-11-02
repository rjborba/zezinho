"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { Check, LoaderCircle } from "lucide-react";

import { createItemAction, updateItemAction } from "@/app/actions";
import { MedicationFields } from "@/components/medication-fields";
import { MedicationNamesField } from "@/components/medication-names-field";
import { initialActionState, type ActionState } from "@/lib/action-state";
import { normalizeMedicationNames } from "@/lib/medication-names";
import { medicationEditFormData, type MedicationEditSection } from "@/lib/medication-edit-form";
import { MEDICATION_STOCK_UNITS, type InventoryItem, type RecordKind, type StockUnit } from "@/lib/types";
import { unitLabel } from "@/lib/units";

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
}) {
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (section) formRef.current?.querySelector<HTMLElement>('input:not([type="hidden"]), select, textarea')?.focus();
  }, [section]);
  const showSection = (field: MedicationEditSection) => !section || section === field;
  const needsStockQuantity = section && item && item.medication?.stockPerDose === undefined;
  const [name, setName] = useState(item?.name ?? "");
  const [otherNames, setOtherNames] = useState(item?.medication?.otherNames ?? []);
  const [otherNameDraft, setOtherNameDraft] = useState("");
  const [requiresSpecialControl, setRequiresSpecialControl] = useState(item?.requiresSpecialControl ?? false);
  // Radio defaults follow the draft so form resets preserve it after errors.
  const [unit, setUnit] = useState<StockUnit>(item?.unit ?? "unidade");
  const [stockPerDose, setStockPerDose] = useState(item?.medication?.stockPerDose !== undefined ? String(item.medication.stockPerDose) : "");
  const saveItem = item ? updateItemAction : createItemAction;
  const [actionState, formAction, pending] = useActionState(
    async (previousState: ActionState, formData: FormData) => {
      onPendingChange?.(true);
      try {
        if (item && section) formData = medicationEditFormData(item, section, formData);
        const result = await saveItem(previousState, formData);
        if (result.status === "success") {
          setName(String(formData.get("name") ?? "").trim());
          setOtherNames(normalizeMedicationNames(formData.getAll("otherNames").map(String), String(formData.get("name") ?? "")));
          setOtherNameDraft("");
          onSuccess?.(result.message);
        }
        return result;
      } finally {
        onPendingChange?.(false);
      }
    },
    initialActionState,
  );
  // A restored editor must remain usable when a save finished after navigation
  // and its action feedback is no longer present.
  const state = actionState ?? initialActionState;
  const nameId = useId();

  return (
    <form
      id={formId}
      ref={formRef}
      action={formAction}
      // A resolved validation error also triggers React's automatic form reset.
      // Keep the draft; successful creation closes its modal explicitly.
      onReset={(event) => event.preventDefault()}
      className={item ? "item-edit-form stack-form" : "stack-form"}
      aria-label={item ? `Editar ${item.name}` : kind === "medicamento" ? "Novo medicamento" : "Novo item"}
    >
      {item && <input type="hidden" name="itemId" value={item.id} />}
      <input type="hidden" name="kind" value={kind} />

      {showSection("name") && <div className="field-group">
        <label htmlFor={nameId}>{kind === "medicamento" ? "Princípio ativo ou associação" : "Nome do item"}</label>
        <input
          id={nameId}
          name="name"
          type="text"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={kind === "medicamento" ? "Ex.: Ondansetrona" : "Ex.: Sabonete"}
          autoComplete="off"
          autoFocus={!item}
          minLength={2}
          maxLength={80}
          required
          disabled={disabled || pending}
        />
      </div>}

      {kind === "medicamento" && showSection("names") && (
        <MedicationNamesField names={otherNames} draft={otherNameDraft} mainName={name} disabled={disabled || pending} onChange={setOtherNames} onDraftChange={setOtherNameDraft} />
      )}

      {kind === "medicamento" && showSection("specialControl") && (
        <div className="field-group">
          <input type="hidden" name="requiresSpecialControl" value="false" disabled={disabled || pending} />
          <label className="special-control-option">
            <input
              type="checkbox"
              name="requiresSpecialControl"
              value="true"
              checked={requiresSpecialControl}
              onChange={(event) => setRequiresSpecialControl(event.target.checked)}
              disabled={disabled || pending}
              aria-describedby={`${nameId}-special-control-hint`}
            />
            <span>Controle especial</span>
          </label>
          <p className="field-hint" id={`${nameId}-special-control-hint`}>Marque quando o medicamento for sujeito a controle especial. A exigência de receita, por si só, não indica controle especial.</p>
        </div>
      )}

      {kind === "medicamento" && (!section || ["posology", "route", "period", "dosage"].includes(section)) && <MedicationFields medication={item?.medication} disabled={disabled || pending} section={section} />}

      {kind === "medicamento" ? (showSection("stock") || needsStockQuantity) && (
        <div className="field-group">
          <label htmlFor={`${nameId}-stock-unit`}>Como contar o estoque?</label>
          <select id={`${nameId}-stock-unit`} name="unit" value={unit} onChange={(event) => setUnit(event.target.value as StockUnit)} disabled={disabled || pending}>
            {MEDICATION_STOCK_UNITS.map((option) => <option key={option} value={option}>{unitLabel(option, "long")}</option>)}
          </select>
          <p className="field-hint">A unidade de estoque é independente da dosagem. Ex.: dosagem de 500 mg e estoque em unidades.</p>
          {item && <p className="field-hint">Alterar a unidade mantém os valores das entradas existentes.</p>}
          <label htmlFor={`${nameId}-stock-per-dose`}>Quantidade de estoque por dose ({unitLabel(unit)})</label>
          <input
            id={`${nameId}-stock-per-dose`}
            name="stockPerDose"
            type="number"
            inputMode="decimal"
            min="0.001"
            max="999999999"
            step="0.001"
            required
            value={stockPerDose}
            onChange={(event) => setStockPerDose(event.target.value)}
            disabled={disabled || pending}
            aria-describedby={`${nameId}-stock-per-dose-hint`}
            placeholder={unit === "unidade" ? "Ex.: 1 comprimido" : `Quantidade em ${unitLabel(unit)}`}
          />
          <p className="field-hint" id={`${nameId}-stock-per-dose-hint`}>
            {unit === "unidade"
              ? "Informe quantas unidades são usadas por dose, conforme as orientações recebidas."
              : "Informe a quantidade do estoque usada por dose, conforme as orientações recebidas."}
            {" Essa quantidade é necessária para calcular o estoque restante e a próxima compra."}
          </p>
        </div>
      ) : (
      <fieldset className="field-group">
        <legend>Como ele é medido?</legend>
        <div className="unit-options">
          <label>
            <input
              type="radio"
              name="unit"
              value="unidade"
              defaultChecked={unit === "unidade"}
              onChange={() => setUnit("unidade")}
              disabled={disabled || pending}
            />
            <span>
              <strong>Unidade</strong>
              <small>Ex.: 10 un.</small>
            </span>
          </label>
          <label>
            <input
              type="radio"
              name="unit"
              value="ml"
              defaultChecked={unit === "ml"}
              onChange={() => setUnit("ml")}
              disabled={disabled || pending}
            />
            <span>
              <strong>Mililitros</strong>
              <small>Ex.: 500 ml</small>
            </span>
          </label>
          <label>
            <input
              type="radio"
              name="unit"
              value="kg"
              defaultChecked={unit === "kg"}
              onChange={() => setUnit("kg")}
              disabled={disabled || pending}
            />
            <span>
              <strong>Quilos</strong>
              <small>Ex.: 2,5 kg</small>
            </span>
          </label>
        </div>
        {item && (
          <p className="field-hint">
            Alterar a unidade mantém os valores das entradas existentes.
          </p>
        )}
      </fieldset>
      )}

      {state.message && (
        <p className={`form-message ${state.status}`} role="status">
          {state.status === "success" && <Check aria-hidden="true" size={18} />}
          {state.message}
        </p>
      )}

      {!hideActions && <div className="item-form-actions">
        <button className="button button-primary" type="submit" disabled={disabled || pending}>
          {pending && <LoaderCircle className="spin" aria-hidden="true" size={20} />}
          {pending ? "Salvando..." : item ? "Salvar alteração" : kind === "medicamento" ? "Cadastrar medicamento" : "Cadastrar item"}
        </button>
        {onCancel && (
          <button
            className="button button-secondary"
            type="button"
            disabled={pending}
            onClick={onCancel}
          >
            {state.status === "success" ? "Fechar" : "Cancelar"}
          </button>
        )}
      </div>}
    </form>
  );
}
