"use client";

import Link from "next/link";
import { CalendarDays, ChevronRight } from "lucide-react";
import { calendarNow, getNextMedicationGroup, type CalendarMedication } from "@/lib/medication-calendar";
import { useCurrentTime } from "@/lib/use-current-time";

export function TodaySummary({ items }: { items: CalendarMedication[] }) {
  const now = useCurrentTime();
  const today = now === null ? null : calendarNow(now);
  const next = today && getNextMedicationGroup(items, today);
  const upcoming = next && next.date === today?.date ? next : null;
  return (
    <Link
      href="/agenda"
      scroll={false}
      aria-haspopup="dialog"
      className="flex min-w-0 items-center gap-3 rounded-2xl border border-border bg-card p-4 shadow-xs transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-secondary text-primary">
        <CalendarDays aria-hidden size={23} />
      </span>
      <span className="grid min-w-0 flex-1 gap-1">
        <strong className="text-base font-bold tracking-tight">
          {upcoming ? `Próximo horário · ${upcoming.time}` : "Agenda de hoje"}
        </strong>
        <span className="line-clamp-2 text-sm text-muted-foreground wrap-anywhere">
          {!today
            ? "Ver horários"
            : upcoming
              ? upcoming.events.map((event) => event.name).join(" · ")
              : "Sem outros horários previstos hoje"}
        </span>
      </span>
      <ChevronRight size={20} aria-hidden className="shrink-0 text-primary" />
    </Link>
  );
}
