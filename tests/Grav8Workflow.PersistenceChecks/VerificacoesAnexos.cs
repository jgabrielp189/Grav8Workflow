using System.Text;
using Grav8Workflow.Modules.Anexos;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Logging.Abstractions;

internal static class VerificacoesAnexos
{
    public static async Task Executar()
    {
        var root = Path.Combine(Path.GetTempPath(), "Grav8Workflow-Anexos-" + Guid.NewGuid().ToString("N"));
        var environment = new AmbienteTeste { ContentRootPath = root, WebRootPath = Path.Combine(root, "wwwroot") };
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        { ["Anexos:DiretorioPrivado"] = Path.Combine(root, "privado") }).Build();
        var storage = new ArmazenamentoAnexos(configuration, environment, NullLogger<ArmazenamentoAnexos>.Instance);
        try
        {
            var original = Encoding.UTF8.GetBytes(string.Concat(Enumerable.Repeat("Dados do chamado.\n", 10000)));
            var prepared = await storage.Preparar(Arquivo(original, "../relatorio.txt"), CancellationToken.None);
            try
            {
                Assert(prepared.Compressao == CompressaoAnexo.Gzip && prepared.Armazenado < prepared.Original, "Compressão sem perda reduz texto");
                Assert(prepared.Nome == "relatorio.txt" && !prepared.Chave.Contains('/'), "Nome original não controla caminho privado");
                var anexo = new AnexoChamado
                {
                    NomeOriginal = prepared.Nome,
                    ContentType = prepared.Mime,
                    ChaveArmazenamento = prepared.Chave,
                    Compressao = prepared.Compressao,
                    TamanhoBytes = prepared.Armazenado,
                    TamanhoOriginalBytes = prepared.Original
                };
                await using var stream = await storage.Abrir(anexo, CancellationToken.None);
                using var output = new MemoryStream();
                await stream.CopyToAsync(output);
                Assert(stream.CanSeek && output.ToArray().SequenceEqual(original), "Download restaura bytes e permite Range");
            }
            finally { storage.Excluir(prepared.Chave); }

            var png = Convert.FromBase64String("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jU1sAAAAASUVORK5CYII=");
            prepared = await storage.Preparar(Arquivo(png, "foto.png"), CancellationToken.None);
            try { Assert(prepared.Armazenado <= png.Length, "Compressão nunca aumenta o espaço armazenado"); }
            finally { storage.Excluir(prepared.Chave); }

            await Rejeitar(() => storage.Preparar(Arquivo(original, "foto.jpg"), CancellationToken.None), "Conteúdo disfarçado rejeitado");
            await Rejeitar(() => storage.Preparar(Arquivo([], "vazio.txt"), CancellationToken.None), "Arquivo vazio rejeitado");
            await Rejeitar(() => storage.Preparar(Arquivo(original, "programa.exe"), CancellationToken.None), "Extensão executável rejeitada");
            var oversized = new FormFile(new MemoryStream([1]), 0, 10 * 1024 * 1024 + 1, "arquivo", "foto.png");
            await Rejeitar(() => storage.Preparar(oversized, CancellationToken.None), "Tamanho excessivo rejeitado antes da leitura");
            Assert(!Directory.EnumerateFiles(Path.Combine(root, "privado")).Any(), "Falhas e downloads não deixam temporários");
            var publicConfig = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
            { ["Anexos:DiretorioPrivado"] = Path.Combine(environment.WebRootPath, "anexos") }).Build();
            try
            {
                _ = new ArmazenamentoAnexos(publicConfig, environment, NullLogger<ArmazenamentoAnexos>.Instance);
                throw new Exception("Armazenamento público foi aceito.");
            }
            catch (InvalidOperationException) { Console.WriteLine("OK: armazenamento dentro de wwwroot rejeitado"); }
        }
        finally
        {
            // Apenas diretórios exclusivos do teste e já vazios, sem exclusão recursiva.
            if (Directory.Exists(Path.Combine(root, "privado"))) Directory.Delete(Path.Combine(root, "privado"));
            if (Directory.Exists(root)) Directory.Delete(root);
        }
    }

    private static FormFile Arquivo(byte[] bytes, string name) => new(new MemoryStream(bytes), 0, bytes.Length, "arquivo", name);
    private static async Task Rejeitar(Func<Task<ArquivoPreparado>> operation, string label)
    {
        try { await operation(); throw new Exception("Arquivo inválido aceito."); }
        catch (AnexoInvalidoException) { Console.WriteLine($"OK: {label}"); }
    }
    private static void Assert(bool success, string label)
    {
        if (!success) throw new Exception(label);
        Console.WriteLine($"OK: {label}");
    }

    private sealed class AmbienteTeste : IWebHostEnvironment
    {
        public string ApplicationName { get; set; } = "Grav8Workflow.PersistenceChecks";
        public string EnvironmentName { get; set; } = "Development";
        public string ContentRootPath { get; set; } = "";
        public string WebRootPath { get; set; } = "";
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
        public IFileProvider WebRootFileProvider { get; set; } = new NullFileProvider();
    }
}
