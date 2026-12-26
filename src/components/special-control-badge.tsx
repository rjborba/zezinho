import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export function SpecialControlBadge({ required, className }: { required: boolean; className?: string }) {
  if (!required) return null;
  return (
    <Badge
      variant="outline"
      className={cn(
        "max-w-full rounded-md border-amber-300 bg-amber-50 text-[0.68rem] font-semibold whitespace-normal text-amber-950",
        className,
      )}
      data-badge="special-control"
    >
      Controle especial
    </Badge>
  );
}
