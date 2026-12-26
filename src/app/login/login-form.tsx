"use client";

import { useActionState } from "react";

import { loginAction } from "@/app/login/actions";
import { initialActionState } from "@/lib/action-state";

export function LoginForm() {
  const [state, formAction, pending] = useActionState(loginAction, initialActionState);

  return (
    <form action={formAction} className="stack-form">
      <label className="field-group">
        Senha de acesso
        <input type="password" name="password" autoComplete="current-password" required maxLength={512} />
      </label>
      {state.status === "error" && <p className="form-message error" role="alert">{state.message}</p>}
      <button type="submit" className="button button-primary" disabled={pending}>
        {pending ? "Entrando…" : "Entrar"}
      </button>
    </form>
  );
}
