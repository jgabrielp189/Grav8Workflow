using Grav8Workflow.Infrastructure.Persistence;
using Grav8Workflow.Modules.Chamados;
using Grav8Workflow.Modules.Quadros;
using Microsoft.EntityFrameworkCore;

namespace Grav8Workflow.Modules.Anexos;

public sealed record DestinoAnexo(Guid? ChamadoId, Guid? CardId, Guid? HelperId = null);
public sealed class AcessoAnexos(WorkflowDbContext db, AcessoChamados chamados, AcessoQuadros quadros, Grav8Workflow.Modules.Helpers.HelpersService helpers)
{
    public async Task<DestinoAnexo?> Obter(Guid id, bool card, Guid usuario, bool editar, CancellationToken token, bool helper = false)
    {
        if (helper) return await helpers.Acessiveis(usuario, editar).AnyAsync(h => h.Id == id, token) ? new(null, null, id) : null;
        if (!card) return await (editar ? chamados.PodeAnexar(id, usuario, token) : chamados.PodeConsultar(id, usuario, token)) ? new(id, null) : null;
        if (!await (editar ? quadros.CardEditar(id, usuario, token) : quadros.CardConsultar(id, usuario, token))) return null;
        var c = await db.Cards.AsNoTracking().SingleAsync(c => c.Id == id, token);
        if (editar && c.Arquivado) return null;
        if (c.ChamadoId != null && !await (editar ? chamados.PodeAnexar(c.ChamadoId.Value, usuario, token) : chamados.PodeConsultar(c.ChamadoId.Value, usuario, token))) return null;
        return c.ChamadoId != null ? new(c.ChamadoId, null) : new(null, c.Id);
    }
    public static IQueryable<AnexoChamado> Arquivos(WorkflowDbContext db, DestinoAnexo d) =>
        db.AnexosChamados.Where(a => d.HelperId != null ? a.HelperId == d.HelperId : d.ChamadoId != null ? a.ChamadoId == d.ChamadoId : a.CardId == d.CardId);
}
