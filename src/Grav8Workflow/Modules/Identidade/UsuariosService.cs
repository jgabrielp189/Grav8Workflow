using System.Net.Mail;
using System.Text.RegularExpressions;
using Grav8Workflow.Infrastructure.Persistence;
using Grav8Workflow.Modules.AreasDeTrabalho;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Grav8Workflow.Modules.Identidade;

public sealed class IdentidadeException(string message, int status = 400) : Exception(message)
{
    public int Status { get; } = status;
}

public sealed record DadosUsuario(string Nome, string Login, string? Email, string? Senha, bool Ativo, bool Administrador, string? Versao = null, string? SenhaAtual = null);

public sealed class UsuariosService(WorkflowDbContext db, UserManager<Usuario> users, SessoesService sessions)
{
    public static Task SerializarAdministracao(WorkflowDbContext db, CancellationToken token) => db.Database.ExecuteSqlRawAsync(
        "DECLARE @r int; EXEC @r = sys.sp_getapplock @Resource=N'Grav8Workflow.UsuariosAdmin', @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=5000; IF @r < 0 THROW 51000, 'Administracao ocupada.', 1;", token);

    private async Task VerificarAdmin(Guid actor, CancellationToken token)
    {
        if (!await db.Usuarios.AnyAsync(u => u.Id == actor && u.Ativo && db.UserRoles.Any(ur => ur.UserId == u.Id &&
            db.Roles.Any(r => r.Id == ur.RoleId && r.NormalizedName == "ADMINISTRADOR")), token))
            throw new IdentidadeException("Acesso exclusivo de administradores.", 403);
    }

    public async Task<object> Dto(Usuario user) => new
    {
        FotoVersao = await db.FotosUsuarios.Where(f => f.UsuarioId == user.Id).Select(f => (Guid?)f.Versao).SingleOrDefaultAsync(),
        user.Id,
        user.Nome,
        Login = user.UserName,
        user.Email,
        EmailVerificado = user.EmailConfirmed,
        user.Ativo,
        Administrador = await users.IsInRoleAsync(user, Perfis.Administrador),
        Versao = Convert.ToBase64String(user.Versao),
        user.CriadoEm,
        BloqueadoAte = user.LockoutEnd
    };

    private static string? Email(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
    private static void Validar(DadosUsuario input, bool criando)
    {
        if (string.IsNullOrWhiteSpace(input.Nome) || input.Nome.Trim().Length > 150)
            throw new IdentidadeException("Informe nome de até 150 caracteres.");
        if (input.Login == null || !Regex.IsMatch(input.Login.Trim(), "^[A-Za-z0-9._-]{3,64}$"))
            throw new IdentidadeException("Login deve ter de 3 a 64 letras, números, pontos, hífens ou sublinhados.");
        var email = Email(input.Email);
        if (email != null && (email.Length > 254 || !MailAddress.TryCreate(email, out var address) || address.Address != email))
            throw new IdentidadeException("Informe um e-mail válido ou deixe o campo vazio.");
        if ((criando && string.IsNullOrEmpty(input.Senha)) || input.Senha?.Length > 256 || input.SenhaAtual?.Length > 256)
            throw new IdentidadeException("Informe uma senha inicial de 8 a 256 caracteres, com minúsculas e números.");
    }

    public static void Conferir(IdentityResult result)
    {
        if (result.Succeeded) return;
        if (result.Errors.Any(e => e.Code.Contains("Duplicate"))) throw new IdentidadeException("Login ou e-mail já utilizado.", 409);
        if (result.Errors.Any(e => e.Code.Contains("Concurrency"))) throw new IdentidadeException("O usuário foi alterado. Atualize a lista antes de salvar novamente.", 409);
        throw new IdentidadeException("Não foi possível salvar. Confira login e senha: no mínimo 8 caracteres, com letras minúsculas e números.");
    }

    private async Task VerificarEmailUnico(string? email, Guid? except, CancellationToken token)
    {
        if (email != null && await db.Usuarios.AnyAsync(u => u.Id != except && u.NormalizedEmail == users.NormalizeEmail(email), token))
            throw new IdentidadeException("E-mail já utilizado.", 409);
    }

    public async Task<Usuario> CriarCore(DadosUsuario input, CancellationToken token)
    {
        Validar(input, true);
        var email = Email(input.Email);
        await VerificarEmailUnico(email, null, token);
        var user = new Usuario
        {
            Nome = input.Nome.Trim(),
            UserName = input.Login.Trim(),
            Email = email,
            Ativo = input.Ativo,
            LockoutEnabled = true
        };
        Conferir(await users.CreateAsync(user, input.Senha!));
        Conferir(await users.AddToRoleAsync(user, input.Administrador ? Perfis.Administrador : Perfis.Usuario));
        await CadastroAreaGeral.AdicionarUsuario(db, user.Id, token);
        return user;
    }

    public async Task<Usuario> Criar(DadosUsuario input, Guid actor, CancellationToken token)
    {
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, token);
        await SerializarAdministracao(db, token);
        await VerificarAdmin(actor, token);
        var user = await CriarCore(input, token);
        await tx.CommitAsync(token);
        return user;
    }

    public async Task<Usuario> Editar(Guid id, DadosUsuario input, Guid actor, CancellationToken token, bool proprio = false)
    {
        Validar(input, false);
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, token);
        await SerializarAdministracao(db, token);
        if (!proprio) await VerificarAdmin(actor, token);
        else if (id != actor) throw new IdentidadeException("Acesso negado.", 403);
        var user = await users.FindByIdAsync(id.ToString()) ?? throw new IdentidadeException("Usuário não encontrado.", 404);
        if (proprio)
        {
            var admin = await users.IsInRoleAsync(user, Perfis.Administrador);
            input = input with { Ativo = user.Ativo, Administrador = admin };
            if ((user.UserName != input.Login.Trim() || !string.Equals(user.Email, Email(input.Email), StringComparison.OrdinalIgnoreCase) || !string.IsNullOrEmpty(input.Senha)) &&
                (string.IsNullOrEmpty(input.SenhaAtual) || !await users.CheckPasswordAsync(user, input.SenhaAtual)))
                throw new IdentidadeException("Confirme sua senha atual para alterar login, e-mail ou senha.");
        }
        byte[] version;
        try { version = Convert.FromBase64String(input.Versao ?? ""); }
        catch (FormatException) { throw new IdentidadeException("Versão do usuário inválida.", 409); }
        if (!version.SequenceEqual(user.Versao)) throw new IdentidadeException("O usuário foi alterado. Atualize a lista.", 409);
        var wasAdmin = await users.IsInRoleAsync(user, Perfis.Administrador);
        if (wasAdmin && user.Ativo && (!input.Ativo || !input.Administrador))
        {
            var activeAdmins = await db.Usuarios.CountAsync(u => u.Ativo && db.UserRoles.Any(ur => ur.UserId == u.Id &&
                db.Roles.Any(r => r.Id == ur.RoleId && r.NormalizedName == "ADMINISTRADOR")), token);
            if (activeAdmins <= 1) throw new IdentidadeException("O último administrador ativo não pode ser inativado ou perder a permissão administrativa.", 409);
        }
        var email = Email(input.Email);
        await VerificarEmailUnico(email, id, token);
        var emailChanged = !string.Equals(user.Email, email, StringComparison.OrdinalIgnoreCase);
        var revoke = user.Ativo != input.Ativo || wasAdmin != input.Administrador || user.UserName != input.Login.Trim() || emailChanged || !string.IsNullOrEmpty(input.Senha);
        user.Nome = input.Nome.Trim(); user.UserName = input.Login.Trim(); user.Email = email; user.Ativo = input.Ativo;
        if (emailChanged) user.EmailConfirmed = false;
        Conferir(await users.UpdateAsync(user));
        if (!string.IsNullOrEmpty(input.Senha))
            Conferir(await users.ResetPasswordAsync(user, await users.GeneratePasswordResetTokenAsync(user), input.Senha));
        if (wasAdmin != input.Administrador)
        {
            var oldRoles = await users.GetRolesAsync(user);
            Conferir(await users.RemoveFromRolesAsync(user, oldRoles));
            Conferir(await users.AddToRoleAsync(user, input.Administrador ? Perfis.Administrador : Perfis.Usuario));
        }
        if (revoke)
        {
            Conferir(await users.UpdateSecurityStampAsync(user));
            await sessions.RevogarTodas(id, token);
            await db.DesafiosEmail.Where(d => d.UsuarioId == id && d.UsadoEm == null)
                .ExecuteUpdateAsync(u => u.SetProperty(d => d.UsadoEm, DateTimeOffset.UtcNow), token);
        }
        await tx.CommitAsync(token);
        return user;
    }
}
