"use client";

import { Input } from "@/components/ui/input";
import { useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";

import { matchesCatalogSearch, normalizeSearch } from "@/lib/catalog-search";
import { medicationTitle } from "@/lib/medications";
import type { InventoryItem } from "@/lib/types";

export function SearchableItemSelect({
  id,
  items,
  selectedId,
  onSelect,
  disabled = false,
  label = "Item",
  autoFocus = false,
}: {
  id: string;
  items: InventoryItem[];
  selectedId: string;
  onSelect: (itemId: string) => void;
  disabled?: boolean;
  label?: string;
  autoFocus?: boolean;
}) {
  const selectedItem = items.find((item) => item.id === selectedId);
  const [query, setQuery] = useState(selectedItem?.name ?? "");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = `${id}-listbox`;

  const filteredItems = useMemo(() => {
    const normalizedQuery = normalizeSearch(query.trim());

    if (!normalizedQuery || normalizedQuery === normalizeSearch(selectedItem?.name ?? "")) {
      return items;
    }

    return items.filter((item) => matchesCatalogSearch(item, normalizedQuery));
  }, [items, query, selectedItem?.name]);

  function chooseItem(item: InventoryItem) {
    onSelect(item.id);
    setQuery(item.name);
    setOpen(false);
    setActiveIndex(0);
  }

  return (
    <div
      className="relative min-w-0"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setOpen(false);
          setQuery(selectedItem?.name ?? "");
        }
      }}
    >
      <input type="hidden" name="itemId" value={selectedId} />

      <div
        className="flex items-center rounded-xl border border-input bg-card focus-within:ring-2 focus-within:ring-ring"
        onClick={() => inputRef.current?.focus()}
      >
        <Search className="ml-3 shrink-0 text-muted-foreground" aria-hidden="true" size={18} />
        <Input
          className="border-0 shadow-none focus-visible:ring-0 [&::-webkit-search-cancel-button]:hidden"
          id={id}
          ref={inputRef}
          type="search"
          value={query}
          placeholder={`Buscar ${label.toLocaleLowerCase("pt-BR")}...`}
          autoComplete="off"
          autoFocus={autoFocus}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-activedescendant={
            open && filteredItems[activeIndex] ? `${id}-option-${filteredItems[activeIndex].id}` : undefined
          }
          disabled={disabled}
          required
          onFocus={(event) => {
            setOpen(true);
            setActiveIndex(0);
            event.currentTarget.select();
          }}
          onClick={() => setOpen(true)}
          onChange={(event) => {
            const nextQuery = event.target.value;
            setQuery(nextQuery);
            setOpen(true);
            setActiveIndex(0);

            if (normalizeSearch(nextQuery) !== normalizeSearch(selectedItem?.name ?? "")) {
              onSelect("");
            }
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setOpen(true);
              setActiveIndex((current) => Math.min(current + 1, Math.max(filteredItems.length - 1, 0)));
            }

            if (event.key === "ArrowUp") {
              event.preventDefault();
              setOpen(true);
              setActiveIndex((current) => Math.max(current - 1, 0));
            }

            if (event.key === "Enter" && open && filteredItems[activeIndex]) {
              event.preventDefault();
              chooseItem(filteredItems[activeIndex]);
            }

            if (event.key === "Escape" && open) {
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
              setQuery(selectedItem?.name ?? "");
            }
          }}
        />
        <ChevronDown className={open ? "mr-3 shrink-0 rotate-180" : "mr-3 shrink-0"} aria-hidden="true" size={18} />
      </div>

      {open && (
        <div
          className="absolute inset-x-0 top-full z-10 mt-1 max-h-60 overflow-y-auto overscroll-contain rounded-xl border border-border bg-card p-1 shadow-lg"
          id={listboxId}
          role="listbox"
        >
          {filteredItems.length > 0 ? (
            filteredItems.map((item, index) => (
              <button
                data-active={index === activeIndex}
                className="flex min-h-12 w-full items-center justify-between gap-2 rounded-lg p-3 text-left text-sm data-[active=true]:bg-secondary aria-selected:font-bold aria-selected:text-primary"
                id={`${id}-option-${item.id}`}
                key={item.id}
                type="button"
                role="option"
                aria-selected={item.id === selectedId}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => chooseItem(item)}
              >
                <span className="grid min-w-0 gap-1 wrap-anywhere [&>small]:text-muted-foreground">
                  <span>
                    {medicationTitle(item.name, item.medication)}
                    {item.archivedAt ? " (arquivado)" : ""}
                  </span>
                  {!!item.medication?.otherNames?.length && <small>{item.medication.otherNames.join(" · ")}</small>}
                </span>
                {item.id === selectedId && <Check aria-hidden="true" size={18} />}
              </button>
            ))
          ) : (
            <p className="p-3 text-sm text-muted-foreground">Nenhum {label.toLocaleLowerCase("pt-BR")} encontrado.</p>
          )}
        </div>
      )}
    </div>
  );
}
