import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { hasAccessSession, requiresAccessPassword, sessionCookie } from "@/lib/access";

export async function requireAccess() {
  if (!requiresAccessPassword()) return;

  const session = (await cookies()).get(sessionCookie)?.value;
  if (!hasAccessSession(session)) redirect("/login");
}
