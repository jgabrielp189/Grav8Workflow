const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  { spawn, execFileSync } = require("node:child_process");
const { request, chromium } = require(
  process.env.PLAYWRIGHT_MODULE || "playwright",
);
const root = path.resolve(__dirname, "../.."),
  baseURL = "http://localhost:5094",
  suffix = crypto.randomBytes(5).toString("hex");
const sid = fs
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
        sid,
        "secrets.json",
      ),
      "utf8",
    )
    .replace(/^\uFEFF/, ""),
);
const apis = [];
let app, browser, page;
async function ctx() {
  const c = await request.newContext({ baseURL });
  apis.push(c);
  return c;
}
async function mutate(c, url, data, method = "POST") {
  const csrf = (await (await c.get("/api/auth/csrf")).json()).token;
  return c.fetch(url, { method, data, headers: { "X-CSRF-TOKEN": csrf } });
}
async function photoUpload(c, id, versao, bytes, name = "perfil.jpg") {
  const csrf = (await (await c.get("/api/auth/csrf")).json()).token;
  return c.post(`/api/usuarios/${id}/foto`, {
    headers: { "X-CSRF-TOKEN": csrf, "If-Match": versao || "sem-foto" },
    multipart: { foto: { name, mimeType: "image/jpeg", buffer: bytes } },
  });
}
function exif(jpeg, origin) {
  const data = Buffer.from([
    0x45,
    0x78,
    0x69,
    0x66,
    0,
    0,
    0x49,
    0x49,
    0x2a,
    0,
    8,
    0,
    0,
    0,
    1,
    0,
    0x12,
    1,
    3,
    0,
    1,
    0,
    0,
    0,
    origin,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
  ]);
  const size = Buffer.alloc(2);
  size.writeUInt16BE(data.length + 2);
  return Buffer.concat([
    jpeg.subarray(0, 2),
    Buffer.from([255, 225]),
    size,
    data,
    jpeg.subarray(2),
  ]);
}
async function sample(bytes) {
  return page.evaluate(async (base64) => {
    const image = new Image();
    image.src = "data:image/jpeg;base64," + base64;
    await image.decode();
    const c = document.createElement("canvas");
    c.width = image.naturalWidth;
    c.height = image.naturalHeight;
    const x = c.getContext("2d");
    x.drawImage(image, 0, 0);
    const p = (a, b) => [...x.getImageData(a, b, 1, 1).data];
    return {
      width: c.width,
      height: c.height,
      top: p(256, 100),
      bottom: p(256, 412),
      left: p(100, 256),
      right: p(412, 256),
      center: p(256, 256),
      corners: [p(0, 0), p(511, 0), p(0, 511), p(511, 511)],
    };
  }, bytes.toString("base64"));
}
const red = (p) => p[0] > 180 && p[1] < 80 && p[2] < 80,
  blue = (p) => p[2] > 180 && p[0] < 80 && p[1] < 80;
(async () => {
  app = spawn(
    "dotnet",
    [
      path.join(root, "artifacts/photo-crop-api/Grav8Workflow.dll"),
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
        Anexos__DiretorioPrivado: path.join(
          root,
          "artifacts/photo-crop-storage",
        ),
        Logging__LogLevel__Default: "Error",
      },
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    },
  );
  let logs = "";
  app.stdout.on("data", (b) => (logs += b));
  app.stderr.on("data", (b) => (logs += b));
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
      throw Error("API encerrou: " + logs.slice(-2000));
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(ready);
  assert.equal(
    (
      await mutate(admin, "/api/auth/login", {
        login: secrets["Provisionamento:Administradores:0:Login"],
        senha: secrets["Provisionamento:Administradores:0:Senha"],
      })
    ).status(),
    200,
  );
  const password = crypto.randomBytes(12).toString("hex");
  const u = await (
    await mutate(admin, "/api/usuarios", {
      nome: "Recorte " + suffix,
      login: "crop_" + suffix,
      email: null,
      senha: password,
      ativo: true,
      administrador: false,
    })
  ).json();
  assert.ok(u.id);
  const self = await ctx();
  assert.equal(
    (
      await mutate(self, "/api/auth/login", { login: u.login, senha: password })
    ).status(),
    200,
  );
  browser = await chromium.launch({ channel: "msedge", headless: true });
  const bc = await browser.newContext({
    storageState: await self.storageState(),
    viewport: { width: 1440, height: 1000 },
  });
  await bc.addInitScript(() => {
    const active = new Set();
    window.__photoUrls = active;
    const create = URL.createObjectURL.bind(URL),
      revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      const url = create(blob);
      active.add(url);
      return url;
    };
    URL.revokeObjectURL = (url) => {
      active.delete(url);
      revoke(url);
    };
  });
  page = await bc.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // Imagens de teste reais, com faixas de cor para conferir os pixels do enquadramento.
  const make = async (w, h, vertical = false, mime = "image/png") =>
    Buffer.from(
      await page.evaluate(
        ({ w, h, vertical, mime }) => {
          const c = document.createElement("canvas");
          c.width = w;
          c.height = h;
          const x = c.getContext("2d");
          ["#ff0000", "#00ff00", "#0000ff"].forEach((color, i) => {
            x.fillStyle = color;
            x.fillRect(
              vertical ? 0 : (i * w) / 3,
              vertical ? (i * h) / 3 : 0,
              vertical ? w : w / 3,
              vertical ? h / 3 : h,
            );
          });
          return c.toDataURL(mime, 0.96).split(",")[1];
        },
        { w, h, vertical, mime },
      ),
      "base64",
    );
  const horizontal = await make(900, 300),
    vertical = await make(300, 900, true);
  const rawJpeg = Buffer.from(
    await page.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 800;
      c.height = 400;
      const x = c.getContext("2d");
      x.fillStyle = "#ff0000";
      x.fillRect(0, 0, 400, 400);
      x.fillStyle = "#0000ff";
      x.fillRect(400, 0, 400, 400);
      return c.toDataURL("image/jpeg", 0.95).split(",")[1];
    }),
    "base64",
  );
  await page.goto(baseURL + "/#helper");
  async function estado() {
    return (await (await self.get(`/api/usuarios/${u.id}/foto/estado`)).json())
      .fotoVersao;
  }
  async function bytes() {
    const r = await self.get(`/api/usuarios/${u.id}/foto`);
    assert.equal(r.status(), 200);
    assert.equal(r.headers()["content-type"], "image/jpeg");
    return r.body();
  }
  const dialog = page.getByRole("dialog", {
    name: "Ajustar foto",
    exact: true,
  });
  async function select(buffer, name = "imagem.png") {
    await page.locator("input[type=file]:enabled").waitFor();
    await page.getByLabel("Foto de perfil", { exact: true }).setInputFiles({
      name,
      mimeType: name.endsWith(".jpg") ? "image/jpeg" : "image/png",
      buffer,
    });
    await dialog.waitFor();
    await dialog.locator(".reactEasyCrop_Image").waitFor();
    await page.waitForFunction(() => {
      const image = document.querySelector(
        ".foto-crop-dialog .reactEasyCrop_Image",
      );
      return image?.naturalWidth > 0;
    });
    await page.waitForTimeout(100);
  }
  async function save() {
    await dialog.getByRole("button", { name: "Salvar", exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
    await page.getByText("Foto salva.", { exact: true }).waitFor();
  }
  // A mesma fonte grande que era rejeitada passa pelo enquadramento e redução.
  const largePath = path.join(
    root,
    "artifacts/avatar-fixtures/original-grande.png",
  );
  let large;
  if (fs.existsSync(largePath)) large = fs.readFileSync(largePath);
  else
    large = Buffer.from(
      await page.evaluate(() => {
        const c = document.createElement("canvas");
        c.width = 1600;
        c.height = 1400;
        const x = c.getContext("2d"),
          p = x.createImageData(c.width, c.height);
        for (let i = 0; i < p.data.length; i += 65536)
          crypto.getRandomValues(
            p.data.subarray(i, Math.min(i + 65536, p.data.length)),
          );
        for (let i = 3; i < p.data.length; i += 4) p.data[i] = 255;
        x.putImageData(p, 0, 0);
        return c.toDataURL("image/png").split(",")[1];
      }),
      "base64",
    );
  assert.ok(large.length > 2 * 1024 * 1024);
  await select(large, "foto-camera.png");
  await save();
  let version = await estado(),
    saved = await bytes();
  assert.ok(saved.length <= 200 * 1024);
  let pixels = await sample(saved);
  assert.equal(pixels.width, 512);
  assert.equal(pixels.height, 512);
  await page.waitForFunction(
    () =>
      document.querySelector(".topbar-actions .user-avatar img")
        ?.naturalWidth === 512,
  );
  await page.reload();
  await page.waitForFunction(
    () =>
      document.querySelector(".topbar-actions .user-avatar img")
        ?.naturalWidth === 512,
  );
  assert.equal(await estado(), version);
  console.log(
    "PASS: fonte válida >2 MB agora salva; JPEG 512x512 <=200 KB, atualização imediata e persistência após reload",
  );
  // Cancelar mantém a foto anterior e não chama o upload.
  let posts = 0;
  const count = (r) => {
    if (r.method() === "POST" && r.url().endsWith("/foto")) posts++;
  };
  page.on("request", count);
  await select(horizontal);
  await dialog.getByRole("slider", { name: "Zoom", exact: true }).fill("2");
  await dialog.getByRole("button", { name: "Cancelar", exact: true }).click();
  await dialog.waitFor({ state: "hidden" });
  assert.equal(await estado(), version);
  assert.deepEqual(await bytes(), saved);
  assert.equal(posts, 0);
  page.off("request", count);
  await page.waitForFunction(() => window.__photoUrls.size === 0);
  await page.waitForFunction(
    () => document.activeElement === document.querySelector("input[type=file]"),
  );
  await page
    .getByLabel("Foto de perfil", { exact: true })
    .setInputFiles({
      name: "incompleta.png",
      mimeType: "image/png",
      buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    });
  await dialog.getByRole("alert").waitFor();
  assert.equal(
    await dialog
      .getByRole("button", { name: "Salvar", exact: true })
      .isDisabled(),
    true,
  );
  await dialog.getByRole("button", { name: "Cancelar", exact: true }).click();
  await dialog.waitFor({ state: "hidden" });
  assert.equal(await estado(), version);
  await page.waitForFunction(() => window.__photoUrls.size === 0);
  console.log(
    "PASS: imagem inválida rejeitada na prévia, foco retorna ao seletor e URLs temporárias são liberadas ao cancelar",
  );
  // Horizontal: zoom por teclado e arraste até o limite direito da imagem.
  await select(horizontal);
  const zoom = dialog.getByRole("slider", { name: "Zoom", exact: true });
  await zoom.focus();
  await page.keyboard.press("End");
  assert.equal(await zoom.inputValue(), "3");
  const crop = dialog.locator(".foto-crop-preview"),
    rect = await crop.boundingBox();
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
  await page.mouse.down();
  await page.mouse.move(5, rect.y + rect.height / 2, { steps: 20 });
  await page.mouse.up();
  await page.waitForTimeout(150);
  await save();
  pixels = await sample(await bytes());
  assert.ok(blue(pixels.center), "Enquadramento horizontal salvo nos pixels");
  assert.ok(
    pixels.corners.every((p) => !(p[0] > 240 && p[1] > 240 && p[2] > 240)),
    "Sem áreas vazias no recorte",
  );
  // Vertical: deslocar para a parte inferior, preservando proporção.
  await select(vertical);
  const vrect = await crop.boundingBox();
  await page.mouse.move(vrect.x + vrect.width / 2, vrect.y + vrect.height / 2);
  await page.mouse.down();
  await page.mouse.move(vrect.x + vrect.width / 2, 5, { steps: 20 });
  await page.mouse.up();
  await page.waitForTimeout(150);
  await save();
  pixels = await sample(await bytes());
  assert.ok(blue(pixels.center));
  console.log(
    "PASS: cancelar sem upload; fontes horizontal/vertical, zoom por teclado, arraste limitado e enquadramento persistido nos pixels",
  );
  // Falha simulada no envio mantém foto e recorte para nova tentativa.
  version = await estado();
  saved = await bytes();
  await select(horizontal);
  await zoom.fill("1.7");
  const transform = await dialog
    .locator(".reactEasyCrop_Image")
    .getAttribute("style");
  await page.route("**/api/usuarios/" + u.id + "/foto", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({
          status: 503,
          contentType: "application/problem+json",
          body: JSON.stringify({ detail: "Falha controlada de envio" }),
        })
      : route.continue(),
  );
  await dialog.getByRole("button", { name: "Salvar", exact: true }).click();
  await dialog
    .getByText("Falha controlada de envio", { exact: true })
    .waitFor();
  assert.equal(await zoom.inputValue(), "1.7");
  assert.equal(
    await dialog.locator(".reactEasyCrop_Image").getAttribute("style"),
    transform,
  );
  assert.equal(await estado(), version);
  assert.deepEqual(await bytes(), saved);
  await page.unroute("**/api/usuarios/" + u.id + "/foto");
  await save();
  assert.notEqual(await estado(), version);
  console.log(
    "PASS: erro de envio preserva foto anterior, zoom/posição e permite tentar novamente sem perder seleção",
  );

  // Falha real na persistência depois de preparar o arquivo: CHECK restrito à fixture.
  const constraint = "CK_Crop_" + suffix;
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
        query,
      ],
      { encoding: "utf8" },
    );
  }
  version = await estado();
  saved = await bytes();
  const storagePath = path.join(root, "artifacts/photo-crop-storage"),
    filesBefore = fs
      .readdirSync(storagePath)
      .filter((f) => /\.(bin|gz)$/.test(f))
      .sort();
  await select(vertical);
  await zoom.fill("1.2");
  sql(
    `ALTER TABLE FotosUsuarios ADD CONSTRAINT [${constraint}] CHECK (UsuarioId <> '${u.id}' OR Versao = '${version}')`,
  );
  try {
    await dialog.getByRole("button", { name: "Salvar", exact: true }).click();
    await dialog
      .getByRole("alert")
      .filter({ hasText: "Não foi possível acessar a foto." })
      .waitFor();
    assert.equal(await zoom.inputValue(), "1.2");
    assert.equal(await estado(), version);
    assert.deepEqual(await bytes(), saved);
    assert.deepEqual(
      fs
        .readdirSync(storagePath)
        .filter((f) => /\.(bin|gz)$/.test(f))
        .sort(),
      filesBefore,
    );
  } finally {
    sql(`ALTER TABLE FotosUsuarios DROP CONSTRAINT [${constraint}]`);
  }
  await save();
  console.log(
    "PASS: falha SQL real preserva foto anterior e recorte, remove o arquivo sem referência e permite novo salvamento",
  );
  // EXIF 1..8 no backend e orientação de câmera na prévia/recorte do navegador.
  for (let origin = 1; origin <= 8; origin++) {
    version = await estado();
    const r = await photoUpload(self, u.id, version, exif(rawJpeg, origin));
    assert.equal(r.status(), 200, await r.text());
    pixels = await sample(await bytes());
    if (origin <= 4) {
      assert.ok(
        origin === 1 || origin === 4
          ? red(pixels.left) && blue(pixels.right)
          : blue(pixels.left) && red(pixels.right),
        "EXIF " + origin,
      );
    } else
      assert.ok(
        origin === 5 || origin === 6
          ? red(pixels.top) && blue(pixels.bottom)
          : blue(pixels.top) && red(pixels.bottom),
        "EXIF " + origin,
      );
  }
  await page.reload();
  await select(exif(rawJpeg, 6), "camera-exif.jpg");
  const size = await dialog
    .locator(".reactEasyCrop_Image")
    .evaluate((i) => ({ w: i.naturalWidth, h: i.naturalHeight }));
  assert.deepEqual(size, { w: 400, h: 800 });
  await save();
  pixels = await sample(await bytes());
  assert.ok(red(pixels.top) && blue(pixels.bottom));
  console.log(
    "PASS: oito orientações EXIF na API e foto de câmera rotacionada corretamente na prévia e no arquivo final",
  );
  // A validação antiga aceitava uma assinatura PNG incompleta; agora não altera o registro.
  version = await estado();
  saved = await bytes();
  let r = await photoUpload(
    self,
    u.id,
    version,
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    "incompleta.png",
  );
  assert.equal(r.status(), 400);
  assert.equal(await estado(), version);
  assert.deepEqual(await bytes(), saved);
  const oversized = await make(9000, 2);
  r = await photoUpload(self, u.id, version, oversized, "dimensoes.png");
  assert.equal(r.status(), 400);
  assert.equal(await estado(), version);
  // Backend/persistência com falha injetada por transação SQL? Validações e conflito não removem a foto.
  r = await photoUpload(
    self,
    u.id,
    "versao-incorreta",
    horizontal,
    "horizontal.png",
  );
  assert.equal(r.status(), 409);
  assert.equal(await estado(), version);
  assert.deepEqual(await bytes(), saved);
  // Cadastro administrativo e cards leem a mesma versão/imagem persistida.
  const areas = (await (await self.get("/api/quadros")).json()).areas,
    area = areas.find((a) => a.podeEditar);
  const board = await (
    await mutate(self, "/api/quadros", {
      nome: "Enquadramento " + suffix,
      areaTrabalhoId: area.id,
      descricao: "",
    })
  ).json();
  let q = await (await self.get("/api/quadros/" + board.id)).json();
  const l = await (
    await mutate(self, `/api/quadros/${board.id}/listas`, {
      nome: "Backlog",
      versao: q.versao,
    })
  ).json();
  q = await (await self.get("/api/quadros/" + board.id)).json();
  const card = await (
    await mutate(self, `/api/quadros/${board.id}/cards`, {
      listaId: l.id,
      titulo: "Foto recortada " + suffix,
      versao: q.versao,
    })
  ).json();
  q = await (await self.get("/api/quadros/" + board.id)).json();
  assert.equal(
    (
      await mutate(
        self,
        `/api/quadros/${board.id}/cards/${card.id}`,
        {
          titulo: "Foto recortada " + suffix,
          descricaoHtml: "",
          responsaveis: [u.id],
          inicio: null,
          prazo: null,
          metaConcluida: false,
          capaAnexoId: null,
          chamadoVersao: null,
          cardVersao: q.cards[0].cardVersao,
          versao: q.versao,
        },
        "PUT",
      )
    ).status(),
    200,
  );
  await page
    .getByRole("link", { name: "Área de Trabalho", exact: true })
    .click();
  await page
    .getByLabel("Área de trabalho", { exact: true })
    .selectOption(area.id);
  await page
    .getByRole("button", { name: "Enquadramento " + suffix, exact: true })
    .click();
  await page.waitForFunction(
    () =>
      document.querySelector(".kanban-card .user-avatar img")?.naturalWidth ===
      512,
  );
  assert.ok(
    (
      await page.locator(".kanban-card .avatar-button img").getAttribute("src")
    ).includes(version),
  );
  const ac = await browser.newContext({
    storageState: await admin.storageState(),
  });
  const ap = await ac.newPage();
  await ap.goto(baseURL + "/#usuarios");
  await ap
    .getByRole("textbox", { name: "Buscar usuários", exact: true })
    .fill(u.login);
  await ap
    .getByRole("button", { name: "Editar " + u.nome, exact: true })
    .click();
  await ap.locator(".foto-perfil img").waitFor();
  assert.ok(
    (await ap.locator(".foto-perfil img").getAttribute("src")).includes(
      version,
    ),
  );
  await ac.close();
  console.log(
    "PASS: sessão, cadastro e avatares dos cards usam a mesma foto; imagens incompletas/dimensões indevidas/conflitos são rejeitados sem perder a foto anterior",
  );
  // Celular: enquadramento arrastado por toque, zoom e salvamento sem overflow.
  const mc = await browser.newContext({
    storageState: await self.storageState(),
    viewport: { width: 375, height: 812 },
    isMobile: true,
    hasTouch: true,
  });
  const mp = await mc.newPage();
  mp.setDefaultTimeout(15000);
  await mp.goto(baseURL + "/#helper");
  await mp.locator("input[type=file]:enabled").waitFor();
  await mp.getByLabel("Foto de perfil", { exact: true }).setInputFiles({
    name: "vertical.png",
    mimeType: "image/png",
    buffer: vertical,
  });
  const md = mp.getByRole("dialog", { name: "Ajustar foto", exact: true });
  await md.locator(".reactEasyCrop_Image").waitFor();
  await mp.waitForTimeout(150);
  await md.getByRole("slider", { name: "Zoom", exact: true }).fill("1.5");
  const touchRect = await md.locator(".foto-crop-preview").boundingBox(),
    cdp = await mc.newCDPSession(mp),
    point = (x, y) => [{ x, y, id: 1, radiusX: 2, radiusY: 2, force: 1 }];
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: point(
      touchRect.x + touchRect.width / 2,
      touchRect.y + touchRect.height / 2,
    ),
  });
  for (let i = 1; i <= 10; i++)
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: point(
        touchRect.x + touchRect.width / 2,
        touchRect.y + touchRect.height / 2 - i * 8,
      ),
    });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  for (const width of [320, 375, 768, 1024, 1440]) {
    await mp.setViewportSize({ width, height: 812 });
    assert.ok(
      await mp.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "Modal sem overflow " + width,
    );
  }
  await mp.setViewportSize({ width: 375, height: 812 });
  assert.ok((await md.boundingBox()).height < 650, "Modal de recorte compacto no celular");
  await mp.screenshot({
    path: path.join(root, "artifacts/photo-crop-mobile.png"),
    fullPage: false,
  });
  await md.getByRole("button", { name: "Salvar", exact: true }).tap();
  await md.waitFor({ state: "hidden" });
  await mp.waitForFunction(
    () =>
      document.querySelector(".topbar-actions .user-avatar img")
        ?.naturalWidth === 512,
  );
  await mp.reload();
  await mp.waitForFunction(
    () =>
      document.querySelector(".topbar-actions .user-avatar img")
        ?.naturalWidth === 512,
  );
  await mp.getByRole("button", { name: "Remover foto", exact: true }).tap();
  await mp.getByText("Foto removida.", { exact: true }).waitFor();
  assert.equal((await self.get(`/api/usuarios/${u.id}/foto`)).status(), 404);
  await mp.waitForFunction(
    () => !document.querySelector(".topbar-actions .user-avatar img"),
  );
  await mc.close();
  assert.deepEqual(errors, []);
  console.log(
    "PASS: enquadramento por toque, zoom, salvar/recarregar/remover no celular e responsividade 320–1440",
  );
})()
  .catch(async (e) => {
    console.error(e.stack || e.message);
    if (page) {
      await page
        .screenshot({
          path: path.join(root, "artifacts/photo-crop-failure.png"),
          fullPage: true,
        })
        .catch(() => {});
      console.error((await page.locator("body").innerText()).slice(0, 1800));
    }
    process.exitCode = 1;
  })
  .finally(async () => {
    await browser?.close();
    for (const c of apis) await c.dispose();
    app?.kill();
  });
