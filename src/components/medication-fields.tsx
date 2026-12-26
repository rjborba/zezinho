"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { Field, Label, FieldDescription } from "@/components/ui/field";
import { useId, useState, type ReactNode } from "react";
import { Clock3, Pill, type LucideIcon } from "lucide-react";
import { MedicationDosageFields } from "@/components/medication-dosage-fields";
import { MedicationScheduleFields } from "@/components/medication-schedule-fields";
import type { MedicationEditSection } from "@/lib/medication-edit-form";
import { formIntakeUnit, intakeLabel, isTablet, PRODUCT_FORMS } from "@/lib/medications";
import { MEDICATION_STOCK_UNITS, type MedicationDetails, type StockUnit } from "@/lib/types";
import { medicationStockPerDose } from "@/lib/medication-stock";
import { formatQuantity, unitLabel } from "@/lib/units";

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
  const [manualUnit, setManualUnit] = useState("");
  const [amount, setAmount] = useState(intake?.unit === "comprimido" ? String(intake.amount) : "");
  const original = medication?.productForm ?? "";
  const [form, setForm] = useState(original);
  const [custom, setCustom] = useState(!!original && !PRODUCT_FORMS.includes(original));
  const tablet = isTablet({ productForm: form, intake });
  const derived = formIntakeUnit(form);
  const mismatch = intake && derived && derived !== intake.unit;
  const pending = !!medication && (!existingUnit || !medicationStockPerDose(medication, existingUnit));
  const [review, setReview] = useState(false);
  const [manual, setManual] = useState(
    intake?.stockMode === "manual" ||
      (!!existingUnit && existingUnit !== "unidade") ||
      (pending && medication?.stockPerDose !== undefined),
  );
  const [loss, setLoss] = useState(String(medication?.stockPerDose ?? ""));
  const showProduct = !section || ["name", "form", "dosage", "names", "specialControl"].includes(section);
  const showSchedule = !section || ["posology", "route", "period"].includes(section);
  const unit = existingUnit ?? "unidade";
  const mapping = medication && (
    <p className="text-sm wrap-anywhere">
      {intakeLabel(medication) || "Tomada não registrada"} · Estoque em {unitLabel(unit, "long")}.
      {medication.stockPerDose !== undefined && (
        <>
          {" "}
          Desconto registrado de {formatQuantity(medication.stockPerDose, unit)} {unitLabel(unit)} por tomada.
        </>
      )}
    </p>
  );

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
                  setForm(value === "custom" ? "" : value);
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
                  onChange={(event) => setForm(event.target.value)}
                />
              )}
              {medication && existingUnit && form !== original && (
                <div className="grid gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
                  {mismatch && <p role="status">A unidade registrada difere da forma escolhida.</p>}
                  {mapping}
                  <p>
                    O saldo e o histórico serão mantidos sem conversão.{" "}
                    {tablet ? "Revise a tomada em Posologia." : "O controle será manual em Entradas."}
                  </p>
                  <Label key={form} className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      required
                      name="confirmForm"
                      value="true"
                      className="size-5 shrink-0 accent-primary"
                    />
                    Confirmo a troca de forma sem alterar os valores registrados.
                  </Label>
                </div>
              )}
            </Field>
          )}
          {(!section || section === "dosage") && <MedicationDosageFields medication={medication} tablet={tablet} />}
          {children}
          {!section &&
            !existingUnit &&
            (tablet ? (
              <input type="hidden" name="unit" value="unidade" />
            ) : (
              <Field>
                <Label htmlFor={id + "-stock"}>Unidade para compras e ajustes</Label>
                <NativeSelect
                  id={id + "-stock"}
                  name="unit"
                  required
                  value={manualUnit}
                  onChange={(event) => setManualUnit(event.target.value)}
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
            ))}
          {!section && existingUnit && <input type="hidden" name="unit" value={existingUnit} />}
          {!section && <FieldDescription>Registre o saldo inicial em Entradas → Ajustar estoque.</FieldDescription>}
        </FormSection>
      )}

      {showSchedule && (
        <FormSection title="Posologia" icon={Clock3}>
          {tablet && (!section || section === "posology") && (
            <>
              {pending && (
                <div className="grid gap-2 rounded-xl bg-secondary p-3">
                  {mapping}
                  <Label className="flex min-h-11 items-center gap-2">
                    <input
                      type="checkbox"
                      className="size-5 shrink-0 accent-primary"
                      name="confirmMapping"
                      value="true"
                      checked={review}
                      onChange={(e) => setReview(e.target.checked)}
                    />
                    Revisar e confirmar a tomada em comprimidos e o desconto
                  </Label>
                  {!review && (
                    <FieldDescription>
                      Os valores registrados serão preservados sem cálculo automático.
                    </FieldDescription>
                  )}
                </div>
              )}
              {(!pending || review) && (
                <>
                  <Field>
                    <Label htmlFor={id + "-amount"}>Comprimidos por tomada</Label>
                    <Input
                      id={id + "-amount"}
                      name="intakeAmount"
                      {...amountProps}
                      value={amount}
                      onChange={(event) => setAmount(event.target.value)}
                    />
                    <FieldDescription>Aceita frações, como 0,5 para meio comprimido.</FieldDescription>
                  </Field>
                  {unit === "unidade" && (
                    <Label className="flex min-h-11 items-center gap-2 text-sm font-medium">
                      <input
                        type="checkbox"
                        className="size-5 shrink-0 accent-primary"
                        checked={manual}
                        onChange={(e) => setManual(e.target.checked)}
                      />
                      Desconto diferente por perda ou descarte
                    </Label>
                  )}
                  {manual && (
                    <Field>
                      <input type="hidden" name="stockMode" value="manual" />
                      <Label htmlFor={id + "-loss"}>Desconto total por tomada ({unitLabel(unit, "long")})</Label>
                      <Input
                        id={id + "-loss"}
                        name="stockPerDose"
                        {...amountProps}
                        value={loss}
                        onChange={(e) => setLoss(e.target.value)}
                      />
                      <FieldDescription>
                        Inclua a perda no total. O saldo permanece em {unitLabel(unit, "long")}.
                      </FieldDescription>
                    </Field>
                  )}
                  {!pending && intake?.stockMode === "manual" && !manual && (
                    <Label className="flex min-h-11 items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="size-5 shrink-0 accent-primary"
                        name="confirmMapping"
                        value="true"
                        required
                      />
                      Confirmo a substituição do desconto de {loss} por {amount} por tomada.
                    </Label>
                  )}
                </>
              )}
            </>
          )}
          <MedicationScheduleFields
            medication={medication}
            section={section}
            posologyType={frequency}
            setPosologyType={setFrequency}
          />
        </FormSection>
      )}
    </fieldset>
  );
}
