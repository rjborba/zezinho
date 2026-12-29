"use client";

import { listSurface, sectionHeading } from "@/lib/ui-styles";
import { Button } from "@/components/ui/button";
import { Placeholder } from "@/components/ui/feedback";
import { Input } from "@/components/ui/input";
import { Field, Label } from "@/components/ui/field";
import { useId, useRef, useState } from "react";
import { Archive } from "lucide-react";

import { ItemRow, type EditableItem } from "@/components/item-row";
import { Modal } from "@/components/modal";
import { matchesCatalogSearch } from "@/lib/catalog-search";
import type { RecordKind } from "@/lib/types";

export function ArchivedCatalogButton({ count, onClick }: { count: number; onClick: () => void }) {
  return (
    <Button
      variant="outline"
      className="min-h-11 px-2 text-xs text-muted-foreground"
      type="button"
      aria-haspopup="dialog"
      onClick={onClick}
    >
      <Archive aria-hidden="true" size={17} />
      Arquivados ({count})
    </Button>
  );
}

export function CatalogList({
  items,
  archivedItems,
  disabled,
}: {
  items: EditableItem[];
  archivedItems: EditableItem[];
  disabled: boolean;
}) {
  const [archiveOpen, setArchiveOpen] = useState(false);

  return (
    <>
      <section aria-labelledby="active-itens-title">
        <div className={sectionHeading}>
          <div>
            <h2 id="active-itens-title">Ativos</h2>
            <p role="status">{items.length} {items.length === 1 ? "item" : "itens"}</p>
          </div>
          <ArchivedCatalogButton count={archivedItems.length} onClick={() => setArchiveOpen(true)} />
        </div>
        {items.length > 0 ? (
          <div className={listSurface}>
            {items.map((item) => (
              <ItemRow key={item.id} item={item} disabled={disabled} />
            ))}
          </div>
        ) : (
          <Placeholder>Nenhum item ativo.</Placeholder>
        )}
      </section>
      {archiveOpen && (
        <ArchivedCatalog items={archivedItems} kind="item" disabled={disabled} onClose={() => setArchiveOpen(false)} />
      )}
    </>
  );
}

export function ArchivedCatalog({
  items,
  kind,
  disabled,
  onClose,
}: {
  items: EditableItem[];
  kind: RecordKind;
  disabled: boolean;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const searchId = useId();
  const searchRef = useRef<HTMLInputElement>(null);
  const singular = kind === "medicamento" ? "medicamento" : "item";
  const plural = kind === "medicamento" ? "medicamentos" : "itens";
  const filteredItems = items.filter((item) => matchesCatalogSearch(item, query));

  return (
    <Modal title={kind === "medicamento" ? "Medicamentos arquivados" : "Itens arquivados"} initialFocus={searchRef} onClose={onClose}>
      <p className="mb-4 text-sm text-muted-foreground">
        Os {plural} arquivados ficam fora da lista de ativos. Desarquive para voltar à lista.
      </p>
      <Field className="mb-4">
        <Label htmlFor={searchId}>Buscar {singular} arquivado</Label>
        <Input
          ref={searchRef}
          id={searchId}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={kind === "medicamento" ? "Nome, princípio ativo ou marca" : "Nome do item"}
        />
      </Field>
      <p className="mb-2 text-sm font-semibold" role="status">
        {filteredItems.length} {filteredItems.length === 1 ? `${singular} arquivado` : `${plural} arquivados`}
      </p>
      {filteredItems.length > 0 ? (
        <div className={listSurface}>
          {filteredItems.map((item) => (
            <ItemRow
              key={item.id}
              item={item}
              disabled={disabled}
              fallbackFocus={searchRef}
            />
          ))}
        </div>
      ) : (
        <Placeholder>
          {query.trim() ? `Nenhum ${singular} arquivado encontrado.` : `Nenhum ${singular} arquivado.`}
        </Placeholder>
      )}
    </Modal>
  );
}
