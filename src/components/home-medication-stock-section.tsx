"use client";

import { useId, useRef, useState } from "react";
import Link from "next/link";
import { Printer, Search } from "lucide-react";

import { ArchivedCatalog, ArchivedCatalogButton } from "@/components/catalog-list";
import { HomeMedicationStockList } from "@/components/home-medication-stock-list";
import { ItemCreateDialog } from "@/components/item-create-dialog";
import { Modal } from "@/components/modal";
import { Button } from "@/components/ui/button";
import { Field, Label } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { InventoryItem } from "@/lib/types";

type StockProps = {
  items: InventoryItem[];
  archivedItems: InventoryItem[];
  disabled: boolean;
};

export function HomeMedicationStockSection({ items, archivedItems, disabled }: StockProps) {
  const [open, setOpen] = useState(false);

  return (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <Button
        id="medicamentos"
        variant="outline"
        className="max-sm:gap-1 max-sm:px-2 max-sm:text-xs"
        type="button"
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        <Search aria-hidden="true" /> Medicamentos e estoque
      </Button>
      <ItemCreateDialog kind="medicamento" disabled={disabled} />
      {open && !disabled && (
        <MedicationStockDialog
          items={items}
          archivedItems={archivedItems}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

function MedicationStockDialog({
  items,
  archivedItems,
  onClose,
}: Omit<StockProps, "disabled"> & { onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [archiveOpen, setArchiveOpen] = useState(false);
  const searchId = useId();
  const searchRef = useRef<HTMLInputElement>(null);

  return (
    <Modal title="Medicamentos e estoque" initialFocus={searchRef} onClose={onClose}>
      <div className="mb-3 grid gap-2">
        <p className="text-sm text-muted-foreground">Estimativas por urgência de reposição</p>
        <Field>
          <Label htmlFor={searchId}>Buscar medicamento ativo</Label>
          <Input
            ref={searchRef}
            id={searchId}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Nome, princípio ativo ou marca"
          />
        </Field>
        <div className="flex flex-wrap items-center gap-1">
          <ArchivedCatalogButton count={archivedItems.length} onClick={() => setArchiveOpen(true)} />
          {items.length > 0 && (
            <Button asChild variant="ghost" className="min-h-11 px-2 text-xs text-muted-foreground">
              <Link href="/medicamentos/imprimir" prefetch={false}>
                <Printer aria-hidden="true" size={17} /> Imprimir A4
              </Link>
            </Button>
          )}
        </div>
      </div>
      <HomeMedicationStockList items={items} query={query} fallbackFocus={searchRef} />
      {archiveOpen && (
        <ArchivedCatalog
          items={archivedItems}
          kind="medicamento"
          disabled={false}
          onClose={() => setArchiveOpen(false)}
        />
      )}
    </Modal>
  );
}
