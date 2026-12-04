// Executar depois do build/setup da stack LOCAL descrita em docs/DOCKER.md.
// Não usa SQL Express do Windows nem endpoints de produção.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { deflateSync, crc32 } = require('node:zlib');
const { request, chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '../..'), baseURL = 'https://localhost:8443';
const env = { ...process.env, GRAV8_HOST: 'localhost:8443', GRAV8_ALLOWED_HOSTS: 'localhost' };
const args = ['compose', '-p', 'grav8workflow-check', '-f', 'compose.yaml', '-f', 'compose.local.yaml'];
function docker(more) { return execFileSync('docker', [...args, ...more], { cwd: root, env, encoding: 'utf8', timeout: 180000 }).trim(); }
async function json(response, status = 200) { assert.equal(response.status(), status, (await response.text()).slice(0, 300)); return response.json(); }
let browser, api;
(async () => {
  api = await request.newContext({ baseURL, ignoreHTTPSErrors: true }); // Só localhost e CA de teste.
  const deadline = Date.now() + 120000;
  while (Date.now() < deadline) {
    try { if ((await api.get('/api/health')).status() === 200) break; } catch {}
    await new Promise(r => setTimeout(r, 500));
  }
  await json(await api.get('/api/health'));
  assert.equal((await json(await api.get('/api/health/database'))).status, 'healthy');
  const home = await api.get('/');
  assert.equal(home.headers()['x-frame-options'], 'DENY');
  assert.equal(home.headers()['referrer-policy'], 'no-referrer');
  const html = await home.text(); assert.match(html, /<div id="root">/); assert.doesNotMatch(html, /\/src\/main.tsx/);
  const script = html.match(/src="([^"]+\.js)"/)[1]; assert.equal((await api.get(script)).status(), 200);
  const config = JSON.parse(docker(['config', '--format', 'json']));
  assert.ok(!config.services.app.ports?.length && !config.services.sql.ports?.length);
  assert.ok(config.services.app.read_only && config.services.app.cap_drop.includes('ALL'));
  assert.equal(config.services.caddy.ports.length, 1); assert.equal(config.services.caddy.ports[0].host_ip, '127.0.0.1');
  assert.equal(docker(['exec', '-T', 'app', '/bin/bash', '-c', 'id -u; test ! -d /usr/share/dotnet/sdk; test ! -x /usr/bin/node']), '1654');
  const forged = docker(['exec', '-T', 'app', 'curl', '-s', '-o', '/dev/null', '-w', '%{http_code}', '-H', 'Host: localhost', '-H', 'X-Forwarded-Proto: https', 'http://127.0.0.1:8080/api/auth/sessao']);
  assert.equal(forged, '307', 'Forwarded headers de origem não confiável ignorados');
  assert.equal((await api.get('/api/auth/sessao')).status(), 401);
  console.log('PASS: HTTPS pelo proxy, frontend compilado, saúde, banco privado, usuário não-root e headers forjados recusados');
  const csrf = async () => (await json(await api.get('/api/auth/csrf'))).token;
  const login = fs.readFileSync(path.join(root, 'deploy/secrets/admin_login'), 'utf8');
  const senha = fs.readFileSync(path.join(root, 'deploy/secrets/admin_password'), 'utf8');
  await json(await api.post('/api/auth/login', { data: { login, senha }, headers: { 'X-CSRF-TOKEN': await csrf() } }));
  const user = await json(await api.get('/api/auth/sessao'));
  assert.ok((await api.storageState()).cookies.find(c => c.name === 'Grav8Workflow.Session').secure);
  const options = await json(await api.get('/api/chamados/opcoes'));
  const mutate = async (url, data) => api.post(url, { data, headers: { 'X-CSRF-TOKEN': await csrf() } });
  const ticket = await json(await mutate('/api/chamados', { areaTrabalhoId: options.areas[0].id, titulo: 'Docker ' + randomUUID(), descricao: 'Persistência validada na stack local.', prioridade: 2 }), 201);
  const content = Buffer.from('Arquivo privado validado em Docker.\n'.repeat(150));
  const attachment = await json(await api.post(`/api/chamados/${ticket.id}/anexos`, { headers: { 'X-CSRF-TOKEN': await csrf() }, multipart: {
    envioId: randomUUID(), arquivo: { name: 'docker.txt', mimeType: 'text/plain', buffer: content } } }), 201);
  const attachmentUrl = `/api/chamados/${ticket.id}/anexos/${attachment.id}/download`;
  assert.deepEqual(await (await api.get(attachmentUrl)).body(), content);
  function chunk(type, data) { const n = Buffer.from(type), len = Buffer.alloc(4), crc = Buffer.alloc(4); len.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(Buffer.concat([n, data]))); return Buffer.concat([len, n, data, crc]); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(1); ihdr.writeUInt32BE(1, 4); ihdr[8] = 8; ihdr[9] = 6;
  const png = Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.from([0,30,100,200,255]))), chunk('IEND', Buffer.alloc(0))]);
  const current = await json(await api.get(`/api/usuarios/${user.id}/foto/estado`));
  const photo = await json(await api.post(`/api/usuarios/${user.id}/foto`, { headers: { 'X-CSRF-TOKEN': await csrf(), 'If-Match': current.fotoVersao || 'sem-foto' },
    multipart: { foto: { name: 'docker.png', mimeType: 'image/png', buffer: png } } }));
  const photoBytes = await (await api.get(`/api/usuarios/${user.id}/foto`)).body();
  assert.ok(photo.fotoVersao && photoBytes.length <= 200 * 1024);
  assert.equal((await api.get('/mcp')).status(), 404, 'Integração não ativada na publicação inicial');
  browser = await chromium.launch({ channel: 'msedge', headless: true });
  const context = await browser.newContext({ baseURL, ignoreHTTPSErrors: true, storageState: await api.storageState(), viewport: { width: 375, height: 812 } });
  const page = await context.newPage(); await page.goto('/#helper');
  await page.getByRole('heading', { name: 'Minha conta', exact: true }).waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: path.join(root, 'artifacts/docker-mobile.png') });
  console.log('PASS: login/cookie Secure, criação de chamado, anexo privado, SkiaSharp Linux/foto e interface móvel');
  docker(['up', '-d', '--force-recreate', 'app']);
  const until = Date.now() + 90000;
  while (Date.now() < until) { try { if ((await api.get('/api/auth/sessao')).status() === 200) break; } catch {} await new Promise(r => setTimeout(r, 500)); }
  await json(await api.get('/api/auth/sessao')); // Mesmo cookie: key ring e certificado persistem.
  assert.deepEqual(await (await api.get(attachmentUrl)).body(), content);
  assert.deepEqual(await (await api.get(`/api/usuarios/${user.id}/foto`)).body(), photoBytes);
  assert.equal((await api.get(`/api/chamados/${ticket.id}`)).status(), 200);
  docker(['stop', 'sql']);
  assert.equal((await api.get('/api/health')).status(), 200);
  assert.equal((await api.get('/api/health/database')).status(), 503);
  assert.equal((await api.get('/api/auth/sessao')).status(), 503, 'Falha SQL não vira logout ou erro 500');
  docker(['restart', 'app']);
  const alive = Date.now() + 60000;
  while (Date.now() < alive) { try { if ((await api.get('/api/health')).status() === 200) break; } catch {} await new Promise(r => setTimeout(r, 500)); }
  assert.equal((await api.get('/api/health')).status(), 200, 'Aplicação inicia mesmo com banco parado');
  docker(['start', 'sql']);
  const recovery = Date.now() + 60000;
  while (Date.now() < recovery) { try { if ((await api.get('/api/auth/sessao')).status() === 200) break; } catch {} await new Promise(r => setTimeout(r, 500)); }
  await json(await api.get('/api/auth/sessao'));
  console.log('PASS: sessão, fotos, anexos e banco preservados ao recriar a aplicação; API viva com SQL indisponível');
})().catch(e => { console.error(e.stack); process.exitCode = 1; }).finally(async () => {
  // Nunca remove volumes nem o SQL Express local. Garante retorno do SQL após o teste.
  try { docker(['start', 'sql']); } catch {}
  await browser?.close(); await api?.dispose();
});
