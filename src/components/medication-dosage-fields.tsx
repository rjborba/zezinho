"use client";

import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Field, Label, FieldDescription } from "@/components/ui/field";
import { useId, useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { dosageComponents, DOSAGE_UNITS, MAX_DOSAGE_COMPONENTS } from "@/lib/medications";
import type { DosageComponent, MedicationDetails } from "@/lib/types";

function componentDraft(component: DosageComponent, id: number) {
  const knownUnit = (DOSAGE_UNITS as readonly string[]).includes(component.unit);
  return {
    id,
    ingredient: component.ingredient ?? "",
    amount: String(component.amount),
    unit: knownUnit ? component.unit : "outra",
    customUnit: knownUnit ? "" : component.unit,
    focusOnMount: false,
  };
}

export function MedicationDosageFields({ medication }: { medication?: MedicationDetails | null }) {
  const id = useId();
  const [components, setComponents] = useState(() =>
    medication
      ? dosageComponents(medication).map(componentDraft)
      : [{ id: 0, ingredient: "", amount: "", unit: "", customUnit: "", focusOnMount: false }],
  );
  const nextId = useRef(components.length);
  const addButton = useRef<HTMLButtonElement>(null);
  const multiple = components.length > 1;

  function updateComponent(componentId: number, field: "ingredient" | "amount" | "unit" | "customUnit", value: string) {
    setComponents((current) =>
      current.map((component) => (component.id === componentId ? { ...component, [field]: value } : component)),
    );
  }

  return (
    <fieldset className="grid min-w-0 gap-3">
      <legend className="mb-1 text-sm font-semibold">Concentração do produto</legend>
      <FieldDescription>Use o valor do rótulo para cada princípio ativo.</FieldDescription>
      {components.map((component, index) => {
        const componentId = `${id}-component-${component.id}`;
        return (
          <fieldset
            className={multiple ? "grid min-w-0 gap-3 rounded-xl border border-border p-3" : "grid min-w-0 gap-3"}
            key={component.id}
          >
            {multiple && <legend className="mb-1 text-sm font-semibold">Componente {index + 1}</legend>}
            <Field>
              <Label htmlFor={`${componentId}-ingredient`}>
                Princípio ativo{" "}
                {!multiple && <span className="text-xs font-normal text-muted-foreground">(se diferente do nome)</span>}
              </Label>
              <Input
                id={`${componentId}-ingredient`}
                name="dosageIngredient"
                value={component.ingredient}
                onChange={(event) => updateComponent(component.id, "ingredient", event.target.value)}
                maxLength={80}
                required={multiple}
                autoFocus={component.focusOnMount}
                placeholder="Nome do componente"
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field>
                <Label htmlFor={`${componentId}-amount`}>Concentração</Label>
                <Input
                  id={`${componentId}-amount`}
                  name="dosageAmount"
                  type="number"
                  inputMode="decimal"
                  min="0.001"
                  max="999999999"
                  step="0.001"
                  value={component.amount}
                  onChange={(event) => updateComponent(component.id, "amount", event.target.value)}
                  required
                />
              </Field>
              <Field>
                <Label htmlFor={`${componentId}-unit`}>Unidade</Label>
                <NativeSelect
                  id={`${componentId}-unit`}
                  name="dosageUnit"
                  required
                  value={component.unit}
                  onChange={(event) => updateComponent(component.id, "unit", event.target.value)}
                >
                  <option value="" disabled>
                    Selecione
                  </option>
                  {DOSAGE_UNITS.map((unit) => (
                    <option key={unit} value={unit}>
                      {unit}
                    </option>
                  ))}
                  <option value="outra">Outra</option>
                </NativeSelect>
              </Field>
            </div>
            {component.unit === "outra" ? (
              <Field>
                <Label htmlFor={`${componentId}-custom-unit`}>Outra unidade</Label>
                <Input
                  id={`${componentId}-custom-unit`}
                  name="customDosageUnit"
                  value={component.customUnit}
                  onChange={(event) => updateComponent(component.id, "customUnit", event.target.value)}
                  maxLength={32}
                  required
                />
              </Field>
            ) : (
              <input type="hidden" name="customDosageUnit" value="" />
            )}
            {multiple && (
              <Button
                variant="secondary"
                type="button"
                aria-label={`Remover componente ${index + 1}`}
                onClick={() => {
                  setComponents((current) => current.filter((entry) => entry.id !== component.id));
                  addButton.current?.focus();
                }}
              >
                <Trash2 aria-hidden="true" size={16} /> Remover componente
              </Button>
            )}
          </fieldset>
        );
      })}
      <Button
        ref={addButton}
        variant="secondary"
        type="button"
        disabled={components.length >= MAX_DOSAGE_COMPONENTS}
        onClick={() => {
          const componentId = nextId.current++;
          setComponents((current) => [
            ...current,
            { id: componentId, ingredient: "", amount: "", unit: "", customUnit: "", focusOnMount: true },
          ]);
        }}
      >
        <Plus aria-hidden="true" size={18} /> Adicionar princípio ativo
      </Button>
      {components.length >= MAX_DOSAGE_COMPONENTS && (
        <FieldDescription role="status">
          Limite de {MAX_DOSAGE_COMPONENTS} componentes por medicamento.
        </FieldDescription>
      )}
    </fieldset>
  );
}
