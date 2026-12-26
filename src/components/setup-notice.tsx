import { Database } from "lucide-react";

export function SetupNotice() {
  return (
    <aside className="flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950 [&>svg]:shrink-0">
      <Database aria-hidden="true" size={20} />
      <div>
        <strong>Dados de exemplo</strong>
        <p>Configure o PostgreSQL para salvar alterações.</p>
      </div>
    </aside>
  );
}
