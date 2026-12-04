using Grav8Workflow.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Grav8Workflow.Modules.Quadros;

public sealed class CapasCards(WorkflowDbContext db)
{
    public void EventoAnexo(Guid id, Guid usuario, string detalhes) => db.HistoricoCards.Add(new() { CardId = id, UsuarioId = usuario, Detalhes = detalhes });
    public async Task Remover(Guid anexo, CancellationToken token)
    {
        var ids = await db.Cards.Where(c => c.CapaAnexoId == anexo).Select(c => c.QuadroId).Distinct().OrderBy(id => id).ToListAsync(token);
        foreach (var id in ids)
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"DECLARE @r int; EXEC @r=sys.sp_getapplock @Resource={"Grav8Workflow.Quadro." + id}, @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=5000; IF @r<0 THROW 51000,'Quadro ocupado.',1;", token);
            await db.Cards.Where(c => c.QuadroId == id && c.CapaAnexoId == anexo).ExecuteUpdateAsync(u => u.SetProperty(c => c.CapaAnexoId, (Guid?)null), token);
            await db.Quadros.Where(q => q.Id == id).ExecuteUpdateAsync(u => u.SetProperty(q => q.AtualizadoEm, DateTimeOffset.UtcNow), token);
        }
    }
}
