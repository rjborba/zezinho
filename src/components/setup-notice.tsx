import { Database } from "lucide-react";

export function SetupNotice() {
  return (
    <aside className="setup-notice">
      <Database aria-hidden="true" size={20} />
      <div>
        <strong>Dados de exemplo</strong>
        <p>Configure o PostgreSQL para salvar alterações.</p>
      </div>
    </aside>
  );
}
