using Grav8Workflow.Infrastructure.Persistence;
using Grav8Workflow.Modules.AreasDeTrabalho;
using Microsoft.EntityFrameworkCore;

namespace Grav8Workflow.Modules.Quadros;

public sealed class AcessoQuadros(WorkflowDbContext db, AcessoAreas areas)
{
    public IQueryable<Quadro> Consultaveis(Guid usuario) => db.Quadros.Where(q => areas.Consultaveis(usuario).Any(a => a.Id == q.AreaTrabalhoId));
    public IQueryable<Quadro> Editaveis(Guid usuario) => db.Quadros.Where(q => areas.Criaveis(usuario).Any(a => a.Id == q.AreaTrabalhoId));
    public Task<bool> CardConsultar(Guid id, Guid usuario, CancellationToken token) => db.Cards.AnyAsync(c => c.Id == id && Consultaveis(usuario).Any(q => q.Id == c.QuadroId), token);
    public Task<bool> CardEditar(Guid id, Guid usuario, CancellationToken token) => db.Cards.AnyAsync(c => c.Id == id && Editaveis(usuario).Any(q => q.Id == c.QuadroId), token);
    public IQueryable<Grav8Workflow.Modules.Identidade.Usuario> Participantes(Guid area) => db.Usuarios.Where(u => u.Ativo &&
        (db.MembrosAreas.Any(m => m.UsuarioId == u.Id && m.AreaTrabalhoId == area && m.PodeConsultarChamados) ||
        db.UserRoles.Any(ur => ur.UserId == u.Id && db.Roles.Any(r => r.Id == ur.RoleId && r.NormalizedName == "ADMINISTRADOR"))));
}
