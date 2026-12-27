"use server";

import { cookies } from "next/headers";

import { generalItemsCookie } from "@/lib/display-preferences";
import { requireAccess } from "@/lib/require-access";

export async function setShowGeneralItems(show: boolean) {
  await requireAccess();
  if (typeof show !== "boolean") return;

  (await cookies()).set(generalItemsCookie, show ? "1" : "0", {
    httpOnly: true,
    sameSite: "lax",
    secure: true,
    path: "/",
    maxAge: 365 * 24 * 60 * 60,
  });
}
