"use client";

import { Button } from "@/components/ui/button";
import { Feedback } from "@/components/ui/feedback";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/field";
import { useActionState } from "react";

import { loginAction } from "@/app/login/actions";
import { initialActionState } from "@/lib/action-state";

export function LoginForm() {
  const [state, formAction, pending] = useActionState(loginAction, initialActionState);

  return (
    <form action={formAction} className="grid min-w-0 gap-4">
      <Label className="grid min-w-0 gap-2">
        Senha de acesso
        <Input type="password" name="password" autoComplete="current-password" required maxLength={512} />
      </Label>
      {state.status === "error" && (
        <Feedback status="error" role="alert">
          {state.message}
        </Feedback>
      )}
      <Button type="submit" variant="default" disabled={pending}>
        {pending ? "Entrando…" : "Entrar"}
      </Button>
    </form>
  );
}
