// Shared Tailwind compositions for elements with different native semantics.
export const detailIcon =
  "inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-secondary text-secondary-foreground";
export const detailNote = "mt-2 text-[0.78rem] leading-normal text-muted-foreground whitespace-pre-wrap wrap-anywhere";
export const detailTrigger =
  "text-left wrap-anywhere after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:rounded-xl focus-visible:after:outline-3 focus-visible:after:-outline-offset-3 focus-visible:after:outline-ring";
export const errorNotice = "rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-destructive";
export const formActions = "flex items-stretch gap-2 [&>button]:min-w-0 [&>button]:px-2 [&>button:first-child]:flex-1";
export const itemAvatar =
  "grid size-11 shrink-0 place-items-center rounded-xl bg-[#f1eadc] text-lg font-bold text-[#705428]";
export const listSurface =
  "divide-y divide-border rounded-[22px] border border-border bg-card shadow-xs [&>:first-child]:rounded-t-[21px] [&>:last-child]:rounded-b-[21px]";
export const quantityGroup =
  "flex items-center gap-2 rounded-xl border border-input bg-card pr-3 text-sm text-muted-foreground focus-within:ring-2 focus-within:ring-ring [&>input]:border-0 [&>input]:text-foreground [&>input]:shadow-none [&>input]:ring-0";
export const sectionHeading =
  "mb-3 flex items-center justify-between gap-3 px-0.5 [&_h2]:text-lg [&_h2]:font-bold [&_h2]:tracking-tight [&_p]:text-[0.82rem] [&_p]:text-muted-foreground [&>a]:shrink-0 [&>a]:text-sm [&>a]:font-semibold [&>a]:text-primary";

export const urgencyColors = {
  week: "bg-[#fffcf0] text-[#675316] [--edge:#f0dfa0]",
  soon: "bg-[#ffe39a] text-[#60400b] [--edge:#ce910d]",
  critical: "bg-[#fce2df] text-[#9b2520] [--edge:#c73c32]",
};
