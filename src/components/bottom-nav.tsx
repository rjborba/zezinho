"use client";

import Link from "next/link";
import { CalendarDays, Home } from "lucide-react";
import { usePathname } from "next/navigation";

export function BottomNav() {
  const isHome = usePathname() === "/";

  return (
    <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-white/95 px-[max(14px,env(safe-area-inset-left,0px),env(safe-area-inset-right,0px))] pt-2 pb-[max(8px,env(safe-area-inset-bottom))] backdrop-blur-lg sm:px-3">
      <nav
        className="mx-auto flex w-full max-w-[640px] items-center"
        aria-label="Navegação principal"
      >
        <Link
          href="/"
          prefetch={!isHome}
          className="flex min-h-[57px] min-w-11 flex-1 flex-col items-center justify-center gap-1 rounded-[14px] px-0.5 text-center text-[clamp(0.61rem,2.55vw,0.74rem)] leading-tight font-semibold text-muted-foreground aria-[current=page]:bg-secondary aria-[current=page]:text-secondary-foreground"
          aria-current={isHome ? "page" : undefined}
        >
          <Home aria-hidden="true" size={22} strokeWidth={isHome ? 2.4 : 2} />
          <span>Hoje</span>
        </Link>
        <Link
          className="ml-2 flex min-h-[57px] w-[58px] shrink-0 flex-col items-center justify-center gap-1 rounded-2xl bg-primary text-[0.67rem] font-bold text-white shadow-sm hover:bg-secondary-foreground sm:ml-4 sm:w-[76px]"
          aria-label="Ver agenda"
          href="/agenda"
          prefetch={false}
          scroll={false}
          aria-haspopup="dialog"
        >
          <CalendarDays aria-hidden="true" size={22} />
          <span>Agenda</span>
        </Link>
      </nav>
    </div>
  );
}
