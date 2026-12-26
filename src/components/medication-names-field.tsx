"use client";

import { Button } from "@/components/ui/button";
import { Feedback } from "@/components/ui/feedback";
import { Input } from "@/components/ui/input";
import { Label, FieldDescription } from "@/components/ui/field";
import { useId, useRef, useState } from "react";
import { Plus, X } from "lucide-react";

import { normalizeSearch } from "@/lib/catalog-search";
import { medicationNamesError } from "@/lib/medication-names";

export function MedicationNamesField({
  names,
  draft,
  mainName,
  disabled,
  onChange,
  onDraftChange,
}: {
  names: string[];
  draft: string;
  mainName: string;
  disabled: boolean;
  onChange: (names: string[]) => void;
  onDraftChange: (draft: string) => void;
}) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const visibleError = draft.trim() ? error : "";

  function addName() {
    const name = draft.trim().replace(/\s+/g, " ");
    if (!name) return;
    if (/[,;\n]/.test(draft)) {
      setError("Adicione um nome comercial por vez.");
      return;
    }
    if ([mainName, ...names].some((existing) => normalizeSearch(existing) === normalizeSearch(name))) {
      setError("Esse nome já está cadastrado.");
      return;
    }
    const validationError = medicationNamesError([...names, name]);
    if (validationError) {
      setError(validationError);
      return;
    }
    onChange([...names, name]);
    onDraftChange("");
    setError("");
    inputRef.current?.focus();
  }

  return (
    <fieldset className="grid min-w-0 gap-2" disabled={disabled}>
      <legend className="mb-1 text-sm font-semibold">
        Nomes comerciais <span className="text-xs font-normal text-muted-foreground">(opcional)</span>
      </legend>
      {names.map((name) => (
        <input key={name} type="hidden" name="otherNames" value={name} />
      ))}
      <Label className="sr-only" htmlFor={id}>
        Nome comercial
      </Label>
      <div className="flex min-w-0 items-center gap-2">
        <Input
          id={id}
          ref={inputRef}
          name="otherNames"
          value={draft}
          onChange={(event) => {
            onDraftChange(event.target.value);
            setError("");
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              addName();
            }
          }}
          maxLength={80}
          autoComplete="off"
          placeholder="Ex.: Vonau Flash"
          aria-describedby={`${id}-hint${visibleError ? ` ${id}-error` : ""}`}
          aria-invalid={!!visibleError}
        />
        <Button
          variant="secondary"
          aria-label="Adicionar nome"
          type="button"
          onClick={addName}
          disabled={disabled || !draft.trim()}
        >
          <Plus aria-hidden="true" size={17} /> <span className="hidden sm:inline">Adicionar nome</span>
        </Button>
      </div>
      <FieldDescription id={`${id}-hint`}>Use + ou Enter para adicionar outra marca.</FieldDescription>
      {visibleError && (
        <Feedback status="error" id={`${id}-error`} role="alert">
          {visibleError}
        </Feedback>
      )}
      {names.length > 0 && (
        <ul
          className="flex flex-wrap gap-2 [&>li]:flex [&>li]:max-w-full [&>li]:items-center [&>li]:rounded-xl [&>li]:bg-secondary [&>li]:pl-3 [&>li]:text-sm [&>li]:wrap-anywhere"
          aria-label="Nomes comerciais cadastrados"
        >
          {names.map((name) => (
            <li key={name}>
              <span>{name}</span>
              <button
                className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-white"
                type="button"
                aria-label={`Remover ${name}`}
                onClick={() => {
                  onChange(names.filter((existing) => existing !== name));
                  setError("");
                }}
              >
                <X aria-hidden="true" size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}
