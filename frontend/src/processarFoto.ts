import type { Area } from "react-easy-crop";
export const LIMITE_ORIGINAL = 20 * 1024 * 1024;
export const RESOLUCAO_FOTO = 512;
export const LIMITE_FINAL = 200 * 1024;
function blobCanvas(canvas: HTMLCanvasElement, quality: number) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob
          ? resolve(blob)
          : reject(new Error("Não foi possível preparar a foto.")),
      "image/jpeg",
      quality,
    ),
  );
}
export async function prepararImagem(file: File) {
  if (!/\.(jpe?g|png|webp)$/i.test(file.name))
    throw new Error("Use JPG, PNG ou WebP.");
  if (!file.size || file.size > LIMITE_ORIGINAL)
    throw new Error("Selecione uma imagem de até 20 MB.");
  const h = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const jpg = h[0] === 255 && h[1] === 216 && h[2] === 255;
  const png = [137, 80, 78, 71, 13, 10, 26, 10].every((b, i) => h[i] === b);
  const webp =
    new TextDecoder("ascii").decode(h.slice(0, 4)) === "RIFF" &&
    new TextDecoder("ascii").decode(h.slice(8, 12)) === "WEBP";
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (!(
    (["jpg", "jpeg"].includes(extension || "") && jpg) ||
    (extension === "png" && png) ||
    (extension === "webp" && webp)
  ))
    throw new Error(
      "O conteúdo da imagem não corresponde ao formato informado.",
    );
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error(
      "Não foi possível abrir a imagem. Use JPG, PNG ou WebP válidos.",
    );
  }
  try {
    if (
      bitmap.width > 12000 ||
      bitmap.height > 12000 ||
      bitmap.width * bitmap.height > 64000000
    )
      throw new Error("Imagem acima do limite de dimensões (64 megapixels).");
    const scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height)),
      canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Não foi possível preparar a foto.");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await blobCanvas(canvas, 0.96);
  } finally {
    bitmap.close();
  }
}
export async function recortarFoto(url: string, area: Area) {
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = RESOLUCAO_FOTO;
    canvas.height = RESOLUCAO_FOTO;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Não foi possível recortar a foto.");
    const side = Math.max(
      1,
      Math.min(
        area.width,
        area.height,
        image.naturalWidth,
        image.naturalHeight,
      ),
    );
    const x = Math.max(0, Math.min(area.x, image.naturalWidth - side)),
      y = Math.max(0, Math.min(area.y, image.naturalHeight - side));
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, x, y, side, side, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.9, 0.82, 0.74, 0.66, 0.58, 0.5]) {
      const blob = await blobCanvas(canvas, quality);
      if (blob.size <= LIMITE_FINAL) return blob;
    }
    throw new Error("Não foi possível reduzir a foto. Escolha outra imagem.");
  } finally {
    image.removeAttribute("src");
  }
}
