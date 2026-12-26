"use client";

import { listSurface, sectionHeading } from "@/lib/ui-styles";
import { Button } from "@/components/ui/button";
import { Placeholder } from "@/components/ui/feedback";
import { Input } from "@/components/ui/input";
import { Field, Label } from "@/components/ui/field";
import { useId, useState } from "react";
import { Archive } from "lucide-react";

import { ItemRow, type EditableItem } from "@/components/item-row";
import { Modal } from "@/components/modal";
import { matchesCatalogSearch } from "@/lib/catalog-search";
import type { RecordKind } from "@/lib/types";

export function CatalogList({
  items,
  archivedItems,
  kind,
  disabled,
}: {
  items: EditableItem[];
  archivedItems: EditableItem[];
  kind: RecordKind;
  disabled: boolean;
}) {
  const [query, setQuery] = useState("");
  const [archiveOpen, setArchiveOpen] = useState(false);
  const searchId = useId();
  const singular = kind === "medicamento" ? "medicamento" : "item";
  const plural = kind === "medicamento" ? "medicamentos" : "itens";
  const titleId = `active-${plural}-title`;
  const filteredItems = items.filter((item) => matchesCatalogSearch(item, query));

  return (
    <>
      <section aria-labelledby={titleId}>
        <div className={sectionHeading}>
          <div>
            <h2 id={titleId}>Ativos</h2>
            <p role="status">
              {filteredItems.length} {filteredItems.length === 1 ? singular : plural}
            </p>
          </div>
          <Button
            variant="outline"
            className="min-h-11 px-2 text-xs text-muted-foreground"
            type="button"
            aria-haspopup="dialog"
            onClick={() => setArchiveOpen(true)}
          >
            <Archive aria-hidden="true" size={17} />
            Arquivados ({archivedItems.length})
          </Button>
        </div>
        {kind === "medicamento" && (
          <Field className="mb-4">
            <Label htmlFor={searchId}>Buscar medicamento ativo</Label>
            <Input
              id={searchId}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Nome, princípio ativo ou marca"
            />
          </Field>
        )}
        {filteredItems.length > 0 ? (
          <div className={listSurface}>
            {filteredItems.map((item) => (
              <ItemRow key={item.id} item={item} disabled={disabled} />
            ))}
          </div>
        ) : (
          <Placeholder>
            {query.trim() ? `Nenhum ${singular} ativo encontrado.` : `Nenhum ${singular} ativo.`}
          </Placeholder>
        )}
      </section>
      {archiveOpen && (
        <ArchivedCatalog items={archivedItems} kind={kind} disabled={disabled} onClose={() => setArchiveOpen(false)} />
      )}
    </>
  );
}

function ArchivedCatalog({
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
  const singular = kind === "medicamento" ? "medicamento" : "item";
  const plural = kind === "medicamento" ? "medicamentos" : "itens";
  const filteredItems = items.filter((item) => matchesCatalogSearch(item, query));

  return (
    <Modal title={kind === "medicamento" ? "Medicamentos arquivados" : "Itens arquivados"} onClose={onClose}>
      <p className="mb-4 text-sm text-muted-foreground">
        Os {plural} arquivados ficam fora da lista de ativos. Desarquive para voltar à lista.
      </p>
      <Field className="mb-4">
        <Label htmlFor={searchId}>Buscar {singular} arquivado</Label>
        <Input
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
            <ItemRow key={item.id} item={item} disabled={disabled} />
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
