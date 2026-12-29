import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, scryptSync } from "node:crypto";
import { createRequire } from "node:module";
import { setTimeout as delay } from "node:timers/promises";

const { chromium } = createRequire(import.meta.url)("playwright");
export async function browserTest({ env, db, number, stop }) {
  const password = randomBytes(24).toString("hex");
  const salt = randomBytes(16);
  const origin = "http://127.0.0.1:" + number;
  const server = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", number],
    {
      env: {
        ...env,
        NEXT_TELEMETRY_DISABLED: "1",
        ZEZINHO_DATABASE_URL: db,
        ZEZINHO_SESSION_SECRET: randomBytes(32).toString("hex"),
        ZEZINHO_ACCESS_PASSWORD_HASH: salt.toString("hex") + ":" + scryptSync(password, salt, 64).toString("hex"),
      },
      stdio: "inherit",
    },
  );
  try {
    for (let i = 0; i < 100; i++) {
      if (await fetch(origin + "/login").catch(() => null)) break;
      await delay(100);
    }
    const browser = await chromium.launch();
    try {
      for (const width of [1366, 390]) {
        const page = await browser.newPage({ baseURL: origin, viewport: { width, height: 844 } });
        page.setDefaultTimeout(9000);
        await page.goto("/");
        await page.locator("[name=password]").fill(password);
        await page.getByRole("button", { name: "Entrar" }).click();
        await page.getByRole("heading", { name: "Hoje" }).waitFor();
        await checkPages(page, width);
        await page.close();
        console.log("OK UI", width);
      }
    } finally {
      await browser.close();
    }
  } finally {
    await stop(server);
  }
}

async function checkPages(page, width) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  const fit = async () => assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const capture = async (label) => {
    await fit();
    if (process.env.BB_THREAD_STORAGE)
      await page.screenshot({ path: process.env.BB_THREAD_STORAGE + "/" + label + width + ".png" });
  };
  const endpoint = await page.request.post("/mcp", { data: { method: "tools/list" } });
  assert.equal(endpoint.status(), 404);
  const agenda = page.getByRole("region", { name: "Agenda de medicamentos", exact: true });
  await agenda.getByRole("button", { name: "Dia", exact: true, pressed: true }).waitFor();
  await capture("hoje");
  await button("Medicamentos e estoque").click();
  const stock = page.getByRole("dialog", { name: "Medicamentos e estoque", exact: true });
  await stock.getByRole("searchbox", { name: "Buscar medicamento ativo" }).fill("Marca QA");
  await stock.getByRole("button", { name: "Ver detalhes de Sintético QA" }).click();
  await button("Editar posologia").click();
  await button("Voltar aos detalhes").click();
  await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Editar posologia");
  await button("Editar saldo").click();
  await page.locator("[name=balance]").fill("8,25");
  await button("Salvar").click();
  await button("Editar saldo").waitFor();
  await page.keyboard.press("Escape");
  await stock.getByRole("button", { name: "Fechar modal" }).click();
  await page.getByLabel("Ver agenda", { exact: true }).click();
  const agendaDialog = page.getByRole("dialog", { name: "Agenda de medicamentos", exact: true });
  await agendaDialog.getByRole("button", { name: "Semana", exact: true }).click();
  await agendaDialog
    .getByRole("button", { name: /Sintético QA.*Ver detalhes/ })
    .first()
    .click();
  await button("Editar identificação").waitFor();
  await capture("agenda");
  await page.keyboard.press("Escape");
  await agendaDialog.getByRole("button", { name: "Dia", exact: true }).click();
  await page.goto("/agenda");
  await agendaDialog.getByRole("button", { name: "Semana", exact: true }).waitFor();
  await page.goto("/itens");
  await page.getByText("Fralda nova", { exact: true }).first().waitFor();
  await page.goto("/entradas");
  await button("Nova entrada").click();
  await page
    .getByRole("button", { name: /Medicamento/ })
    .first()
    .click();
  await page.getByRole("combobox").fill("Sintético");
  await page.getByRole("combobox").press("ArrowDown");
  await page.getByRole("combobox").press("Enter");
  await capture("entradas");
  await page.goto("/medicamentos/imprimir");
  await page.evaluate(() => {
    window.print = () => {
      document.body.dataset.printed = "yes";
      window.dispatchEvent(new Event("afterprint"));
    };
  });
  await button("Imprimir / Salvar PDF").click();
  assert.equal(await page.locator("body").getAttribute("data-printed"), "yes");
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  assert.match(pdf.toString("latin1"), /\/MediaBox\s*\[0 0 59[45](?:\.\d+)? 84[12](?:\.\d+)?\]/);
  await page.goto("/configuracoes");
  await page.getByRole("switch").click();
  await page.locator("[role=switch][aria-checked=false]:not([aria-disabled=true])").waitFor();
  await page.goto("/itens");
  await page.waitForURL("**/");
  await agenda.waitFor();
  assert.equal(await page.getByRole("link", { name: "Itens gerais", exact: true }).count(), 0);
  await button("Sair").click();
  await page.getByRole("dialog").getByRole("button", { name: "Sair" }).click();
  await page.waitForURL("**/login");
}
