"use server";

import { isIP } from "node:net";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import {
  checkAccessPassword,
  createAccessSession,
  hasAccessSettings,
  requiresAccessPassword,
  sessionCookie,
  sessionCookieOptions,
  sessionDuration,
} from "@/lib/access";
import type { ActionState } from "@/lib/action-state";

const attemptWindow = 10 * 60 * 1000;
const maxAttempts = 8;
const maxClients = 4096;
const attempts = new Map<string, { count: number; expiresAt: number }>();

function recordAttempt(client: string) {
  const now = Date.now();
  for (const [key, attempt] of attempts) {
    if (attempt.expiresAt <= now) attempts.delete(key);
  }
  const attempt = attempts.get(client);
  if (attempt) {
    if (attempt.count >= maxAttempts) return false;
    attempt.count++;
    return true;
  }

  if (attempts.size >= maxClients) return false;
  attempts.set(client, { count: 1, expiresAt: now + attemptWindow });
  return true;
}

export async function loginAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  if (!hasAccessSettings()) {
    return { status: "error", message: "O acesso ainda não foi configurado." };
  }

  // Traefik supplies the connecting address at the end of the forwarded chain.
  const forwarded = (await headers()).get("x-forwarded-for")?.split(",").at(-1)?.trim() ?? "";
  const client = isIP(forwarded) ? forwarded : "unknown";
  if (!recordAttempt(client)) {
    return { status: "error", message: "Muitas tentativas. Aguarde alguns minutos e tente de novo." };
  }

  const password = formData.get("password");
  if (typeof password !== "string" || !await checkAccessPassword(password)) {
    return { status: "error", message: "Senha incorreta." };
  }

  attempts.delete(client);
  (await cookies()).set(sessionCookie, createAccessSession(), {
    ...sessionCookieOptions,
    maxAge: sessionDuration,
  });
  redirect("/");
}

export async function logoutAction() {
  if (requiresAccessPassword()) {
    (await cookies()).set(sessionCookie, "", { ...sessionCookieOptions, maxAge: 0 });
  }
  redirect("/login");
}
