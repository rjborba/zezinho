import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Feedback({ className, status, ...props }: ComponentProps<"p"> & { status: string }) {
  return (
    <p
      role="status"
      className={cn(
        "flex items-center gap-2 rounded-xl p-3 text-sm font-medium wrap-anywhere [&>svg]:shrink-0",
        status === "error" ? "bg-red-50 text-destructive" : "bg-secondary text-secondary-foreground",
        className,
      )}
      {...props}
    />
  );
}

export function Placeholder({ className, ...props }: ComponentProps<"p">) {
  return (
    <p
      className={cn(
        "rounded-2xl border border-dashed border-input bg-card p-5 text-center text-sm text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}
