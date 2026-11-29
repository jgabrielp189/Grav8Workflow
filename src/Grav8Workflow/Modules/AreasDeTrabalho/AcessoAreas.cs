using Grav8Workflow.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Grav8Workflow.Modules.AreasDeTrabalho;

public sealed class AcessoAreas(WorkflowDbContext db)
{
    public IQueryable<AreaTrabalho> Consultaveis(Guid usuarioId) =>
        db.AreasTrabalho.Where(area => area.Ativa && db.Usuarios.Any(u => u.Id == usuarioId && u.Ativo) &&
            (db.MembrosAreas.Any(m => m.AreaTrabalhoId == area.Id && m.UsuarioId == usuarioId && m.PodeConsultarChamados) ||
             db.UserRoles.Any(ur => ur.UserId == usuarioId && db.Roles.Any(r => r.Id == ur.RoleId && r.NormalizedName == "ADMINISTRADOR"))));

    public IQueryable<AreaTrabalho> Criaveis(Guid usuarioId) =>
        Consultaveis(usuarioId).Where(area => db.MembrosAreas.Any(m =>
            m.AreaTrabalhoId == area.Id && m.UsuarioId == usuarioId && m.PodeCriarChamados) ||
            db.UserRoles.Any(ur => ur.UserId == usuarioId && db.Roles.Any(r => r.Id == ur.RoleId && r.NormalizedName == "ADMINISTRADOR")));

    public Task<bool> ResponsavelValido(Guid areaId, Guid usuarioId, CancellationToken token) =>
        db.MembrosAreas.AnyAsync(m => m.AreaTrabalhoId == areaId && m.UsuarioId == usuarioId &&
            m.PodeConsultarChamados && db.Usuarios.Any(u => u.Id == usuarioId && u.Ativo), token);
}
