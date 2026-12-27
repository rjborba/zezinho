"use client";

import { urgencyColors, detailIcon, detailNote } from "@/lib/ui-styles";
import type { ReactNode } from "react";
import { Package } from "lucide-react";
import {
  projectMedicationRestock,
  getMedicationStockEstimate,
  medicationStockUrgency,
  medicationStockPerDose,
  type MedicationStock,
} from "@/lib/medication-stock";
import { isTablet } from "@/lib/medications";
import { useCurrentTime } from "@/lib/use-current-time";
import { formatDate, formatQuantity, unitLabel } from "@/lib/units";

function StockSection({
  editButton,
  urgency,
  children,
}: {
  editButton?: ReactNode;
  urgency?: keyof typeof urgencyColors | null;
  children: ReactNode;
}) {
  return (
    <section
      data-urgency={urgency ?? "normal"}
      className={`mb-3 rounded-2xl border border-border p-4 ${urgency ? urgencyColors[urgency] : "bg-secondary"}`}
      aria-label="Saldo"
    >
      <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <span className={detailIcon}>
          <Package size={18} aria-hidden="true" />
        </span>
        <h3>Saldo</h3>
        {editButton}
      </div>
      {children}
    </section>
  );
}

export function MedicationCalculatedStock({ item, editButton }: { item: MedicationStock; editButton?: ReactNode }) {
  const now = useCurrentTime();
  if (!item.medication || !isTablet(item.medication)) {
    const scheduled = item.scheduledStockAdjustment;
    return (
      <StockSection editButton={editButton}>
        <p className="text-lg font-semibold">{item.hasEntries ? `${formatQuantity(item.total, item.unit)} ${unitLabel(item.unit)}` : "Saldo não informado"}</p>
        <p className={detailNote}>Saldo manual</p>
        {item.stockReferenceAt && <p className={detailNote}>{formatDate(item.stockReferenceAt)}</p>}
        {scheduled && (
          <p className={detailNote}>
            Saldo agendado de {formatQuantity(scheduled.quantity, item.unit)} {unitLabel(item.unit)} ·{" "}
            {formatDate(scheduled.effectiveAt)}
          </p>
        )}
      </StockSection>
    );
  }
  const date = now === null ? null : new Date(now);
  const estimate = date ? getMedicationStockEstimate(item, date) : null;
  const estimated = estimate?.status === "estimated";
  const forecast = date && estimated ? projectMedicationRestock(item, estimate.remaining, date) : null;
  const urgency = medicationStockUrgency(forecast, estimated && estimate.exhausted);
  const daysLeft = estimated && estimate.exhausted ? 0 : forecast?.status === "estimated" ? forecast.daysLeft : null;
  const referenceAt = estimated ? estimate.referenceAt : (item.stockReferenceAt ?? item.lastRestockedAt);
  const scheduled = item.scheduledStockAdjustment;
  const posology = item.medication?.posology;
  const quantityPerDose = medicationStockPerDose(item.medication, item.unit)?.quantity;
  const deadline =
    estimated && !estimate.exhausted
      ? forecast?.status === "estimated"
        ? forecast.lastCoveredDate
        : forecast?.status === "covered"
          ? forecast.endDate
          : null
      : null;

  return (
    <StockSection editButton={editButton} urgency={urgency}>
      {!estimate ? (
        <p className={detailNote} role="status">
          Calculando estoque...
        </p>
      ) : estimated ? (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 [&_strong]:block [&_strong]:font-semibold [&_strong]:wrap-anywhere max-sm:[&>div:nth-child(3)]:col-span-full">
            <div>
              <span className="mb-1 block text-xs text-muted-foreground">Duração prevista</span>
              <strong className="text-lg">
                {estimate.exhausted
                  ? "Estoque esgotado"
                  : daysLeft !== null
                    ? forecast?.status === "estimated" && !forecast.lastCoveredDate
                      ? "Estoque insuficiente"
                      : daysLeft === 0
                        ? "Acaba hoje"
                        : daysLeft === 1
                          ? "Acaba amanhã"
                          : `Acaba em ${daysLeft} dias`
                    : forecast?.status === "covered"
                      ? "Até o fim do tratamento"
                      : forecast?.status === "ended"
                        ? "Tratamento encerrado"
                        : "Sem previsão"}
              </strong>
            </div>
            <div>
              <span className="mb-1 block text-xs text-muted-foreground">Saldo estimado agora</span>
              <strong>
                {formatQuantity(estimate.remaining, item.unit)} {unitLabel(item.unit, "short", estimate.remaining)}
              </strong>
            </div>
            {deadline && (
              <div>
                <span className="mb-1 block text-xs text-muted-foreground">
                  {forecast?.status === "covered" ? "Tratamento até" : "Acaba em"}
                </span>
                <strong>
                  <time dateTime={deadline}>{deadline.split("-").reverse().join("/")}</time>
                </strong>
              </div>
            )}
          </div>
          <p className={detailNote}>
            {estimate.exhausted ? "Estoque estimado esgotado. " : ""}
            {estimate.scheduledReference
              ? "Projeção com base no saldo agendado e nos horários cadastrados."
              : estimate.projectedReference
                ? "Estimativa a partir do saldo projetado na mudança de posologia."
                : "Estimativa pela posologia atual desde o último saldo informado."}{" "}
            Não confirma que as doses foram administradas.
          </p>
          {forecast?.status === "estimated" && !estimate.exhausted && !forecast.lastCoveredDate && (
            <p className={detailNote}>Estoque insuficiente para uma dose.</p>
          )}
          {forecast?.status === "unavailable" && <p className={detailNote}>{forecast.message}</p>}
        </>
      ) : (
        <>
          <p className="text-sm font-semibold">
            {estimate.reason === "countRequired" ? "Saldo físico a confirmar" : "Sem estimativa de estoque"}
          </p>
          <p className={detailNote}>{estimate.message}</p>
          {item.hasEntries && (
            <p className={detailNote}>
              Saldo de referência: {formatQuantity(item.total, item.unit)} {unitLabel(item.unit, "short", item.total)}.
            </p>
          )}
          {!item.hasEntries && scheduled && (
            <p className={detailNote}>
              Saldo agendado: {formatQuantity(scheduled.quantity, item.unit)} {unitLabel(item.unit)} em{" "}
              {formatDate(scheduled.effectiveAt)}. Não representa uma contagem atual.
            </p>
          )}
        </>
      )}
      {estimate && referenceAt && (estimated || item.hasEntries) && (
        <details className="mt-3 border-t border-black/10 pt-2.5 text-xs [&_summary]:cursor-pointer [&_summary]:font-semibold [&_dl]:mt-3 [&_dl]:grid [&_dl]:gap-2.5 [&_dt]:text-muted-foreground [&_dd]:mt-1 [&_dd]:leading-normal">
          <summary>Ver cálculo do estoque</summary>
          <dl>
            <div>
              <dt>{estimated && estimate.projectedReference ? "Saldo projetado na mudança de posologia" : "Saldo de referência"}</dt>
              <dd>
                {formatQuantity(estimated ? estimate.referenceQuantity : item.total, item.unit)} {unitLabel(item.unit)}
              </dd>
            </div>
            <div>
              <dt>Data de referência · Recife</dt>
              <dd>
                <time dateTime={referenceAt}>{formatDate(referenceAt)}</time>
              </dd>
            </div>
            {estimated && (
              <div>
                <dt>
                  {estimate.scheduledReference
                    ? "Doses previstas até o saldo agendado (somadas ao saldo)"
                    : "Consumo previsto desde a referência"}
                </dt>
                <dd>
                  {formatQuantity(estimate.consumed, item.unit)} {unitLabel(item.unit)} · {estimate.doses}{" "}
                  {estimate.doses === 1 ? "tomada prevista" : "tomadas previstas"}
                </dd>
              </div>
            )}
            {estimated && quantityPerDose !== undefined && posology?.type === "daily" && (
              <div>
                <dt>Consumo diário cadastrado</dt>
                <dd>
                  {formatQuantity(quantityPerDose * posology.timesPerDay, item.unit)} {unitLabel(item.unit)}/dia ·{" "}
                  {formatQuantity(quantityPerDose, item.unit)} por tomada
                </dd>
              </div>
            )}
          </dl>
        </details>
      )}
    </StockSection>
  );
}
