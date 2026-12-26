"use client";

import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field, Label, FieldDescription } from "@/components/ui/field";
import { useId, useState } from "react";

import { ADMINISTRATION_ROUTES, WEEKDAYS } from "@/lib/medications";
import type { MedicationDetails } from "@/lib/types";
import type { MedicationEditSection } from "@/lib/medication-edit-form";

export function MedicationScheduleFields({
  medication,
  section,
  posologyType,
  setPosologyType,
}: {
  medication?: MedicationDetails | null;
  section?: MedicationEditSection;
  posologyType: MedicationDetails["posology"]["type"] | "";
  setPosologyType: (type: MedicationDetails["posology"]["type"] | "") => void;
}) {
  const id = useId();

  const [timesPerDay, setTimesPerDay] = useState(
    medication && medication.posology.type !== "free" ? String(medication.posology.timesPerDay) : "",
  );
  const [doseTimes, setDoseTimes] = useState<string[]>(
    medication && medication.posology.type !== "free" ? (medication.posology.times ?? []) : [],
  );
  const frequency = Number(timesPerDay);
  const doseCount = Number.isInteger(frequency) && frequency >= 1 && frequency <= 99 ? frequency : 0;
  const original = medication?.posology;
  const keepsUnspecifiedTimes = section === "posology" && original && original.type !== "free"
    && original.type === posologyType && original.times === undefined && original.timesPerDay === doseCount
    && !doseTimes.some(Boolean);
  const [daysOfWeek, setDaysOfWeek] = useState(
    medication?.posology.type === "weekly" ? medication.posology.daysOfWeek : [],
  );
  const [instructions, setInstructions] = useState(
    medication?.posology.type === "free" ? medication.posology.instructions : "",
  );
  const [notes, setNotes] = useState(
    medication && medication.posology.type !== "free" ? medication.posology.notes : "",
  );
  const [route, setRoute] = useState(medication?.administrationRoute ?? "");
  const [customRoute, setCustomRoute] = useState(medication?.customRoute ?? "");
  const [periodType, setPeriodType] = useState(medication?.period.type ?? "");
  const [startDate, setStartDate] = useState(medication?.period.type === "range" ? medication.period.startDate : "");
  const [endDate, setEndDate] = useState(medication?.period.type === "range" ? medication.period.endDate : "");

  return (
    <>
      {(!section || section === "posology") && (
        <>
          <div
            className={
              !posologyType || posologyType === "free"
                ? undefined
                : "grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] items-end gap-3 max-[380px]:grid-cols-1"
            }
          >
            <Field>
              <Label htmlFor={`${id}-posology`}>Frequência</Label>
              <NativeSelect
                id={`${id}-posology`}
                name="posologyType"
                required
                value={posologyType}
                onChange={(event) => setPosologyType(event.target.value as typeof posologyType)}
              >
                <option value="" disabled>
                  Selecione
                </option>
                <option value="daily">Diária</option>
                <option value="weekly">Semanal</option>
                <option value="free">Livre</option>
              </NativeSelect>
            </Field>
            {posologyType && posologyType !== "free" && (
              <Field>
                <Label htmlFor={`${id}-frequency`}>Vezes ao dia</Label>
                <Input
                  id={`${id}-frequency`}
                  name="timesPerDay"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="99"
                  step="1"
                  value={timesPerDay}
                  onChange={(event) => setTimesPerDay(event.target.value)}
                  required
                />
              </Field>
            )}
          </div>
          {!posologyType ? null : posologyType === "free" ? (
            <Field>
              <Label htmlFor={`${id}-instructions`}>Como e quando usar?</Label>
              <Textarea
                id={`${id}-instructions`}
                name="posologyInstructions"
                value={instructions}
                onChange={(event) => setInstructions(event.target.value)}
                maxLength={1000}
                required
                placeholder="Descreva as orientações recebidas"
              />
            </Field>
          ) : (
            <>
              {posologyType === "weekly" && (
                <fieldset className="grid min-w-0 gap-2">
                  <legend className="mb-1 text-sm font-semibold">Quais dias da semana?</legend>
                  <div className="grid grid-cols-4 gap-1 sm:grid-cols-7">
                    {WEEKDAYS.map((day) => (
                      <Label key={day.value}>
                        <input
                          className="peer sr-only"
                          type="checkbox"
                          name="daysOfWeek"
                          value={day.value}
                          aria-label={day.full}
                          defaultChecked={daysOfWeek.includes(day.value)}
                          onChange={(event) =>
                            setDaysOfWeek((current) =>
                              event.target.checked
                                ? [...current, day.value]
                                : current.filter((value) => value !== day.value),
                            )
                          }
                        />
                        <span className="grid min-h-11 cursor-pointer place-items-center rounded-xl border border-border text-sm peer-checked:border-primary peer-checked:bg-secondary peer-checked:text-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-disabled:opacity-50">
                          {day.label}
                        </span>
                      </Label>
                    ))}
                  </div>
                </fieldset>
              )}
              {doseCount > 0 && (
                <fieldset className="grid min-w-0 gap-2">
                  <legend className="mb-1 text-sm font-semibold">Horários das doses</legend>
                  <div className="mt-2 grid grid-cols-2 gap-3">
                    {Array.from({ length: doseCount }, (_, index) => (
                      <Field key={index}>
                        <Label htmlFor={`${id}-dose-time-${index}`}>{index + 1}ª tomada</Label>
                        <Input
                          id={`${id}-dose-time-${index}`}
                          name="doseTimes"
                          type="time"
                          step="60"
                          value={doseTimes[index] ?? ""}
                          onChange={(event) => {
                            const value = event.target.value;
                            setDoseTimes((current) => {
                              const next = [...current];
                              next[index] = value;
                              return next;
                            });
                          }}
                          required={!keepsUnspecifiedTimes}
                        />
                      </Field>
                    ))}
                  </div>
                  <FieldDescription>
                    {keepsUnspecifiedTimes
                      ? "Os horários podem ficar em branco como no cadastro atual. Preencha todas as tomadas para definir horários."
                      : posologyType === "weekly"
                      ? "Estes horários valem para os dias da semana selecionados."
                      : "Escolha um horário para cada tomada diária."}
                  </FieldDescription>
                </fieldset>
              )}
              <Field>
                <Label htmlFor={`${id}-notes`}>
                  Como usar <span className="text-xs font-normal text-muted-foreground">(opcional)</span>
                </Label>
                <Textarea
                  id={`${id}-notes`}
                  name="posologyNotes"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  maxLength={1000}
                  placeholder="Orientações recebidas"
                />
              </Field>
            </>
          )}
        </>
      )}
      {(!section || section === "route") && (
        <>
          <Field>
            <Label htmlFor={`${id}-route`}>Via de administração</Label>
            <NativeSelect
              id={`${id}-route`}
              name="administrationRoute"
              value={route}
              onChange={(event) => setRoute(event.target.value)}
              required
            >
              <option value="" disabled>
                Selecione como tomar
              </option>
              {ADMINISTRATION_ROUTES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </NativeSelect>
          </Field>
          {route === "outra" && (
            <Field>
              <Label htmlFor={`${id}-custom-route`}>Outra via de administração</Label>
              <Input
                id={`${id}-custom-route`}
                name="customRoute"
                value={customRoute}
                onChange={(event) => setCustomRoute(event.target.value)}
                maxLength={120}
                required
              />
            </Field>
          )}
        </>
      )}
      {(!section || section === "period") && (
        <>
          <Field>
            <Label htmlFor={`${id}-period`}>Período de uso</Label>
            <NativeSelect
              id={`${id}-period`}
              name="periodType"
              required
              value={periodType}
              onChange={(event) => setPeriodType(event.target.value as typeof periodType)}
            >
              <option value="" disabled>
                Selecione
              </option>
              <option value="indefinite">Uso contínuo · sem data final</option>
              <option value="range">Data de início e fim</option>
            </NativeSelect>
          </Field>
          {periodType === "range" && (
            <div className="grid grid-cols-2 gap-3 max-[370px]:grid-cols-1">
              <Field>
                <Label htmlFor={`${id}-start`}>Data inicial</Label>
                <Input
                  id={`${id}-start`}
                  name="startDate"
                  type="date"
                  value={startDate}
                  max={endDate || undefined}
                  onChange={(event) => setStartDate(event.target.value)}
                  required
                />
              </Field>
              <Field>
                <Label htmlFor={`${id}-end`}>Data final</Label>
                <Input
                  id={`${id}-end`}
                  name="endDate"
                  type="date"
                  value={endDate}
                  min={startDate || undefined}
                  onChange={(event) => setEndDate(event.target.value)}
                  required
                />
              </Field>
            </div>
          )}
          {periodType === "range" && startDate && endDate && startDate <= endDate && (
            <p className="text-sm font-medium text-secondary-foreground" role="status">
              De {startDate.split("-").reverse().join("/")} até {endDate.split("-").reverse().join("/")} inclusive.
            </p>
          )}
        </>
      )}
    </>
  );
}
