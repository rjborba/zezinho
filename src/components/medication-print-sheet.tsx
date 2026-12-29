import { Clock3, Pill } from "lucide-react";

import { SpecialControlBadge } from "@/components/special-control-badge";
import { medicationPrintGroups, medicationPrintRows, type PrintableMedication } from "@/lib/medication-print";
import { formatDate } from "@/lib/units";

export function MedicationPrintSheet({ items, generatedAt }: { items: PrintableMedication[]; generatedAt: string }) {
  const rows = medicationPrintRows(items);
  const groups = medicationPrintGroups(items);

  return (
    <>
      <header className="mb-3 border-b-2 border-[#2b6049] pb-[15px] [&>p]:mt-2 [&>p]:text-[8pt] [&>p]:text-[#63736a]">
        <div className="flex items-center gap-1.5 text-[10pt] font-bold text-[#2b6049] [&>span]:ml-auto [&>span]:text-[7pt] [&>span]:font-medium [&>span]:tracking-[0.13em] [&>span]:text-[#63736a] [&>span]:uppercase">
          <Pill size={16} aria-hidden="true" /> Zezinho <span>Rotina de cuidados</span>
        </div>
        <div className="mt-3 flex items-center justify-between gap-4 [&>h1]:text-[23pt] [&>h1]:leading-tight [&>h1]:font-bold [&>h1]:tracking-tight [&>h1]:text-[#203e30] [&>span]:shrink-0 [&>span]:rounded-full [&>span]:border [&>span]:border-border [&>span]:px-2 [&>span]:py-1 [&>span]:text-[8pt]">
          <h1>Medicamentos por horário</h1>
          <span>
            {rows.length} {rows.length === 1 ? "medicamento" : "medicamentos"}
          </span>
        </div>
        <p>
          Horários de Recife <span>·</span> Atualizado em {formatDate(generatedAt)}
        </p>
      </header>
      <div
        className="mb-2 grid grid-cols-[44%_56%] text-[7pt] font-bold tracking-wide text-[#63736a] uppercase [&>span]:pl-2.5"
        aria-hidden="true"
      >
        <span>Medicamento · forma · concentração · marca</span>
        <span>Como tomar · posologia e orientações</span>
      </div>
      {groups.map((group) => (
        <section className="[&+section]:mt-3" key={group.time} aria-label={group.time || "Sem horário definido"}>
          <header className="flex items-center justify-between gap-3 rounded-md border border-border border-l-[3px] border-l-[#2b6049] bg-[#edf4ef] px-2.5 py-[7px] [&>h2]:flex [&>h2]:items-center [&>h2]:gap-2 [&>h2]:text-[13pt] [&>h2]:leading-tight [&>h2]:font-bold [&>h2]:text-[#254e39] [&>span]:text-[8pt] [&>span]:text-[#4f6657]">
            <h2>
              <Clock3 size={15} aria-hidden="true" />
              {group.time || "Sem horário definido"}
            </h2>
            <span>
              {group.rows.length} {group.rows.length === 1 ? "medicamento" : "medicamentos"}
            </span>
          </header>
          <table className="w-full table-fixed border-collapse text-left [&_tr>*]:border-b [&_tr>*]:border-border [&_tr>*]:px-2.5 [&_tr>*]:py-2 [&_tr>*]:align-top [&_th]:font-normal">
            <caption className="sr-only">
              Medicamentos {group.time ? `às ${group.time}` : "sem horário definido"}
            </caption>
            <colgroup>
              <col className="w-[44%]" />
              <col className="w-[56%]" />
            </colgroup>
            <thead className="sr-only">
              <tr>
                <th scope="col">Medicamento, forma e concentração</th>
                <th scope="col">Como tomar</th>
              </tr>
            </thead>
            <tbody>
              {group.rows.map((row, index) => (
                <tr key={`${row.id}-${index}`}>
                  <th scope="row">
                    <strong className="text-[10pt] leading-tight font-bold">{row.name}</strong>
                    {(row.productForm || row.dosage) && (
                      <span className="ml-1.5 text-[9pt] text-[#3e5548]">
                        {[row.productForm, row.dosage].filter(Boolean).join(" · ")}
                      </span>
                    )}
                    <span className="mt-[3px] block text-[9pt] leading-tight font-semibold text-[#3e5548]">
                      {row.commercialNames === "Não informado" ? "Nome comercial não informado" : row.commercialNames}
                    </span>
                    <SpecialControlBadge
                      required={row.requiresSpecialControl}
                      className="mt-[3px] border-[#89958b] bg-[#f3f4f2] px-1.5 py-px text-[7pt] text-[#233e2d]"
                    />
                  </th>
                  <td>
                    <div className="flex flex-wrap items-baseline gap-x-2 text-[9pt] [&>span]:text-[#4a5c50]">
                      {row.amountPerDose && <strong>{row.amountPerDose}</strong>}
                      <span>Via: {row.route}</span>
                    </div>
                    <span className="mt-0.5 block text-[8pt] text-[#4a5c50]">{row.posology}</span>
                    {row.instructions && (
                      <span className="mt-[3px] block text-[9pt] whitespace-pre-wrap">{row.instructions}</span>
                    )}
                    {row.timingNote && row.timingNote !== "Sem horário fixo" && (
                      <span className="mt-[3px] block text-[8pt] font-bold text-[#805326]">
                        {row.timingNote === "Não informado" ? "Horário não informado" : row.timingNote}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
      <footer className="mt-4 flex items-center justify-between gap-3 border-t border-border pt-2 text-[7pt] text-[#63736a]">
        <span>Zezinho · Plano de medicamentos</span>
        <span>Orientações conforme cadastradas</span>
      </footer>
    </>
  );
}
