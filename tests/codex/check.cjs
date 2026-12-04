const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { spawn, execFileSync } = require('node:child_process');
const { request, chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '../..'), baseURL = 'http://localhost:5095', suffix = crypto.randomBytes(5).toString('hex');
const secrets = JSON.parse(fs.readFileSync(path.join(process.env.APPDATA, 'Microsoft/UserSecrets/Grav8Workflow-Development/secrets.json'), 'utf8').replace(/^\uFEFF/, ''));
let app, browser, page, logs = ''; const contexts = [];
const sql = q => execFileSync('sqlcmd', ['-S', '.\\SQLEXPRESS', '-d', 'Grav8Workflow_IdentityChecks', '-E', '-C', '-I', '-b', '-h', '-1', '-W', '-Q', 'SET NOCOUNT ON; ' + q], { encoding: 'utf8' }).trim();
async function ctx() { const c = await request.newContext({ baseURL }); contexts.push(c); return c; }
async function mutate(c, url, data) { const token = (await (await c.get('/api/auth/csrf')).json()).token; return c.post(url, { data, headers: { 'X-CSRF-TOKEN': token } }); }
async function json(r, status = 200) { assert.equal(r.status(), status, (await r.text()).slice(0, 500)); return r.json(); }
async function login(c, user, senha) { await json(await mutate(c, '/api/auth/login', { login: user, senha })); return json(await c.get('/api/auth/sessao')); }
const state = (c, id) => c.get(`/api/usuarios/${id}/codex`).then(json);
function authQuery() {
  const verifier = crypto.randomBytes(48).toString('base64url');
  return { verifier, params: new URLSearchParams({ client_id: 'grav8-codex', redirect_uri: 'http://127.0.0.1:57891/callback',
    response_type: 'code', scope: 'grav8:workflow offline_access', state: crypto.randomBytes(20).toString('hex'),
    code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', resource: baseURL + '/mcp' }) };
}
async function consent(c, id, password, query) {
  const token = (await (await c.get('/api/auth/csrf')).json()).token, e = await state(c, id);
  const r = await c.post('/connect/authorize', { form: { ...Object.fromEntries(query.params), versao: e.versao, senha: password, decisao: 'autorizar', __RequestVerificationToken: token }, maxRedirects: 0 });
  assert.equal(r.status(), 302, (await r.text()).slice(0, 500)); const url = new URL(r.headers().location);
  assert.equal(url.searchParams.get('state'), query.params.get('state')); assert.ok(url.searchParams.get('code'), r.headers().location);
  assert.equal(url.searchParams.get('iss'), baseURL + '/'); return url.searchParams.get('code');
}
async function exchange(c, query, code, verifier = query.verifier) { return c.post('/connect/token', { form: { client_id: 'grav8-codex', redirect_uri: query.params.get('redirect_uri'), grant_type: 'authorization_code', code, code_verifier: verifier } }); }
async function rpc(c, token, method, params = {}) {
  const r = await c.post('/mcp', { data: { jsonrpc: '2.0', id: crypto.randomUUID(), method, params }, headers: {
    Authorization: `Bearer ${token}`, Accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-11-25' } });
  const text = await r.text(); if (!r.ok()) return { status: r.status(), text };
  const msg = text.startsWith('data:') || text.includes('\ndata:') ? JSON.parse(text.split('\n').find(l => l.startsWith('data:')).slice(5)) : JSON.parse(text);
  return msg;
}
function result(msg) { assert.ok(!msg.error && !msg.result?.isError, JSON.stringify(msg).slice(0, 700)); return JSON.parse(msg.result.content[0].text); }
(async () => {
  app = spawn('dotnet', [path.join(root, 'artifacts/codex-api/Grav8Workflow.dll'), '--urls', baseURL, '--contentRoot', path.join(root, 'src/Grav8Workflow'), '--webroot', path.join(root, 'frontend/dist')], {
    windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, DOTNET_ENVIRONMENT: 'Development',
      ConnectionStrings__Workflow: 'Server=.\\SQLEXPRESS;Database=Grav8Workflow_IdentityChecks;Integrated Security=True;TrustServerCertificate=True;Connect Timeout=3',
      Codex__Emissor: baseURL + '/', Codex__InterfaceDesenvolvimento: '', Identidade__RateLimit__Login: '10000', Logging__LogLevel__Default: 'Warning',
      Anexos__DiretorioPrivado: path.join(root, 'artifacts/codex-storage') } });
  app.stdout.on('data', b => logs += b); app.stderr.on('data', b => logs += b);
  const admin = await ctx(), anon = await ctx(), self = await ctx(), other = await ctx();
  for (let i = 0; i < 100; i++) { try { if ((await anon.get('/api/health')).ok()) break; } catch {} if (app.exitCode !== null) throw Error(logs.slice(-2000)); await new Promise(r => setTimeout(r, 100)); }
  await login(admin, secrets['Provisionamento:Administradores:0:Login'], secrets['Provisionamento:Administradores:0:Senha']);
  const password = crypto.randomBytes(14).toString('hex');
  const create = name => mutate(admin, '/api/usuarios', { nome: name + suffix, login: name + suffix, email: null, senha: password, ativo: true, administrador: false }).then(r => json(r, 201));
  const u = await create('codex_'), outsider = await create('fora_'); await login(self, u.login, password); await login(other, outsider.login, password);
  assert.equal((await anon.get(`/api/usuarios/${u.id}/codex`)).status(), 401);
  assert.equal((await other.get(`/api/usuarios/${u.id}/codex`)).status(), 404);
  assert.equal((await mutate(admin, `/api/usuarios/${u.id}/codex`, { habilitar: true, versao: null, senha: password })).status(), 403);
  assert.equal((await self.post(`/api/usuarios/${u.id}/codex`, { data: { habilitar: true, versao: null, senha: password } })).status(), 400);
  assert.equal((await mutate(self, `/api/usuarios/${u.id}/codex`, { habilitar: true, versao: null, senha: 'errada' })).status(), 400);
  const e = await json(await mutate(self, `/api/usuarios/${u.id}/codex`, { habilitar: true, versao: null, senha: password })); assert.equal(e.status, 'aguardando');
  const metadata = await json(await anon.get('/.well-known/oauth-authorization-server')); assert.equal(metadata.issuer, baseURL + '/');
  assert.deepEqual(metadata.code_challenge_methods_supported, ['S256']);
  assert.equal((await self.post('/mcp', { data: { jsonrpc: '2.0', id: 1, method: 'tools/list' } })).status(), 401, 'Cookie não autoriza MCP');
  const protectedResource = await anon.get('/mcp'); assert.equal(protectedResource.status(), 401); assert.match(protectedResource.headers()['www-authenticate'], /resource_metadata/);
  const q = authQuery();
  const bad = new URLSearchParams(q.params); bad.set('redirect_uri', 'https://evil.invalid/callback');
  assert.equal((await anon.get('/connect/authorize?' + bad, { maxRedirects: 0 })).status(), 400);
  const noPkce = new URLSearchParams(q.params); noPkce.delete('code_challenge'); noPkce.delete('code_challenge_method');
  const no = await anon.get('/connect/authorize?' + noPkce, { maxRedirects: 0 }); assert.ok(no.status() === 302 || no.status() === 400); assert.ok(!no.headers().location?.startsWith('/codex/autorizar'));
  const validRequest = await anon.get('/connect/authorize?' + q.params, { maxRedirects: 0 });
  assert.equal(validRequest.status(), 302, await validRequest.text());
  assert.equal((await self.post('/connect/authorize', { form: { ...Object.fromEntries(q.params), senha: password, decisao: 'autorizar', versao: e.versao }, maxRedirects: 0 })).status(), 400);
  const code = await consent(self, u.id, password, q);
  assert.equal((await exchange(anon, q, code, crypto.randomBytes(48).toString('base64url'))).status(), 400);
  let issued = await json(await exchange(anon, q, code)); assert.ok(issued.access_token && issued.refresh_token); assert.ok(issued.expires_in <= 300);
  assert.equal((await exchange(anon, q, code)).status(), 400, 'Código de uso único');
  assert.ok([401, 403].includes((await rpc(anon, issued.access_token, 'tools/list')).status), 'Replay revoga a família de tokens');
  const novo = authQuery(); issued = await json(await exchange(anon, novo, await consent(self, u.id, password, novo)));
  console.log('PASS: vínculo individual, CSRF, senha, PKCE, callback restrito, código único e tokens curtos');
  const tools = await rpc(anon, issued.access_token, 'tools/list'); assert.ok(tools.result, JSON.stringify(tools)); assert.deepEqual(tools.result.tools.map(t => t.name).sort(), ['buscar_chamados', 'consultar_chamado', 'consultar_destinos', 'criar_chamado_com_card']);
  const area = crypto.randomUUID(), membro = crypto.randomUUID();
  sql(`INSERT AreasTrabalho(Id,Nome,Ativa) VALUES('${area}','Codex ${suffix}',1); INSERT MembrosAreas(AreaTrabalhoId,UsuarioId,PodeConsultarChamados,PodeCriarChamados) VALUES('${area}','${u.id}',1,1); DELETE MembrosAreas WHERE UsuarioId='${outsider.id}';`);
  const quadro = await json(await mutate(self, '/api/quadros', { nome: 'Codex ' + suffix, descricao: '', areaTrabalhoId: area }));
  const lista = await json(await mutate(self, `/api/quadros/${quadro.id}/listas`, { nome: 'Backlog', versao: quadro.versao }));
  const destinos = result(await rpc(anon, issued.access_token, 'tools/call', { name: 'consultar_destinos' }));
  const destino = destinos.quadros.find(q => q.id === quadro.id); assert.ok(destino.podeCriar);
  const entrada = { requisicaoId: crypto.randomUUID(), quadroId: quadro.id, listaId: lista.id, versaoQuadro: destino.versao, titulo: 'Ideia ' + suffix, descricao: 'Decisão registrada pela conversa.' };
  const chamar = input => rpc(anon, issued.access_token, 'tools/call', { name: 'criar_chamado_com_card', arguments: { entrada: input } });
  const created = result(await chamar(entrada)); assert.ok(created.numero > 0); assert.equal(result(await chamar(entrada)).chamadoId, created.chamadoId);
  const repetidos = await Promise.all([chamar(entrada), chamar(entrada)]); assert.ok(repetidos.every(r => result(r).chamadoId === created.chamadoId));
  assert.equal(sql(`SELECT COUNT(*) FROM Chamados WHERE Titulo='Ideia ${suffix}'`), '1');
  assert.ok((await chamar({ ...entrada, titulo: 'Mudou' })).result.isError);
  assert.equal(result(await rpc(anon, issued.access_token, 'tools/call', { name: 'consultar_chamado', arguments: { numero: created.numero } })).descricao, entrada.descricao);
  const atual = await json(await self.get(`/api/quadros/${quadro.id}`));
  const antes = sql(`SELECT COUNT(*) FROM Chamados WHERE AreaTrabalhoId='${area}'`);
  assert.ok((await chamar({ ...entrada, requisicaoId: crypto.randomUUID(), versaoQuadro: atual.versao, listaId: crypto.randomUUID() })).result.isError);
  assert.equal(sql(`SELECT COUNT(*) FROM Chamados WHERE AreaTrabalhoId='${area}'`), antes, 'Falha do card reverte chamado');
  sql(`UPDATE MembrosAreas SET PodeCriarChamados=0 WHERE UsuarioId='${u.id}' AND AreaTrabalhoId='${area}'`);
  assert.ok((await chamar({ ...entrada, requisicaoId: crypto.randomUUID(), versaoQuadro: atual.versao })).result.isError);
  sql(`UPDATE MembrosAreas SET PodeCriarChamados=1 WHERE UsuarioId='${u.id}' AND AreaTrabalhoId='${area}'`);
  assert.equal((await anon.post('/mcp', { data: {}, headers: { Authorization: 'Bearer ' + issued.access_token, Origin: 'https://evil.invalid' } })).status(), 403);
  assert.equal((await anon.post('/mcp', { data: 'x'.repeat(70000), headers: { Authorization: 'Bearer ' + issued.access_token } })).status(), 413);
  for (let i = 1; i < 10; i++) {
    const version = (await json(await self.get(`/api/quadros/${quadro.id}`))).versao;
    result(await chamar({ ...entrada, requisicaoId: crypto.randomUUID(), versaoQuadro: version, titulo: 'Limite ' + suffix + ' ' + i }));
  }
  assert.ok((await chamar({ ...entrada, requisicaoId: crypto.randomUUID() })).result.isError);
  assert.equal(sql(`SELECT COUNT(*) FROM OperacoesCodex WHERE UsuarioId='${u.id}'`), '10', 'Limite persistente de criação');
  console.log('PASS: ferramentas restritas, permissões atuais, criação atômica, repetição idempotente e isolamento de origem/tamanho');
  browser = await chromium.launch({ channel: 'msedge', headless: true });
  const bc = await browser.newContext({ storageState: await self.storageState() }); page = await bc.newPage();
  await page.goto(baseURL + '/#helper'); const control = page.getByRole('region', { name: 'Conexão com Codex' }); await control.getByRole('button', { name: 'Codex vinculado', exact: true }).waitFor();
  for (const width of [320, 375, 768, 1024, 1440]) { await page.setViewportSize({ width, height: 900 }); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); }
  await page.setViewportSize({ width: 375, height: 812 }); await control.scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(root, 'artifacts/codex-mobile.png') });
  const adminBrowser = await browser.newContext({ storageState: await admin.storageState() }); const ap = await adminBrowser.newPage();
  await ap.goto(baseURL + '/#usuarios'); await ap.getByRole('textbox', { name: 'Buscar usuários' }).fill(u.login); await ap.getByRole('button', { name: 'Editar ' + u.nome, exact: true }).click();
  const editControl = ap.getByRole('region', { name: 'Conexão com Codex' }); await editControl.getByText('Codex · Conectado', { exact: true }).waitFor();
  for (const width of [320, 375, 768, 1024, 1440]) { await ap.setViewportSize({ width, height: 900 }); assert.ok(await ap.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); }
  await ap.setViewportSize({ width: 375, height: 812 }); await editControl.scrollIntoViewIfNeeded();
  await ap.screenshot({ path: path.join(root, 'artifacts/codex-user-editor-mobile.png') });
  const cancelRect = await ap.locator('.user-editor .form-actions').getByRole('button', { name: 'Cancelar', exact: true }).boundingBox();
  const saveRect = await ap.getByRole('button', { name: 'Salvar usuário', exact: true }).boundingBox();
  assert.ok(saveRect.x >= cancelRect.x + cancelRect.width + 10 || saveRect.y >= cancelRect.y + cancelRect.height + 10, 'Ações de salvar/cancelar separadas');
  assert.equal(await editControl.getByRole('button', { name: 'Vincular Codex' }).count(), 0); await editControl.getByRole('button', { name: 'Revogar acesso do Codex' }).click();
  await editControl.getByText('Codex · Desconectado', { exact: true }).waitFor();
  assert.ok([401, 403].includes((await rpc(anon, issued.access_token, 'tools/list')).status));
  assert.equal((await anon.post('/connect/token', { form: { client_id: 'grav8-codex', grant_type: 'refresh_token', refresh_token: issued.refresh_token } })).status(), 400);
  console.log('PASS: controle no editar usuário, layout 320–1440, administração só revoga; tokens e renovação bloqueados após revogação');
  await page.reload(); await control.getByRole('button', { name: 'Vincular Codex', exact: true }).waitFor();
  await control.getByRole('button', { name: 'Vincular Codex', exact: true }).click();
  const linkDialog = page.getByRole('dialog', { name: 'Vincular Codex', exact: true });
  await linkDialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
  assert.equal((await state(self, u.id)).status, 'desconectado', 'Fechar modal não habilita vínculo');
  await control.getByRole('button', { name: 'Vincular Codex', exact: true }).click();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: path.join(root, 'artifacts/codex-link-dialog-desktop.png') });
  for (const theme of ['light', 'dark']) {
    await page.evaluate(theme => { document.documentElement.dataset.theme = theme; }, theme);
    for (const width of [320, 375, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 812 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const b = await linkDialog.boundingBox(); assert.ok(b.width <= width && b.height < 700, 'Modal compacto');
    }
    await page.setViewportSize({ width: 375, height: 812 });
    await page.screenshot({ path: path.join(root, `artifacts/codex-link-dialog-${theme}.png`) });
  }
  await control.getByLabel('Confirme sua senha atual').fill(password); await control.getByRole('button', { name: 'Continuar', exact: true }).click();
  await control.getByText('Aguardando autorização no Codex', { exact: true }).waitFor();
  const fluxo = authQuery(); let retorno;
  await page.route('http://127.0.0.1:57891/callback**', route => { retorno = new URL(route.request().url()); return route.fulfill({ contentType: 'text/html', body: 'Autorização recebida.' }); });
  await page.goto(baseURL + '/connect/authorize?' + fluxo.params);
  await page.getByLabel('Senha atual', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Autorizar conexão', exact: true }).click(); await page.waitForURL('http://127.0.0.1:57891/callback**');
  assert.ok(retorno.searchParams.get('code')); const grant = await json(await exchange(anon, fluxo, retorno.searchParams.get('code')));
  const refresh = () => anon.post('/connect/token', { form: { client_id: 'grav8-codex', grant_type: 'refresh_token', refresh_token: grant.refresh_token } });
  const renovado = await json(await refresh()); assert.notEqual(renovado.refresh_token, grant.refresh_token);
  assert.ok((await rpc(anon, renovado.access_token, 'tools/list')).result);
  assert.equal((await anon.get('/api/auth/sessao', { headers: { Authorization: 'Bearer ' + renovado.access_token } })).status(), 401, 'Token MCP não concede sessão web');
  const cancelamento = authQuery(); await page.goto(baseURL + '/connect/authorize?' + cancelamento.params);
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click(); await page.waitForURL('http://127.0.0.1:57891/callback**');
  assert.equal(retorno.searchParams.get('error'), 'access_denied'); assert.ok((await rpc(anon, renovado.access_token, 'tools/list')).result);
  assert.equal((await refresh()).status(), 400, 'Refresh antigo não pode ser reutilizado');
  assert.ok([401, 403].includes((await rpc(anon, renovado.access_token, 'tools/list')).status), 'Replay de refresh revoga família');
  console.log('PASS: habilitar e consentir pela interface, cancelar sem revogar, renovar com rotação e detectar replay de refresh');
  const reauth = authQuery(); const novoGrant = await json(await exchange(anon, reauth, await consent(self, u.id, password, reauth)));
  sql(`UPDATE Usuarios SET SecurityStamp=CONVERT(nvarchar(36),NEWID()) WHERE Id='${u.id}'`);
  assert.ok([401, 403].includes((await rpc(anon, novoGrant.access_token, 'tools/list')).status));
  assert.equal((await anon.post('/connect/token', { form: { client_id: 'grav8-codex', grant_type: 'refresh_token', refresh_token: novoGrant.refresh_token } })).status(), 400);
  console.log('PASS: mudança do security stamp bloqueia acesso e renovação sem esperar expiração');
  assert.ok(!logs.includes(password) && !logs.includes(issued.access_token));
  const ended = new Promise(resolve => app.once('exit', resolve)); app.kill(); await ended;
  app = spawn('dotnet', [path.join(root, 'artifacts/codex-api/Grav8Workflow.dll'), '--urls', baseURL, '--contentRoot', path.join(root, 'src/Grav8Workflow'), '--webroot', path.join(root, 'frontend/dist')], {
    windowsHide: true, stdio: 'ignore', env: { ...process.env, DOTNET_ENVIRONMENT: 'Development', Codex__Habilitado: 'false',
      ConnectionStrings__Workflow: 'Server=.\\SQLEXPRESS;Database=Grav8Workflow_IdentityChecks;Integrated Security=True;TrustServerCertificate=True;Connect Timeout=3',
      Anexos__DiretorioPrivado: path.join(root, 'artifacts/codex-storage') } });
  for (let i = 0; i < 100; i++) { try { if ((await anon.get('/api/health')).ok()) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
  assert.equal((await state(admin, u.id)).disponivel, false);
  assert.equal((await anon.get('/mcp')).status(), 404); assert.equal((await anon.post('/connect/token', { form: {} })).status(), 404);
  assert.equal((await anon.get('/.well-known/oauth-authorization-server')).status(), 404);
  console.log('PASS: desligamento global fecha MCP, OAuth e descoberta sem impedir a aplicação de iniciar');
  const endDisabled = new Promise(resolve => app.once('exit', resolve)); app.kill(); await endDisabled;
  app = spawn('dotnet', [path.join(root, 'artifacts/codex-api/Grav8Workflow.dll'), '--urls', baseURL, '--contentRoot', path.join(root, 'src/Grav8Workflow')], {
    windowsHide: true, stdio: 'ignore', env: { ...process.env, DOTNET_ENVIRONMENT: 'Development', Codex__Habilitado: 'true',
      Codex__Emissor: baseURL + '/', Codex__InterfaceDesenvolvimento: '', Codex__LimiteIpPorMinuto: '1',
      ConnectionStrings__Workflow: 'Server=.\\SQLEXPRESS;Database=Grav8Workflow_IdentityChecks;Integrated Security=True;TrustServerCertificate=True;Connect Timeout=3',
      Anexos__DiretorioPrivado: path.join(root, 'artifacts/codex-storage') } });
  for (let i = 0; i < 100; i++) { try { if ((await anon.get('/api/health')).ok()) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
  assert.equal((await anon.get('/mcp')).status(), 401);
  assert.equal((await anon.post('/connect/token', { form: { client_id: 'invalido' } })).status(), 429);
  console.log('PASS: cota por IP bloqueia antes da autenticação, incluindo requisições OAuth inválidas');
})().catch(async e => { console.error(e.stack); if (page) await page.screenshot({ path: path.join(root, 'artifacts/codex-failure.png') }).catch(() => {}); console.error(logs.slice(-1600)); process.exitCode = 1; })
.finally(async () => { await browser?.close(); for (const c of contexts) await c.dispose(); app?.kill(); });
