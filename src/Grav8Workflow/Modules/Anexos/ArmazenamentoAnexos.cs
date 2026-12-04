using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.RegularExpressions;

namespace Grav8Workflow.Modules.Anexos;

public sealed record ArquivoPreparado(string Chave, string Nome, string Mime, TipoAnexo Tipo,
    long Original, long Armazenado, CompressaoAnexo Compressao, string Sha256);

public sealed class ArmazenamentoAnexos
{
    private readonly string root;
    private readonly ILogger<ArmazenamentoAnexos> logger;
    private readonly SemaphoreSlim slots = new(2);

    public ArmazenamentoAnexos(IConfiguration configuration, IWebHostEnvironment environment, ILogger<ArmazenamentoAnexos> logger)
    {
        this.logger = logger;
        root = Path.GetFullPath(configuration["Anexos:DiretorioPrivado"] ?? "private-storage/anexos", environment.ContentRootPath);
        var webroot = Path.GetFullPath(environment.WebRootPath ?? Path.Combine(environment.ContentRootPath, "wwwroot"));
        var relative = Path.GetRelativePath(webroot, root);
        if (relative == "." || (!relative.StartsWith(".." + Path.DirectorySeparatorChar) && relative != ".." && !Path.IsPathRooted(relative)))
            throw new InvalidOperationException("O armazenamento de anexos deve ficar fora de wwwroot.");
    }

    private string PathFor(string key)
    {
        if (!Regex.IsMatch(key, "^[a-f0-9]{32}\\.(bin|gz)$", RegexOptions.CultureInvariant))
            throw new InvalidDataException("Chave de armazenamento inválida.");
        return Path.Combine(root, key);
    }

    public async Task<ArquivoPreparado> Preparar(IFormFile file, CancellationToken token)
    {
        var name = Path.GetFileName(file.FileName.Replace('\\', '/'));
        if (string.IsNullOrWhiteSpace(name) || name.Length > 255 || name.Any(char.IsControl))
            throw new AnexoInvalidoException("Nome de arquivo inválido ou acima de 255 caracteres.");
        var format = FormatosAnexos.Formato(name);
        if (file.Length <= 0 || file.Length > format.Limite)
            throw new AnexoInvalidoException($"Arquivo vazio ou acima do limite de {format.Limite / 1024 / 1024} MB para este tipo.");
        await slots.WaitAsync(token);
        var id = Guid.NewGuid().ToString("N");
        var raw = Path.Combine(root, id + ".raw.tmp");
        var zipped = Path.Combine(root, id + ".gzip.tmp");
        try
        {
            Directory.CreateDirectory(root);
            long length = 0;
            using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
            await using (var input = file.OpenReadStream())
            await using (var output = new FileStream(raw, FileMode.CreateNew, FileAccess.Write, FileShare.None, 65536, FileOptions.Asynchronous))
            {
                var buffer = new byte[65536];
                int count;
                while ((count = await input.ReadAsync(buffer, token)) > 0)
                {
                    length += count;
                    if (length > format.Limite) throw new AnexoInvalidoException("Arquivo excede o tamanho permitido.");
                    hash.AppendData(buffer, 0, count);
                    await output.WriteAsync(buffer.AsMemory(0, count), token);
                }
            }
            if (length != file.Length) throw new AnexoInvalidoException("O arquivo recebido está incompleto.");
            await FormatosAnexos.Validar(raw, name, token);
            await using (var input = File.OpenRead(raw))
            await using (var output = new FileStream(zipped, FileMode.CreateNew, FileAccess.Write, FileShare.None, 65536, FileOptions.Asynchronous))
            await using (var gzip = new GZipStream(output, CompressionLevel.SmallestSize))
                await input.CopyToAsync(gzip, token);
            var compressed = new FileInfo(zipped).Length;
            var useGzip = compressed < length;
            var key = id + (useGzip ? ".gz" : ".bin");
            File.Move(useGzip ? zipped : raw, PathFor(key));
            return new(key, name, format.Mime, format.Tipo, length, useGzip ? compressed : length,
                useGzip ? CompressaoAnexo.Gzip : CompressaoAnexo.Nenhuma, Convert.ToHexString(hash.GetHashAndReset()));
        }
        finally
        {
            DeleteTemporary(raw);
            DeleteTemporary(zipped);
            slots.Release();
        }
    }

    public void Excluir(string key) => DeleteTemporary(PathFor(key));

    private void DeleteTemporary(string path)
    {
        try { File.Delete(path); }
        catch (IOException) { logger.LogWarning("Arquivo residual de anexo será removido pela limpeza posterior."); }
        catch (UnauthorizedAccessException) { logger.LogWarning("Sem permissão para remover arquivo residual de anexo."); }
    }

    public Task<Stream> Abrir(AnexoChamado anexo, CancellationToken token) => Abrir(anexo.ChaveArmazenamento, anexo.Compressao, anexo.TamanhoOriginalBytes, token);

    public async Task<Stream> Abrir(string chave, CompressaoAnexo compressao, long? tamanhoOriginal, CancellationToken token)
    {
        var source = new FileStream(PathFor(chave), FileMode.Open, FileAccess.Read, FileShare.Read, 65536, FileOptions.Asynchronous);
        if (compressao == CompressaoAnexo.Nenhuma) return source;
        FileStream? output = null;
        try
        {
            output = new FileStream(Path.Combine(root, Guid.NewGuid().ToString("N") + ".download.tmp"), FileMode.CreateNew,
                FileAccess.ReadWrite, FileShare.None, 65536, FileOptions.Asynchronous | FileOptions.DeleteOnClose);
            await using (source)
            await using (var gzip = new GZipStream(source, CompressionMode.Decompress))
            {
                var buffer = new byte[65536];
                long length = 0;
                int count;
                while ((count = await gzip.ReadAsync(buffer, token)) > 0)
                {
                    length += count;
                    if (length > (tamanhoOriginal ?? 50L * 1024 * 1024))
                        throw new InvalidDataException("Anexo excedeu seu tamanho original.");
                    await output.WriteAsync(buffer.AsMemory(0, count), token);
                }
                if (tamanhoOriginal is { } expected && length != expected)
                    throw new InvalidDataException("Anexo incompleto.");
            }
            output.Position = 0;
            return output; // Stream com seek: permite Range/avanço nos vídeos sem usar toda a RAM.
        }
        catch { if (output != null) await output.DisposeAsync(); else await source.DisposeAsync(); throw; }
    }

    public IEnumerable<FileInfo> ResiduaisAntigos() => Directory.Exists(root)
        ? new DirectoryInfo(root).EnumerateFiles().Where(file => file.LastWriteTimeUtc < DateTime.UtcNow.AddDays(-1) &&
            Regex.IsMatch(file.Name, "^[a-f0-9]{32}\\.(bin|gz|raw\\.tmp|gzip\\.tmp|download\\.tmp)$"))
        : [];

    public void RemoverResidual(FileInfo file) => DeleteTemporary(file.FullName);
}
