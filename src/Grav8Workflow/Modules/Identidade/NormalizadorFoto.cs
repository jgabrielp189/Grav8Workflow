using SkiaSharp;
using Grav8Workflow.Modules.Anexos;

namespace Grav8Workflow.Modules.Identidade;

// Decodifica de verdade, aplica EXIF e grava somente pixels normalizados, sem metadados.
public sealed class NormalizadorFoto
{
    public const int Resolucao = 512;
    public const int PesoFinalMaximo = 200 * 1024;
    private readonly SemaphoreSlim slots = new(2);

    public async Task<byte[]> Normalizar(IFormFile arquivo, CancellationToken token)
    {
        await slots.WaitAsync(token);
        try
        {
            await using var entrada = arquivo.OpenReadStream();
            using var bytes = new MemoryStream();
            await entrada.CopyToAsync(bytes, token);
            using var data = SKData.CreateCopy(bytes.ToArray());
            using var codec = SKCodec.Create(data);
            if (codec == null) throw Invalida();
            var extensao = Path.GetExtension(arquivo.FileName).ToLowerInvariant();
            var formato = extensao switch { ".jpg" or ".jpeg" => SKEncodedImageFormat.Jpeg, ".png" => SKEncodedImageFormat.Png, ".webp" => SKEncodedImageFormat.Webp, _ => (SKEncodedImageFormat?)null };
            if (formato == null || codec.EncodedFormat != formato) throw Invalida();
            var info = codec.Info;
            if (info.Width < 1 || info.Height < 1 || info.Width > 8192 || info.Height > 8192 || (long)info.Width * info.Height > 16000000)
                throw new AnexoInvalidoException("Imagem acima do limite de dimensões. Ajuste a foto antes de enviar.");
            using var srgb = SKColorSpace.CreateSrgb();
            var pixelsInfo = new SKImageInfo(info.Width, info.Height, SKColorType.Rgba8888, SKAlphaType.Premul, srgb);
            using var bitmap = new SKBitmap(pixelsInfo);
            if (codec.GetPixels(pixelsInfo, bitmap.GetPixels()) != SKCodecResult.Success) throw Invalida();
            token.ThrowIfCancellationRequested();
            using var image = SKImage.FromBitmap(bitmap);
            using var surface = SKSurface.Create(new SKImageInfo(Resolucao, Resolucao, SKColorType.Rgba8888, SKAlphaType.Premul, srgb));
            var canvas = surface.Canvas;
            canvas.Clear(SKColors.White);
            var origin = (int)codec.EncodedOrigin;
            var transposta = origin is >= 5 and <= 8;
            var largura = transposta ? info.Height : info.Width;
            var altura = transposta ? info.Width : info.Height;
            var lado = Math.Min(largura, altura);
            canvas.Scale((float)Resolucao / lado);
            canvas.Translate(-(largura - lado) / 2f, -(altura - lado) / 2f);
            switch (origin)
            {
                case 2: canvas.Translate(info.Width, 0); canvas.Scale(-1, 1); break;
                case 3: canvas.Translate(info.Width, info.Height); canvas.RotateDegrees(180); break;
                case 4: canvas.Translate(0, info.Height); canvas.Scale(1, -1); break;
                case 5: canvas.RotateDegrees(90); canvas.Scale(1, -1); break;
                case 6: canvas.Translate(info.Height, 0); canvas.RotateDegrees(90); break;
                case 7: canvas.Translate(info.Height, info.Width); canvas.RotateDegrees(90); canvas.Scale(-1, 1); break;
                case 8: canvas.Translate(0, info.Width); canvas.RotateDegrees(-90); break;
            }
            canvas.DrawImage(image, 0, 0, new SKSamplingOptions(SKFilterMode.Linear, SKMipmapMode.Linear));
            using var final = surface.Snapshot();
            foreach (var qualidade in new[] { 90, 82, 74, 66, 58, 50 })
            {
                using var jpeg = final.Encode(SKEncodedImageFormat.Jpeg, qualidade);
                if (jpeg != null && jpeg.Size <= PesoFinalMaximo) return jpeg.ToArray();
            }
            throw new AnexoInvalidoException("Não foi possível reduzir a foto. Escolha outra imagem.");
        }
        finally { slots.Release(); }
    }
    private static AnexoInvalidoException Invalida() => new("Imagem inválida ou incompleta. Use JPG, PNG ou WebP.");
}
