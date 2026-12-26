import { Suspense, type ReactNode } from "react";
import Image from "next/image";

import { connection } from "next/server";

import { logoutAction } from "@/app/login/actions";
import { requiresAccessPassword } from "@/lib/access";
import { BottomNav } from "@/components/bottom-nav";

async function LogoutControl() {
  await connection();
  if (!requiresAccessPassword()) return null;

  return (
    <form action={logoutAction} className="access-logout">
      <button className="button button-secondary" type="submit">Sair</button>
    </form>
  );
}

export function AppShell({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className={`app-frame${wide ? " app-frame-wide" : ""}`}>
      <header className="topbar">
        <div className="brand-banner">
          <div className="brand-identity">
            <div className="brand-portrait">
              <Image
                src="/zezinho-logo.png"
                alt=""
                width={96}
                height={96}
                priority
                aria-hidden="true"
              />
            </div>
            <strong>Zezinho</strong>
          </div>
          <Suspense><LogoutControl /></Suspense>
        </div>
      </header>
      <main className="page-content">{children}</main>
      <BottomNav />
    </div>
  );
}
