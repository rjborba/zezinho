import { Agent, get } from 'node:http';
import { pathToFileURL } from 'node:url';

export function checkHealth(port = 3218) {
  return new Promise((resolve) => {
    // Use a dedicated agent: Node can configure its global agent from HTTP_PROXY.
    const agent = new Agent({ keepAlive: false });
    const done = (ok) => {
      agent.destroy();
      resolve(ok);
    };
    const request = get({
      agent, hostname: '127.0.0.1', port, path: '/login',
      signal: AbortSignal.timeout(3000),
    }, (response) => done(response.statusCode === 200));
    request.on('error', () => done(false));
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await checkHealth() ? 0 : 1;
}
