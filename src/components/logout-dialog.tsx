"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";

import { logoutAction } from "@/app/login/actions";
import { Modal } from "@/components/modal";
import { Button } from "@/components/ui/button";

export function LogoutDialog() {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const submitting = useRef(false);

  function close() {
    if (!pending && !submitting.current) setOpen(false);
  }

  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || submitting.current) return;

    submitting.current = true;
    startTransition(async () => {
      try {
        await logoutAction();
      } finally {
        submitting.current = false;
      }
    });
  }

  return (
    <>
      <Button
        variant="secondary"
        type="button"
        aria-haspopup="dialog"
        onClick={(event) => {
          event.currentTarget.focus();
          setOpen(true);
        }}
      >
        Sair
      </Button>
      {open && (
        <Modal title="Sair do Zezinho?" busy={pending} onClose={close} initialFocus={cancelRef}>
          <form className="flex flex-wrap justify-end gap-2" onSubmit={confirm}>
            <Button ref={cancelRef} variant="secondary" type="button" onClick={close} disabled={pending}>
              Cancelar
            </Button>
            <Button variant="destructive" type="submit" disabled={pending}>
              {pending ? "Saindo…" : "Sair"}
            </Button>
          </form>
        </Modal>
      )}
    </>
  );
}
