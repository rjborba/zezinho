"use client";

import { useEffect, useSyncExternalStore } from "react";
import { AlertTriangle, CalendarClock } from "lucide-react";

import {
  getMedicationRestockForecast,
  type MedicationRestockForecast as Forecast,
  type MedicationStock,
} from "@/lib/medication-stock";
import { isTablet } from "@/lib/medications";
import type { StockUnit } from "@/lib/types";
import { formatQuantity, unitLabel } from "@/lib/units";

// One shared clock for every medication. The server snapshot is stable so a
// cached home page never freezes the countdown or causes hydration mismatches.
const clockListeners = new Set<() => void>();
let clockTime: number | null = null;
let clockTimer: ReturnType<typeof setInterval> | null = null;
const getClock = () => clockTime;
const getServerClock = () => null;

function refreshClock() {
  clockTime = Date.now();
  clockListeners.forEach((listener) => listener());
}

function subscribeToClock(listener: () => void) {
  clockListeners.add(listener);
  if (clockTimer === null) {
    refreshClock();
    clockTimer = setInterval(refreshClock, 60_000);
    document.addEventListener("visibilitychange", refreshClock);
  }
  return () => {
    clockListeners.delete(listener);
    if (clockListeners.size === 0 && clockTimer !== null) {
      clearInterval(clockTimer);
      clockTimer = null;
      document.removeEventListener("visibilitychange", refreshClock);
    }
  };
}

const dateLabel = (date: string) => date.split("-").reverse().join("/");

export function MedicationRestockStatus({ forecast, unit }: { forecast: Forecast; unit: StockUnit }) {
  if (forecast.status === "unavailable" || forecast.status === "ended") {
    return (
      <div className="mt-2 text-sm text-muted-foreground">
        <p>
          {forecast.status === "ended" ? "Período de uso encerrado · sem previsão de nova compra." : forecast.message}
        </p>
      </div>
    );
  }

  const urgent = forecast.status === "estimated" && forecast.urgent;
  const Icon = urgent ? AlertTriangle : CalendarClock;
  return (
    <div data-urgent={urgent} className="mt-2 text-sm text-primary data-[urgent=true]:text-destructive">
      <p className="flex items-center gap-1 font-semibold">
        <Icon aria-hidden="true" size={16} />
        <strong>
          {forecast.status === "covered"
            ? "Estoque suficiente para o período"
            : forecast.overdue
              ? "Comprar agora · estoque estimado esgotado"
              : forecast.daysLeft === 0
                ? "Acaba hoje"
                : `${forecast.daysLeft === 1 ? "Acaba amanhã" : `Acaba em ${forecast.daysLeft} dias`}${urgent ? " · comprar em breve" : ""}`}
        </strong>
      </p>
      {forecast.status === "covered" ? (
        <p>
          Uso previsto até <time dateTime={forecast.endDate}>{dateLabel(forecast.endDate)}</time>.
        </p>
      ) : (
        <p>
          Comprar até{" "}
          <time dateTime={forecast.buyTime ? `${forecast.buyDate}T${forecast.buyTime}:00-03:00` : forecast.buyDate}>
            {dateLabel(forecast.buyDate)}
            {forecast.buyTime ? ` às ${forecast.buyTime}` : ""}
          </time>
          .
        </p>
      )}
      <p className="mt-1 text-xs">
        Estimativa: {formatQuantity(forecast.quantityPerDose, unit)} {unitLabel(unit)}/dose desde o último saldo de
        referência.
        {forecast.approximateTimes && " Horários não informados; previsão por dia."}
      </p>
    </div>
  );
}

export function MedicationRestockForecast({ item }: { item: MedicationStock }) {
  // A newly activated entry can be newer than the shared minute snapshot.
  // Refresh immediately so it is not mistaken for a future purchase.
  const referenceAt = item.stockReferenceAt ?? item.lastRestockedAt;
  useEffect(refreshClock, [referenceAt]);
  const now = useSyncExternalStore(subscribeToClock, getClock, getServerClock);
  if (!item.medication || !isTablet(item.medication)) return null;
  const forecast = now === null ? null : getMedicationRestockForecast(item, new Date(now));
  if (now === null)
    return (
      <div className="mt-2 text-sm text-muted-foreground">
        <p>Calculando próxima compra...</p>
      </div>
    );
  return forecast ? <MedicationRestockStatus forecast={forecast} unit={item.unit} /> : null;
}
