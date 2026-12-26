"use client";

import type { MedicationRestockForecast, MedicationStockEstimate } from "@/lib/medication-stock";
import type { InventoryItem } from "@/lib/types";
import { formatDate, formatQuantity, unitLabel } from "@/lib/units";

export function MedicationStockQuantity({ item, estimate, forecast, onOpen }: {
  item: InventoryItem;
  estimate: MedicationStockEstimate | null;
  forecast: MedicationRestockForecast | null;
  onOpen: () => void;
}) {
  const estimated = estimate?.status === "estimated";
  const quantity = estimated ? estimate.remaining : item.total;
  const hasQuantity = estimated || item.hasEntries;
  const remainingLabel = !estimated ? "Referência" : quantity === 1 ? "Resta" : "Restam";
  const scheduled = item.scheduledStockAdjustment;
  const dateLabel = forecast?.status === "estimated" ? forecast.lastCoveredDate?.split("-").reverse().join("/") : null;
  const daysLeft = estimated && estimate.exhausted ? 0
    : forecast?.status === "estimated" ? forecast.daysLeft : null;
  const coverageLabel = daysLeft === null ? null
    : estimated && estimate.exhausted ? "Estoque esgotado"
    : forecast?.status === "estimated" && !forecast.lastCoveredDate ? "Estoque insuficiente"
    : daysLeft === 0 ? "Acaba hoje" : daysLeft === 1 ? "Acaba amanhã" : `Acaba em ${daysLeft} dias`;
  const endLabel = estimated && estimate.exhausted ? "Estoque estimado esgotado"
    : forecast?.status === "estimated" ? dateLabel ? `Acaba em ${dateLabel}` : "Estoque insuficiente para uma dose"
    : forecast?.status === "covered" ? "Suficiente até o fim do tratamento"
    : forecast?.status === "ended" ? "Período de uso encerrado"
    : item.medication?.posology?.type === "free" ? "Uso se necessário · sem previsão"
    : estimate?.status === "unavailable" && hasQuantity ? "Previsão indisponível · ver detalhes" : null;
  const compactEndLabel = dateLabel && forecast?.status === "estimated" && !forecast.overdue && !(estimated && estimate.exhausted)
    ? `Acaba em ${dateLabel.slice(0, 5)}`
    : endLabel;

  return (
    <button type="button" className={`home-medication-quantity medication-stock-button${coverageLabel ? " has-coverage" : ""}${estimated && estimate.exhausted ? " is-exhausted" : ""}`} onClick={onOpen} aria-label={`Ver estoque de ${item.name}: ${coverageLabel ? `${coverageLabel}. ` : ""}${hasQuantity ? `${remainingLabel.toLocaleLowerCase("pt-BR")} ${formatQuantity(quantity, item.unit)} ${unitLabel(item.unit)}` : scheduled ? "saldo agendado" : "sem entrada"}${endLabel ? `. ${endLabel}` : ""}`} aria-haspopup="dialog">
      {coverageLabel && <strong className="home-stock-coverage">{coverageLabel}</strong>}
      <span className="home-stock-balance">
        <span className="sr-only">Quantidade em estoque: </span>
        {hasQuantity && !coverageLabel && <span>{remainingLabel} </span>}
        <strong>{hasQuantity ? formatQuantity(quantity, item.unit) : "—"}</strong>
        <span>{hasQuantity ? unitLabel(item.unit, "short", quantity) : scheduled ? "saldo agendado" : "sem entrada"}</span>
      </span>
      {endLabel && <small className="home-stock-deadline" title={endLabel}>{compactEndLabel}</small>}
      {!hasQuantity && scheduled && <small className="home-stock-scheduled">{formatQuantity(scheduled.quantity, item.unit)} {unitLabel(item.unit)} · {formatDate(scheduled.effectiveAt)}</small>}
    </button>
  );
}
