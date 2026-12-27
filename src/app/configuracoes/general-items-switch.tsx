"use client";

import { useFormStatus } from "react-dom";

import { Button } from "@/components/ui/button";

export function GeneralItemsSwitch({ checked }: { checked: boolean }) {
  const { pending } = useFormStatus();

  return (
    <>
      <Button
        type="submit"
        variant="ghost"
        role="switch"
        aria-checked={checked}
        aria-disabled={pending || undefined}
        aria-describedby="general-items-description"
        className="flex w-full justify-between gap-3 px-2 text-left text-base aria-disabled:opacity-60"
        onClick={(event) => { if (pending) event.preventDefault(); }}
      >
        Mostrar itens gerais
        <span
          aria-hidden="true"
          className="flex h-7 w-12 shrink-0 items-center rounded-full border border-muted-foreground bg-muted px-1 transition-colors motion-reduce:transition-none data-[checked=true]:justify-end data-[checked=true]:border-primary data-[checked=true]:bg-primary"
          data-checked={checked}
        >
          <span className="size-4 rounded-full bg-muted-foreground data-[checked=true]:bg-primary-foreground" data-checked={checked} />
        </span>
      </Button>
      <p id="general-items-description" className="mt-2 px-2 text-sm text-muted-foreground">
        Desligue para ver apenas medicamentos no Zezinho. A preferência vale neste navegador e pode ser
        revertida a qualquer momento. Seus dados e permissões continuam os mesmos.
      </p>
      <span className="sr-only" role="status">{pending ? "Salvando preferência…" : ""}</span>
    </>
  );
}
