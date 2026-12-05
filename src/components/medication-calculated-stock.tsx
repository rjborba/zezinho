"use client";

import { Package } from "lucide-react";
import { getMedicationRestockForecast, getMedicationStockEstimate, medicationStockUrgency, type MedicationStock } from "@/lib/medication-stock";
import { useCurrentTime } from "@/lib/use-current-time";
import { formatDate, formatQuantity, unitLabel } from "@/lib/units";

export function MedicationCalculatedStock({ item }: { item: MedicationStock }) {
  const now = useCurrentTime();
  const date = now === null ? null : new Date(now);
  const estimate = date ? getMedicationStockEstimate(item, date) : null;
  const estimated = estimate?.status === "estimated";
  const forecast = date && estimated ? getMedicationRestockForecast(item, date) : null;
  const urgency = medicationStockUrgency(forecast, estimated && estimate.exhausted);
  const daysLeft = estimated && estimate.exhausted ? 0 : forecast?.status === "estimated" ? forecast.daysLeft : null;
  const referenceAt = estimated ? estimate.referenceAt : item.stockReferenceAt ?? item.lastRestockedAt;
  const scheduled = item.scheduledStockAdjustment;
  const posology = item.medication?.posology;
  const stockPerDose = item.medication?.stockPerDose;
  const deadline = estimated && !estimate.exhausted
    ? forecast?.status === "estimated" ? forecast.lastCoveredDate : forecast?.status === "covered" ? forecast.endDate : null
    : null;

  return (
    <section className={`medication-calculated-stock${urgency ? ` stock-urgency-${urgency}` : ""}`} aria-label="Estoque calculado">
      <div className="medication-calculated-stock-heading">
        <span className="medication-detail-icon"><Package size={18} aria-hidden="true" /></span>
        <h3>Estoque calculado</h3>
      </div>
      {!estimate ? <p className="medication-detail-note" role="status">Calculando estoque...</p> : estimated ? (
        <>
          <div className="medication-stock-metrics">
            <div>
              <span className="medication-stock-metric-label">Duração prevista</span>
              <strong className="medication-stock-days">{estimate.exhausted ? "Estoque esgotado" : daysLeft !== null
                ? forecast?.status === "estimated" && !forecast.lastCoveredDate ? "Estoque insuficiente"
                  : daysLeft === 0 ? "Acaba hoje" : daysLeft === 1 ? "Acaba amanhã" : `Acaba em ${daysLeft} dias`
                : forecast?.status === "covered" ? "Até o fim do tratamento"
                : forecast?.status === "ended" ? "Tratamento encerrado" : "Sem previsão"}</strong>
            </div>
            <div>
              <span className="medication-stock-metric-label">Saldo estimado agora</span>
              <strong>{formatQuantity(estimate.remaining, item.unit)} {unitLabel(item.unit, "short", estimate.remaining)}</strong>
            </div>
            {deadline && <div>
              <span className="medication-stock-metric-label">{forecast?.status === "covered" ? "Tratamento até" : "Acaba em"}</span>
              <strong><time dateTime={deadline}>{deadline.split("-").reverse().join("/")}</time></strong>
            </div>}
          </div>
          <p className="medication-detail-note">{estimate.exhausted ? "Estoque estimado esgotado. " : ""}{estimate.scheduledReference ? "Projeção com base no saldo agendado e nos horários cadastrados." : "Estimativa pelos horários cadastrados."} Não confirma que as doses foram administradas.</p>
          {forecast?.status === "estimated" && !estimate.exhausted && !forecast.lastCoveredDate && <p className="medication-detail-note">Estoque insuficiente para uma dose.</p>}
          {forecast?.status === "unavailable" && <p className="medication-detail-note">{forecast.message}</p>}
        </>
      ) : (
        <>
          <p className="medication-stock-unavailable">Estimativa indisponível</p>
          <p className="medication-detail-note">{estimate.message}</p>
          {item.hasEntries && <p className="medication-detail-note">Saldo de referência: {formatQuantity(item.total, item.unit)} {unitLabel(item.unit, "short", item.total)}.</p>}
          {!item.hasEntries && scheduled && <p className="medication-detail-note">Saldo agendado: {formatQuantity(scheduled.quantity, item.unit)} {unitLabel(item.unit)} em {formatDate(scheduled.effectiveAt)}. Não representa uma contagem atual.</p>}
        </>
      )}
      {estimate && referenceAt && (estimated || item.hasEntries) && <details className="medication-stock-audit">
        <summary>Ver cálculo do estoque</summary>
        <dl>
          <div><dt>Saldo de referência</dt><dd>{formatQuantity(estimated ? estimate.referenceQuantity : item.total, item.unit)} {unitLabel(item.unit)}</dd></div>
          <div><dt>Data de referência · Recife</dt><dd><time dateTime={referenceAt}>{formatDate(referenceAt)}</time></dd></div>
          {estimated && <div><dt>{estimate.scheduledReference ? "Doses previstas até o saldo agendado (somadas ao saldo)" : "Consumo previsto desde a referência"}</dt><dd>{formatQuantity(estimate.consumed, item.unit)} {unitLabel(item.unit)} · {estimate.doses} {estimate.doses === 1 ? "tomada prevista" : "tomadas previstas"}</dd></div>}
          {estimated && stockPerDose !== undefined && posology?.type === "daily" && <div><dt>Consumo diário cadastrado</dt><dd>{formatQuantity(stockPerDose * posology.timesPerDay, item.unit)} {unitLabel(item.unit)}/dia · {formatQuantity(stockPerDose, item.unit)} por tomada</dd></div>}
        </dl>
      </details>}
    </section>
  );
}
