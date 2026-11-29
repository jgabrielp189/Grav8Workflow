using Grav8Workflow.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Grav8Workflow.Modules.Identidade;

// Retém somente o necessário para validar sessões e códigos recentes.
public sealed class LimpezaIdentidade(IServiceScopeFactory scopes, ILogger<LimpezaIdentidade> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromHours(1));
        try
        {
            while (await timer.WaitForNextTickAsync(stoppingToken))
            {
                try
                {
                    using var scope = scopes.CreateScope();
                    var db = scope.ServiceProvider.GetRequiredService<WorkflowDbContext>();
                    var cutoff = DateTimeOffset.UtcNow.AddDays(-1);
                    await db.SessoesUsuarios.Where(s => s.ExpiraEm < cutoff).ExecuteDeleteAsync(stoppingToken);
                    await db.DesafiosEmail.Where(d => d.ExpiraEm < cutoff).ExecuteDeleteAsync(stoppingToken);
                }
                catch (Exception) when (stoppingToken.IsCancellationRequested) { break; }
                catch (Exception exception)
                {
                    logger.LogWarning("Limpeza de sessões e códigos adiada ({ExceptionType}).", exception.GetType().Name);
                }
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { }
    }
}
