import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { relative, resolve } from 'node:path';

if (existsSync('.env')) process.loadEnvFile();
const rawUrl = process.env.SUPABASE_URL?.trim() ?? '';
const key = process.env.SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';
const required = process.env.REQUIRE_SUPABASE === '1';

if (Boolean(rawUrl) !== Boolean(key) || (required && !rawUrl)) {
  throw new Error('Preencha SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY.');
}

let origin = '';
if (rawUrl) {
  const url = new URL(rawUrl);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.origin === 'null' || (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) ||
    url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error('Use a origem HTTPS do Supabase. HTTP é permitido apenas em localhost.');
  }
  origin = url.origin;

  let legacyRole;
  if (key.startsWith('eyJ')) {
    try { legacyRole = JSON.parse(Buffer.from(key.split('.')[1] ?? '', 'base64url')).role; }
    catch { /* O valor não é uma chave JWT legível. */ }
  }
  if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key) &&
    !(legacyRole === 'anon' && /^[\w-]+\.[\w-]+\.[\w-]+$/.test(key))) {
    throw new Error('Use a chave publishable ou a chave legada anon.');
  }
}

const output = resolve('dist');
await mkdir(output, { recursive: true });
await cp('public', output, { recursive: true });
const config = 'export const supabaseUrl = ' + JSON.stringify(origin) +
  ';\nexport const supabaseKey = ' + JSON.stringify(key) + ';\n';
await writeFile(resolve(output, 'config.js'), config);

const headers = await readFile('public/_headers', 'utf8');
const policy = "default-src 'self'; connect-src 'self'" + (origin ? ' ' + origin : '') +
  "; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'";
await writeFile(resolve(output, '_headers'), headers.replace('/*\n', '/*\n  Content-Security-Policy: ' + policy + '\n'));

const hash = createHash('sha256');
const files = await readdir(resolve('public'), { recursive: true, withFileTypes: true });
const paths = files.filter(file => file.isFile()).map(file => resolve(file.parentPath, file.name)).sort();
for (const path of paths) {
  hash.update(relative(resolve('public'), path).replaceAll('\\', '/'));
  hash.update(await readFile(path));
}
const build = hash.update(config).digest('hex').slice(0, 16);
const sw = await readFile('public/sw.js', 'utf8');
await writeFile(resolve(output, 'sw.js'), sw.replace('__BUILD_VERSION__', build));
console.log(origin ? 'PWA preparada para ' + origin : 'PWA preparada em modo de demonstração.');
