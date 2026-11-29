using Grav8Workflow.Infrastructure.Persistence;
using Grav8Workflow.Modules.AreasDeTrabalho;
using Microsoft.EntityFrameworkCore;

namespace Grav8Workflow.Modules.Chamados;

public sealed class AcessoChamados(WorkflowDbContext db, AcessoAreas areas)
{
    public Task<bool> PodeConsultar(Guid chamadoId, Guid usuarioId, CancellationToken token) =>
        db.Chamados.AnyAsync(c => c.Id == chamadoId && areas.Consultaveis(usuarioId).Any(a => a.Id == c.AreaTrabalhoId), token);

    public Task<bool> PodeAnexar(Guid chamadoId, Guid usuarioId, CancellationToken token) =>
        db.Chamados.AnyAsync(c => c.Id == chamadoId && areas.Criaveis(usuarioId).Any(a => a.Id == c.AreaTrabalhoId), token);
}
