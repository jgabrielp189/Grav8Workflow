using Grav8Workflow.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Grav8Workflow.Modules.Identidade;

public sealed class AdministradorInicial
{
    public string Login { get; set; } = "";
    public string? Nome { get; set; }
    public string? Email { get; set; }
    public string Senha { get; set; } = "";
}

public sealed class ProvisionamentoUsuarios(WorkflowDbContext db, RoleManager<IdentityRole<Guid>> roles,
    UserManager<Usuario> users, UsuariosService service, IConfiguration configuration)
{
    public async Task Executar(CancellationToken token)
    {
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, token);
        await UsuariosService.SerializarAdministracao(db, token);
        foreach (var name in new[] { Perfis.Administrador, Perfis.Usuario })
            if (!await roles.RoleExistsAsync(name)) UsuariosService.Conferir(await roles.CreateAsync(new IdentityRole<Guid>(name)));
        var initial = configuration.GetSection("Provisionamento:Administradores").Get<AdministradorInicial[]>() ?? [];
        foreach (var item in initial)
        {
            if (await users.FindByNameAsync(item.Login) != null) continue;
            await service.CriarCore(new(item.Nome ?? item.Login, item.Login, item.Email, item.Senha, true, true), token);
        }
        await tx.CommitAsync(token);
    }
}
