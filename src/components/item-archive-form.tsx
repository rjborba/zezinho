"use client";

import { useEffect } from "react";
import { useFormStatus } from "react-dom";
import { Archive, ArchiveRestore, LoaderCircle } from "lucide-react";

import { setItemArchivedAction } from "@/app/actions";
import { Button } from "@/components/ui/button";
import type { EditableItem } from "@/components/item-row";

export function ItemArchiveForm({
  item,
  disabled,
  compact = false,
  onSubmit,
  onPendingChange,
}: {
  item: EditableItem;
  disabled: boolean;
  compact?: boolean;
  onSubmit?: () => void;
  onPendingChange?: (pending: boolean) => void;
}) {
  return (
    <form action={setItemArchivedAction} onSubmit={onSubmit}>
      <input type="hidden" name="itemId" value={item.id} />
      <input type="hidden" name="shouldArchive" value={String(item.archivedAt === null)} />
      <ArchiveButton item={item} disabled={disabled} compact={compact} onPendingChange={onPendingChange} />
    </form>
  );
}

function ArchiveButton({
  item,
  disabled,
  compact,
  onPendingChange,
}: {
  item: EditableItem;
  disabled: boolean;
  compact: boolean;
  onPendingChange?: (pending: boolean) => void;
}) {
  const { pending } = useFormStatus();
  useEffect(() => onPendingChange?.(pending), [onPendingChange, pending]);
  const archived = item.archivedAt !== null;
  const Icon = archived ? ArchiveRestore : Archive;
  const label = archived ? "Desarquivar" : "Arquivar";

  return (
    <Button
      variant="outline"
      size={compact ? "icon" : "default"}
      className={archived ? "text-primary" : "text-muted-foreground"}
      type="submit"
      disabled={disabled || pending}
      aria-label={`${label} ${item.name}`}
      title={`${label} ${item.name}`}
    >
      {pending ? (
        <LoaderCircle className="animate-spin" aria-hidden="true" size={17} />
      ) : (
        <Icon aria-hidden="true" size={17} />
      )}
      <span className={compact ? "sr-only" : undefined}>{label}</span>
    </Button>
  );
}
