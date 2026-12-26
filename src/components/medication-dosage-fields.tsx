"use client";

import { useId, useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Field, Label, FieldDescription } from "@/components/ui/field";
import { dosageComponents, MAX_DOSAGE_COMPONENTS, TABLET_DOSAGE_UNITS } from "@/lib/medications";
import type { DosageComponent, MedicationDetails } from "@/lib/types";

function draft(id: number, component?: DosageComponent) {
  return {
    id,
    ingredient: component?.ingredient ?? "",
    amount: String(component?.amount ?? ""),
    unit: component?.unit ?? "",
    originalUnit: component?.unit,
  };
}

export function MedicationDosageFields({
  medication,
  tablet,
}: {
  medication?: MedicationDetails | null;
  tablet: boolean;
}) {
  const id = useId();
  const original = medication ? dosageComponents(medication) : [];
  const [components, setComponents] = useState(() =>
    original.length ? original.map((component, index) => draft(index, component)) : [draft(0)],
  );
  const nextId = useRef(components.length);
  const [multiple, setMultiple] = useState(original.length > 1);
  const [simple, setSimple] = useState(original.length === 1);
  const [removed, setRemoved] = useState(false);
  const visible = multiple ? components : simple ? components.slice(0, 1) : [];
  const hidden = components.slice(visible.length);
  const needsConfirm = removed || hidden.some((entry) => entry.amount || entry.ingredient || entry.unit);
  if (!tablet && !original.length) return null;

  function addComponent() {
    const component = draft(nextId.current++);
    setComponents((current) => [...current, component]);
  }

  return (
    <fieldset className="grid min-w-0 gap-2">
      <legend className="sr-only">Concentração do produto</legend>
      {tablet && (
        <Label className="flex min-h-11 items-center gap-2">
          <input
            type="checkbox"
            name="association"
            value="true"
            checked={multiple}
            className="size-5 shrink-0 accent-primary"
            onChange={(event) => {
              setMultiple(event.target.checked);
              if (event.target.checked && components.length === 1) addComponent();
            }}
          />
          Tem mais de um princípio ativo?
        </Label>
      )}
      {tablet && !multiple && (
        <Label className="flex min-h-11 items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            checked={simple}
            className="size-5 shrink-0 accent-primary"
            onChange={(event) => setSimple(event.target.checked)}
          />
          Informar concentração (opcional)
        </Label>
      )}
      {visible.length > 0 && (
        <FieldDescription>Concentração do rótulo. Informe a quantidade por tomada em Posologia.</FieldDescription>
      )}
      {visible.map((component, index) => {
        const prefix = id + "-" + component.id;
        const units = tablet ? TABLET_DOSAGE_UNITS : [];
        const legacy = component.originalUnit && !units.includes(component.originalUnit);
        function update(field: "ingredient" | "amount" | "unit", value: string) {
          setComponents((current) =>
            current.map((entry) => (entry.id === component.id ? { ...entry, [field]: value } : entry)),
          );
        }
        return (
          <fieldset
            key={component.id}
            className={multiple ? "grid min-w-0 gap-3 rounded-xl border border-border p-3" : "grid min-w-0 gap-2"}
          >
            {multiple && <legend className="text-sm font-semibold">Componente {index + 1}</legend>}
            {multiple || original[component.id]?.ingredient || component.ingredient ? (
              <Field>
                <Label htmlFor={prefix + "-ingredient"}>Princípio ativo</Label>
                <Input
                  id={prefix + "-ingredient"}
                  name="dosageIngredient"
                  required={multiple}
                  maxLength={80}
                  value={component.ingredient}
                  onChange={(event) => update("ingredient", event.target.value)}
                />
              </Field>
            ) : (
              <input type="hidden" name="dosageIngredient" value={component.ingredient} />
            )}
            <div className="grid grid-cols-2 gap-3">
              <Field>
                <Label htmlFor={prefix + "-amount"}>Concentração</Label>
                <Input
                  id={prefix + "-amount"}
                  name="dosageAmount"
                  type="number"
                  inputMode="decimal"
                  min="0.001"
                  max="999999999"
                  step="0.001"
                  required
                  value={component.amount}
                  onChange={(event) => update("amount", event.target.value)}
                />
              </Field>
              <Field>
                <Label htmlFor={prefix + "-unit"}>Unidade</Label>
                <NativeSelect
                  id={prefix + "-unit"}
                  name="dosageUnit"
                  required
                  value={component.unit}
                  onChange={(event) => update("unit", event.target.value)}
                >
                  <option value="" disabled>
                    Selecione
                  </option>
                  {units.map((unit) => (
                    <option key={unit}>{unit}</option>
                  ))}
                  {legacy && <option value={component.originalUnit}>{component.originalUnit} (registrada)</option>}
                </NativeSelect>
                <input type="hidden" name="customDosageUnit" value="" />
              </Field>
            </div>
            {tablet && multiple && components.length > 2 && (
              <Button
                variant="secondary"
                type="button"
                aria-label={`Remover componente ${index + 1}`}
                onClick={() => {
                  setRemoved(true);
                  setComponents((current) => current.filter((entry) => entry.id !== component.id));
                }}
              >
                <Trash2 aria-hidden="true" size={16} /> Remover componente
              </Button>
            )}
          </fieldset>
        );
      })}
      {tablet && multiple && (
        <Button
          variant="secondary"
          type="button"
          disabled={components.length >= MAX_DOSAGE_COMPONENTS}
          onClick={addComponent}
        >
          <Plus aria-hidden="true" size={18} /> Adicionar princípio ativo
        </Button>
      )}
      {needsConfirm && (
        <Label
          key={visible.map((entry) => entry.id).join()}
          className="flex min-h-11 items-center gap-2 text-sm text-destructive"
        >
          <input
            type="checkbox"
            name="confirmRemoval"
            value="true"
            required
            className="size-5 shrink-0 accent-primary"
          />
          {visible.length
            ? "Confirmo a remoção dos componentes excluídos."
            : "Confirmo a remoção de toda a concentração."}
        </Label>
      )}
    </fieldset>
  );
}
