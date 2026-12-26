"use client";

import { Package, Pill } from "lucide-react";
import type { RecordKind } from "@/lib/types";

export function RecordTypeChoice({ onSelect }: { onSelect: (kind: RecordKind) => void }) {
  return (
    <div className="grid gap-4 text-sm">
      <p>Primeiro, escolha o tipo:</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <button
          className="grid min-h-32 gap-2 rounded-2xl border border-border p-4 text-left text-primary hover:bg-secondary [&>span]:text-muted-foreground [&>strong]:text-base"
          type="button"
          onClick={() => onSelect("item")}
        >
          <Package aria-hidden="true" size={28} />
          <strong>Item</strong>
          <span>Produtos e materiais do dia a dia</span>
        </button>
        <button
          className="grid min-h-32 gap-2 rounded-2xl border border-border p-4 text-left text-primary hover:bg-secondary [&>span]:text-muted-foreground [&>strong]:text-base"
          type="button"
          onClick={() => onSelect("medicamento")}
        >
          <Pill aria-hidden="true" size={28} />
          <strong>Medicamento</strong>
          <span>Dosagem, posologia e período de uso</span>
        </button>
      </div>
    </div>
  );
}
