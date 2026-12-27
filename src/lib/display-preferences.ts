import "server-only";

import { cookies } from "next/headers";

export const generalItemsCookie = "zezinho_show_general_items";

export function showGeneralItemsForCookie(value: string | undefined) {
  return value !== "0";
}

export async function getShowGeneralItems() {
  return showGeneralItemsForCookie((await cookies()).get(generalItemsCookie)?.value);
}
