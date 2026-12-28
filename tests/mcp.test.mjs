import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { require as load } from "tsx/cjs/api";
const api = load("../src/mcp/tools.ts", import.meta.url);
const security = load("../src/mcp/security.ts", import.meta.url);

const read = ["hoje", "catalogo", "detalhes", "agenda", "previsao", "impressao", "entradas"];
const write = [
  "cadastrar",
  "editar_item",
  "editar_medicamento",
  "saldo",
  "reativar",
  "criar_entrada",
  "editar_entrada",
];
const destructive = ["arquivar", "excluir_entrada"];
test("snapshot de ações por escopo e contrato estrito", () => {
  for (const [scope, expected] of Object.entries({
    read,
    write: [...read, ...write],
    destructive: [...read, ...destructive],
  })) {
    const tools = api.list(scope);
    assert.deepEqual(tools.map((t) => t.name).sort(), expected.sort());
    for (const tool of tools) {
      assert.equal(tool.inputSchema.additionalProperties, false);
      assert.equal(tool.annotations.readOnlyHint, read.includes(tool.name));
      assert.equal(tool.annotations.destructiveHint, destructive.includes(tool.name));
    }
  }
  const actions = readFileSync("src/app/actions.ts", "utf8").matchAll(/export async function (\w+)/g);
  assert.deepEqual(Array.from(actions, (m) => m[1]).sort(), [
    "createEntryAction",
    "createItemAction",
    "deleteEntryAction",
    "setItemArchivedAction",
    "updateEntryAction",
    "updateItemAction",
    "updateStockBalanceAction",
  ]);
  const sections = readFileSync("src/components/medication-details-dialog.tsx", "utf8").matchAll(
    /section: "(\w+)"/g,
  );
  assert.deepEqual(Array.from(sections, (m) => m[1]).sort(), [
    "dosage",
    "form",
    "name",
    "names",
    "period",
    "posology",
    "route",
    "specialControl",
  ]);
});
test("desligado por padrão, sem reaproveitar credenciais ou aceitar duplicatas", () => {
  const token = "a".repeat(64);
  assert.equal(security.settings({ ZEZINHO_DATABASE_URL: "ignored" }), null);
  const env = { ZEZINHO_MCP_ENABLED: "true", ZEZINHO_MCP_DATABASE_URL: "postgres://zezinho_mcp@localhost/test" };
  assert.throws(() => security.settings(env));
  assert.throws(() => security.settings({ ...env, ZEZINHO_MCP_READ: "weak" }));
  assert.throws(() => security.settings({ ...env, ZEZINHO_MCP_READ: token, ZEZINHO_MCP_WRITE: token }));
  const config = security.settings({ ...env, ZEZINHO_MCP_READ: token });
  assert.equal(security.authorize(config, "Bearer " + token), "read");
  assert.equal(security.authorize(config, "Bearer " + token + "a"), undefined);
});
test("nega antes do acesso ao banco e não ecoa argumentos", async () => {
  for (const [scope, name, args, code] of [
    ["read", "saldo", {}, "FORBIDDEN"],
    ["write", "excluir_entrada", {}, "FORBIDDEN"],
    ["destructive", "cadastrar", {}, "FORBIDDEN"],
    ["read", "sql", {}, "UNKNOWN_TOOL"],
    ["read", "hoje", { x: "SEGREDO" }, "INVALID_INPUT"],
    ["read", "agenda", { date: "2026-02-30" }, "INVALID_INPUT"],
    ["read", "detalhes", { name: "SEGREDO" }, "INVALID_INPUT"],
    ["write", "saldo", { balance: -1 }, "INVALID_INPUT"],
  ]) {
    const r = await api.call(null, scope, name, args);
    assert.equal(r.isError, true);
    assert.equal(r.structuredContent.code, code);
    assert.ok(!JSON.stringify(r).includes("SEGREDO"));
  }
});

test("edição parcial mantém frequência sem horários, dias, forma ausente e tomada legada", () => {
  const { inputs } = load("../src/mcp/contracts.ts", import.meta.url);
  const { sectionForm } = load("../src/mcp/forms.ts", import.meta.url);
  const { parseCatalogForm } = load("../src/lib/catalog-validation.ts", import.meta.url);
  const { targetOf } = load("../src/mcp/identity.ts", import.meta.url);
  const item = {
    id: crypto.randomUUID(),
    name: "Legado QA",
    kind: "medicamento",
    unit: "unidade",
    archivedAt: null,
    requiresSpecialControl: true,
    medication: {
      posology: { type: "weekly", timesPerDay: 2, daysOfWeek: [1, 2], notes: "Antes" },
      administrationRoute: "oral",
      customRoute: "",
      period: { type: "indefinite" },
      intake: { unit: "comprimido", amount: 0.5 },
      dosage: { amount: 5, unit: "mg" },
    },
  };
  const edit = (schedule) =>
    sectionForm(
      item,
      inputs.editar_medicamento.parse({
        key: crypto.randomUUID(),
        target: targetOf(item),
        change: { section: "posology", schedule },
      }),
    );
  const updated = parseCatalogForm(edit({ posologyType: "weekly", posologyNotes: "Depois" }));
  assert.deepEqual(updated.data.medication, {
    ...item.medication,
    posology: { ...item.medication.posology, notes: "Depois" },
  });
  assert.throws(() => edit({ posologyType: "daily", posologyNotes: "Nova" }));
});

test("áreas sem ações remotas e recusas de campos internos", () => {
  const { inputs } = load("../src/mcp/contracts.ts", import.meta.url);
  for (const name of ["login", "logout", "setShowGeneralItems", "excluir_medicamento", "confirmar_dose", "sql"])
    assert.ok(!(name in inputs));
  const record = { kind: "item", unit: "ml", name: "Teste" };
  for (const field of [
    "previousMedication",
    "initialStock",
    "archived_at",
    "stockPerDose",
    "requiresSpecialControl",
  ]) {
    assert.ok(
      !inputs.cadastrar.safeParse({ key: crypto.randomUUID(), record: { ...record, [field]: "x" } }).success,
    );
  }
});
