"use client";

import { urgencyColors, detailTrigger, listSurface } from "@/lib/ui-styles";
import { useState, type RefObject } from "react";

import { MedicationCommercialNames } from "@/components/medication-commercial-names";
import { MedicationDetailsDialog } from "@/components/medication-details-dialog";
import { SpecialControlBadge } from "@/components/special-control-badge";
import { MedicationStockQuantity } from "@/components/medication-stock-quantity";
import { Placeholder } from "@/components/ui/feedback";
import { matchesCatalogSearch } from "@/lib/catalog-search";
import { dosageLabel, isTablet } from "@/lib/medications";
import {
  projectMedicationRestock,
  getMedicationStockEstimate,
  medicationStockUrgency,
  medicationStockPerDose,
} from "@/lib/medication-stock";
import type { InventoryItem } from "@/lib/types";
import { useCurrentTime } from "@/lib/use-current-time";

export function HomeMedicationStockList({
  items,
  disabled = false,
  query = "",
  fallbackFocus,
}: {
  items: InventoryItem[];
  disabled?: boolean;
  query?: string;
  fallbackFocus?: RefObject<HTMLElement | null>;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedItem = items.find((item) => item.id === selectedId);
  if (selectedId !== null && !selectedItem) setSelectedId(null);
  const now = useCurrentTime();
  const date = now === null ? null : new Date(now);
  const filteredItems = query.trim() ? items.filter((item) => matchesCatalogSearch(item, query)) : items;
  const rows = filteredItems
    .map((item) => {
      const estimate =
        date && item.medication && isTablet(item.medication) ? getMedicationStockEstimate(item, date) : null;
      const forecast = date && estimate?.status === "estimated" ? projectMedicationRestock(item, estimate.remaining, date) : null;
      const daysLeft =
        estimate?.status === "estimated" && estimate.exhausted
          ? 0
          : forecast?.status === "estimated"
            ? forecast.daysLeft
            : Infinity;
      return { item, estimate, forecast, daysLeft };
    })
    .sort((a, b) => (a.daysLeft === b.daysLeft ? 0 : a.daysLeft - b.daysLeft));

  return (
    <>
      {query.trim() && rows.length > 0 && (
        <p className="sr-only" role="status">
          {rows.length} {rows.length === 1 ? "medicamento encontrado" : "medicamentos encontrados"}
        </p>
      )}
      {items.some((item) => item.medication && medicationStockPerDose(item.medication, item.unit)) && (
        <div
          className="mb-2.5 flex flex-wrap gap-1.5 text-[0.68rem] [&>span]:rounded-md [&>span]:px-1.5 [&>span]:py-1"
          aria-label="Alertas de reposição"
        >
          <span className={urgencyColors.week}>Até 5 dias</span>
          <span className={urgencyColors.soon}>Até 3 dias</span>
          <span className={urgencyColors.critical}>Até 1 dia / esgotado</span>
        </div>
      )}
      {rows.length > 0 ? (
        <ul className={listSurface} aria-label="Estoque de medicamentos">
          {rows.map(({ item, estimate, forecast }) => {
            const urgency = medicationStockUrgency(forecast, estimate?.status === "estimated" && estimate.exhausted);
            return (
              <li
                data-urgency={urgency ?? "normal"}
                className={`relative flex items-center gap-2 px-3 py-2.5 sm:gap-4 sm:p-4 ${urgency ? urgencyColors[urgency] + " shadow-[inset_3px_0_var(--edge)]" : ""}`}
                key={item.id}
              >
                <div className="min-w-0 flex-1 wrap-anywhere [&>h3]:flex [&>h3]:flex-wrap [&>h3]:items-center [&>h3]:gap-x-2 [&>h3]:gap-y-1 [&>h3]:font-bold">
                  <h3>
                    <button
                      className={detailTrigger}
                      type="button"
                      aria-label={`Ver detalhes de ${item.name}`}
                      aria-haspopup="dialog"
                      onClick={() => setSelectedId(item.id)}
                    >
                      {item.name}
                    </button>
                    {item.medication?.dosage && (
                      <span className="text-sm font-medium" data-slot="home-medication-dosage">
                        <span className="sr-only">Dosagem: </span>
                        {dosageLabel(item.medication)}
                      </span>
                    )}
                    <SpecialControlBadge required={item.requiresSpecialControl} />
                  </h3>
                  {item.medication && <MedicationCommercialNames medication={item.medication} />}
                  {item.medication &&
                    item.unit === "unidade" &&
                    isTablet(item.medication) &&
                    !medicationStockPerDose(item.medication, item.unit) && (
                      <span className="mt-1 block text-sm font-semibold text-amber-900">
                        Quantidade por tomada não informada
                      </span>
                    )}
                </div>
                <MedicationStockQuantity
                  item={item}
                  estimate={estimate}
                  forecast={forecast}
                  onOpen={() => setSelectedId(item.id)}
                />
              </li>
            );
          })}
        </ul>
      ) : (
        <Placeholder role="status">
          {items.length ? "Nenhum medicamento ativo encontrado." : "Nenhum medicamento ativo."}
        </Placeholder>
      )}
      {selectedItem && (
        <MedicationDetailsDialog
          item={selectedItem}
          disabled={disabled}
          canArchive
          fallbackFocus={fallbackFocus}
          onClose={() => setSelectedId(null)}
        />
      )}
    </>
  );
}
