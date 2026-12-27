import type { Metadata } from "next";
import { Suspense } from "react";

import { AppShell } from "@/components/app-shell";
import { Card, CardContent } from "@/components/ui/card";
import { Placeholder } from "@/components/ui/feedback";
import { getShowGeneralItems } from "@/lib/display-preferences";
import { requireAccess } from "@/lib/require-access";
import { setShowGeneralItems } from "./actions";
import { GeneralItemsSwitch } from "./general-items-switch";

export const metadata: Metadata = { title: "Configurações" };

export default function SettingsPage() {
  return (
    <AppShell>
      <h1 className="px-0.5 text-[clamp(1.7rem,7vw,2.2rem)] leading-tight font-bold tracking-[-0.045em]">
        Configurações
      </h1>
      <Suspense fallback={<Placeholder role="status">Carregando configurações...</Placeholder>}>
        <DisplaySettings />
      </Suspense>
    </AppShell>
  );
}

async function DisplaySettings() {
  await requireAccess();
  const showGeneralItems = await getShowGeneralItems();

  return (
    <Card className="rounded-2xl border-border shadow-xs">
      <CardContent>
        <form action={setShowGeneralItems.bind(null, !showGeneralItems)}>
          <GeneralItemsSwitch checked={showGeneralItems} />
        </form>
      </CardContent>
    </Card>
  );
}
