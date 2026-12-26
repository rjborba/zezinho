"use client";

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
  const [daysOfWeek, setDaysOfWeek] = useState(medication?.posology.type === "weekly" ? medication.posology.daysOfWeek : []);
  const [instructions, setInstructions] = useState(
    medication?.posology.type === "free" ? medication.posology.instructions : "",
  );
  const [notes, setNotes] = useState(medication && medication.posology.type !== "free" ? medication.posology.notes : "");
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
            <div className="field-group">
              <label htmlFor={`${id}-posology`}>Frequência</label>
              <select
                id={`${id}-posology`}
                name="posologyType" required
                value={posologyType}
                onChange={(event) => setPosologyType(event.target.value as typeof posologyType)}
              >
                <option value="" disabled>Selecione</option>
                <option value="daily">Diária</option>
                <option value="weekly">Semanal</option>
                <option value="free">Livre</option>
              </select>
            </div>
            {posologyType && posologyType !== "free" && (
              <div className="field-group">
                <label htmlFor={`${id}-frequency`}>Vezes ao dia</label>
                <input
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
              </div>
            )}
          </div>
          {!posologyType ? null : posologyType === "free" ? (
            <div className="field-group">
              <label htmlFor={`${id}-instructions`}>Como e quando tomar?</label>
              <textarea
                id={`${id}-instructions`}
                name="posologyInstructions"
                value={instructions}
                onChange={(event) => setInstructions(event.target.value)}
                maxLength={1000}
                required
                placeholder="Descreva as orientações recebidas"
              />
            </div>
          ) : (
            <>
              {posologyType === "weekly" && (
                <fieldset className="field-group">
                  <legend>Quais dias da semana?</legend>
                  <div className="weekday-options">
                    {WEEKDAYS.map((day) => (
                      <label key={day.value}>
                        <input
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
                        <span>{day.label}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
              {doseCount > 0 && (
                <fieldset className="field-group">
                  <legend>Horários das doses</legend>
                  <div className="mt-2 grid grid-cols-2 gap-3">
                    {Array.from({ length: doseCount }, (_, index) => (
                      <div className="field-group" key={index}>
                        <label htmlFor={`${id}-dose-time-${index}`}>{index + 1}ª tomada</label>
                        <input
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
                          required
                        />
                      </div>
                    ))}
                  </div>
                  <p className="field-hint">
                    {posologyType === "weekly"
                      ? "Estes horários valem para os dias da semana selecionados."
                      : "Escolha um horário para cada tomada diária."}
                  </p>
                </fieldset>
              )}
              <div className="field-group">
                <label htmlFor={`${id}-notes`}>
                  Orientações adicionais <span className="optional-label">(opcional)</span>
                </label>
                <textarea
                  id={`${id}-notes`}
                  name="posologyNotes"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  maxLength={1000}
                  placeholder="Orientações recebidas"
                />
              </div>
            </>
          )}
        </>
      )}
      {(!section || section === "route") && (
        <>
          <div className="field-group">
            <label htmlFor={`${id}-route`}>Via de administração</label>
            <select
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
            </select>
          </div>
          {route === "outra" && (
            <div className="field-group">
              <label htmlFor={`${id}-custom-route`}>Outra via de administração</label>
              <input
                id={`${id}-custom-route`}
                name="customRoute"
                value={customRoute}
                onChange={(event) => setCustomRoute(event.target.value)}
                maxLength={120}
                required
              />
            </div>
          )}
        </>
      )}
      {(!section || section === "period") && (
        <>
          <div className="field-group">
            <label htmlFor={`${id}-period`}>Período de uso</label>
            <select
              id={`${id}-period`}
              name="periodType" required
              value={periodType}
              onChange={(event) => setPeriodType(event.target.value as typeof periodType)}
            >
              <option value="" disabled>Selecione</option>
                <option value="indefinite">Uso contínuo · sem data final</option>
              <option value="range">Data de início e fim</option>
            </select>
          </div>
          {periodType === "range" && (
            <div className="grid grid-cols-2 gap-3 max-[370px]:grid-cols-1">
              <div className="field-group">
                <label htmlFor={`${id}-start`}>Data inicial</label>
                <input
                  id={`${id}-start`}
                  name="startDate"
                  type="date"
                  value={startDate}
                  max={endDate || undefined}
                  onChange={(event) => setStartDate(event.target.value)}
                  required
                />
              </div>
              <div className="field-group">
                <label htmlFor={`${id}-end`}>Data final</label>
                <input
                  id={`${id}-end`}
                  name="endDate"
                  type="date"
                  value={endDate}
                  min={startDate || undefined}
                  onChange={(event) => setEndDate(event.target.value)}
                  required
                />
              </div>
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
