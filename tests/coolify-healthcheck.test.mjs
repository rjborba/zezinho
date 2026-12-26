import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { checkHealth } from '../.coolify/healthcheck.mjs';

for (const [status, healthy] of [[200, true], [302, false], [503, false]]) {
  test(`Coolify probe interprets HTTP ${status}`, async (t) => {
    let path;
    const server = createServer((request, response) => {
      path = request.url;
      if (status === 302) response.setHeader('Location', '/');
      response.writeHead(status).end();
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise((resolve) => server.close(resolve)));
    assert.equal(await checkHealth(server.address().port), healthy);
    assert.equal(path, '/login');
  });
}

test('Coolify probe fails if the app is unreachable', async () => {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  assert.equal(await checkHealth(port), false);
});

test('Coolify probe ignores environment HTTP proxies', async (t) => {
  const source = createServer((_, response) => response.writeHead(503).end());
  let proxied = false;
  const proxy = createServer((_, response) => {
    proxied = true;
    response.writeHead(200).end();
  });
  for (const server of [source, proxy]) {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise((resolve) => server.close(resolve)));
  }
  const env = { ...process.env };
  for (const name of Object.keys(env)) {
    if (/^(https?_proxy|all_proxy|no_proxy|node_use_env_proxy)$/i.test(name)) delete env[name];
  }
  env.NODE_USE_ENV_PROXY = '1';
  env.HTTP_PROXY = `http://127.0.0.1:${proxy.address().port}`;
  const url = new URL('../.coolify/healthcheck.mjs', import.meta.url).href;
  const run = promisify(execFile);
  const { stdout } = await run(process.execPath, [
    '--input-type=module', '-e',
    `import { checkHealth } from ${JSON.stringify(url)}; console.log(await checkHealth(${source.address().port}));`,
  ], { env, timeout: 6000 });
  assert.equal(stdout.trim(), 'false');
  assert.equal(proxied, false);
});
