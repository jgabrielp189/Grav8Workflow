using System.Security.Claims;
using Grav8Workflow.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Grav8Workflow.Modules.Identidade;

public sealed class SessoesService(WorkflowDbContext db, SignInManager<Usuario> signIn)
{
    public async Task Iniciar(Usuario user, HttpContext context)
    {
        await RevogarAtual(context);
        var now = DateTimeOffset.UtcNow;
        var session = new SessaoUsuario { UsuarioId = user.Id, CriadaEm = now, ExpiraEm = now.AddHours(8) };
        db.SessoesUsuarios.Add(session);
        await db.SaveChangesAsync(context.RequestAborted);
        await signIn.SignInWithClaimsAsync(user, false, [new Claim("sessao", session.Id.ToString())]);
    }

    public Task RevogarAtual(HttpContext context)
    {
        if (!Guid.TryParse(context.User.FindFirstValue("sessao"), out var id)) return Task.CompletedTask;
        return db.SessoesUsuarios.Where(s => s.Id == id).ExecuteUpdateAsync(updates => updates.SetProperty(s => s.RevogadaEm, DateTimeOffset.UtcNow), context.RequestAborted);
    }

    public Task RevogarTodas(Guid userId, CancellationToken token) => db.SessoesUsuarios.Where(s => s.UsuarioId == userId && s.RevogadaEm == null)
        .ExecuteUpdateAsync(updates => updates.SetProperty(s => s.RevogadaEm, DateTimeOffset.UtcNow), token);
}
