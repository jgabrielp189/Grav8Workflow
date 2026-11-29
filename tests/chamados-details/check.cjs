// SQL isolado e fixtures próprias; não altera chamados do banco de uso.
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  { spawn, execFileSync } = require("node:child_process");
const { chromium, request } = require(
  process.env.PLAYWRIGHT_MODULE || "playwright",
);
const root = path.resolve(__dirname, "../.."),
  baseURL = "http://localhost:5088";
const id = fs
  .readFileSync(
    path.join(root, "src/Grav8Workflow/Grav8Workflow.csproj"),
    "utf8",
  )
  .match(/<UserSecretsId>(.*?)<\/UserSecretsId>/)[1];
const secrets = JSON.parse(
  fs
    .readFileSync(
      path.join(
        process.env.APPDATA,
        "Microsoft/UserSecrets",
        id,
        "secrets.json",
      ),
      "utf8",
    )
    .replace(/^\uFEFF/, ""),
);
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
      "-Q",
      "SET NOCOUNT ON; " + query,
    ],
    { encoding: "utf8" },
  );
}
let app, browser, user, ticket;
const privateArea = crypto.randomUUID(),
  privateTicket = crypto.randomUUID();
const contexts = [];
async function context() {
  const c = await request.newContext({ baseURL });
  contexts.push(c);
  return c;
}
async function call(c, url, data) {
  const csrf = await c.get("/api/auth/csrf");
  return c.post(url, {
    data,
    headers: { "X-CSRF-TOKEN": (await csrf.json()).token },
  });
}
(async () => {
  app = spawn(
    "dotnet",
    [
      path.join(root, "artifacts/chamados-details/Grav8Workflow.dll"),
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
        Anexos__DiretorioPrivado: path.join(root, "artifacts/details-storage"),
        Logging__LogLevel__Default: "Error",
      },
      windowsHide: true,
      stdio: "ignore",
    },
  );
  const admin = await context();
  for (let i = 0; i < 100; i++) {
    try {
      if ((await admin.get("/api/health")).ok()) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.equal(
    (
      await call(admin, "/api/auth/login", {
        login: secrets["Provisionamento:Administradores:0:Login"],
        senha: secrets["Provisionamento:Administradores:0:Senha"],
      })
    ).status(),
    200,
  );
  const suffix = crypto.randomBytes(5).toString("hex"),
    password = crypto.randomBytes(12).toString("hex"),
    login = "detalhe_" + suffix;
  let r = await call(admin, "/api/usuarios", {
    nome: "Pessoa detalhes " + suffix,
    login,
    senha: password,
    ativo: true,
    administrador: false,
    email: null,
  });
  assert.equal(r.status(), 201);
  user = await r.json();
  const common = await context();
  assert.equal(
    (
      await call(common, "/api/auth/login", { login, senha: password })
    ).status(),
    200,
  );
  const options = await (await common.get("/api/chamados/opcoes")).json();
  const title = "Seleção de chamado " + suffix,
    description = "Descrição completa\nSegunda linha preservada. " + suffix;
  r = await call(common, "/api/chamados", {
    areaTrabalhoId: options.areas[0].id,
    titulo: title,
    descricao: description,
    responsavelId: user.id,
    prioridade: 3,
  });
  assert.equal(r.status(), 201);
  ticket = await r.json();
  sql(
    `INSERT ComentariosChamados (ChamadoId,AutorId,Texto) VALUES ('${ticket.id}','${user.id}',N'Comentário de consulta'); INSERT AreasTrabalho(Id,Nome) VALUES ('${privateArea}',N'Área restrita de teste'); INSERT Chamados(Id,AreaTrabalhoId,Titulo,Descricao,CriadoPorId) VALUES ('${privateTicket}','${privateArea}',N'Restrito',N'Sem acesso','${user.id}');`,
  );
  const csrf = await common.get("/api/auth/csrf");
  r = await common.post(`/api/chamados/${ticket.id}/anexos`, {
    headers: { "X-CSRF-TOKEN": (await csrf.json()).token },
    multipart: {
      envioId: crypto.randomUUID(),
      arquivo: {
        name: "detalhes.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("Conteúdo de teste de anexo.\n".repeat(50)),
      },
    },
  });
  assert.equal(r.status(), 201);
  const list = await (await common.get("/api/chamados?busca=" + suffix)).json();
  assert.equal(list.itens.length, 1);
  assert.deepEqual(Object.keys(list.itens[0]).sort(), [
    "id",
    "numero",
    "titulo",
  ]);
  const details = await (await common.get("/api/chamados/" + ticket.id)).json();
  assert.equal(details.chamado.descricao, description);
  assert.equal(details.chamado.prioridade, 3);
  assert.equal(details.chamado.responsavel, user.nome);
  assert.equal(details.chamado.totalAnexos, 1);
  assert.equal(details.comentarios[0].texto, "Comentário de consulta");
  assert.equal(details.historico[0].detalhes, "Chamado criado.");
  assert.equal(
    (await common.get("/api/chamados/" + privateTicket)).status(),
    404,
  );
  assert.equal(
    (await common.get("/api/chamados/" + crypto.randomUUID())).status(),
    404,
  );
  const anon = await context();
  assert.equal((await anon.get("/api/chamados/" + ticket.id)).status(), 401);
  console.log(
    "PASS: resumo mínimo, detalhes reais, comentários/histórico/anexos e autorização 401/404",
  );
  browser = await chromium.launch({ channel: "msedge", headless: true });
  const ctx = await browser.newContext({
    storageState: await common.storageState(),
    viewport: { width: 375, height: 812 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(baseURL + "/#chamados");
  await page.getByLabel("Buscar chamados", { exact: true }).fill(suffix);
  const row = page.getByRole("button", {
    name: `#${ticket.numero} ${title}`,
    exact: true,
  });
  await row.waitFor();
  assert.equal(
    await page.locator(".ticket-list").innerText(),
    `#${ticket.numero}\n${title}`,
  );
  assert.equal(await page.getByText(description, { exact: true }).count(), 0);
  for (const width of [320, 375, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  await row.focus();
  await page.keyboard.press("Enter");
  await page
    .getByRole("heading", { name: `#${ticket.numero} · ${title}`, exact: true })
    .waitFor();
  await page.getByText("Comentário de consulta", { exact: true }).waitFor();
  await page.getByRole("link", { name: "detalhes.txt", exact: true }).waitFor();
  assert.equal(
    await page.locator(".ticket-full-text").first().innerText(),
    description,
  );
  for (const width of [320, 375, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      `Detalhes ${width}`,
    );
  }
  fs.mkdirSync(path.join(root, "artifacts/details-qa"), { recursive: true });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.screenshot({
    path: path.join(root, "artifacts/details-qa/mobile.png"),
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "← Voltar para chamados", exact: true })
    .tap();
  await row.waitFor();
  assert.equal(
    await page.getByLabel("Buscar chamados", { exact: true }).inputValue(),
    suffix,
  );
  assert.equal(await row.evaluate((el) => document.activeElement === el), true);
  await page.route(`**/api/chamados/${ticket.id}`, (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ detail: "Falha controlada de teste" }),
    }),
  );
  await row.tap();
  await page.getByText("Falha controlada de teste", { exact: true }).waitFor();
  await page.unroute(`**/api/chamados/${ticket.id}`);
  await page
    .getByRole("button", { name: "Tentar novamente", exact: true })
    .click();
  await page.getByRole("link", { name: "detalhes.txt", exact: true }).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "PASS: seleção por teclado/toque, detalhes e anexo automáticos, retorno com busca/foco, erro/retry e responsividade 320–1440 no Edge",
  );
})()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await browser?.close();
    for (const c of contexts) await c.dispose();
    app?.kill();
    if (user) {
      sql(
        `DELETE ComentariosChamados WHERE AutorId='${user.id}'; DELETE HistoricoChamados WHERE UsuarioId='${user.id}'; DELETE AnexosChamados WHERE EnviadoPorId='${user.id}'; DELETE Chamados WHERE CriadoPorId='${user.id}'; DELETE AreasTrabalho WHERE Id='${privateArea}'; DELETE MembrosAreas WHERE UsuarioId='${user.id}'; DELETE SessoesUsuarios WHERE UsuarioId='${user.id}'; DELETE UsuariosPerfis WHERE UserId='${user.id}'; DELETE Usuarios WHERE Id='${user.id}';`,
      );
    }
  });
