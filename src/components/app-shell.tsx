import { Button } from "@/components/ui/button";
import { Suspense, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { Settings } from "lucide-react";

import { connection } from "next/server";

import { logoutAction } from "@/app/login/actions";
import { requiresAccessPassword } from "@/lib/access";
import { BottomNav } from "@/components/bottom-nav";

async function LogoutControl() {
  await connection();
  if (!requiresAccessPassword()) return null;

  return (
    <form action={logoutAction}>
      <Button variant="secondary" type="submit">
        Sair
      </Button>
    </form>
  );
}

export function AppShell({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "mx-auto min-h-dvh max-w-[1180px]" : "mx-auto min-h-dvh max-w-[760px]"}>
      <header className="px-3.5 pt-[max(14px,env(safe-area-inset-top))] pb-2 sm:px-5">
        <div className="flex min-h-16 items-center gap-2 overflow-hidden rounded-[26px] border border-primary/10 bg-linear-135 from-[#e7f0e7] to-[#f3f6ef] pr-3 pl-1 shadow-[0_13px_32px_#28644317] sm:min-h-24 sm:gap-4 sm:pr-5 sm:pl-2">
          <div className="flex min-w-0 items-center gap-1.5 sm:gap-4 [&>strong]:text-[clamp(1.25rem,6vw,1.65rem)] [&>strong]:leading-none [&>strong]:tracking-[-0.045em] sm:[&>strong]:text-[2.15rem]">
            <div className="h-[62px] w-14 shrink-0 self-end overflow-hidden sm:size-[94px] [&>img]:size-full [&>img]:object-contain [&>img]:object-bottom">
              <Image src="/zezinho-logo.png" alt="" width={96} height={96} priority aria-hidden="true" />
            </div>
            <strong>Zezinho</strong>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <Button asChild variant="secondary" size="icon" className="rounded-xl">
              <Link href="/configuracoes" aria-label="Configurações" title="Configurações">
                <Settings aria-hidden="true" className="size-5" />
              </Link>
            </Button>
            <Suspense>
              <LogoutControl />
            </Suspense>
          </div>
        </div>
      </header>
      <main className="flex flex-col gap-5 px-3.5 pt-5 pb-[calc(112px+env(safe-area-inset-bottom))] sm:gap-7 sm:px-7">
        {children}
      </main>
      <BottomNav />
    </div>
  );
}
