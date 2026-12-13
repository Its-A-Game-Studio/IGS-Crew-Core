import { execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'vite';

const sandbox = process.argv.includes('--sandbox');
const directory = 'node_modules/.igs-local';
mkdirSync(directory, { recursive: true, mode: 0o700 });
const key = join(directory, 'localhost.key');
const cert = join(directory, 'localhost.crt');
if (!existsSync(key) || !existsSync(cert) ||
    Date.parse(new X509Certificate(readFileSync(cert)).validTo) <= Date.now()) {
  const gitSSL = join(process.env.ProgramFiles || 'C:/Program Files', 'Git/mingw64/bin/openssl.exe');
  const openssl = process.platform === 'win32' && existsSync(gitSSL) ? gitSSL : 'openssl';
  execFileSync(openssl, ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '30',
    '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1,IP:::1',
    '-addext', 'basicConstraints=critical,CA:FALSE', '-keyout', key, '-out', cert],
    { stdio: ['ignore', 'ignore', 'pipe'] });
}
console.log(sandbox ? 'Sandbox uses local Firebase emulators only.' : 'Live Firebase data. Changes affect the real workspace.');
const port = sandbox ? 3444 : 3443;
const server = await createServer({
  mode: sandbox ? 'sandbox' : 'development',
  cacheDir: sandbox ? 'node_modules/.vite-sandbox' : 'node_modules/.vite-https',
  server: {
    host: 'localhost', port, strictPort: true,
    https: { key: readFileSync(key), cert: readFileSync(cert) },
  },
});
// Keep the live workspace off the sandbox port, even when multiple previews run.
for (let candidate = port; ; candidate += 2) {
  try {
    await server.listen(candidate);
    break;
  } catch (error) {
    if (error.message !== `Port ${candidate} is already in use` || candidate >= port + 20) throw error;
    console.log(`Port ${candidate} is busy. Trying ${candidate + 2}.`);
  }
}
server.printUrls();

