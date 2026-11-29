// Integração real em SQL Server isolado. Nunca use o banco de desenvolvimento aqui.
const fs = require("node:fs"),
  path = require("node:path"),
  { spawn, execFileSync } = require("node:child_process"),
  net = require("node:net"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto");
const { chromium, request } = require(
  process.env.PLAYWRIGHT_MODULE || "playwright",
);
const root = path.resolve(__dirname, "../.."),
  db = "Grav8Workflow_IdentityChecks";
const csproj = fs.readFileSync(
  path.join(root, "src/Grav8Workflow/Grav8Workflow.csproj"),
  "utf8",
);
const secrets = JSON.parse(
  fs
    .readFileSync(
      path.join(
        process.env.APPDATA,
        "Microsoft/UserSecrets",
        csproj.match(/<UserSecretsId>(.*?)<\/UserSecretsId>/)[1],
        "secrets.json",
      ),
      "utf8",
    )
    .replace(/^\uFEFF/, ""),
);
const admins = [0, 1].map((i) => ({
  login: secrets[`Provisionamento:Administradores:${i}:Login`],
  senha: secrets[`Provisionamento:Administradores:${i}:Senha`],
}));
if (admins.some((a) => !a.login || !a.senha))
  throw Error(
    "Configure os administradores nos User Secrets antes dos testes.",
  );
const messages = [];
const smtp = net.createServer((socket) => {
  socket.write("220 localhost ESMTP\r\n");
  let buffer = "",
    data = false,
    body = "";
  socket.on("data", (chunk) => {
    buffer += chunk;
    let i;
    while ((i = buffer.indexOf("\r\n")) >= 0) {
      const line = buffer.slice(0, i);
      buffer = buffer.slice(i + 2);
      if (data) {
        if (line === ".") {
          messages.push(body);
          body = "";
          data = false;
          socket.write("250 accepted\r\n");
        } else body += line + "\r\n";
      } else if (/^EHLO/.test(line))
        socket.write("250-localhost\r\n250 SIZE 1000000\r\n");
      else if (/^DATA/.test(line)) {
        data = true;
        socket.write("354 continue\r\n");
      } else if (/^QUIT/.test(line)) {
        socket.end("221 bye\r\n");
      } else socket.write("250 OK\r\n");
    }
  });
});
function sql(query) {
  return execFileSync(
    "sqlcmd",
    [
      "-S",
      ".\\SQLEXPRESS",
      "-d",
      db,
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
function code() {
  let message = messages.at(-1);
  assert.ok(message, "SMTP recebeu mensagem");
  const body = message.split("\r\n\r\n").slice(1).join("\r\n\r\n");
  const decoded = /Content-Transfer-Encoding: base64/i.test(message)
    ? Buffer.from(body.replace(/\s/g, ""), "base64").toString()
    : body;
  const match = decoded.match(/\b\d{6}\b/);
  assert.ok(match, "Mensagem contém código");
  return match[0];
}
const port = 5086,
  baseURL = `http://localhost:${port}`;
let app, browser;
const contexts = [];
async function ctx() {
  const c = await request.newContext({ baseURL });
  contexts.push(c);
  return c;
}
async function call(c, url, data, method = "POST") {
  const csrf = await c.get("/api/auth/csrf");
  assert.equal(csrf.status(), 200);
  return c.fetch(url, {
    method,
    data,
    headers: { "X-CSRF-TOKEN": (await csrf.json()).token },
  });
}
async function login(c, credentials) {
  const r = await call(c, "/api/auth/login", credentials);
  assert.equal(r.status(), 200, "Login válido");
  return (await c.get("/api/auth/sessao")).json();
}
async function update(c, u, changes) {
  return call(
    c,
    "/api/usuarios/" + u.id,
    { ...u, senha: null, ...changes },
    "PUT",
  );
}
async function user(c, id) {
  const r = await c.get("/api/usuarios");
  return (await r.json()).itens.find((x) => x.id === id);
}
(async () => {
  await new Promise((r) => smtp.listen(4025, "127.0.0.1", r));
  app = spawn(
    "dotnet",
    [
      path.join(
        root,
        "src/Grav8Workflow/bin/Release/net10.0/Grav8Workflow.dll",
      ),
      "--urls",
      baseURL,
      "--contentRoot",
      path.join(root, "src/Grav8Workflow"),
      "--webroot",
      path.join(root, "frontend/dist"),
    ],
    {
      cwd: root,
      env: {
        ...process.env,
        DOTNET_ENVIRONMENT: "Development",
        ASPNETCORE_ENVIRONMENT: "Development",
        ConnectionStrings__Workflow: `Server=.\\SQLEXPRESS;Database=${db};Integrated Security=True;TrustServerCertificate=True;Connect Timeout=3`,
        Email__Host: "127.0.0.1",
        Email__Porta: "4025",
        Email__Remetente: "grav8@example.invalid",
        Email__PermitirLocalSemTls: "true",
        Identidade__RateLimit__Login: "100",
        Identidade__RateLimit__Codigos: "1000",
        Logging__LogLevel__Default: "Error",
      },
      stdio: ["ignore", "ignore", "ignore"],
      windowsHide: true,
    },
  );
  const a = await ctx();
  for (let i = 0; i < 100; i++) {
    try {
      if ((await a.get("/api/health")).ok()) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  assert.equal((await a.get("/api/usuarios")).status(), 401);
  assert.equal(
    (await a.post("/api/auth/login", { data: admins[0] })).status(),
    400,
    "CSRF obrigatório",
  );
  const ja = await login(a, admins[0]);
  const b = await ctx();
  const ra = await login(b, admins[1]);
  assert.ok(ja.administrador && ra.administrador);
  console.log("PASS: dois administradores, CSRF e acesso anônimo");
  const suffix = crypto.randomBytes(6).toString("hex"),
    password = crypto.randomBytes(12).toString("hex");
  const input = {
    nome: "Teste identidade " + suffix,
    login: "teste_" + suffix,
    email: `${suffix}@example.invalid`,
    senha: password,
    ativo: true,
    administrador: false,
  };
  let res = await call(a, "/api/usuarios", input);
  assert.equal(res.status(), 201);
  let u = await res.json();
  const c = await ctx();
  await login(c, { login: input.login, senha: password });
  assert.equal((await c.get("/api/usuarios")).status(), 403);
  assert.equal((await call(c, "/api/usuarios", input)).status(), 403);
  res = await call(a, "/api/usuarios", {
    ...input,
    login: "outro_" + suffix,
    email: input.email.toUpperCase(),
  });
  assert.equal(res.status(), 409, "Email único");
  let options = await (await a.get("/api/chamados/opcoes")).json();
  assert.ok(options.responsaveis.some((x) => x.id === u.id));
  res = await call(a, "/api/chamados", {
    titulo: "Verificação identidade " + suffix,
    descricao: "Preservar atribuição após inativação.",
    areaTrabalhoId: options.areas[0].id,
    responsavelId: u.id,
    prioridade: 1,
  });
  assert.equal(res.status(), 201);
  const state = await c.storageState();
  res = await update(a, u, { ativo: false });
  assert.equal(res.status(), 200);
  u = await res.json();
  assert.equal((await c.get("/api/auth/sessao")).status(), 401);
  const copied = await request.newContext({ baseURL, storageState: state });
  contexts.push(copied);
  assert.equal((await copied.get("/api/auth/sessao")).status(), 401);
  assert.equal(
    (
      await call(c, "/api/auth/login", { login: input.login, senha: password })
    ).status(),
    401,
  );
  options = await (await a.get("/api/chamados/opcoes")).json();
  assert.ok(!options.responsaveis.some((x) => x.id === u.id));
  assert.equal(
    sql(`SELECT COUNT(*) FROM Chamados WHERE ResponsavelId='${u.id}'`),
    "1",
  );
  res = await update(a, u, { ativo: true });
  assert.equal(res.status(), 200);
  u = await res.json();
  await login(c, { login: input.login, senha: password });
  console.log(
    "PASS: usuário comum, restrições, email único, atribuição e revogação ao inativar",
  );
  // Deixar somente um administrador ativo no banco isolado e testar concorrência.
  let list = (await (await a.get("/api/usuarios")).json()).itens;
  for (const extra of list.filter(
    (x) => x.administrador && x.ativo && x.id !== ja.id,
  )) {
    res = await update(a, extra, { ativo: false });
    assert.equal(res.status(), 200);
  }
  let j = await user(a, ja.id);
  res = await update(a, j, { administrador: false });
  assert.equal(res.status(), 409);
  res = await update(a, j, { ativo: false });
  assert.equal(res.status(), 409);
  let r = await user(a, ra.id);
  res = await update(a, r, { ativo: true });
  assert.equal(res.status(), 200);
  await login(b, admins[1]);
  j = await user(a, ja.id);
  r = await user(a, ra.id);
  const concurrent = await Promise.all([
    update(a, j, { ativo: false }),
    update(b, r, { ativo: false }),
  ]);
  assert.deepEqual(concurrent.map((x) => x.status()).sort(), [200, 409]);
  // Recuperar o administrador de teste que continuou ativo.
  const keeper = (await a.get("/api/auth/sessao")).status() === 200 ? a : b;
  list = (await (await keeper.get("/api/usuarios")).json()).itens;
  for (const inactive of list.filter((x) => x.administrador && !x.ativo)) {
    assert.equal(
      (await update(keeper, inactive, { ativo: true })).status(),
      200,
    );
  }
  await login(a, admins[0]);
  await login(b, admins[1]);
  console.log(
    "PASS: último administrador protegido inclusive em operações simultâneas",
  );
  const before = messages.length;
  let q = await call(c, "/api/auth/email/solicitar-verificacao");
  assert.equal(q.status(), 202);
  let challenge = (await q.json()).desafioId;
  let otp = code();
  q = await call(c, "/api/auth/email/solicitar-verificacao");
  assert.equal((await q.json()).desafioId, challenge);
  assert.equal(messages.length, before + 1);
  assert.equal(
    (
      await call(c, "/api/auth/email/confirmar", {
        desafioId: challenge,
        codigo: otp,
      })
    ).status(),
    200,
  );
  assert.equal((await c.get("/api/auth/sessao")).status(), 200);
  const anon = await ctx();
  q = await call(anon, "/api/auth/codigo/solicitar", { email: input.email });
  challenge = (await q.json()).desafioId;
  otp = code();
  const d = await ctx(),
    e = await ctx();
  const consumed = await Promise.all([
    call(d, "/api/auth/codigo/entrar", { desafioId: challenge, codigo: otp }),
    call(e, "/api/auth/codigo/entrar", { desafioId: challenge, codigo: otp }),
  ]);
  assert.deepEqual(consumed.map((x) => x.status()).sort(), [200, 401]);
  sql(
    `UPDATE DesafiosEmail SET CriadoEm=DATEADD(minute,-2,SYSDATETIMEOFFSET()) WHERE Id='${challenge}'`,
  );
  q = await call(anon, "/api/auth/codigo/solicitar", { email: input.email });
  const next = (await q.json()).desafioId,
    newOtp = code();
  assert.notEqual(next, challenge);
  assert.notEqual(newOtp, otp);
  assert.equal(
    (
      await call(anon, "/api/auth/codigo/entrar", {
        desafioId: challenge,
        codigo: otp,
      })
    ).status(),
    401,
  );
  assert.equal(
    (
      await call(anon, "/api/auth/codigo/entrar", {
        desafioId: next,
        codigo: otp,
      })
    ).status(),
    401,
  );
  sql(
    `UPDATE DesafiosEmail SET ExpiraEm=DATEADD(minute,-1,SYSDATETIMEOFFSET()) WHERE Id='${next}'`,
  );
  assert.equal(
    (
      await call(anon, "/api/auth/codigo/entrar", {
        desafioId: next,
        codigo: newOtp,
      })
    ).status(),
    401,
  );
  sql(
    `UPDATE DesafiosEmail SET CriadoEm=DATEADD(minute,-2,SYSDATETIMEOFFSET()) WHERE Id='${next}'`,
  );
  q = await call(anon, "/api/auth/codigo/solicitar", { email: input.email });
  challenge = (await q.json()).desafioId;
  otp = code();
  const wrong = otp === "000000" ? "000001" : "000000";
  for (let i = 0; i < 5; i++)
    assert.equal(
      (
        await call(anon, "/api/auth/codigo/entrar", {
          desafioId: challenge,
          codigo: wrong,
        })
      ).status(),
      401,
    );
  assert.equal(
    (
      await call(anon, "/api/auth/codigo/entrar", {
        desafioId: challenge,
        codigo: otp,
      })
    ).status(),
    401,
  );
  assert.ok(
    sql(
      `SELECT CASE WHEN LockoutEnd>SYSDATETIMEOFFSET() THEN 1 ELSE 0 END FROM Usuarios WHERE Id='${u.id}'`,
    ) === "1",
  );
  const n = messages.length;
  q = await call(anon, "/api/auth/codigo/solicitar", {
    email: "inexistente@example.invalid",
  });
  assert.equal(q.status(), 202);
  assert.equal(messages.length, n);
  console.log(
    "PASS: SMTP local, verificação, código atômico, reenvio, expiração, tentativas, lockout e resposta genérica",
  );
  const saved = await b.storageState();
  assert.equal((await call(b, "/api/auth/logout")).status(), 200);
  const old = await request.newContext({ baseURL, storageState: saved });
  contexts.push(old);
  assert.equal((await old.get("/api/auth/sessao")).status(), 401);
  console.log("PASS: logout invalida cookie copiado");
  browser = await chromium.launch({ channel: "msedge", headless: true });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(baseURL);
  await page.getByRole("heading", { name: "Seja Bem Vindo" }).waitFor();
  for (const width of [320, 375, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      `Login sem overflow ${width}`,
    );
  }
  await page.getByLabel("Login", { exact: true }).fill(admins[0].login);
  await page.getByLabel("Senha", { exact: true }).fill(admins[0].senha);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.getByRole("link", { name: "Usuários", exact: true }).click();
  await page
    .getByRole("button", { name: "+ Novo usuário", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Novo usuário", exact: true })
    .waitFor();
  for (const width of [320, 375, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      `Usuários sem overflow ${width}`,
    );
  }
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  await page.getByRole("button", { name: /Ativar modo/ }).click();
  await page.getByRole("button", { name: "Sair", exact: true }).click();
  await page.getByRole("heading", { name: "Seja Bem Vindo" }).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "PASS: UI Edge login/admin/logout, dois temas e larguras 320,375,768,1024,1440",
  );
  let limited = false;
  for (let i = 0; i < 101; i++) {
    const r = await call(anon, "/api/auth/login", {
      login: "naoexiste",
      senha: "invalid",
    });
    if (r.status() === 429) {
      limited = true;
      break;
    }
  }
  assert.ok(limited);
  console.log("PASS: rate limiting de autenticação");
})()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await browser?.close();
    for (const c of contexts) await c.dispose();
    app?.kill();
    smtp.close();
  });
