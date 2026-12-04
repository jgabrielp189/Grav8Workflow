using Grav8Workflow.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Grav8Workflow.Modules.Anexos;

// Recupera também arquivos deixados por encerramento abrupto entre escrita e commit.
public sealed class LimpezaAnexos(IServiceScopeFactory scopes, ArmazenamentoAnexos storage, ILogger<LimpezaAnexos> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromHours(1));
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                var files = storage.ResiduaisAntigos().ToList();
                if (files.Count > 0)
                {
                    using var scope = scopes.CreateScope();
                    var db = scope.ServiceProvider.GetRequiredService<WorkflowDbContext>();
                    // Se o banco estiver indisponível, nenhum arquivo é excluído.
                    var keys = files.Select(f => f.Name).ToList();
                    foreach (var batch in keys.Chunk(100))
                    {
                        var referenced = await db.AnexosChamados.Where(a => batch.Contains(a.ChaveArmazenamento))
                            .Select(a => a.ChaveArmazenamento).ToListAsync(stoppingToken);
                        referenced.AddRange(await db.FotosUsuarios.Where(f => batch.Contains(f.Chave)).Select(f => f.Chave).ToListAsync(stoppingToken));
                        foreach (var file in files.Where(f => batch.Contains(f.Name) && !referenced.Contains(f.Name)))
                            storage.RemoverResidual(file);
                    }
                }
            }
            catch (Exception) when (stoppingToken.IsCancellationRequested) { break; }
            catch (Exception exception) { logger.LogWarning("Limpeza de anexos adiada ({ExceptionType}).", exception.GetType().Name); }
            try { if (!await timer.WaitForNextTickAsync(stoppingToken)) break; }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
        }
    }
}
