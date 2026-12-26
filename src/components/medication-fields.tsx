"use client";

import { useId, useState, type ReactNode } from "react";
import { Clock3, Package, Pill, type LucideIcon } from "lucide-react";
import { MedicationDosageFields } from "@/components/medication-dosage-fields";
import { MedicationScheduleFields } from "@/components/medication-schedule-fields";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { MedicationEditSection } from "@/lib/medication-edit-form";
import { INTAKE_UNITS, matchingStockUnit } from "@/lib/medications";
import { MEDICATION_STOCK_UNITS, type MedicationDetails, type StockUnit } from "@/lib/types";
import { formatQuantity, isCountUnit, unitLabel } from "@/lib/units";

function FormSection({ title, icon: Icon, children }: { title: string; icon: LucideIcon; children: ReactNode }) {
  return (
    <Card className="min-w-0 gap-4 rounded-2xl border-border py-4 shadow-xs sm:py-5">
      <CardHeader className="px-4 sm:px-5">
        <CardTitle>
          <h3 className="flex items-center gap-2 text-lg font-bold tracking-tight text-secondary-foreground">
            <span className="grid size-9 place-items-center rounded-xl bg-secondary">
              <Icon size={19} aria-hidden />
            </span>
            {title}
          </h3>
        </CardTitle>
      </CardHeader>
      <CardContent className="grid min-w-0 grid-cols-1 gap-4 px-4 sm:px-5">{children}</CardContent>
    </Card>
  );
}

type FieldsProps = {
  medication?: MedicationDetails | null;
  existingUnit?: StockUnit;
  disabled: boolean;
  section?: MedicationEditSection;
  identification: ReactNode;
  children: ReactNode;
};

const amountProps = {
  type: "number",
  min: "0.001",
  max: "999999999",
  step: "0.001",
  inputMode: "decimal",
  required: true,
} as const;

export function MedicationFields({ medication, existingUnit, disabled, section, identification, children }: FieldsProps) {
  const id = useId();
  const intake = medication?.intake;
  const [frequency, setFrequency] = useState(medication?.posology.type ?? "daily");
  const [amount, setAmount] = useState(String(intake?.amount ?? ""));
  const [intakeUnit, setIntakeUnit] = useState(intake?.unit ?? "");
  const [manual, setManual] = useState(existingUnit !== undefined && intake?.stockMode !== "same");
  const [stockUnit, setStockUnit] = useState<StockUnit>(existingUnit ?? "unidade");
  const [loss, setLoss] = useState(String(medication?.stockPerDose ?? ""));
  const [recordIntake, setRecordIntake] = useState(!medication || !!intake);
  const match = matchingStockUnit(intakeUnit);
  const same = recordIntake && !manual && match !== null;
  const unit = same ? match : stockUnit;
  const unitChanged = existingUnit && unit !== existingUnit;
  const editingStock = !section || section === "stock" || section === "posology";
  const showProduct = !section || ["name", "form", "dosage", "names", "specialControl"].includes(section);
  const showSchedule = !section || ["posology", "route", "period"].includes(section);
  const unconfigured = medication && medication.stockPerDose === undefined;
  const keepPending = unconfigured && section === "posology" && !recordIntake;
  const confirmed = same ? amount : loss;
  const countForm = same && unit === "unidade";
  const stockLabel = unit === "ml" ? "mL" : unitLabel(unit);
  const consumptionLabel = countForm ? intakeUnit + (Number(confirmed) > 1 ? "s" : "") : stockLabel;

  return (
    <fieldset className="medication-fields grid grid-cols-1 gap-4" disabled={disabled}>
      <legend className="sr-only">Informações do medicamento</legend>
      {showProduct && (
        <FormSection title="Medicamento" icon={Pill}>
          {identification}
          {(!section || section === "form") && (
            <div className="field-group">
              <label htmlFor={id + "-form"}>Forma farmacêutica</label>
              <Input
                id={id + "-form"}
                name="productForm"
                defaultValue={medication?.productForm}
                maxLength={60}
                placeholder="Ex.: comprimido, solução"
                required={!existingUnit}
              />
            </div>
          )}
          {(!section || section === "dosage") && <MedicationDosageFields medication={medication} />}
          {children}
        </FormSection>
      )}

      {(showSchedule || editingStock) && (
        <FormSection title="Posologia" icon={Clock3}>
          {editingStock && (
            <>
              {medication && !intake && (
                <div className="grid gap-1 text-sm">
                  <p className="text-muted-foreground">Tomada não registrada. O estoque é configurado separadamente.</p>
                  <label className="flex min-h-11 items-center gap-2 font-semibold">
                    <input
                      type="checkbox"
                      className="size-5 accent-primary"
                      checked={recordIntake}
                      onChange={(e) => setRecordIntake(e.target.checked)}
                    />
                    Informar quantidade por tomada
                  </label>
                </div>
              )}
              {recordIntake && (
                <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] items-end gap-3">
                  <div className="field-group">
                    <label htmlFor={id + "-amount"}>Quantidade por tomada</label>
                    <Input
                      id={id + "-amount"}
                      name="intakeAmount"
                      {...amountProps}
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                    />
                  </div>
                  <div className="field-group">
                    <label htmlFor={id + "-unit"}>Unidade de administração</label>
                    <select
                      id={id + "-unit"}
                      name="intakeUnit"
                      required
                      value={intakeUnit}
                      onChange={(e) => setIntakeUnit(e.target.value)}
                    >
                      <option value="" disabled>
                        Selecione
                      </option>
                      {INTAKE_UNITS.map((value) => (
                        <option key={value}>{value}</option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </>
          )}
          {showSchedule && (
            <MedicationScheduleFields
              medication={medication}
              section={section}
              posologyType={frequency}
              setPosologyType={setFrequency}
            />
          )}
        </FormSection>
      )}

      {editingStock && (
        <FormSection title="Estoque" icon={Package}>
          {unconfigured && <p className="font-semibold text-amber-900">Confirme a quantidade por tomada</p>}
          {keepPending ? (
            <p className="text-sm text-muted-foreground">
              O estoque continuará sem previsão. Edite Estoque por dose para configurar.
            </p>
          ) : (
            <>
              {recordIntake && <input type="hidden" name="stockMode" value={same ? "same" : "manual"} />}
              {match && recordIntake && (
                <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
                  <input
                    type="checkbox"
                    className="size-5 shrink-0 accent-primary"
                    checked={manual}
                    onChange={(e) => {
                      setManual(e.target.checked);
                      if (!existingUnit) setStockUnit(match);
                    }}
                  />
                  Desconto diferente, perda ou descarte
                </label>
              )}
              {same ? (
                <input type="hidden" name="unit" value={unit} />
              ) : (
                <>
                  <p className="text-sm text-muted-foreground">
                    Informe o consumo real do estoque, incluindo perdas. A concentração não é convertida em saldo.
                  </p>
                  <div className="grid grid-cols-2 items-end gap-3">
                    <div className="field-group">
                      <label htmlFor={id + "-stock"}>Unidade de estoque</label>
                      <select
                        id={id + "-stock"}
                        name="unit"
                        value={stockUnit}
                        onChange={(e) => setStockUnit(e.target.value as StockUnit)}
                      >
                        {MEDICATION_STOCK_UNITS.map((value) => (
                          <option key={value} value={value}>
                            {unitLabel(value, "long")}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field-group">
                      <label htmlFor={id + "-loss"}>Desconto por tomada</label>
                      <Input
                        id={id + "-loss"}
                        name="stockPerDose"
                        {...amountProps}
                        value={loss}
                        onChange={(e) => setLoss(e.target.value)}
                      />
                    </div>
                  </div>
                </>
              )}
              {unitChanged && (
                <label key={unit} className="flex gap-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
                  <input type="checkbox" required className="size-5 shrink-0 accent-primary" />
                  Confirmo a troca de {unitLabel(existingUnit)} para {unitLabel(unit)}. Entradas anteriores não serão
                  convertidas. Registre um ajuste para retomar a estimativa.
                </label>
              )}
              <div role="status" className="rounded-xl bg-secondary p-3 text-sm leading-relaxed text-secondary-foreground">
                {frequency === "free" ? (
                  "Uso livre, sem desconto automático ou previsão de reposição."
                ) : Number(confirmed) > 0 ? (
                  <>
                    Desconto estimado de{" "}
                    <strong>
                      {formatQuantity(Number(confirmed), unit)} {consumptionLabel}
                    </strong>{" "}
                    por tomada agendada.
                  </>
                ) : (
                  "Aguardando quantidade e unidade para estimar o consumo."
                )}
              </div>
              {!existingUnit && (
                <div className="field-group">
                  <label htmlFor={id + "-balance"}>
                    Saldo inicial ({countForm ? intakeUnit + "s" : stockLabel}){" "}
                    <span className="optional-label">opcional</span>
                  </label>
                  <Input
                    key={unit}
                    id={id + "-balance"}
                    name="initialStock"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    max="999999999"
                    step={isCountUnit(unit) ? 1 : 0.001}
                  />
                  <p className="field-hint">Salvo como ajuste de agora. Sem saldo, a previsão aguarda uma entrada.</p>
                </div>
              )}
            </>
          )}
        </FormSection>
      )}
    </fieldset>
  );
}
