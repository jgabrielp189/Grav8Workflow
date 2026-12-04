const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  { spawn, execFileSync } = require("node:child_process");
const { request, chromium } = require(
  process.env.PLAYWRIGHT_MODULE || "playwright",
);
const root = path.resolve(__dirname, "../.."),
  baseURL = "http://localhost:5091",
  suffix = crypto.randomBytes(5).toString("hex");
const secretsId = fs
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
        secretsId,
        "secrets.json",
      ),
      "utf8",
    )
    .replace(/^\uFEFF/, ""),
);
const contexts = [];
let app, browser, q, area, user, linkedTicket, uiPage;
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
async function call(c, url, body, method = "POST") {
  const csrf = await c.get("/api/auth/csrf");
  return c.fetch(url, {
    method,
    data: body,
    headers: { "X-CSRF-TOKEN": (await csrf.json()).token },
  });
}
async function read(c) {
  const r = await c.get("/api/quadros/" + q.id);
  assert.equal(r.status(), 200, (await r.text()).slice(0, 300));
  return (q = await r.json());
}
async function change(c, url, body = {}, method = "POST") {
  const r = await call(
    c,
    "/api/quadros/" + q.id + url,
    {
      ...body,
      cardVersao:
        method === "PUT" && /^\/cards\/[0-9a-f-]+$/.test(url)
          ? q.cards.find((c) => c.id === url.split("/")[2])?.cardVersao
          : undefined,
      versao: q.versao,
    },
    method,
  );
  assert.ok(
    r.ok(),
    `${method} ${url}: ${r.status()} ${(await r.text()).slice(0, 300)}`,
  );
  const result = await r.json();
  await read(c);
  return result;
}
async function upload(c, card, name, bytes) {
  const csrf = await c.get("/api/auth/csrf");
  const r = await c.post(`/api/cards/${card.id}/anexos`, {
    headers: { "X-CSRF-TOKEN": (await csrf.json()).token },
    multipart: {
      envioId: crypto.randomUUID(),
      arquivo: {
        name,
        mimeType: name.endsWith(".png") ? "image/png" : "video/mp4",
        buffer: bytes,
      },
    },
  });
  assert.equal(r.status(), 201, (await r.text()).slice(0, 300));
  return r.json();
}
(async () => {
  app = spawn(
    "dotnet",
    [
      path.join(root, "artifacts/kanban-api/Grav8Workflow.dll"),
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
        Anexos__DiretorioPrivado: path.join(root, "artifacts/kanban-storage"),
        Identidade__RateLimit__Login: "100",
        Logging__LogLevel__Default: "Error",
      },
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let logs = "";
  app.stdout.on("data", (b) => {
    logs += b;
  });
  app.stderr.on("data", (b) => {
    logs += b;
  });
  const admin = await ctx();
  let ready = false;
  for (let i = 0; i < 100; i++) {
    try {
      if ((await admin.get("/api/health")).ok()) {
        ready = true;
        break;
      }
    } catch {}
    if (app.exitCode !== null)
      throw Error("API encerrou: " + logs.slice(-3000));
    await new Promise((r) => setTimeout(r, 150));
  }
  assert.ok(ready, "API iniciou");
  assert.equal(
    (
      await call(admin, "/api/auth/login", {
        login: secrets["Provisionamento:Administradores:0:Login"],
        senha: secrets["Provisionamento:Administradores:0:Senha"],
      })
    ).status(),
    200,
  );
  let r = await call(admin, "/api/quadros/areas", {
    nome: "Kanban " + suffix,
    versao: "",
  });
  assert.ok(r.ok(), await r.text());
  area = await r.json();
  r = await call(admin, "/api/quadros", {
    nome: "Execução " + suffix,
    descricao: "Organização persistente",
    areaTrabalhoId: area.id,
  });
  assert.ok(r.ok(), await r.text());
  q = await r.json();
  await read(admin);
  assert.equal(q.nome, "Execução " + suffix);
  await change(
    admin,
    "",
    {
      nome: "Quadro " + suffix,
      descricao: "Descrição editada",
      areaTrabalhoId: area.id,
    },
    "PUT",
  );
  const l1 = (await change(admin, "/listas", { nome: "A fazer" })).id,
    l2 = (await change(admin, "/listas", { nome: "Em execução" })).id,
    l3 = (await change(admin, "/listas", { nome: "Concluído" })).id;
  await change(admin, "/listas/" + l3, { nome: "Entregue" }, "PUT");
  await change(admin, "/listas/ordem", { ids: [l2, l1, l3] });
  assert.equal(q.listas.filter((l) => !l.arquivada)[0].id, l2);
  const c1 = (
      await change(admin, "/cards", {
        listaId: l1,
        titulo: "Preparar equipamento " + suffix,
      })
    ).id,
    c2 = (
      await change(admin, "/cards", {
        listaId: l1,
        titulo: "Validar instalação " + suffix,
      })
    ).id;
  await change(admin, `/cards/${c2}/mover`, { listaId: l1, posicao: 0 });
  assert.equal(q.cards.filter((c) => c.listaId === l1)[0].id, c2);
  await change(admin, `/cards/${c2}/mover`, { listaId: l2, posicao: 0 });
  assert.equal(q.cards.find((c) => c.id === c2).listaId, l2);
  const stale = q.versao,
    concurrent = await Promise.all([
      call(admin, `/api/quadros/${q.id}/cards/${c1}/mover`, {
        versao: stale,
        listaId: l2,
        posicao: 0,
      }),
      call(admin, `/api/quadros/${q.id}/cards/${c2}/mover`, {
        versao: stale,
        listaId: l3,
        posicao: 0,
      }),
    ]);
  assert.deepEqual(concurrent.map((r) => r.status()).sort(), [200, 409]);
  await read(admin);
  for (const list of q.listas) {
    assert.deepEqual(
      q.cards
        .filter((c) => c.listaId === list.id && !c.arquivado)
        .map((c) => c.posicao)
        .sort(),
      Array.from(
        {
          length: q.cards.filter((c) => c.listaId === list.id && !c.arquivado)
            .length,
        },
        (_, i) => i,
      ),
    );
  }
  console.log(
    "PASS: quadros/listas/cards, edição, movimentação, ordenação contígua e concorrência 200/409",
  );
  const password = crypto.randomBytes(12).toString("hex"),
    login = "kanban_" + suffix;
  r = await call(admin, "/api/usuarios", {
    nome: "Pessoa Kanban " + suffix,
    login,
    senha: password,
    ativo: true,
    administrador: false,
    email: null,
  });
  assert.ok(r.ok());
  user = await r.json();
  const common = await ctx();
  assert.equal(
    (
      await call(common, "/api/auth/login", { login, senha: password })
    ).status(),
    200,
  );
  assert.equal((await common.get("/api/quadros/" + q.id)).status(), 404);
  assert.equal(
    (
      await call(common, "/api/quadros/" + q.id + "/listas", {
        nome: "Negado",
        versao: q.versao,
      })
    ).status(),
    404,
  );
  sql(
    `INSERT MembrosAreas(AreaTrabalhoId,UsuarioId,PodeConsultarChamados,PodeCriarChamados) VALUES ('${area.id}','${user.id}',1,0);`,
  );
  assert.equal((await common.get("/api/quadros/" + q.id)).status(), 200);
  assert.equal(
    (
      await call(common, "/api/quadros/" + q.id + "/listas", {
        nome: "Negado",
        versao: q.versao,
      })
    ).status(),
    404,
  );
  sql(
    `UPDATE MembrosAreas SET PodeCriarChamados=1 WHERE AreaTrabalhoId='${area.id}' AND UsuarioId='${user.id}';`,
  );
  await read(common);
  assert.equal(
    (await common.get("/api/quadros")).status(),
    200,
    "Home com áreas e quadros",
  );
  let detalhes = await (
    await common.get(`/api/quadros/${q.id}/cards/${c1}`)
  ).json();
  const malicious =
    '<p style="font-size:24px;color:#2563eb;font-family:Georgia;text-align:center"><strong>Descrição segura</strong> <u>formatada</u></p><script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:alert(1)">perigoso</a><a href="https://example.com">seguro</a><span style="position:fixed;background:url(https://evil.invalid);font-size:999px">texto</span>';
  await change(
    common,
    `/cards/${c1}`,
    {
      titulo: "Preparar equipamento " + suffix,
      descricaoHtml: malicious,
      responsaveis: [user.id],
      inicio: "2026-12-01",
      prazo: "2026-12-02",
      metaConcluida: false,
      capaAnexoId: null,
      chamadoVersao: null,
    },
    "PUT",
  );
  detalhes = await (
    await common.get(`/api/quadros/${q.id}/cards/${c1}`)
  ).json();
  assert.ok(detalhes.descricaoHtml.includes("<strong>"));
  assert.ok(detalhes.descricaoHtml.includes("24px"));
  assert.ok(
    !/script|onerror|javascript:|position:|evil.invalid|999px/i.test(
      detalhes.descricaoHtml,
    ),
  );
  assert.equal(q.cards.find((c) => c.id === c1).prazo, "2026-12-02");
  assert.equal(q.cards.find((c) => c.id === c1).responsaveis[0].id, user.id);
  const check1 = (
      await change(common, `/cards/${c1}/checklists`, { texto: "Segurança" })
    ).id,
    check2 = (
      await change(common, `/cards/${c1}/checklists`, { texto: "Execução" })
    ).id;
  await change(
    common,
    `/cards/${c1}/checklists/${check1}`,
    { texto: "Inspeção de segurança" },
    "PUT",
  );
  const i1 = (
      await change(common, `/cards/${c1}/checklists/${check1}/itens`, {
        texto: "Usar EPI",
        concluido: false,
      })
    ).id,
    i2 = (
      await change(common, `/cards/${c1}/checklists/${check1}/itens`, {
        texto: "Desligar alimentação",
        concluido: false,
      })
    ).id;
  await change(
    common,
    `/cards/${c1}/checklists/${check1}/itens/${i1}`,
    { texto: "Conferir EPI", concluido: true },
    "PUT",
  );
  await change(common, `/cards/${c1}/checklists/${check1}/ordem`, {
    ids: [i2, i1],
  });
  let card = q.cards.find((c) => c.id === c1);
  assert.equal(card.checklists[0].itens[0].id, i2);
  assert.equal(
    card.checklists.flatMap((c) => c.itens).filter((i) => i.concluido).length,
    1,
  );
  await change(
    common,
    `/cards/${c1}/checklists/${check1}/itens/${i2}`,
    {},
    "DELETE",
  );
  await change(common, `/cards/${c1}/checklists/${check2}`, {}, "DELETE");
  await change(common, `/cards/${c1}/comentarios`, {
    texto: "Execução iniciada",
  });
  console.log(
    "PASS: autorização por área, responsáveis, datas DateOnly, sanitização rich text, múltiplos checklists/itens/progresso/comentários",
  );
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lWQAAAAASUVORK5CYII=",
    "base64",
  );
  card = q.cards.find((c) => c.id === c1);
  const photo = await upload(common, card, "capa.png", png);
  let files = await (await common.get(`/api/cards/${c1}/anexos`)).json();
  assert.equal(files.length, 1);
  assert.deepEqual(
    await (
      await common.get(`/api/cards/${c1}/anexos/${photo.id}/download`)
    ).body(),
    png,
  );
  assert.equal(
    (await common.get(`/api/cards/${c2}/anexos/${photo.id}/conteudo`)).status(),
    404,
  );
  await change(
    common,
    `/cards/${c1}`,
    {
      titulo: card.titulo,
      descricaoHtml: detalhes.descricaoHtml,
      responsaveis: [user.id],
      inicio: "2026-12-01",
      prazo: "2026-12-02",
      metaConcluida: true,
      capaAnexoId: photo.id,
      chamadoVersao: null,
    },
    "PUT",
  );
  assert.ok(q.cards.find((c) => c.id === c1).metaConcluida);
  assert.equal(q.cards.find((c) => c.id === c1).capaAnexoId, photo.id);
  r = await call(common, "/api/chamados", {
    areaTrabalhoId: area.id,
    titulo: "Chamado fonte " + suffix,
    descricao: "Descrição original",
    prioridade: 2,
  });
  assert.equal(r.status(), 201);
  linkedTicket = await r.json();
  const linked = (
    await change(common, "/cards", { listaId: l1, chamadoId: linkedTicket.id })
  ).id;
  const sharedPhoto = await upload(
    common,
    q.cards.find((c) => c.id === linked),
    "fonte.png",
    png,
  );
  assert.equal(
    (await (await common.get(`/api/chamados/${linkedTicket.id}/anexos`)).json())
      .length,
    1,
  );
  assert.equal(
    (await (await common.get(`/api/cards/${linked}/anexos`)).json())[0].id,
    sharedPhoto.id,
  );
  detalhes = await (
    await common.get(`/api/quadros/${q.id}/cards/${linked}`)
  ).json();
  await change(
    common,
    `/cards/${linked}`,
    {
      titulo: "Chamado atualizado " + suffix,
      descricaoHtml: "<p><strong>Descrição compartilhada</strong></p>",
      responsaveis: [user.id],
      inicio: null,
      prazo: null,
      metaConcluida: false,
      capaAnexoId: sharedPhoto.id,
      chamadoVersao: detalhes.chamadoVersao,
    },
    "PUT",
  );
  await change(common, `/cards/${linked}/comentarios`, {
    texto: "Comentário compartilhado",
  });
  await change(common, `/cards/${linked}/mover`, { listaId: l3, posicao: 0 });
  const chamado = await (
    await common.get("/api/chamados/" + linkedTicket.id)
  ).json();
  assert.equal(chamado.chamado.titulo, "Chamado atualizado " + suffix);
  assert.equal(chamado.chamado.status, 1);
  assert.equal(chamado.comentarios[0].texto, "Comentário compartilhado");
  assert.equal(
    sql(
      `SELECT COUNT(*) FROM AnexosChamados WHERE ChamadoId='${linkedTicket.id}'`,
    ),
    "1",
  );
  assert.equal(
    (
      await call(
        common,
        `/api/cards/${linked}/anexos/${sharedPhoto.id}`,
        undefined,
        "DELETE",
      )
    ).status(),
    200,
  );
  assert.equal(
    (await (await common.get(`/api/chamados/${linkedTicket.id}/anexos`)).json())
      .length,
    0,
  );
  await read(common);
  assert.equal(q.cards.find((c) => c.id === linked).capaAnexoId, null);
  console.log(
    "PASS: upload privado, prévia/download, capa, arquivo único compartilhado, edição/comentário na fonte, status preservado e remoção com limpeza da capa",
  );
  await change(common, `/cards/${c2}/arquivo`, { arquivado: true });
  assert.ok(q.cards.find((c) => c.id === c2).arquivado);
  await change(common, `/cards/${c2}/arquivo`, { arquivado: false });
  await change(common, `/listas/${l1}/arquivo`, { arquivado: true });
  await change(common, `/listas/${l1}/arquivo`, { arquivado: false });
  for (const c of q.cards.filter((c) => c.arquivado))
    await change(common, `/cards/${c.id}/arquivo`, { arquivado: false });

  // Um board atualizado não autoriza sobrescrever um rascunho de card antigo.
  let atual = q.cards.find((c) => c.id === c1),
    draftVersion = atual.cardVersao;
  const draft = await (
    await common.get("/api/quadros/" + q.id + "/cards/" + c1)
  ).json();
  const cardData = {
    titulo: atual.titulo,
    descricaoHtml: draft.descricaoHtml,
    responsaveis: [user.id],
    inicio: atual.inicio,
    prazo: atual.prazo,
    metaConcluida: atual.metaConcluida,
    capaAnexoId: atual.capaAnexoId,
    chamadoVersao: null,
  };
  await change(common, "/cards/" + c1, cardData, "PUT");
  assert.notEqual(q.cards.find((c) => c.id === c1).cardVersao, draftVersion);
  r = await call(
    common,
    "/api/quadros/" + q.id + "/cards/" + c1,
    { ...cardData, cardVersao: draftVersion, versao: q.versao },
    "PUT",
  );
  assert.equal(r.status(), 409);
  // O chamado também pode ser editado por outro quadro: proteger a versão da fonte.
  const boardOriginal = q.id,
    sourceDraft = await (
      await common.get("/api/quadros/" + q.id + "/cards/" + linked)
    ).json();
  r = await call(common, "/api/quadros", {
    nome: "Outro quadro " + suffix,
    descricao: "Concorrência da fonte",
    areaTrabalhoId: area.id,
  });
  q = await r.json();
  await read(common);
  const sourceList = (
      await change(common, "/listas", { nome: "Outra execução" })
    ).id,
    sourceCard = (
      await change(common, "/cards", {
        listaId: sourceList,
        chamadoId: linkedTicket.id,
      })
    ).id;
  let sourceDetails = await (
    await common.get("/api/quadros/" + q.id + "/cards/" + sourceCard)
  ).json();
  await change(
    common,
    "/cards/" + sourceCard,
    {
      titulo: "Fonte atualizada por outro quadro " + suffix,
      descricaoHtml: "<p>Descrição por outro quadro</p>",
      responsaveis: [],
      inicio: null,
      prazo: null,
      metaConcluida: false,
      capaAnexoId: null,
      chamadoVersao: sourceDetails.chamadoVersao,
    },
    "PUT",
  );
  q = { id: boardOriginal };
  await read(common);
  atual = q.cards.find((c) => c.id === linked);
  r = await call(
    common,
    "/api/quadros/" + q.id + "/cards/" + linked,
    {
      titulo: "Rascunho antigo",
      descricaoHtml: sourceDraft.descricaoHtml,
      responsaveis: [user.id],
      inicio: null,
      prazo: null,
      metaConcluida: false,
      capaAnexoId: null,
      chamadoVersao: sourceDraft.chamadoVersao,
      cardVersao: atual.cardVersao,
      versao: q.versao,
    },
    "PUT",
  );
  assert.equal(r.status(), 409);
  assert.equal(
    (await (await common.get("/api/chamados/" + linkedTicket.id)).json())
      .chamado.titulo,
    "Fonte atualizada por outro quadro " + suffix,
  );
  console.log(
    "PASS: rascunho antigo do card e chamado alterado por outro quadro rejeitados com 409",
  );
  // Sem apagar vínculos históricos após inativação.
  let users = await (await admin.get("/api/usuarios?busca=" + suffix)).json();
  let u = users.itens.find((u) => u.id === user.id);
  r = await call(
    admin,
    "/api/usuarios/" + u.id,
    { ...u, senha: null, ativo: false },
    "PUT",
  );
  assert.equal(r.status(), 200);
  await read(admin);
  assert.equal(q.cards.find((c) => c.id === c1).responsaveis[0].ativo, false);
  assert.ok(!q.usuarios.some((u) => u.id === user.id));
  u = await r.json();
  assert.equal(
    (
      await call(
        admin,
        "/api/usuarios/" + u.id,
        { ...u, senha: null, ativo: true },
        "PUT",
      )
    ).status(),
    200,
  );
  assert.equal(
    (
      await call(common, "/api/auth/login", { login, senha: password })
    ).status(),
    200,
  );
  console.log(
    "PASS: arquivamento/restauração de cards/listas e responsáveis inativos preservados",
  );
  const videoPath = path.join(root, "artifacts/attachment-fixtures/flower.mp4");
  if (fs.existsSync(videoPath)) {
    await upload(
      common,
      q.cards.find((c) => c.id === c1),
      "video.mp4",
      fs.readFileSync(videoPath),
    );
    await read(common);
    console.log("PASS: upload de vídeo MP4 real no mesmo mecanismo privado");
  }
  // Interface real e ações acessíveis, incluindo falha/reversão e arraste.
  browser = await chromium.launch({ channel: "msedge", headless: true });
  const bc = await browser.newContext({
    storageState: await common.storageState(),
    viewport: { width: 1440, height: 1000 },
  });
  const page = await bc.newPage();
  uiPage = page;
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(baseURL);
  page.setDefaultTimeout(12000);
  await page
    .getByLabel("Área de trabalho", { exact: true })
    .selectOption(area.id);
  await page
    .getByRole("button", { name: new RegExp("Quadro " + suffix) })
    .click();
  await page
    .getByRole("heading", { name: "Quadro " + suffix, exact: true })
    .waitFor();
  await page
    .getByRole("button", {
      name: "Abrir card Preparar equipamento " + suffix,
      exact: true,
    })
    .click();
  await page
    .getByRole("textbox", { name: "Descrição formatada", exact: true })
    .waitFor();
  if (fs.existsSync(videoPath)) {
    await page.locator("video").waitFor();
    await page.waitForFunction(
      () => document.querySelector("video")?.readyState >= 1,
    );
    assert.ok(
      await page.locator("video").evaluate((v) => v.controls && v.duration > 0),
    );
    await page.locator("video").evaluate(async (v) => {
      await v.play();
      v.pause();
    });
    console.log("PASS: vídeo carregado e reproduzido com controles no Edge");
  }
  assert.equal(
    await page.getByLabel("Data de início", { exact: true }).inputValue(),
    "2026-12-01",
  );
  await page.getByRole("button", { name: "Fechar modal", exact: true }).click();
  for (const width of [320, 375, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      `Quadro sem overflow ${width}`,
    );
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({
    path: path.join(root, "artifacts/kanban-board.png"),
    fullPage: true,
  });
  await page
    .getByRole("button", {
      name: "Abrir card Preparar equipamento " + suffix,
      exact: true,
    })
    .click();
  await page
    .getByRole("textbox", { name: "Descrição formatada", exact: true })
    .waitFor();
  for (const width of [320, 375, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      `Modal sem overflow ${width}`,
    );
  }
  await page.setViewportSize({ width: 375, height: 812 });
  await page.screenshot({
    path: path.join(root, "artifacts/kanban-modal-mobile.png"),
    fullPage: true,
  });
  await page.getByLabel("Título", { exact: true }).fill("Rascunho não salvo");
  await page.getByRole("button", { name: "Fechar modal", exact: true }).click();
  await page
    .getByText("Há alterações não salvas. Deseja descartá-las?", {
      exact: true,
    })
    .waitFor();
  await page
    .getByRole("button", { name: "Continuar editando", exact: true })
    .click();
  await page.getByRole("button", { name: "Fechar modal", exact: true }).click();
  await page
    .getByRole("button", { name: "Descartar e fechar", exact: true })
    .click();
  await page.reload();
  await page
    .getByLabel("Área de trabalho", { exact: true })
    .selectOption(area.id);
  await page
    .getByRole("button", { name: new RegExp("Quadro " + suffix) })
    .click();
  await page
    .getByRole("button", {
      name: "Abrir card Preparar equipamento " + suffix,
      exact: true,
    })
    .waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "PASS: UI autenticada, modal/editor, persistência ao recarregar, proteção de rascunho e responsividade 320–1440",
  );

  await page.setViewportSize({ width: 1440, height: 1000 });
  async function arrastar(origem, destino) {
    await origem.scrollIntoViewIfNeeded();
    await destino.scrollIntoViewIfNeeded();
    const a = await origem.boundingBox(),
      b = await destino.boundingBox();
    assert.ok(a && b);
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(a.x + a.width / 2 + 12, a.y + a.height / 2, {
      steps: 3,
    });
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 18 });
    await page.waitForTimeout(200);
    await page.mouse.up();
  }
  await read(common);
  let beforeCard = q.cards.find((c) => c.id === c1),
    targetList = q.listas.find(
      (l) => !l.arquivada && l.id !== beforeCard.listaId,
    );
  let response = page.waitForResponse(
    (r) =>
      r.url().endsWith("/cards/" + c1 + "/mover") &&
      r.request().method() === "POST",
  );
  await arrastar(
    page.getByRole("button", {
      name: "Arrastar card Preparar equipamento " + suffix,
      exact: true,
    }),
    page
      .getByRole("region", { name: "Lista " + targetList.nome, exact: true })
      .locator(".list-drop-end"),
  );
  assert.equal((await response).status(), 200);
  await read(common);
  assert.equal(q.cards.find((c) => c.id === c1).listaId, targetList.id);
  let ordered = q.listas
    .filter((l) => !l.arquivada)
    .sort((a, b) => a.posicao - b.posicao);
  response = page.waitForResponse(
    (r) => r.url().endsWith("/listas/ordem") && r.request().method() === "POST",
  );
  await arrastar(
    page.getByRole("button", {
      name: "Arrastar lista " + ordered[0].nome,
      exact: true,
    }),
    page.getByRole("button", {
      name: "Arrastar lista " + ordered[1].nome,
      exact: true,
    }),
  );
  assert.equal((await response).status(), 200);
  await read(common);
  assert.equal(
    q.listas
      .filter((l) => !l.arquivada)
      .sort((a, b) => a.posicao - b.posicao)[1].id,
    ordered[0].id,
  );
  // Falha de persistência deve restaurar a organização anterior.
  beforeCard = q.cards.find((c) => c.id === c1);
  targetList = q.listas.find(
    (l) => !l.arquivada && l.id !== beforeCard.listaId,
  );
  await page.route("**/cards/" + c1 + "/mover", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ detail: "Falha controlada ao mover" }),
    }),
  );
  response = page.waitForResponse(
    (r) =>
      r.url().endsWith("/cards/" + c1 + "/mover") &&
      r.request().method() === "POST",
  );
  await arrastar(
    page.getByRole("button", {
      name: "Arrastar card Preparar equipamento " + suffix,
      exact: true,
    }),
    page
      .getByRole("region", { name: "Lista " + targetList.nome, exact: true })
      .locator(".list-drop-end"),
  );
  assert.equal((await response).status(), 503);
  await page.getByText("Falha controlada ao mover", { exact: true }).waitFor();
  assert.equal(
    await page
      .getByRole("button", {
        name: "Abrir card Preparar equipamento " + suffix,
        exact: true,
      })
      .evaluate((el) => el.closest("section").getAttribute("aria-label")),
    "Lista " + q.listas.find((l) => l.id === beforeCard.listaId).nome,
  );
  await page.unroute("**/cards/" + c1 + "/mover");
  console.log(
    "PASS: arraste real de cards/listas com mouse e reversão visual após falha 503",
  );
  // Editor real: formatação persistida, meta e movimento alternativo por formulário.
  await page
    .getByRole("button", { name: "Tentar novamente", exact: true })
    .click();
  await page
    .getByRole("button", {
      name: "Abrir card Preparar equipamento " + suffix,
      exact: true,
    })
    .click();
  await page
    .getByRole("textbox", { name: "Descrição formatada", exact: true })
    .waitFor();
  await page
    .getByRole("textbox", { name: "Descrição formatada", exact: true })
    .fill("Texto formatado pela interface");
  await page
    .getByRole("textbox", { name: "Descrição formatada", exact: true })
    .press("Control+a");
  if (
    (await page
      .getByRole("button", { name: "Negrito", exact: true })
      .getAttribute("aria-pressed")) !== "true"
  )
    await page.getByRole("button", { name: "Negrito", exact: true }).click();
  await page.getByLabel("Fonte", { exact: true }).selectOption("Georgia");
  await page
    .getByLabel("Tamanho da fonte", { exact: true })
    .selectOption("24px");
  await page.getByRole("button", { name: "Salvar card", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page
    .getByRole("button", {
      name: "Abrir card Preparar equipamento " + suffix,
      exact: true,
    })
    .waitFor();
  detalhes = await (
    await common.get("/api/quadros/" + q.id + "/cards/" + c1)
  ).json();
  assert.ok(detalhes.descricaoHtml.includes("Texto formatado pela interface"));
  assert.ok(detalhes.descricaoHtml.includes("Georgia"));
  assert.ok(detalhes.descricaoHtml.includes("24px"));
  assert.ok(detalhes.descricaoHtml.includes("<strong>"));
  await page
    .getByRole("button", {
      name: "Abrir card Preparar equipamento " + suffix,
      exact: true,
    })
    .click();
  await page
    .getByRole("textbox", { name: "Descrição formatada", exact: true })
    .waitFor();
  await page.getByLabel("Lista de destino", { exact: true }).selectOption(l3);
  await page.getByLabel("Posição", { exact: true }).fill("1");
  await page.getByRole("button", { name: "Mover card", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await read(common);
  assert.equal(q.cards.find((c) => c.id === c1).listaId, l3);
  console.log(
    "PASS: editor Tiptap com fonte/tamanho/negrito persistidos e movimento alternativo sem arrastar",
  );

  // Criar/editar pela interface, sem substituir por chamadas de API.
  await page
    .getByRole("button", { name: "Quadro " + suffix, exact: true })
    .click();
  await page
    .getByLabel("Descrição do quadro", { exact: true })
    .fill("Descrição editada pela interface");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Salvar", exact: true })
    .click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await read(common);
  assert.equal(q.descricao, "Descrição editada pela interface");
  await page
    .getByRole("button", { name: "+ Adicionar lista", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByLabel("Nome", { exact: true })
    .fill("Validação UI");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Salvar", exact: true })
    .click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  const uiCol = page.getByRole("region", {
    name: "Lista Validação UI",
    exact: true,
  });
  await uiCol
    .getByRole("button", { name: "+ Adicionar card", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByLabel("Título", { exact: true })
    .fill("Card criado pela interface");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Salvar", exact: true })
    .click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page
    .getByRole("button", {
      name: "Abrir card Card criado pela interface",
      exact: true,
    })
    .waitFor();
  await read(common);
  const uiList = q.listas.find((l) => l.nome === "Validação UI"),
    uiCard = q.cards.find((c) => c.titulo === "Card criado pela interface");
  assert.ok(uiCard && uiList);
  await page
    .getByRole("button", {
      name: "Abrir card Card criado pela interface",
      exact: true,
    })
    .click();
  await page
    .getByRole("textbox", { name: "Descrição formatada", exact: true })
    .waitFor();
  await page.getByRole("checkbox", { name: "Ramon", exact: true }).check();
  await page
    .getByRole("checkbox", { name: "Pessoa Kanban " + suffix, exact: true })
    .check();
  await page.getByRole("button", { name: "Salvar card", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await read(common);
  assert.equal(q.cards.find((c) => c.id === uiCard.id).responsaveis.length, 2);
  // Toque real emulado: pressionar puxador e reordenar dois cards na mesma lista.
  await change(common, "/listas/ordem", {
    ids: [
      uiList.id,
      ...q.listas
        .filter((l) => !l.arquivada && l.id !== uiList.id)
        .sort((a, b) => a.posicao - b.posicao)
        .map((l) => l.id),
    ],
  });
  await change(common, "/cards/" + c2 + "/mover", {
    listaId: uiList.id,
    posicao: 1,
  });
  const touchContext = await browser.newContext({
    storageState: await common.storageState(),
    viewport: { width: 375, height: 1000 },
    isMobile: true,
    hasTouch: true,
  });
  const touch = await touchContext.newPage();
  await touch.goto(baseURL);
  await touch
    .getByLabel("Área de trabalho", { exact: true })
    .selectOption(area.id);
  await touch
    .getByRole("button", { name: new RegExp("Quadro " + suffix) })
    .tap();
  await touch
    .getByRole("button", {
      name: "Arrastar card Validar instalação " + suffix,
      exact: true,
    })
    .waitFor();
  const from = touch.getByRole("button", {
      name: "Arrastar card Validar instalação " + suffix,
      exact: true,
    }),
    to = touch.getByRole("button", {
      name: "Abrir card Card criado pela interface",
      exact: true,
    });
  await from.scrollIntoViewIfNeeded();
  const f = await from.boundingBox(),
    t = await to.boundingBox();
  assert.ok(f && t);
  const cdp = await touchContext.newCDPSession(touch);
  const point = (x, y) => [{ x, y, id: 1, radiusX: 2, radiusY: 2, force: 1 }];
  const touched = touch.waitForResponse(
    (r) =>
      r.url().endsWith("/cards/" + c2 + "/mover") &&
      r.request().method() === "POST",
  );
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: point(f.x + f.width / 2, f.y + f.height / 2),
  });
  await touch.waitForTimeout(350);
  for (let i = 1; i <= 12; i++) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: point(
        f.x + f.width / 2 + ((t.x + t.width / 2 - f.x - f.width / 2) * i) / 12,
        f.y + f.height / 2 + ((t.y + 30 - f.y - f.height / 2) * i) / 12,
      ),
    });
    await touch.waitForTimeout(20);
  }
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  assert.equal((await touched).status(), 200);
  await read(common);
  assert.equal(q.cards.find((c) => c.id === c2).posicao, 0);
  await touchContext.close();
  console.log(
    "PASS: edição de quadro, criação lista/card, múltiplos responsáveis pela UI e arraste por toque com espera de ativação",
  );
  // Fixture deixada somente no banco isolado para inspeção visual; dados de uso não são alterados.
  console.log(
    "Quadro de teste validado; fixtures mantidas exclusivamente em Grav8Workflow_IdentityChecks.",
  );
})()
  .catch(async (e) => {
    if (uiPage) {
      console.error((await uiPage.locator("body").innerText()).slice(0, 4000));
      await uiPage.screenshot({
        path: path.join(root, "artifacts/kanban-failure.png"),
        fullPage: true,
      });
    }
    console.error(e.stack || e.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await browser?.close();
    for (const c of contexts) await c.dispose();
    app?.kill();
  });
