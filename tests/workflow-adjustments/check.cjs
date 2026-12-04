const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto");
const { spawn, spawnSync, execFileSync } = require("node:child_process");
const { request, chromium } = require(
  process.env.PLAYWRIGHT_MODULE ||
    "../../artifacts/workflow-check-tools/node_modules/playwright",
);
const root = path.resolve(__dirname, "../.."),
  suffix = crypto.randomBytes(4).toString("hex"),
  database = "Grav8Workflow_Adjustments_" + suffix,
  baseURL = "http://localhost:5097";
const password = "Teste1_" + crypto.randomBytes(16).toString("hex"),
  dll = path.join(root, "artifacts/workflow-check-api/Grav8Workflow.dll");
const env = {
  ...process.env,
  DOTNET_ENVIRONMENT: "Development",
  ConnectionStrings__Workflow: `Server=.\\SQLEXPRESS;Database=${database};Integrated Security=True;TrustServerCertificate=True`,
  Codex__Habilitado: "false",
  Provisionamento__Administradores__0__Login: "testadmin",
  Provisionamento__Administradores__0__Nome: "Administrador QA",
  Provisionamento__Administradores__0__Email: "qa@example.test",
  Provisionamento__Administradores__0__Senha: password,
  Anexos__DiretorioPrivado: path.join(
    root,
    "artifacts/workflow-check-storage",
    suffix,
  ),
  Identidade__KeyRingDiretorio: path.join(
    root,
    "artifacts/workflow-check-keys",
    suffix,
  ),
  Identidade__RateLimit__Login: "10000",
  Logging__LogLevel__Default: "Error",
};
let server, browser, qaPage;
const contexts = [];
function sql(q) {
  return execFileSync(
    "sqlcmd",
    ["-S", ".\\SQLEXPRESS", "-E", "-C", "-b", "-d", database, "-Q", q],
    { encoding: "utf8" },
  );
}
async function ctx() {
  const c = await request.newContext({ baseURL });
  contexts.push(c);
  return c;
}
async function call(c, url, data, method = "POST") {
  const csrf = await c.get("/api/auth/csrf");
  return c.fetch(url, {
    method,
    data,
    headers: { "X-CSRF-TOKEN": (await csrf.json()).token },
  });
}
async function ok(r, status = 200) {
  assert.equal(r.status(), status, await r.text());
  return r.json();
}
async function login(c, name = "testadmin") {
  await ok(await call(c, "/api/auth/login", { login: name, senha: password }));
  return ok(await c.get("/api/auth/sessao"));
}
(async () => {
  fs.mkdirSync(path.join(root, "artifacts/workflow-adjustments"), {
    recursive: true,
  });
  const migration = spawnSync("dotnet", [dll, "--migrate"], {
    cwd: root,
    env,
    encoding: "utf8",
    windowsHide: true,
  });
  assert.equal(migration.status, 0, migration.stderr + migration.stdout);
  const log = fs.openSync(
    path.join(root, "artifacts/workflow-adjustments/api.log"),
    "w",
  );
  server = spawn(
    "dotnet",
    [
      dll,
      "--urls",
      baseURL,
      "--contentRoot",
      path.join(root, "src/Grav8Workflow"),
      "--webroot",
      path.join(root, "frontend/dist"),
    ],
    { env, windowsHide: true, stdio: ["ignore", log, log] },
  );
  const admin = await ctx();
  let ready = false;
  for (let i = 0; i < 120; i++) {
    try {
      if ((await admin.get("/api/health")).ok()) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  assert(ready, "API iniciou");
  const adm = await login(admin),
    anon = await ctx();
  assert.equal((await anon.get("/api/helpers/projetos")).status(), 401);
  let r = await ok(await admin.get("/api/quadros")),
    area = r.areas[0].id;
  const projeto = (
    await ok(
      await call(admin, "/api/helpers/projetos", {
        nome: "Projeto QA",
        areaTrabalhoId: area,
      }),
    )
  ).id;
  const projeto2 = (
    await ok(
      await call(admin, "/api/helpers/projetos", {
        nome: "Segundo projeto",
        areaTrabalhoId: area,
      }),
    )
  ).id;
  const hid = crypto.randomUUID();
  await ok(
    await call(admin, "/api/helpers", {
      id: hid,
      projetoId: projeto,
      titulo: "Manual QA",
      conteudoHtml:
        "<p><strong>Conteúdo formatado</strong></p><script>alert(1)</script>",
    }),
    201,
  );
  await ok(
    await call(admin, "/api/helpers", {
      id: hid,
      projetoId: projeto,
      titulo: "Manual QA",
      conteudoHtml: "ignorar",
    }),
  );
  let h = await ok(await admin.get(`/api/helpers/${hid}`));
  assert(!h.conteudoHtml.includes("<script"));
  assert(h.conteudoHtml.includes("<strong>"));
  assert.equal(
    (await ok(await admin.get(`/api/helpers?projetoId=${projeto2}`))).total,
    0,
  );
  assert.equal(
    (
      await ok(
        await admin.get(`/api/helpers?projetoId=${projeto}&busca=formatado`),
      )
    ).total,
    1,
  );
  const old = h.versao;
  await ok(
    await call(
      admin,
      `/api/helpers/${hid}`,
      { ...h, titulo: "Manual editado" },
      "PUT",
    ),
  );
  assert.equal(
    (
      await call(
        admin,
        `/api/helpers/${hid}`,
        { ...h, titulo: "Conflito" },
        "PUT",
      )
    ).status(),
    409,
  );
  const cid = crypto.randomUUID();
  await ok(
    await call(admin, `/api/helpers/${hid}/comentarios`, {
      texto: "Comentário QA",
      envioId: cid,
    }),
  );
  await ok(
    await call(admin, `/api/helpers/${hid}/comentarios`, {
      texto: "Comentário QA",
      envioId: cid,
    }),
  );
  h = await ok(await admin.get(`/api/helpers/${hid}`));
  assert.equal(h.comentarios.length, 1);
  assert(h.historico.length >= 3);
  assert.notEqual(h.versao, old);
  const { deflateSync, crc32 } = require("node:zlib");
  function pngChunk(kind, data) {
    const k = Buffer.from(kind),
      len = Buffer.alloc(4),
      crc = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    crc.writeUInt32BE(crc32(Buffer.concat([k, data])));
    return Buffer.concat([len, k, data, crc]);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(320, 0);
  header.writeUInt32BE(180, 4);
  header[8] = 8;
  header[9] = 6;
  const pixels = Buffer.alloc((320 * 4 + 1) * 180);
  for (let y = 0; y < 180; y++)
    for (let x = 0; x < 320; x++) {
      const n = y * (320 * 4 + 1) + 1 + x * 4;
      pixels[n] = 30;
      pixels[n + 1] = 100;
      pixels[n + 2] = 200;
      pixels[n + 3] = 255;
    }
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(pixels)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
  const token = await ok(await admin.get("/api/auth/csrf"));
  const upload = await ok(
    await admin.post(`/api/helpers/${hid}/anexos`, {
      headers: { "X-CSRF-TOKEN": token.token },
      multipart: {
        envioId: crypto.randomUUID(),
        arquivo: { name: "foto.png", mimeType: "image/png", buffer: png },
      },
    }),
    201,
  );
  assert(
    (await admin.get(`/api/helpers/${hid}/anexos/${upload.id}/conteudo`)).ok(),
  );
  assert(
    (await admin.get(`/api/helpers/${hid}/anexos/${upload.id}/download`)).ok(),
  );
  const q = (
    await ok(
      await call(admin, "/api/quadros", {
        nome: "Quadro QA",
        areaTrabalhoId: area,
      }),
    )
  ).id;
  let board = await ok(await admin.get(`/api/quadros/${q}`));
  const l = (
    await ok(
      await call(admin, `/api/quadros/${q}/listas`, {
        nome: "Backlog",
        versao: board.versao,
      }),
    )
  ).id;
  const chamado = await ok(
    await call(admin, "/api/chamados", {
      titulo: "Chamado QA",
      descricao: "Teste",
      areaTrabalhoId: area,
      prioridade: 2,
    }),
    201,
  );
  const ticketId = chamado.id || chamado.chamado?.id;
  assert(ticketId, JSON.stringify(chamado));
  const payload = {
    chamadoId: ticketId,
    areaTrabalhoId: area,
    quadroId: q,
    listaId: l,
  };
  const linked = await ok(
    await call(admin, "/api/quadros/vincular-chamado", payload),
  );
  const again = await ok(
    await call(admin, "/api/quadros/vincular-chamado", payload),
  );
  assert.equal(linked.id, again.id);
  await Promise.all([
    call(admin, "/api/quadros/vincular-chamado", payload),
    call(admin, "/api/quadros/vincular-chamado", payload),
  ]);
  board = await ok(await admin.get(`/api/quadros/${q}`));
  assert.equal(board.cards.filter((c) => c.chamadoId === ticketId).length, 1);
  for (const title of ["Oculto A", "Visível B", "Oculto C"]) {
    board = await ok(await admin.get(`/api/quadros/${q}`));
    await ok(
      await call(admin, `/api/quadros/${q}/cards`, {
        titulo: title,
        listaId: l,
        versao: board.versao,
      }),
    );
  }
  const before = (await ok(await admin.get(`/api/quadros/${q}`))).cards.map(
    (c) => ({ id: c.id, posicao: c.posicao }),
  );
  const normal = await ok(
    await call(admin, "/api/usuarios", {
      nome: "Usuário QA",
      login: "normalqa",
      senha: password,
      ativo: true,
      administrador: false,
    }),
    201,
  );
  const self = await ctx();
  let me = await login(self, "normalqa");
  assert.equal(
    (
      await call(
        self,
        `/api/usuarios/${adm.id}`,
        { ...me, nome: "Invadir" },
        "PUT",
      )
    ).status(),
    403,
  );
  me = await ok(
    await call(
      self,
      "/api/auth/perfil",
      { ...me, nome: "Nome atualizado", administrador: true, ativo: false },
      "PUT",
    ),
  );
  assert.equal(me.administrador, false);
  assert.equal(me.ativo, true);
  assert.equal(me.nome, "Nome atualizado");
  me = await ok(await self.get("/api/auth/sessao"));
  assert.equal(me.nome, "Nome atualizado");
  assert.equal(
    (
      await call(
        self,
        "/api/auth/perfil",
        { ...me, email: "novo@example.test" },
        "PUT",
      )
    ).status(),
    400,
  );
  sql(`DELETE FROM MembrosAreas WHERE UsuarioId='${normal.id}'`);
  assert.equal((await self.get(`/api/helpers/${hid}`)).status(), 404);
  assert.equal((await self.get(`/api/helpers/${hid}/anexos`)).status(), 404);
  assert.equal(
    (await call(self, "/api/quadros/vincular-chamado", payload)).status(),
    404,
  );
  browser = await chromium.launch({ channel: "msedge", headless: true });
  const ui = await browser.newContext({
    storageState: await admin.storageState(),
  });
  const page = await ui.newPage();
  qaPage = page;
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const jpeg = await page.screenshot({ type: "jpeg" });
  const rawFrames = Buffer.concat(Array.from({ length: 10 }, () => jpeg));
  const ffmpeg =
    process.env.FFMPEG_PATH ||
    path.join(
      process.env.LOCALAPPDATA,
      "ms-playwright/ffmpeg-1011/ffmpeg-win64.exe",
    );
  const videoResult = spawnSync(
    ffmpeg,
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-f",
      "image2pipe",
      "-c:v",
      "mjpeg",
      "-framerate",
      "10",
      "-i",
      "pipe:0",
      "-c:v",
      "libvpx",
      "-pix_fmt",
      "yuv420p",
      "-f",
      "webm",
      "pipe:1",
    ],
    { input: rawFrames, windowsHide: true },
  );
  assert.equal(videoResult.status, 0, videoResult.stderr?.toString());
  const webm = videoResult.stdout;
  assert(webm.length > 500);
  await page.goto(`${baseURL}/?quadro=${q}#trabalho`);
  await page.getByRole("heading", { name: "Quadro QA" }).waitFor();
  const search = page.getByRole("searchbox", { name: "Buscar neste quadro" });
  await search.fill("Visível");
  await page
    .getByRole("button", { name: "Abrir card Visível B", exact: true })
    .waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Abrir card Oculto A", exact: true })
      .count(),
    0,
  );
  assert.equal(
    await page.getByRole("button", { name: /Arrastar card/ }).count(),
    0,
  );
  await search.fill("zzzz");
  await page.getByText("Nenhum resultado.", { exact: true }).waitFor();
  await search.fill("");
  await page
    .getByRole("button", { name: "Abrir card Oculto A", exact: true })
    .waitFor();
  const after = (await ok(await admin.get(`/api/quadros/${q}`))).cards.map(
    (c) => ({ id: c.id, posicao: c.posicao }),
  );
  assert.deepEqual(after, before);
  await search.fill(
    "#" + board.cards.find((c) => c.chamadoId === ticketId).numeroChamado,
  );
  await page
    .getByRole("button", { name: "Abrir card Chamado QA", exact: true })
    .waitFor();
  assert.equal(
    await page.getByRole("button", { name: /Abrir card / }).count(),
    1,
  );
  await search.fill("");
  const sourceHandle = page.getByRole("button", {
    name: "Arrastar card Oculto C",
    exact: true,
  });
  const destination = page.getByRole("button", {
    name: "Abrir card Chamado QA",
    exact: true,
  });
  const sourceBox = await sourceHandle.boundingBox(),
    destBox = await destination.boundingBox();
  const moveResponse = page.waitForResponse(
    (r) => r.url().endsWith("/mover") && r.request().method() === "POST",
  );
  await page.mouse.move(
    sourceBox.x + sourceBox.width / 2,
    sourceBox.y + sourceBox.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(sourceBox.x + sourceBox.width / 2, sourceBox.y - 12, {
    steps: 4,
  });
  await page.mouse.move(destBox.x + destBox.width / 2, destBox.y + 4, {
    steps: 18,
  });
  await page.mouse.up();
  assert.equal((await moveResponse).status(), 200);
  const movedBoard = await ok(await admin.get(`/api/quadros/${q}`));
  assert.deepEqual(
    movedBoard.cards.map((c) => c.posicao).sort((a, b) => a - b),
    [0, 1, 2, 3],
  );
  assert.equal(new Set(movedBoard.cards.map((c) => c.id)).size, 4);
  await page.getByRole("link", { name: "Helper", exact: true }).click();
  await page.getByRole("button", { name: "Projeto QA", exact: true }).click();
  await page
    .getByRole("button", { name: "Manual editado", exact: true })
    .click();
  await page.getByText("Conteúdo formatado", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Helpers", exact: true }).click();
  await page.getByRole("button", { name: "Novo helper", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Título", exact: true })
    .fill("Helper pela interface");
  await page
    .getByRole("textbox", { name: "Descrição formatada", exact: true })
    .fill("Conteúdo criado na interface");
  await page
    .getByRole("button", { name: "Salvar helper", exact: true })
    .click();
  await page.getByText("Helper salvo.", { exact: true }).waitFor();
  await page
    .getByRole("textbox", { name: "Comentário", exact: true })
    .fill("Comentário pela interface");
  await page.getByRole("button", { name: "Comentar", exact: true }).click();
  await page.getByText("Comentário pela interface", { exact: true }).waitFor();
  await page.getByLabel("Anexos (opcional)", { exact: true }).setInputFiles([
    { name: "interface.png", mimeType: "image/png", buffer: png },
    { name: "video.webm", mimeType: "video/webm", buffer: webm },
  ]);
  await page
    .getByRole("button", { name: "Enviar anexos", exact: true })
    .click();
  await page
    .getByRole("link", { name: "interface.png", exact: true })
    .waitFor();
  await page.getByRole("link", { name: "video.webm", exact: true }).waitFor();
  await page.locator("video").evaluate(async (video) => {
    await video.play();
    await new Promise((r) => setTimeout(r, 100));
    if (video.readyState < 2) throw Error("Vídeo não carregou");
    video.pause();
  });
  await page.reload();
  await page.getByRole("button", { name: "Projeto QA", exact: true }).click();
  await page
    .getByRole("searchbox", { name: "Buscar helpers" })
    .fill("pela interface");
  await page
    .getByRole("button", { name: "Helper pela interface", exact: true })
    .waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Manual editado", exact: true })
      .count(),
    0,
  );
  await page.getByRole("link", { name: "Chamados", exact: true }).click();
  const ticketButton = page.locator(`[id="chamado-${ticketId}"]`);
  await ticketButton.click();
  await page.getByRole("button", { name: "Criar card", exact: true }).click();
  const destDialog = page.getByRole("dialog", {
    name: "Criar card do chamado",
    exact: true,
  });
  await destDialog
    .getByRole("combobox", { name: "Quadro", exact: true })
    .selectOption(q);
  await destDialog
    .getByRole("combobox", { name: "Lista de destino", exact: true })
    .selectOption(l);
  await destDialog
    .getByRole("button", { name: "Criar card", exact: true })
    .click();
  await destDialog
    .getByRole("link", { name: "Abrir card no quadro", exact: true })
    .click();
  await page.getByRole("dialog").waitFor();
  await page.getByRole("button", { name: "Fechar modal", exact: true }).click();
  await page.getByLabel("Opções do meu perfil").click();
  await page
    .getByRole("button", { name: "Editar meu perfil", exact: true })
    .click();
  await page.getByRole("dialog", { name: "Meu perfil", exact: true }).waitFor();
  await page
    .getByLabel("Foto de perfil", { exact: true })
    .setInputFiles({ name: "perfil.png", mimeType: "image/png", buffer: png });
  await page.getByRole("slider", { name: "Zoom", exact: true }).fill("1.3");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await page.getByText("Foto salva.", { exact: true }).waitFor();
  await page
    .getByRole("textbox", { name: "Nome", exact: true })
    .fill("Administrador atualizado");
  await page
    .getByRole("button", { name: "Salvar usuário", exact: true })
    .click();
  await page
    .getByText("Administrador atualizado", { exact: true })
    .first()
    .waitFor();
  await page.getByLabel("Opções do meu perfil").click();
  await page.keyboard.press("Escape");
  assert.equal(
    await page
      .getByRole("button", { name: "Editar meu perfil", exact: true })
      .isVisible(),
    false,
  );
  for (const width of [320, 375, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${baseURL}/#helper`);
    await page
      .getByRole("heading", { name: "Projetos", exact: true })
      .waitFor();
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      `sem overflow ${width}`,
    );
    await page.screenshot({
      path: path.join(
        root,
        `artifacts/workflow-adjustments/helper-${width}.png`,
      ),
    });
    await page.getByRole("button", { name: "Projeto QA", exact: true }).click();
    await page
      .getByRole("button", { name: "Novo helper", exact: true })
      .click();
    await page.getByRole("textbox", { name: "Título", exact: true }).waitFor();
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      `editor sem overflow ${width}`,
    );
    await page.getByRole("button", { name: "Cancelar", exact: true }).click();
    await page.goto(`${baseURL}/?quadro=${q}#trabalho`);
    await page
      .getByRole("heading", { name: "Quadro QA", exact: true })
      .waitFor();
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      `quadro sem overflow da página ${width}`,
    );
  }
  const touch = await browser.newContext({
    storageState: await ui.storageState(),
    viewport: { width: 375, height: 812 },
    isMobile: true,
    hasTouch: true,
  });
  const phone = await touch.newPage();
  await phone.goto(`${baseURL}/?quadro=${q}#trabalho`);
  await phone
    .getByRole("searchbox", { name: "Buscar neste quadro" })
    .fill("Visível");
  await phone
    .getByRole("button", { name: "Abrir card Visível B", exact: true })
    .tap();
  await phone.getByRole("dialog").waitFor();
  assert.equal(
    await phone
      .getByRole("heading", { name: "Mover card", exact: true })
      .count(),
    0,
  );
  await phone.getByRole("button", { name: "Fechar modal", exact: true }).tap();
  await phone.getByLabel("Opções do meu perfil").tap();
  await phone
    .getByRole("button", { name: "Editar meu perfil", exact: true })
    .tap();
  await phone
    .getByRole("dialog", { name: "Meu perfil", exact: true })
    .waitFor();
  assert(await phone.locator(".profile-trigger img").count());
  assert(
    await phone.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
  await phone.screenshot({
    path: path.join(
      root,
      "artifacts/workflow-adjustments/profile-touch-375.png",
    ),
    fullPage: true,
  });
  await touch.close();
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      database,
      api: "helpers CRUD/search/project isolation/concurrency/comments/image upload/download/access; linked cards idempotency; profile self permissions",
      ui: "Edge: board search/title/number/clear/order and mouse drag; Helper create/edit/comments/image/video upload and playback/search/reload; linked card destination modal/deep link; profile crop/save/name/avatar/reload; touch 375px and widths 320/375/768/1024/1440",
      result: "PASS",
    }),
  );
})()
  .catch(async (e) => {
    if (qaPage) {
      await qaPage.screenshot({
        path: path.join(root, "artifacts/workflow-adjustments/failure.png"),
        fullPage: true,
      });
      fs.writeFileSync(
        path.join(root, "artifacts/workflow-adjustments/failure.txt"),
        await qaPage.locator("body").innerText(),
      );
    }
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await browser?.close();
    for (const c of contexts) await c.dispose();
    server?.kill();
  });
