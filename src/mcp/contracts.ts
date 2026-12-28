import { z } from "zod";
import { ADMINISTRATION_ROUTES, MAX_DOSAGE_COMPONENTS } from "@/lib/medications";
import { MEDICATION_STOCK_UNITS, UNITS } from "@/lib/types";
import { isCalendarDate } from "@/lib/medication-calendar";

const obj = z.strictObject;
const text = (max: number) =>
  z
    .string()
    .max(max)
    .regex(/^[^\0]*$/);
const name = text(80).min(2);
const date = text(10).refine(isCalendarDate);
const query = text(100).optional();
const amount = z
  .number()
  .min(0)
  .max(999999999.999)
  .refine((n) => Number(n.toFixed(3)) === n);
const unit = z.enum([...UNITS, "mg", "g", "gotas"]);
const key = z
  .uuidv4()
  .describe("UUID v4 novo por intenção. Repetir a mesma chave e argumentos em caso de dúvida.");
const revision = z.string().regex(/^[a-f0-9]{64}$/);
const target = obj({ id: z.uuid(), name, unit, revision }).describe(
  "Copie target de detalhes ou catálogo. Nunca escolher por semelhança.",
);
const change = { key, target };
const entry = obj({ id: z.uuid(), revision }).describe("Copie entry de entradas e o target correspondente.");
const route = z.union([
  obj({ administrationRoute: z.enum(ADMINISTRATION_ROUTES.map((r) => r.value).filter((r) => r !== "outra")) }),
  obj({ administrationRoute: z.literal("outra"), customRoute: text(120).min(1) }),
]);
const period = z.discriminatedUnion("periodType", [
  obj({ periodType: z.literal("indefinite") }),
  obj({ periodType: z.literal("range"), startDate: date, endDate: date }),
]);
const times = z
  .array(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/))
  .min(1)
  .max(99);
const days = z.array(z.int().min(0).max(6)).min(1).max(7).describe("Domingo = 0");
const notes = text(1000);
const free = obj({ posologyType: z.literal("free"), posologyInstructions: notes.min(1) });
const daily = obj({ posologyType: z.literal("daily"), doseTimes: times, posologyNotes: notes });
const weekly = daily.extend({ posologyType: z.literal("weekly"), daysOfWeek: days });
export const schedule = z
  .discriminatedUnion("posologyType", [free, daily, weekly])
  .describe("Posologia completa informada pelo responsável, horários de Recife. Texto vazio remove notas.");
const scheduleEdit = z
  .discriminatedUnion("posologyType", [
    free,
    daily.partial({ doseTimes: true, posologyNotes: true }),
    weekly.partial({ doseTimes: true, daysOfWeek: true, posologyNotes: true }),
  ])
  .describe("Mesmo tipo preserva campos omitidos. Ao mudar de tipo, mande a posologia completa.");
const intakeAmount = amount
  .gt(0)
  .optional()
  .describe("Comprimidos por tomada, só quando informado. Nunca deduzir da concentração.");
const components = z
  .array(obj({ ingredient: text(80), amount: amount.gt(0), unit: text(32).min(1) }))
  .max(MAX_DOSAGE_COMPONENTS)
  .describe("Lista completa. Para componente simples sem nome use ingredient vazio.");
const otherNames = z.array(text(80).min(1)).max(20);
const section = z.discriminatedUnion("section", [
  obj({ section: z.literal("name"), name }),
  obj({ section: z.literal("form"), productForm: text(60), confirmForm: z.literal(true) }),
  obj({ section: z.literal("names"), otherNames }),
  obj({ section: z.literal("specialControl"), requiresSpecialControl: z.boolean() }),
  obj({ section: z.literal("dosage"), components, confirmRemoval: z.literal(true).optional() }),
  obj({ section: z.literal("route"), route }),
  obj({ section: z.literal("period"), period }),
  obj({ section: z.literal("posology"), schedule: scheduleEdit.optional(), intakeAmount }),
]);
const record = z.discriminatedUnion("kind", [
  obj({ kind: z.literal("item"), name, unit: z.enum(UNITS) }),
  obj({
    kind: z.literal("medicamento"),
    name,
    unit: z.enum(MEDICATION_STOCK_UNITS),
    productForm: text(60).min(1),
    requiresSpecialControl: z.boolean(),
    otherNames: otherNames.optional(),
    components: components.optional(),
    schedule,
    intakeAmount,
    route,
    period,
  }),
]);
const entryDate = z
  .string()
  .regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/)
  .describe("AAAA-MM-DDTHH:mm em Recife. Futuro agenda.");
const showGeneralItems = z.boolean().optional().describe("Padrão ligado apenas nesta consulta.");
const page = { offset: z.int().min(0).optional(), limit: z.int().min(1).max(50).optional() };
export const inputs = {
  hoje: obj({ showGeneralItems, query, ...page }),
  catalogo: obj({
    kind: z.enum(["medicamento", "item"]).optional(),
    archived: z.boolean().optional(),
    showGeneralItems,
    query,
    ...page,
  }),
  detalhes: obj({ id: z.uuid(), date: date.optional() }),
  agenda: obj({
    date: date.refine((d) => d >= "0001-01-08" && d <= "9999-12-24").optional(),
    view: z.enum(["day", "week"]).optional(),
  }),
  previsao: obj({ query, ...page }),
  impressao: obj({ ...page }),
  entradas: obj({ showGeneralItems }),
  cadastrar: obj({ key, record }),
  editar_item: obj({
    ...change,
    name: name.optional(),
    unit: z.enum(UNITS).optional(),
    confirmUnit: z.literal(true).optional(),
  }),
  editar_medicamento: obj({ ...change, change: section }),
  saldo: obj({ ...change, balance: amount }),
  arquivar: obj({ ...change, confirm: z.literal("ARQUIVAR") }),
  reativar: obj({ ...change, confirm: z.literal("REATIVAR") }),
  criar_entrada: obj({
    ...change,
    entryDate,
    movement: z.discriminatedUnion("entryType", [
      obj({ entryType: z.literal("purchase"), quantity: amount.gt(0), remainingQuantity: amount }),
      obj({ entryType: z.literal("adjustment"), remainingQuantity: amount }),
    ]),
  }),
  editar_entrada: obj({
    ...change,
    entry,
    entryDate: entryDate.optional(),
    quantity: amount.optional(),
    remainingQuantity: amount.optional(),
    destination: target.optional(),
  }),
  excluir_entrada: obj({ ...change, entry, confirm: z.literal("EXCLUIR MOVIMENTO IRREVERSIVELMENTE") }),
};
export type Inputs = { [K in keyof typeof inputs]: z.infer<(typeof inputs)[K]> };
export type Tool = keyof Inputs;
export type Target = z.infer<typeof target>;
export class Problem extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}
export function check(ok: unknown, message: string, code = "INVALID_INPUT"): asserts ok {
  if (!ok) throw new Problem(code, message);
}
