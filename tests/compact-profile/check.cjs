const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  { spawn, execFileSync } = require("node:child_process");
const { request, chromium } = require(
  process.env.PLAYWRIGHT_MODULE || "playwright",
);
const root = path.resolve(__dirname, "../.."),
  baseURL = "http://localhost:5092",
  suffix = crypto.randomBytes(5).toString("hex"),
  storage = path.join(root, "artifacts/compact-storage");
const secretId = fs
    .readFileSync(
      path.join(root, "src/Grav8Workflow/Grav8Workflow.csproj"),
      "utf8",
    )
    .match(/<UserSecretsId>(.*?)<\/UserSecretsId>/)[1],
  secrets = JSON.parse(
    fs
      .readFileSync(
        path.join(
          process.env.APPDATA,
          "Microsoft/UserSecrets",
          secretId,
          "secrets.json",
        ),
        "utf8",
      )
      .replace(/^\uFEFF/, ""),
  );
let app, browser, ui;
const contexts = [];
const { deflateSync, crc32 } = require("node:zlib");
function chunk(tipo, data) {
  const name = Buffer.from(tipo),
    len = Buffer.alloc(4),
    crc = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([len, name, data, crc]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(1, 0);
ihdr.writeUInt32BE(1, 4);
ihdr[8] = 8;
ihdr[9] = 6;
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(Buffer.from([0, 30, 100, 200, 255]))),
  chunk("IEND", Buffer.alloc(0)),
]);
function sql(query) {
  return execFileSync(
    "sqlcmd",
    [
      "-S",
      ".\\SQLEXPRESS",
      "-d",
      "Grav8Workflow_IdentityChecks",
      "-E",
      "-C",
      "-I",
      "-b",
      "-h",
      "-1",
      "-W",
      "-Q",
      "SET NOCOUNT ON; " + query,
    ],
    { encoding: "utf8" },
  ).trim();
}
async function ctx() {
  const c = await request.newContext({ baseURL });
  contexts.push(c);
  return c;
}
async function call(c, url, data, method = "POST", headers = {}) {
  const csrf = await c.get("/api/auth/csrf");
  return c.fetch(url, {
    method,
    data,
    headers: { "X-CSRF-TOKEN": (await csrf.json()).token, ...headers },
  });
}
async function login(c, login, senha) {
  assert.equal(
    (await call(c, "/api/auth/login", { login, senha })).status(),
    200,
  );
  return (await c.get("/api/auth/sessao")).json();
}
async function upload(c, id, version, name = "perfil.png", buffer = png) {
  const csrf = await c.get("/api/auth/csrf");
  return c.post(`/api/usuarios/${id}/foto`, {
    headers: {
      "X-CSRF-TOKEN": (await csrf.json()).token,
      "If-Match": version || "sem-foto",
    },
    multipart: { foto: { name, mimeType: "image/png", buffer } },
  });
}
async function launch(client) {
  app = spawn(
    "dotnet",
    [
      path.join(root, "artifacts/compact-api/Grav8Workflow.dll"),
      "--urls",
      baseURL,
      "--contentRoot",
      path.join(root, "src/Grav8Workflow"),
      "--webroot",
      path.join(root, "frontend/dist"),
    ],
    {
      env: {
        ...process.env,
        DOTNET_ENVIRONMENT: "Development",
        ConnectionStrings__Workflow:
          "Server=.\\SQLEXPRESS;Database=Grav8Workflow_IdentityChecks;Integrated Security=True;TrustServerCertificate=True;Connect Timeout=3",
        Anexos__DiretorioPrivado: storage,
        Identidade__RateLimit__Login: "100",
        Logging__LogLevel__Default: "Error",
      },
      windowsHide: true,
      stdio: "ignore",
    },
  );
  let ready = false;
  for (let i = 0; i < 100; i++) {
    try {
      if ((await client.get("/api/health")).ok()) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(ready, "API iniciou");
}
(async () => {
  const admin = await ctx();
  await launch(admin);
  const adm = await login(
    admin,
    secrets["Provisionamento:Administradores:0:Login"],
    secrets["Provisionamento:Administradores:0:Senha"],
  );
  const password = crypto.randomBytes(12).toString("hex");
  async function create(tag) {
    const r = await call(admin, "/api/usuarios", {
      nome: `Foto ${tag} ${suffix}`,
      login: `foto_${tag}_${suffix}`,
      email: null,
      senha: password,
      ativo: true,
      administrador: false,
    });
    assert.equal(r.status(), 201);
    return r.json();
  }
  const a = await create("a"),
    b = await create("b"),
    outsider = await create("isolado"),
    self = await ctx(),
    other = await ctx(),
    anon = await ctx();
  await login(self, a.login, password);
  await login(other, outsider.login, password);
  sql(`DELETE MembrosAreas WHERE UsuarioId='${outsider.id}';`);
  assert.equal((await anon.get(`/api/usuarios/${a.id}/foto`)).status(), 401);
  assert.equal((await self.get(`/api/usuarios/${a.id}/foto`)).status(), 404);
  let r = await upload(self, a.id, null);
  assert.equal(r.status(), 200, await r.text());
  let version = (await r.json()).fotoVersao;
  assert.ok(version);
  assert.equal((await self.get("/api/auth/sessao")).status(), 200);
  assert.equal(
    (await (await self.get("/api/auth/sessao")).json()).fotoVersao,
    version,
  );
  const fotoFinal = await self.get(`/api/usuarios/${a.id}/foto`);
  assert.equal(fotoFinal.headers()["content-type"], "image/jpeg");
  assert.ok((await fotoFinal.body()).length <= 200 * 1024);
  assert.equal((await other.get(`/api/usuarios/${a.id}/foto`)).status(), 404);
  assert.equal((await upload(self, b.id, null)).status(), 404);
  assert.equal((await upload(admin, b.id, null)).status(), 200);
  assert.equal(
    (
      await upload(
        self,
        a.id,
        version,
        "malicioso.svg",
        Buffer.from('<svg onload="alert(1)"/>'),
      )
    ).status(),
    400,
  );
  assert.equal(
    (
      await upload(
        self,
        a.id,
        version,
        "falso.png",
        Buffer.from("arquivo inválido"),
      )
    ).status(),
    400,
  );
  assert.equal(
    (
      await upload(
        self,
        a.id,
        version,
        "grande.png",
        Buffer.alloc(2 * 1024 * 1024 + 1),
      )
    ).status(),
    400,
  );
  const oldKey = sql(
    `SELECT Chave FROM FotosUsuarios WHERE UsuarioId='${a.id}'`,
  );
  r = await upload(self, a.id, version);
  assert.equal(r.status(), 200);
  const next = (await r.json()).fotoVersao;
  assert.notEqual(version, next);
  assert.ok(!fs.existsSync(path.join(storage, oldKey)));
  assert.equal((await upload(self, a.id, version)).status(), 409);
  version = next;
  // A reconciliação não pode excluir fotos referenciadas, mesmo antigas.
  const key = sql(`SELECT Chave FROM FotosUsuarios WHERE UsuarioId='${a.id}'`),
    oldDate = new Date(Date.now() - 2 * 86400000);
  fs.utimesSync(path.join(storage, key), oldDate, oldDate);
  const ended = new Promise((resolve) => app.once("exit", resolve));
  app.kill();
  await ended;
  await launch(admin);
  await new Promise((r) => setTimeout(r, 250));
  assert.equal((await self.get(`/api/usuarios/${a.id}/foto`)).status(), 200);
  assert.ok(fs.existsSync(path.join(storage, key)));
  assert.equal(
    (
      await call(self, `/api/usuarios/${a.id}/foto`, undefined, "DELETE", {
        "If-Match": version,
      })
    ).status(),
    200,
  );
  assert.equal((await self.get(`/api/usuarios/${a.id}/foto`)).status(), 404);
  assert.equal((await self.get("/api/auth/sessao")).status(), 200);
  console.log(
    "PASS: foto própria/admin, leitura autorizada, tipo/tamanho/assinatura, substituição, concorrência, remoção e preservação pela limpeza sem revogar sessão",
  );
  const areas = (await (await self.get("/api/quadros")).json()).areas;
  const area = areas.find((x) => x.podeEditar);
  assert.ok(area);
  r = await call(self, "/api/quadros", {
    nome: "Compacto " + suffix,
    areaTrabalhoId: area.id,
    descricao: "Descrição que permanece disponível na configuração.",
  });
  assert.ok(r.ok());
  const board = await r.json();
  let q;
  async function read() {
    q = await (await self.get("/api/quadros/" + board.id)).json();
    return q;
  }
  await read();
  async function mutate(url, data = {}, method = "POST") {
    const r = await call(
      self,
      "/api/quadros/" + board.id + url,
      { ...data, versao: q.versao },
      method,
    );
    assert.ok(r.ok(), await r.text());
    const result = await r.json();
    await read();
    return result;
  }
  const oldList = (await mutate("/listas", { nome: "Existente" })).id;
  assert.equal(q.listas.find((l) => l.id === oldList).icone, null);
  const backlog = (await mutate("/listas", { nome: "Backlog", icone: "inbox" }))
    .id;
  assert.equal(q.listas.find((l) => l.id === backlog).icone, "inbox");
  await mutate("/listas/" + backlog, { nome: "Backlog", icone: "flag" }, "PUT");
  assert.equal(q.listas.find((l) => l.id === backlog).icone, "flag");
  r = await call(
    self,
    `/api/quadros/${board.id}/listas/${backlog}`,
    { nome: "Backlog", icone: "<script>", versao: q.versao },
    "PUT",
  );
  assert.equal(r.status(), 400);
  await mutate("/listas/" + backlog, { nome: "Backlog", icone: null }, "PUT");
  assert.equal(q.listas.find((l) => l.id === backlog).icone, null);
  const cardId = (
    await mutate("/cards", {
      listaId: oldList,
      titulo: "Card essencial " + suffix,
    })
  ).id;
  await mutate(
    "/cards/" + cardId,
    {
      titulo: "Card essencial " + suffix,
      descricaoHtml: "<p>Detalhes no modal.</p>",
      responsaveis: [a.id, b.id],
      inicio: null,
      prazo: null,
      metaConcluida: false,
      capaAnexoId: null,
      chamadoVersao: null,
      cardVersao: q.cards.find((c) => c.id === cardId).cardVersao,
    },
    "PUT",
  );
  assert.equal(q.cards.find((c) => c.id === cardId).responsaveis.length, 2);
  console.log(
    "PASS: ícones nulos de listas anteriores, criação/alteração/remoção persistidas e validação da allowlist",
  );
  browser = await chromium.launch({ channel: "msedge", headless: true });
  const bc = await browser.newContext({
    storageState: await self.storageState(),
    viewport: { width: 1440, height: 1000 },
  });
  ui = await bc.newPage();
  ui.setDefaultTimeout(12000);
  const errors = [];
  ui.on("pageerror", (e) => errors.push(e.message));
  await ui.goto(baseURL + "/#helper");
  await ui.locator("input[type=file]:enabled").waitFor();
  await ui
    .getByLabel("Foto de perfil", { exact: true })
    .setInputFiles({ name: "nova.png", mimeType: "image/png", buffer: png });
  await ui
    .getByRole("dialog", { name: "Ajustar foto", exact: true })
    .getByRole("button", { name: "Salvar", exact: true })
    .click();
  await ui.getByText("Foto salva.", { exact: true }).waitFor();
  await ui.waitForFunction(
    () =>
      document.querySelector(".topbar-actions .avatar-button img")
        ?.naturalWidth > 0,
  );
  await ui.getByRole("link", { name: "Área de Trabalho", exact: true }).click();
  await ui
    .getByLabel("Área de trabalho", { exact: true })
    .selectOption(area.id);
  await ui
    .getByRole("button", { name: "Compacto " + suffix, exact: true })
    .click();
  await ui
    .getByRole("heading", { name: "Compacto " + suffix, exact: true })
    .waitFor();
  assert.equal(
    await ui.getByRole("button", { name: /^(Atualizar|Editar)/ }).count(),
    0,
  );
  assert.equal(
    await ui.getByText("Organize o próximo passo.", { exact: true }).count(),
    0,
  );
  assert.equal(await ui.locator(".kanban-card .card-ticket").count(), 0);
  assert.equal(await ui.locator(".kanban-card .card-badges").count(), 0);
  const avatar = ui
    .locator(".kanban-card")
    .getByRole("button", { name: "Ver perfil de " + a.nome, exact: true });
  await avatar.waitFor();
  await ui.waitForFunction(
    () =>
      document.querySelector(".kanban-card .avatar-button img")?.naturalWidth >
      0,
  );
  await avatar.click();
  const pop = ui.getByRole("dialog", {
    name: "Perfil de " + a.nome,
    exact: true,
  });
  await pop.waitFor();
  assert.equal(await ui.locator(".kanban-dialog[open]").count(), 0);
  await ui.keyboard.press("Escape");
  await pop.waitFor({ state: "hidden" });
  await avatar.click();
  await pop.waitFor();
  await ui.mouse.click(5, 5);
  await pop.waitFor({ state: "hidden" });
  assert.equal(await ui.locator(".kanban-dialog[open]").count(), 0);
  await ui
    .getByRole("button", { name: "Configurar lista Backlog", exact: true })
    .click();
  await ui.getByRole("button", { name: "Foguete", exact: true }).click();
  await ui
    .getByRole("dialog")
    .getByRole("button", { name: "Salvar", exact: true })
    .click();
  await ui.locator(".kanban-dialog").waitFor({ state: "hidden" });
  await read();
  assert.equal(q.listas.find((l) => l.id === backlog).icone, "rocket");
  await ui
    .getByRole("button", { name: "Configurar lista Backlog", exact: true })
    .click();
  await ui.getByRole("button", { name: "Sem ícone", exact: true }).click();
  await ui
    .getByRole("dialog")
    .getByRole("button", { name: "Salvar", exact: true })
    .click();
  await ui.locator(".kanban-dialog").waitFor({ state: "hidden" });
  await read();
  assert.equal(q.listas.find((l) => l.id === backlog).icone, null);
  await ui
    .getByRole("button", { name: "Compacto " + suffix, exact: true })
    .click();
  await ui
    .getByRole("dialog")
    .getByLabel("Nome", { exact: true })
    .fill("Compacto alterado " + suffix);
  await ui
    .getByRole("dialog")
    .getByRole("button", { name: "Salvar", exact: true })
    .click();
  await ui.locator(".kanban-dialog").waitFor({ state: "hidden" });
  await ui
    .getByRole("heading", { name: "Compacto alterado " + suffix, exact: true })
    .waitFor();
  await ui.getByLabel("Ações da lista Backlog", { exact: true }).click();
  await ui
    .getByRole("button", { name: "Arquivar lista Backlog", exact: true })
    .click();
  await ui
    .getByRole("button", { name: "Confirmar arquivamento", exact: true })
    .click();
  await ui.locator(".kanban-dialog").waitFor({ state: "hidden" });
  await read();
  assert.equal(q.listas.find((l) => l.id === backlog).arquivada, true);
  await ui.getByRole("button", { name: "Arquivados", exact: true }).click();
  await ui
    .getByRole("button", { name: "Restaurar lista", exact: true })
    .click();
  await ui
    .getByRole("button", { name: "Configurar lista Backlog", exact: true })
    .waitFor();
  await read();
  assert.equal(q.listas.find((l) => l.id === backlog).arquivada, false);
  for (const width of [320, 375, 768, 1024, 1440]) {
    await ui.setViewportSize({ width, height: 1000 });
    assert.ok(
      await ui.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "Layout " + width,
    );
  }
  await ui.setViewportSize({ width: 1440, height: 1000 });
  await ui.getByRole("button", { name: "Arquivados", exact: true }).click();
  await ui.screenshot({
    path: path.join(root, "artifacts/compact-board.png"),
    fullPage: true,
  });
  // O puxador continua sendo o único ponto que inicia o arraste.
  const from = ui.getByRole("button", {
      name: "Arrastar card Card essencial " + suffix,
      exact: true,
    }),
    to = ui
      .getByRole("region", { name: "Lista Backlog", exact: true })
      .locator(".list-drop-end");
  await from.scrollIntoViewIfNeeded();
  await to.scrollIntoViewIfNeeded();
  const f = await from.boundingBox(),
    t = await to.boundingBox();
  const moved = ui.waitForResponse(
    (r) =>
      r.url().endsWith("/cards/" + cardId + "/mover") &&
      r.request().method() === "POST",
  );
  await ui.mouse.move(f.x + f.width / 2, f.y + f.height / 2);
  await ui.mouse.down();
  await ui.mouse.move(f.x + f.width / 2 + 12, f.y + f.height / 2, { steps: 3 });
  await ui.mouse.move(t.x + t.width / 2, t.y + t.height / 2, { steps: 15 });
  await ui.waitForTimeout(150);
  await ui.mouse.up();
  assert.equal((await moved).status(), 200);
  await read();
  assert.equal(q.cards.find((c) => c.id === cardId).listaId, backlog);
  await ui
    .getByRole("button", {
      name: "Abrir card Card essencial " + suffix,
      exact: true,
    })
    .click();
  await ui
    .getByRole("textbox", { name: "Descrição formatada", exact: true })
    .waitFor();
  await ui.getByRole("button", { name: "Arquivar card", exact: true }).click();
  await ui.locator(".kanban-dialog").waitFor({ state: "hidden" });
  await read();
  assert.equal(q.cards.find((c) => c.id === cardId).arquivado, true);
  await mutate("/cards/" + cardId + "/arquivo", { arquivado: false });
  // Imagem que falha deve mostrar iniciais e manter o perfil acessível.
  await ui.route("**/api/usuarios/" + a.id + "/foto?*", (route) =>
    route.fulfill({ status: 404, body: "" }),
  );
  await ui.reload();
  await ui
    .getByLabel("Área de trabalho", { exact: true })
    .selectOption(area.id);
  await ui
    .getByRole("button", { name: "Compacto alterado " + suffix, exact: true })
    .click();
  await ui.waitForFunction(() =>
    [...document.querySelectorAll(".kanban-card .avatar-button")].some(
      (b) => b.querySelector("span")?.textContent === "FA",
    ),
  );
  assert.equal(await ui.locator(".kanban-dialog[open]").count(), 0);
  await ui.unroute("**/api/usuarios/" + a.id + "/foto?*");
  await ui.getByRole("link", { name: "Helper", exact: true }).click();
  await ui.getByRole("button", { name: "Remover foto", exact: true }).click();
  await ui.getByText("Foto removida.", { exact: true }).waitFor();
  assert.equal((await self.get(`/api/usuarios/${a.id}/foto`)).status(), 404);
  const ac = await browser.newContext({
    storageState: await admin.storageState(),
  });
  const ap = await ac.newPage();
  await ap.goto(baseURL + "/#usuarios");
  await ap
    .getByRole("button", { name: "Editar " + b.nome, exact: true })
    .waitFor();
  await ap
    .getByRole("button", { name: "Editar " + b.nome, exact: true })
    .click();
  await ap.locator("input[type=file]:enabled").waitFor();
  await ap.getByLabel("Foto de perfil", { exact: true }).setInputFiles({
    name: "administrador.png",
    mimeType: "image/png",
    buffer: png,
  });
  await ap
    .getByRole("dialog", { name: "Ajustar foto", exact: true })
    .getByRole("button", { name: "Salvar", exact: true })
    .click();
  await ap.getByText("Foto salva.", { exact: true }).waitFor();
  const tc = await browser.newContext({
    storageState: await admin.storageState(),
    viewport: { width: 375, height: 812 },
    isMobile: true,
    hasTouch: true,
  });
  const tp = await tc.newPage();
  tp.on("pageerror", (e) => errors.push(e.message));
  await tp.goto(baseURL + "/#trabalho");
  await tp
    .getByLabel("Área de trabalho", { exact: true })
    .selectOption(area.id);
  await tp
    .getByRole("button", { name: "Compacto alterado " + suffix, exact: true })
    .tap();
  const mobileAvatar = tp
    .locator(".kanban-card")
    .getByRole("button", { name: "Ver perfil de " + b.nome, exact: true });
  await mobileAvatar.tap();
  await tp
    .getByRole("dialog", { name: "Perfil de " + b.nome, exact: true })
    .waitFor();
  assert.equal(await tp.locator(".kanban-dialog[open]").count(), 0);
  await tp.screenshot({
    path: path.join(root, "artifacts/compact-mobile-popover.png"),
    fullPage: false,
  });
  await tp.getByRole("button", { name: "Fechar perfil", exact: true }).tap();
  await tp
    .getByRole("dialog", { name: "Perfil de " + b.nome, exact: true })
    .waitFor({ state: "hidden" });
  await tc.close();
  console.log(
    "PASS: avatar e popover por toque emulado em 375px sem abrir ou arrastar o card",
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS: foto própria pela UI, atualização de avatar, popover/Escape/clique externo, fallback, ícones, edição por título, arquivo por ícone, arraste e layout 320–1440; administrador altera foto de outro usuário",
  );
})()
  .catch(async (e) => {
    console.error(e.stack || e.message);
    if (ui) {
      await ui
        .screenshot({
          path: path.join(root, "artifacts/compact-failure.png"),
          fullPage: true,
        })
        .catch(() => {});
      console.error((await ui.locator("body").innerText()).slice(0, 1800));
    }
    process.exitCode = 1;
  })
  .finally(async () => {
    await browser?.close();
    for (const c of contexts) await c.dispose();
    app?.kill();
  });
