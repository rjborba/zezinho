"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { Field, Label, FieldDescription } from "@/components/ui/field";
import { useId, useState, type ReactNode } from "react";
import { Clock3, Package, Pill, type LucideIcon } from "lucide-react";
import { MedicationDosageFields } from "@/components/medication-dosage-fields";
import { MedicationScheduleFields } from "@/components/medication-schedule-fields";
import type { MedicationEditSection } from "@/lib/medication-edit-form";
import { formIntakeUnit, intakeLabel, INTAKE_UNITS, matchingStockUnit, PRODUCT_FORMS } from "@/lib/medications";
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

export function MedicationFields({
  medication,
  existingUnit,
  disabled,
  section,
  identification,
  children,
}: FieldsProps) {
  const id = useId();
  const intake = medication?.intake;
  const [frequency, setFrequency] = useState<MedicationDetails["posology"]["type"] | "">(
    medication?.posology.type ?? "",
  );
  const [amount, setAmount] = useState(String(intake?.amount ?? ""));
  const original = medication?.productForm ?? "";
  const [form, setForm] = useState(original);
  const [custom, setCustom] = useState(!!original && !PRODUCT_FORMS.includes(original));
  const derived = formIntakeUnit(form);
  const [selected, setSelected] = useState(intake?.unit ?? "");
  const [override, setOverride] = useState(!!intake && intake.unit !== formIntakeUnit(original));
  const intakeUnit = override || !derived ? selected : derived;
  const mismatch = derived && intakeUnit && derived !== intakeUnit;
  const [balance, setBalance] = useState("");
  const [manual, setManual] = useState(existingUnit !== undefined && intake?.stockMode !== "same");
  const [stockUnit, setStockUnit] = useState<StockUnit | "">(existingUnit ?? "");
  const [loss, setLoss] = useState(String(medication?.stockPerDose ?? ""));
  const [recordIntake, setRecordIntake] = useState(!medication || !!intake);

  function changeForm(next: string) {
    // Preserve a filled draft, including an explicit choice made before the form.
    if (intakeUnit && (amount || balance || selected || manual || existingUnit)) {
      setSelected(intakeUnit);
      setOverride(intakeUnit !== formIntakeUnit(next));
    }
    setForm(next);
  }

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
  const stockLabel = !unit ? "selecione a unidade" : unit === "ml" ? "mL" : unitLabel(unit);
  const consumptionLabel = countForm ? intakeUnit + (Number(confirmed) > 1 ? "s" : "") : stockLabel;

  return (
    <fieldset className="grid min-w-0 grid-cols-1 gap-4" disabled={disabled}>
      <legend className="sr-only">Informações do medicamento</legend>
      {showProduct && (
        <FormSection title="Medicamento" icon={Pill}>
          {identification}
          {(!section || section === "form") && (
            <Field>
              <Label htmlFor={id + "-form"}>Forma farmacêutica</Label>
              <NativeSelect
                id={id + "-form"}
                name={custom ? undefined : "productForm"}
                required={!existingUnit}
                value={custom ? "custom" : form}
                onChange={(event) => {
                  const value = event.target.value;
                  setCustom(value === "custom");
                  changeForm(value === "custom" ? "" : value);
                }}
              >
                <option value="">{existingUnit ? "Não informada" : "Selecione"}</option>
                {PRODUCT_FORMS.map((value) => (
                  <option key={value}>{value}</option>
                ))}
                <option value="custom">Outra forma</option>
              </NativeSelect>
              {custom && (
                <Input
                  aria-label="Forma personalizada"
                  name="productForm"
                  required
                  maxLength={60}
                  value={form}
                  onChange={(event) => changeForm(event.target.value)}
                />
              )}
              {medication && existingUnit && form !== original && (
                <div className="grid gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
                  <p role="status">
                    {mismatch && "A unidade registrada difere da forma escolhida. "}
                    {intakeLabel(medication) || "Tomada não registrada"} · Estoque em {unitLabel(existingUnit, "long")}.
                    {medication.stockPerDose !== undefined && (
                      <>
                        {" "}
                        Desconto de {formatQuantity(medication.stockPerDose, existingUnit)} {unitLabel(existingUnit)}{" "}
                        por tomada.
                      </>
                    )}{" "}
                    Para alterar esses valores, edite Posologia ou Estoque por dose.
                  </p>
                  <Label key={form} className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      required
                      name="confirmForm"
                      value="true"
                      className="size-5 shrink-0 accent-primary"
                    />
                    Confirmo a troca de forma mantendo a tomada e o desconto registrados.
                  </Label>
                </div>
              )}
            </Field>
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
                  <Label className="flex min-h-11 items-center gap-2 font-semibold">
                    <input
                      type="checkbox"
                      className="size-5 accent-primary"
                      checked={recordIntake}
                      onChange={(e) => setRecordIntake(e.target.checked)}
                    />
                    Informar quantidade por tomada
                  </Label>
                </div>
              )}
              {recordIntake && (
                <div className="grid gap-2">
                  <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] items-end gap-3">
                    <Field>
                      <Label htmlFor={id + "-amount"}>Quantidade por tomada</Label>
                      <Input
                        id={id + "-amount"}
                        name="intakeAmount"
                        {...amountProps}
                        aria-describedby={derived && !override ? id + "-suffix" : undefined}
                        value={amount}
                        onChange={(event) => setAmount(event.target.value)}
                      />
                    </Field>
                    {derived && !override ? (
                      <div id={id + "-suffix"} className="flex min-h-12 items-center font-semibold">
                        {derived}
                        {Number(amount) > 1 ? "s" : ""}
                        <input type="hidden" name="intakeUnit" value={derived} />
                      </div>
                    ) : (
                      <Field>
                        <Label htmlFor={id + "-unit"}>Unidade de administração</Label>
                        <NativeSelect
                          id={id + "-unit"}
                          name="intakeUnit"
                          required
                          value={intakeUnit}
                          onChange={(event) => setSelected(event.target.value)}
                        >
                          <option value="" disabled>
                            Selecione
                          </option>
                          {INTAKE_UNITS.map((value) => (
                            <option key={value}>{value}</option>
                          ))}
                        </NativeSelect>
                      </Field>
                    )}
                  </div>
                  {derived && (
                    <Label className="flex min-h-11 items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="size-5 shrink-0 accent-primary"
                        checked={override}
                        onChange={(event) => {
                          setSelected("");
                          setOverride(event.target.checked);
                        }}
                      />
                      Usar unidade diferente de {derived}
                    </Label>
                  )}
                  {mismatch && (
                    <p role="status" className="text-sm text-amber-900">
                      A unidade de administração difere da forma {form}. Confira a prescrição e o desconto de estoque.
                    </p>
                  )}
                  {intake && intakeUnit && intakeUnit !== intake.unit && (
                    <Label key={intakeUnit} className="flex items-start gap-2 text-sm text-amber-950">
                      <input type="checkbox" required className="size-5 shrink-0 accent-primary" />
                      Confirmo a troca de {intake.unit} para {intakeUnit} e revisei o desconto por tomada.
                    </Label>
                  )}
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
                <Label className="flex min-h-11 items-center gap-3 text-sm font-medium">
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
                </Label>
              )}
              {same ? (
                <input type="hidden" name="unit" value={unit} />
              ) : (
                <>
                  <p className="text-sm text-muted-foreground">
                    Informe o consumo real do estoque, incluindo perdas. A concentração não é convertida em saldo.
                  </p>
                  <div className="grid grid-cols-2 items-end gap-3">
                    <Field>
                      <Label htmlFor={id + "-stock"}>Unidade de estoque</Label>
                      <NativeSelect
                        id={id + "-stock"}
                        name="unit"
                        required
                        value={stockUnit}
                        onChange={(e) => setStockUnit(e.target.value as StockUnit)}
                      >
                        <option value="" disabled>
                          Selecione
                        </option>
                        {MEDICATION_STOCK_UNITS.map((value) => (
                          <option key={value} value={value}>
                            {unitLabel(value, "long")}
                          </option>
                        ))}
                      </NativeSelect>
                    </Field>
                    <Field>
                      <Label htmlFor={id + "-loss"}>Desconto por tomada</Label>
                      <Input
                        id={id + "-loss"}
                        name="stockPerDose"
                        {...amountProps}
                        value={loss}
                        onChange={(e) => setLoss(e.target.value)}
                      />
                    </Field>
                  </div>
                </>
              )}
              {unitChanged && unit && (
                <Label key={unit} className="flex gap-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
                  <input type="checkbox" required className="size-5 shrink-0 accent-primary" />
                  Confirmo a troca de {unitLabel(existingUnit)} para {unitLabel(unit)}. Entradas anteriores não serão
                  convertidas. Registre um ajuste para retomar a estimativa.
                </Label>
              )}
              <div
                role="status"
                className="rounded-xl bg-secondary p-3 text-sm leading-relaxed text-secondary-foreground"
              >
                {frequency === "free" ? (
                  "Uso livre, sem desconto automático ou previsão de reposição."
                ) : unit && Number(confirmed) > 0 ? (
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
                <Field>
                  <Label htmlFor={id + "-balance"}>
                    Saldo inicial ({countForm ? intakeUnit + "s" : stockLabel}){" "}
                    <span className="text-xs font-normal text-muted-foreground">opcional</span>
                  </Label>
                  <Input
                    value={balance}
                    onChange={(event) => setBalance(event.target.value)}
                    id={id + "-balance"}
                    name="initialStock"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    max="999999999"
                    step={unit && isCountUnit(unit) ? 1 : 0.001}
                  />
                  <FieldDescription>
                    Salvo como ajuste de agora. Sem saldo, a previsão aguarda uma entrada.
                  </FieldDescription>
                </Field>
              )}
            </>
          )}
        </FormSection>
      )}
    </fieldset>
  );
}
