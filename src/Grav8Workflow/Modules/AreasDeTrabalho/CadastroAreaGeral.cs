using Grav8Workflow.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Grav8Workflow.Modules.AreasDeTrabalho;

public static class CadastroAreaGeral
{
    public static readonly Guid Id = Guid.Parse("c4616a49-f18a-40b2-ac18-3f648ebd7283");
    public static async Task AdicionarUsuario(WorkflowDbContext db, Guid userId, CancellationToken token)
    {
        if (!await db.AreasTrabalho.AnyAsync(a => a.Id == Id, token)) db.AreasTrabalho.Add(new() { Id = Id, Nome = "Geral" });
        if (!await db.MembrosAreas.AnyAsync(m => m.AreaTrabalhoId == Id && m.UsuarioId == userId, token))
            db.MembrosAreas.Add(new() { AreaTrabalhoId = Id, UsuarioId = userId, PodeConsultarChamados = true, PodeCriarChamados = true });
        await db.SaveChangesAsync(token);
    }
}
