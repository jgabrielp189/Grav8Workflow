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
  database = "Grav8Workflow_Layout_" + suffix,
  baseURL = "http://localhost:5098";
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
  Provisionamento__Administradores__1__Login: "layoutother",
  Provisionamento__Administradores__1__Nome: "Segundo usuário",
  Provisionamento__Administradores__1__Email: "other@example.test",
  Provisionamento__Administradores__1__Senha: password,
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
const phase = process.env.LAYOUT_PHASE || "after",
  captures = path.join(root, "artifacts/layout", phase),
  findings = [];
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

  fs.mkdirSync(captures, { recursive: true });
  board = await ok(await admin.get(`/api/quadros/${q}`));
  const card = board.cards.find((c) => c.titulo === "Visível B");
  const detail = await ok(
    await admin.get(`/api/quadros/${q}/cards/${card.id}`),
  );
  await ok(
    await call(
      admin,
      `/api/quadros/${q}/cards/${card.id}`,
      {
        ...detail,
        titulo: card.titulo,
        descricaoHtml: "<p>Descrição do card para revisar formatação.</p>",
        responsaveis: [adm.id],
        inicio: "2026-12-01",
        prazo: "2026-12-15",
        metaConcluida: false,
        capaAnexoId: null,
        versao: board.versao,
        cardVersao: card.cardVersao,
      },
      "PUT",
    ),
  );
  for (const nome of ["Em andamento", "Concluídos"]) {
    board = await ok(await admin.get(`/api/quadros/${q}`));
    await ok(
      await call(admin, `/api/quadros/${q}/listas`, {
        nome,
        versao: board.versao,
      }),
    );
  }
  board = await ok(await admin.get(`/api/quadros/${q}`));
  const checklist = await ok(
    await call(admin, `/api/quadros/${q}/cards/${card.id}/checklists`, {
      texto: "Checklist de revisão",
      versao: board.versao,
    }),
  );
  board = await ok(await admin.get(`/api/quadros/${q}`));
  await ok(
    await call(
      admin,
      `/api/quadros/${q}/cards/${card.id}/checklists/${checklist.id}/itens`,
      {
        texto: "Conferir alinhamento dos controles",
        concluido: false,
        versao: board.versao,
      },
    ),
  );
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "msedge",
    headless: true,
  });
  const ui = await browser.newContext({
      storageState: await admin.storageState(),
    }),
    guest = await browser.newContext();
  const page = await ui.newPage(),
    loginPage = await guest.newPage();
  qaPage = page;
  page.setDefaultTimeout(10000);
  loginPage.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  async function snap(p, name, width) {
    await p.screenshot({
      path: path.join(captures, `${width}-${name}.png`),
      animations: "disabled",
    });
    const metrics = await p.evaluate(() => ({
      width: innerWidth,
      scroll: document.documentElement.scrollWidth,
      dialog: [...document.querySelectorAll("dialog[open]")].map((d) => {
        const r = d.getBoundingClientRect();
        return {
          name:
            d.getAttribute("aria-label") || d.getAttribute("aria-labelledby"),
          x: r.x,
          y: r.y,
          width: r.width,
          height: r.height,
          scroll: d.scrollWidth,
          client: d.clientWidth,
        };
      }),
    }));
    if (phase !== "baseline") {
      const additional = await p.evaluate(() => {
        const issues = [];
        for (const d of document.querySelectorAll("dialog[open]")) {
          const header = d.querySelector(
              ".modal-sticky-heading,.dialog-heading",
            ),
            body =
              d.querySelector(".modal-content") ||
              d.querySelector(":scope > form");
          if (header && body) {
            const h = header.getBoundingClientRect(),
              b = body.getBoundingClientRect();
            if (h.y < -1 || h.bottom > innerHeight + 1 || b.y < h.bottom - 1)
              issues.push(
                "Cabeçalho do modal fora da área visível ou sobreposto",
              );
          }
        }
        for (const el of document.querySelectorAll("[popover]:popover-open")) {
          const r = el.getBoundingClientRect();
          if (
            r.x < -1 ||
            r.right > innerWidth + 1 ||
            r.y < -1 ||
            r.bottom > innerHeight + 1
          )
            issues.push("Popover fora da tela");
        }
        for (const group of document.querySelectorAll(
          ".toolbar-actions,.dialog-actions,.form-actions",
        )) {
          const buttons = [...group.querySelectorAll(":scope > button")]
            .map((b) => b.getBoundingClientRect())
            .filter((r) => r.width && r.height);
          if (buttons.some((r) => Math.abs(r.height - 44) > 1))
            issues.push("Alturas divergentes nas ações do formulário");
        }
        for (const control of document.querySelectorAll(
          'input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]):not([type="file"]):not([type="range"]):not([type="color"]),select',
        )) {
          const box = (
            control.closest(".search-input") || control
          ).getBoundingClientRect();
          if (box.width && box.height && Math.abs(box.height - 44) > 1)
            issues.push(
              `Controle com altura diferente: ${control.getAttribute("aria-label") || control.tagName} (${box.height})`,
            );
        }
        return issues;
      });
      if (additional.length) findings.push({ name, width, additional });
    }
    if (
      metrics.scroll > width + 1 ||
      metrics.dialog.some(
        (d) => d.x < -1 || d.width > width + 1 || d.scroll > d.client + 1,
      )
    )
      findings.push({ name, width, ...metrics });
  }
  async function closeModal() {
    const dlg = page.getByRole("dialog").last();
    await dlg
      .getByRole("button", { name: /Fechar modal|Fechar formulário/ })
      .click();
  }
  for (const width of process.env.LAYOUT_WIDTHS
    ? process.env.LAYOUT_WIDTHS.split(",").map(Number)
    : [320, 375, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await loginPage.setViewportSize({ width, height: 900 });
    await loginPage.goto(baseURL);
    await loginPage
      .getByRole("button", { name: "Entrar", exact: true })
      .waitFor();
    await snap(loginPage, "login", width);
    await loginPage.getByLabel("Login", { exact: true }).fill("inexistente");
    await loginPage.getByLabel("Senha", { exact: true }).fill("senhaerrada1");
    await loginPage
      .getByRole("button", { name: "Entrar", exact: true })
      .click();
    await loginPage.getByText(/Login ou senha inválidos/).waitFor();
    await snap(loginPage, "login-error", width);
    await loginPage
      .getByRole("button", {
        name: "Entrar com código por e-mail",
        exact: true,
      })
      .click();
    await snap(loginPage, "login-email", width);
    await page.goto(`${baseURL}/#chamados`);
    await page.locator(`#chamado-${ticketId}`).waitFor();
    await snap(page, "tickets", width);
    await page
      .getByRole("searchbox", { name: "Buscar chamados" })
      .fill("nenhum-resultado");
    await page
      .getByRole("heading", { name: "Nenhum chamado encontrado", exact: true })
      .waitFor()
      .catch(() => {});
    await snap(page, "tickets-empty", width);
    await page.getByRole("searchbox", { name: "Buscar chamados" }).fill("");
    await page.locator(`#chamado-${ticketId}`).waitFor();
    await page
      .getByRole("button", { name: "Novo chamado", exact: true })
      .click();
    await page.getByLabel("Título", { exact: true }).waitFor();
    await snap(page, "ticket-new-top", width);
    await page
      .getByRole("button", { name: "Criar chamado", exact: true })
      .click();
    await snap(page, "ticket-validation", width);
    await page
      .getByRole("button", { name: "Criar chamado", exact: true })
      .scrollIntoViewIfNeeded();
    await snap(page, "ticket-new-bottom", width);
    await closeModal();
    await page.locator(`#chamado-${ticketId}`).click();
    await snap(page, "ticket-detail", width);
    await page.getByRole("button", { name: "Criar card", exact: true }).click();
    await page
      .getByRole("dialog")
      .getByRole("combobox", { name: "Quadro", exact: true })
      .selectOption(q);
    await snap(page, "ticket-destination", width);
    await closeModal();
    await page.goto(`${baseURL}/#trabalho`);
    await page
      .getByRole("button", { name: "Quadro QA", exact: true })
      .waitFor();
    await snap(page, "work-home", width);
    for (const action of ["Novo quadro", "Nova área"]) {
      await page.getByRole("button", { name: action, exact: true }).click();
      await page.getByRole("dialog").waitFor();
      await snap(
        page,
        action === "Novo quadro" ? "board-new" : "area-new",
        width,
      );
      await closeModal();
    }
    await page.getByRole("button", { name: "Quadro QA", exact: true }).click();
    await page
      .getByRole("button", { name: "Abrir card Visível B", exact: true })
      .waitFor();
    await snap(page, "board", width);
    await page.getByRole("button", { name: "Quadro QA", exact: true }).click();
    await snap(page, "board-config", width);
    await closeModal();
    await page.getByLabel("Ações da lista Backlog", { exact: true }).click();
    await snap(page, "list-menu", width);
    await page
      .getByRole("button", { name: "Arquivar lista Backlog", exact: true })
      .click();
    await snap(page, "list-archive", width);
    await closeModal();
    await page.getByLabel("Ações da lista Backlog", { exact: true }).click();
    await page.getByLabel("Ações da lista Backlog", { exact: true }).click();
    await page
      .getByRole("button", { name: "Configurar lista Backlog", exact: true })
      .click();
    await snap(page, "list-config", width);
    await closeModal();
    await page
      .getByRole("button", { name: "Adicionar lista", exact: false })
      .click();
    await snap(page, "list-new", width);
    await closeModal();
    await page
      .getByRole("button", { name: "Adicionar card", exact: false })
      .first()
      .click();
    await snap(page, "card-new", width);
    await closeModal();
    await page
      .getByRole("button", { name: `Ver perfil de ${adm.nome}`, exact: true })
      .click();
    await snap(page, "avatar-popover", width);
    await page.keyboard.press("Escape");
    await page
      .getByRole("button", { name: "Abrir card Visível B", exact: true })
      .click();
    await page.getByLabel("Título", { exact: true }).waitFor();
    await snap(page, "card-top", width);
    await page
      .getByRole("heading", { name: "Checklists", exact: true })
      .scrollIntoViewIfNeeded();
    await snap(page, "card-checklist", width);
    await page
      .getByRole("heading", { name: "Mover card", exact: true })
      .scrollIntoViewIfNeeded();
    await snap(page, "card-bottom", width);
    await page
      .getByLabel("Título", { exact: true })
      .fill("Rascunho temporário");
    await closeModal();
    await page
      .getByRole("button", { name: "Continuar editando", exact: true })
      .waitFor();
    await snap(page, "card-unsaved", width);
    await page
      .getByRole("button", { name: "Descartar e fechar", exact: true })
      .click();
    await page.goto(`${baseURL}/#helper`);
    await page
      .getByRole("button", { name: "Projeto QA", exact: true })
      .waitFor();
    await snap(page, "helper-projects", width);
    await page
      .getByRole("button", { name: "Novo projeto", exact: true })
      .click();
    await snap(page, "project-new", width);
    await closeModal();
    await page.getByRole("button", { name: "Projeto QA", exact: true }).click();
    await page
      .getByRole("button", { name: "Manual editado", exact: true })
      .waitFor();
    await snap(page, "helper-list", width);
    await page
      .getByRole("button", { name: "Manual editado", exact: true })
      .click();
    await page.getByText("Conteúdo formatado", { exact: true }).waitFor();
    await snap(page, "helper-detail", width);
    await page
      .getByRole("button", { name: "Editar helper", exact: true })
      .click();
    await snap(page, "helper-editor", width);
    await page.getByRole("button", { name: "Cancelar", exact: true }).click();
    await page.getByRole("link", { name: "Usuários", exact: true }).click();
    await page
      .getByRole("button", { name: "Novo usuário", exact: false })
      .waitFor();
    await page.locator(".user-card").first().waitFor();
    await snap(page, "users", width);
    await page
      .getByRole("button", { name: "Novo usuário", exact: false })
      .click();
    await page
      .getByRole("heading", { name: "Novo usuário", exact: true })
      .scrollIntoViewIfNeeded();
    await snap(page, "user-new-top", width);
    await page
      .getByRole("button", { name: "Salvar usuário", exact: true })
      .scrollIntoViewIfNeeded();
    await snap(page, "user-new-bottom", width);
    await page.getByRole("button", { name: "Cancelar", exact: true }).click();
    await page.route(`**/api/usuarios/${adm.id}/codex`, (r) =>
      r.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          disponivel: true,
          proprio: true,
          status: "desconectado",
          versao: null,
          autorizadoEm: null,
          ultimoUsoEm: null,
          endereco: baseURL + "/mcp",
          clientId: "grav8-codex",
          podeRevogar: false,
        }),
      }),
    );
    await page.getByLabel("Opções do meu perfil").scrollIntoViewIfNeeded();
    await page.getByLabel("Opções do meu perfil").click();
    await snap(page, "profile-menu", width);
    await page
      .getByRole("button", { name: "Editar meu perfil", exact: true })
      .click();
    await page.getByRole("dialog").waitFor();
    await snap(page, "profile-top", width);
    await page
      .getByRole("button", { name: "Salvar usuário", exact: true })
      .scrollIntoViewIfNeeded();
    await snap(page, "profile-bottom", width);
    await page
      .getByRole("button", { name: "Vincular Codex", exact: true })
      .click();
    await snap(page, "codex-dialog", width);
    await closeModal();
    await page.getByLabel("Foto de perfil", { exact: true }).setInputFiles({
      name: "perfil.png",
      mimeType: "image/png",
      buffer: png,
    });
    await page.getByRole("slider", { name: "Zoom", exact: true }).waitFor();
    await snap(page, "photo-crop", width);
    await page.unroute(`**/api/usuarios/${adm.id}/codex`);
    await page
      .getByRole("dialog")
      .last()
      .getByRole("button", { name: "Cancelar", exact: true })
      .click();
    await closeModal();
    await page.goto(`${baseURL}/#chamados`);
    await page.route("**/api/chamados?**", (r) =>
      r.fulfill({
        status: 503,
        contentType: "application/problem+json",
        body: JSON.stringify({
          detail: "Banco temporariamente indisponível. Tente novamente.",
        }),
      }),
    );
    await page.reload();
    await page
      .getByRole("heading", {
        name: "Não foi possível carregar os chamados",
        exact: true,
      })
      .waitFor();
    await snap(page, "tickets-error", width);
    await page.unroute("**/api/chamados?**");
    await page.route("**/api/chamados?**", async (r) => {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      await r.continue().catch(() => {});
    });
    await page.reload();
    await page.getByText("Buscando os chamados…", { exact: true }).waitFor();
    await snap(page, "tickets-loading", width);
    await page.unroute("**/api/chamados?**");
    console.log(`Inspecionadas telas em ${width}px (${phase})`);
  }
  const touch = await browser.newContext({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 375, height: 812 },
    storageState: await admin.storageState(),
  });
  const phone = await touch.newPage();
  await phone.goto(`${baseURL}/?quadro=${q}#trabalho`);
  await phone
    .getByRole("button", { name: "Abrir card Visível B", exact: true })
    .tap();
  await phone.getByLabel("Título", { exact: true }).waitFor();
  await snap(phone, "touch-card", 375);
  await phone.getByRole("button", { name: "Fechar modal", exact: true }).tap();
  await phone.getByLabel("Opções do meu perfil").tap();
  await snap(phone, "touch-profile-menu", 375);
  await phone
    .getByRole("button", { name: "Editar meu perfil", exact: true })
    .tap();
  await phone.getByRole("dialog").waitFor();
  await phone.setViewportSize({ width: 812, height: 375 });
  await snap(phone, "profile-landscape", 812);
  await phone
    .getByLabel("Foto de perfil", { exact: true })
    .setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: png });
  await phone.getByRole("slider", { name: "Zoom", exact: true }).waitFor();
  await snap(phone, "crop-landscape", 812);
  assert(
    await phone
      .locator(".foto-crop-actions")
      .evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight),
    "Ações do recorte visíveis em orientação horizontal",
  );
  await phone
    .getByRole("dialog")
    .last()
    .getByRole("button", { name: "Cancelar", exact: true })
    .tap();
  await phone.getByRole("button", { name: "Fechar modal", exact: true }).tap();
  await touch.close();
  fs.writeFileSync(
    path.join(captures, "findings.json"),
    JSON.stringify({ phase, database, findings, errors }, null, 2),
  );
  assert.deepEqual(errors, []);
  if (phase !== "baseline") assert.deepEqual(findings, []);
  console.log(
    JSON.stringify({
      result: "PASS",
      browser: browser.version(),
      phase,
      database,
      findings: findings.length,
    }),
  );
})()
  .catch(async (e) => {
    console.error(e);
    if (qaPage) {
      await qaPage.screenshot({
        path: path.join(root, "artifacts/layout-failure.png"),
      });
      fs.writeFileSync(
        path.join(root, "artifacts/layout-failure.txt"),
        await qaPage.locator("body").innerText(),
      );
    }
    process.exitCode = 1;
  })
  .finally(async () => {
    await browser?.close();
    for (const c of contexts) await c.dispose();
    server?.kill();
  });
