"use client";

import { useId, useRef, useState } from "react";
import Link from "next/link";
import { Printer } from "lucide-react";

import { ArchivedCatalog, ArchivedCatalogButton } from "@/components/catalog-list";
import { HomeMedicationStockList } from "@/components/home-medication-stock-list";
import { ItemCreateDialog } from "@/components/item-create-dialog";
import { Button } from "@/components/ui/button";
import { Field, Label } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { InventoryItem } from "@/lib/types";
import { sectionHeading } from "@/lib/ui-styles";

export function HomeMedicationStockSection({
  items,
  archivedItems,
  disabled,
}: {
  items: InventoryItem[];
  archivedItems: InventoryItem[];
  disabled: boolean;
}) {
  const [query, setQuery] = useState("");
  const [archiveOpen, setArchiveOpen] = useState(false);
  const searchId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);

  return (
    <section id="medicamentos" aria-labelledby="medications-stock-title">
      <div className={`${sectionHeading} flex-wrap`}>
        <div className="min-w-0 flex-1 basis-36">
          <h2 id="medications-stock-title" ref={headingRef} tabIndex={-1}>Medicamentos</h2>
          <p>Estimativas por urgência de reposição</p>
        </div>
        <ItemCreateDialog kind="medicamento" disabled={disabled} />
      </div>
      <div className="mb-3 flex flex-wrap items-end gap-x-3 gap-y-2">
        {items.length > 0 && (
          <Field className="min-w-0 basis-full sm:flex-1">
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
        <div className="flex flex-wrap items-center gap-1">
          <ArchivedCatalogButton count={archivedItems.length} onClick={() => setArchiveOpen(true)} />
          {items.length > 0 && !disabled && (
            <Button asChild variant="ghost" className="min-h-11 px-2 text-xs text-muted-foreground">
              <Link href="/medicamentos/imprimir">
                <Printer aria-hidden="true" size={17} /> Imprimir A4
              </Link>
            </Button>
          )}
        </div>
      </div>
      <HomeMedicationStockList
        items={items}
        query={query}
        disabled={disabled}
        fallbackFocus={headingRef}
      />
      {archiveOpen && (
        <ArchivedCatalog
          items={archivedItems}
          kind="medicamento"
          disabled={disabled}
          onClose={() => setArchiveOpen(false)}
        />
      )}
    </section>
  );
}
