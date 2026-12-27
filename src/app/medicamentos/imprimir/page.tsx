import { Button } from "@/components/ui/button";
import { Placeholder } from "@/components/ui/feedback";
import { Suspense } from "react";
import Link from "next/link";

import { MedicationPrintPreview } from "@/components/medication-print-preview";
import { MedicationPrintSheet } from "@/components/medication-print-sheet";
import { getInventory } from "@/lib/inventory";
import { medicationPrintRows } from "@/lib/medication-print";

export default function MedicationPrintPage() {
  return (
    <Suspense fallback={<Placeholder role="status">Preparando impressão...</Placeholder>}>
      <PrintContent />
    </Suspense>
  );
}

async function PrintContent() {
  const { items, error } = await getInventory("medicamento");
  if (error || !medicationPrintRows(items).length) {
    return (
      <main className="mx-auto flex w-full max-w-[760px] flex-col gap-5 px-3.5 pt-5 pb-[calc(112px+env(safe-area-inset-bottom))] sm:gap-7 sm:px-7">
        <h1 className="text-[clamp(1.7rem,7vw,2.2rem)] leading-tight font-bold tracking-[-0.045em]">
          Imprimir medicamentos
        </h1>
        <p
          className="rounded-2xl border border-primary/15 bg-secondary p-4 text-sm leading-relaxed text-secondary-foreground"
          role={error ? "alert" : "status"}
        >
          {error
            ? "Não foi possível carregar os medicamentos. Atualize a página para tentar novamente."
            : "Nenhum medicamento ativo para imprimir."}
        </p>
        <Button asChild variant="secondary">
          <Link href="/medicamentos">Voltar para Medicamentos</Link>
        </Button>
      </main>
    );
  }
  return (
    <MedicationPrintPreview>
      <MedicationPrintSheet items={items} generatedAt={new Date().toISOString()} />
    </MedicationPrintPreview>
  );
}
