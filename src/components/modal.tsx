"use client";

import { useEffect, useId, useRef, type ReactNode, type RefObject } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { X } from "lucide-react";

export function Modal({
  title,
  children,
  busy = false,
  fullscreen = false,
  compactHeader = false,
  closeLabel = "Fechar modal",
  variant = "default",
  onClose,
  fallbackFocus,
  initialFocus,
}: {
  title: string;
  children: ReactNode;
  busy?: boolean;
  fullscreen?: boolean;
  compactHeader?: boolean;
  closeLabel?: string;
  variant?: "default" | "create" | "details";
  onClose: () => void;
  fallbackFocus?: RefObject<HTMLElement | null>;
  initialFocus?: RefObject<HTMLElement | null>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    const opener = document.activeElement;
    const fallback = fallbackFocus?.current;
    dialog?.showModal();
    initialFocus?.current?.focus();
    return () => {
      dialog?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
      else if (fallback?.isConnected) fallback.focus();
    };
  }, [fallbackFocus, initialFocus]);

  return (
    <dialog
      ref={dialogRef}
      data-slot="dialog"
      className={cn(
        "m-auto max-h-[calc(100dvh-32px)] w-[min(620px,100vw-28px)] max-w-none overflow-y-auto overscroll-contain rounded-3xl border border-border bg-card text-foreground shadow-2xl backdrop:bg-[#101f177a] backdrop:backdrop-blur-[3px]",
        variant === "create" &&
          "max-h-[calc(100dvh-20px)] w-[min(680px,100vw-20px)] scroll-pt-24 scroll-pb-6 bg-canvas",
        variant === "details" &&
          "h-[calc(100dvh-20px)] max-h-[calc(100dvh-20px)] w-[calc(100vw-20px)] flex-col overflow-hidden rounded-[18px] open:flex sm:h-[min(720px,100dvh-32px)] sm:w-[min(840px,100vw-32px)]",
        fullscreen && "inset-0 m-0 h-dvh max-h-none w-full flex-col overflow-hidden rounded-none border-0 open:flex",
      )}
      aria-labelledby={titleId}
      aria-busy={busy}
      onKeyDown={(event) => {
        // Native showModal makes the rest of the document inert, but Chromium
        // can still tab out to its toolbar. Only wrap the innermost dialog.
        const dialog = event.currentTarget;
        if (event.key !== "Tab" || document.activeElement?.closest("dialog") !== dialog) return;
        const controls = Array.from(
          dialog.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea, summary, [tabindex]"),
        ).filter((node) => node.tabIndex >= 0 && !node.matches(":disabled") && node.getClientRects().length);
        const first = controls[0];
        const last = controls.at(-1);
        if (document.activeElement === (event.shiftKey ? first : last)) {
          event.preventDefault();
          (event.shiftKey ? last : first)?.focus();
        }
      }}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!busy) onClose();
      }}
      onClick={(event) => {
        if (busy || event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (
          event.clientX < bounds.left ||
          event.clientX > bounds.right ||
          event.clientY < bounds.top ||
          event.clientY > bounds.bottom
        )
          onClose();
      }}
    >
      <div
        className={
          compactHeader
            ? "absolute top-[max(8px,env(safe-area-inset-top))] right-[max(8px,env(safe-area-inset-right))] z-20"
            : "sticky top-0 z-20 flex shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4 py-3"
        }
      >
        <h2 id={titleId} className={compactHeader ? "sr-only" : "text-lg font-bold wrap-anywhere"}>
          {title}
        </h2>
        <Button
          variant="secondary"
          size="icon"
          className="rounded-full"
          type="button"
          aria-label={closeLabel}
          disabled={busy}
          onClick={onClose}
        >
          <X aria-hidden="true" size={22} />
        </Button>
      </div>
      <div
        className={cn(
          !fullscreen && "p-4 sm:p-5",
          variant === "details" && "flex min-h-0 flex-1 flex-col overflow-hidden p-0 sm:p-0",
          variant === "create" && "p-3",
          fullscreen &&
            "min-h-0 flex-1 overflow-auto overscroll-contain [padding:env(safe-area-inset-top)_env(safe-area-inset-right)_env(safe-area-inset-bottom)_env(safe-area-inset-left)]",
        )}
      >
        {children}
      </div>
    </dialog>
  );
}
