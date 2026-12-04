using System.Security.Claims;
using Grav8Workflow.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using OpenIddict.Abstractions;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace Grav8Workflow.Modules.Identidade.Codex;

public sealed class VinculosCodexService(WorkflowDbContext db, OpcoesCodex config, IOpenIddictAuthorizationManager autorizacoes,
    IOpenIddictTokenManager tokens, UserManager<Usuario> users, SignInManager<Usuario> signIn)
{
    public static Task Bloquear(WorkflowDbContext db, Guid id, CancellationToken token) => db.Database.ExecuteSqlInterpolatedAsync(
        $"DECLARE @r int; EXEC @r=sys.sp_getapplock @Resource={"Grav8Workflow.Codex." + id}, @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=5000; IF @r<0 THROW 51000,'Conexao ocupada.',1;", token);

    public async Task<bool> Valido(ClaimsPrincipal principal, CancellationToken token)
    {
        if (!config.Habilitado || !principal.HasScope(OpcoesCodex.Escopo) ||
            !Guid.TryParse(principal.GetClaim(Claims.Subject), out var id) || principal.GetAuthorizationId() is not { } auth) return false;
        var limite = DateTimeOffset.UtcNow.AddDays(-7);
        return await db.Set<VinculoCodex>().AnyAsync(v => v.UsuarioId == id && v.Habilitado && v.AutorizacaoId == auth && v.AutorizadoEm > limite &&
            db.Usuarios.Any(u => u.Id == id && u.Ativo && u.SecurityStamp == v.SecurityStamp && (u.LockoutEnd == null || u.LockoutEnd <= DateTimeOffset.UtcNow)), token);
    }

    public async Task ConferirGestao(Guid alvo, Guid ator, CancellationToken token)
    {
        if (!await db.Usuarios.AnyAsync(u => u.Id == alvo, token) || !await db.Usuarios.AnyAsync(u => u.Id == ator && u.Ativo &&
            (alvo == ator || db.UserRoles.Any(ur => ur.UserId == ator && db.Roles.Any(r => r.Id == ur.RoleId && r.NormalizedName == "ADMINISTRADOR"))), token))
            throw new IdentidadeException("Usuário não encontrado ou sem acesso.", 404);
    }

    public async Task<object> Estado(Guid alvo, Guid ator, CancellationToken token)
    {
        await ConferirGestao(alvo, ator, token);
        var v = await db.Set<VinculoCodex>().AsNoTracking().SingleOrDefaultAsync(v => v.UsuarioId == alvo, token);
        var user = await db.Usuarios.AsNoTracking().SingleAsync(u => u.Id == alvo, token);
        var valido = v?.Habilitado == true && user.Ativo && v.SecurityStamp == user.SecurityStamp && (user.LockoutEnd == null || user.LockoutEnd <= DateTimeOffset.UtcNow);
        var conectado = false;
        if (valido && v?.AutorizadoEm > DateTimeOffset.UtcNow.AddDays(-7) && v?.AutorizacaoId is { } id && await autorizacoes.FindByIdAsync(id, token) is { } auth)
        {
            if (await autorizacoes.HasStatusAsync(auth, Statuses.Valid, token))
                await foreach (var credencial in tokens.FindByAuthorizationIdAsync(id, token))
                    if (await tokens.HasStatusAsync(credencial, Statuses.Valid, token) &&
                        (await tokens.HasTypeAsync(credencial, TokenTypeIdentifiers.AccessToken, token) || await tokens.HasTypeAsync(credencial, TokenTypeIdentifiers.RefreshToken, token)) &&
                        await tokens.GetExpirationDateAsync(credencial, token) > DateTimeOffset.UtcNow)
                    { conectado = true; break; }
        }
        return new { Disponivel = config.Habilitado, Proprio = alvo == ator,
            Status = !config.Habilitado ? "indisponivel" : !valido ? "desconectado" : conectado ? "conectado" : "aguardando",
            Versao = v?.Versao, v?.AutorizadoEm, v?.UltimoUsoEm,
            Endereco = config.Habilitado ? new Uri(new Uri(config.Emissor), "/mcp").AbsoluteUri : null,
            ClientId = OpcoesCodex.ClientId, PodeRevogar = v?.Habilitado == true };
    }

    public async Task<Usuario> ConfirmarSenha(Guid id, string? senha, CancellationToken token)
    {
        var user = await users.FindByIdAsync(id.ToString());
        if (user?.Ativo != true || string.IsNullOrEmpty(senha) || senha.Length > 256 ||
            !(await signIn.CheckPasswordSignInAsync(user, senha, lockoutOnFailure: true)).Succeeded)
            throw new IdentidadeException("Senha inválida ou acesso temporariamente indisponível.", 400);
        return user;
    }

    public async Task Alterar(Guid alvo, Guid ator, Guid? versao, bool habilitar, string? senha, CancellationToken token)
    {
        await ConferirGestao(alvo, ator, token);
        if (habilitar && (alvo != ator || !config.Habilitado)) throw new IdentidadeException("Somente o próprio usuário pode habilitar uma integração disponível.", 403);
        var user = habilitar ? await ConfirmarSenha(alvo, senha, token) : null;
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, token);
        await Bloquear(db, alvo, token);
        await ConferirGestao(alvo, ator, token);
        var v = await db.Set<VinculoCodex>().SingleOrDefaultAsync(v => v.UsuarioId == alvo, token);
        if (v?.Versao != versao) throw new IdentidadeException("A conexão foi alterada. Atualize os dados.", 409);
        if (v?.AutorizacaoId is { } authId && await autorizacoes.FindByIdAsync(authId, token) is { } auth)
            await autorizacoes.TryRevokeAsync(auth, token);
        if (v == null) { v = new() { UsuarioId = alvo }; db.Add(v); }
        v.Habilitado = habilitar; v.SecurityStamp = user?.SecurityStamp; v.AutorizacaoId = null; v.AutorizadoEm = null; v.Versao = Guid.NewGuid();
        db.Add(new EventoCodex { UsuarioId = alvo, AtorId = ator, Acao = habilitar ? "Vínculo habilitado" : "Vínculo revogado" });
        await db.SaveChangesAsync(token); await tx.CommitAsync(token);
    }
}
