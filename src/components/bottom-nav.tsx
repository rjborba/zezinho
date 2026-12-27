"use client";

import Link from "next/link";
import { Boxes, CalendarDays, Home, PackagePlus, Pill, Settings } from "lucide-react";
import { usePathname } from "next/navigation";

const links = [
  { href: "/", label: "Hoje", icon: Home },
  { href: "/itens", label: "Itens", icon: Boxes, generalItems: true },
  { href: "/medicamentos", label: "Medicamentos", icon: Pill },
  { href: "/entradas", label: "Entrada", icon: PackagePlus },
  { href: "/configuracoes", label: "Configurações", icon: Settings },
];

export function BottomNav({ showGeneralItems }: { showGeneralItems: boolean }) {
  const pathname = usePathname();
  const visibleLinks = links.filter((link) => showGeneralItems || !link.generalItems);

  return (
    <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-white/95 px-1.5 pt-2 pb-[max(8px,env(safe-area-inset-bottom))] backdrop-blur-lg sm:px-3">
      <div className="mx-auto flex w-full max-w-[640px] items-center gap-2 sm:gap-4">
        <nav
          className="flex min-w-0 flex-1"
          aria-label="Navegação principal"
        >
          {visibleLinks.map(({ href, label, icon: Icon }) => {
            const isActive = href === "/" ? pathname === "/" : pathname.startsWith(href);

            return (
              <Link
                key={href}
                href={href}
                prefetch
                className="flex min-h-[57px] min-w-11 flex-1 flex-col items-center justify-center gap-1 rounded-[14px] px-0.5 text-center text-[clamp(0.61rem,2.55vw,0.74rem)] leading-tight font-semibold text-muted-foreground data-[wide=true]:flex-2 aria-[current=page]:bg-secondary aria-[current=page]:text-secondary-foreground [&>span]:max-w-full [&>span]:wrap-anywhere"
                data-wide={href === "/medicamentos" || href === "/configuracoes"}
                aria-current={isActive ? "page" : undefined}
              >
                <Icon aria-hidden="true" size={22} strokeWidth={isActive ? 2.4 : 2} />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="flex-none">
          <Link
            className="flex min-h-[57px] w-[58px] flex-col items-center justify-center gap-1 rounded-2xl bg-primary text-[0.67rem] font-bold text-white shadow-sm hover:bg-secondary-foreground sm:w-[76px]"
            aria-label="Ver agenda"
            href="/agenda"
            scroll={false}
            aria-haspopup="dialog"
          >
            <CalendarDays aria-hidden="true" size={22} />
            <span>Agenda</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
