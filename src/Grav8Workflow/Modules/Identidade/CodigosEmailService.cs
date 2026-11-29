using System.Security.Cryptography;
using System.Text;
using Grav8Workflow.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Grav8Workflow.Modules.Identidade;

public sealed class CodigosEmailService(WorkflowDbContext db, UserManager<Usuario> users,
    IPasswordHasher<DesafioEmail> hasher, EnvioEmail email, ILogger<CodigosEmailService> logger)
{
    public async Task<Guid> Solicitar(string address, FinalidadeCodigo finalidade, Guid? solicitante, CancellationToken token)
    {
        if (!email.Configurado) throw new IdentidadeException("Envio de e-mail não configurado. Use login e senha por enquanto.", 503);
        var normalized = users.NormalizeEmail(address.Trim());
        if (normalized.Length > 254) throw new IdentidadeException("E-mail inválido.");
        var key = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(normalized)));
        var now = DateTimeOffset.UtcNow;
        string? code = null;
        Usuario? user;
        DesafioEmail challenge;
        await using (var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, token))
        {
            var previous = await db.DesafiosEmail.FromSqlInterpolated($"SELECT * FROM dbo.DesafiosEmail WITH (UPDLOCK,HOLDLOCK) WHERE ChaveEmail={key} AND Finalidade={(int)finalidade}")
                .SingleOrDefaultAsync(token);
            if (previous != null && previous.CriadoEm > now.AddSeconds(-60)) return previous.Id;
            user = await db.Usuarios.SingleOrDefaultAsync(u => u.NormalizedEmail == normalized, token);
            var eligible = user?.Ativo == true && !await users.IsLockedOutAsync(user) &&
                (finalidade == FinalidadeCodigo.Login ? user.EmailConfirmed : user.Id == solicitante && !user.EmailConfirmed);
            challenge = new DesafioEmail { ChaveEmail = key, Finalidade = finalidade, CriadoEm = now, ExpiraEm = now.AddMinutes(5),
                UsuarioId = eligible ? user!.Id : null, SeloSeguranca = eligible ? user!.SecurityStamp : null };
            if (eligible)
            {
                do { code = RandomNumberGenerator.GetInt32(0, 1000000).ToString("D6"); }
                while (previous?.CodigoHash != null && hasher.VerifyHashedPassword(previous, previous.CodigoHash, code) != PasswordVerificationResult.Failed);
                challenge.CodigoHash = hasher.HashPassword(challenge, code);
                if (finalidade == FinalidadeCodigo.ConfirmacaoEmail) challenge.TokenIdentity = await users.GenerateEmailConfirmationTokenAsync(user!);
            }
            if (previous != null) { db.DesafiosEmail.Remove(previous); await db.SaveChangesAsync(token); }
            db.DesafiosEmail.Add(challenge);
            // Desafios fictícios têm mesmo formato/cooldown: a resposta não revela contas existentes.
            await db.SaveChangesAsync(token);
            await tx.CommitAsync(token);
        }
        if (code != null)
        {
            try { await email.Enviar(user!.Email!, code, finalidade, token); }
            catch (Exception) when (token.IsCancellationRequested) { throw; }
            catch (Exception exception)
            {
                logger.LogWarning("Falha no provedor de e-mail ({ExceptionType}). Nenhum código é registrado.", exception.GetType().Name);
                challenge.UsadoEm = DateTimeOffset.UtcNow;
                await db.SaveChangesAsync(token);
                // Mesmo retorno público para evitar revelar conta por falha de entrega.
            }
        }
        return challenge.Id;
    }

    public async Task<Usuario?> Consumir(Guid id, string code, FinalidadeCodigo finalidade, Guid? solicitante, CancellationToken token)
    {
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, token);
        var challenge = await db.DesafiosEmail.FromSqlInterpolated($"SELECT * FROM dbo.DesafiosEmail WITH (UPDLOCK,HOLDLOCK) WHERE Id={id}").SingleOrDefaultAsync(token);
        if (challenge == null || challenge.Finalidade != finalidade || challenge.UsadoEm != null || challenge.ExpiraEm <= DateTimeOffset.UtcNow || challenge.Tentativas >= 5) return null;
        challenge.Tentativas++;
        var user = challenge.UsuarioId == null ? null : await users.FindByIdAsync(challenge.UsuarioId.ToString()!);
        var valid = code.Length == 6 && code.All(char.IsAsciiDigit) && challenge.CodigoHash != null &&
            hasher.VerifyHashedPassword(challenge, challenge.CodigoHash, code) != PasswordVerificationResult.Failed &&
            user?.Ativo == true && user.SecurityStamp == challenge.SeloSeguranca && !await users.IsLockedOutAsync(user) &&
            (finalidade == FinalidadeCodigo.Login ? user.EmailConfirmed : user.Id == solicitante);
        if (valid && finalidade == FinalidadeCodigo.ConfirmacaoEmail)
            valid = challenge.TokenIdentity != null && (await users.ConfirmEmailAsync(user!, challenge.TokenIdentity)).Succeeded;
        if (valid) { challenge.UsadoEm = DateTimeOffset.UtcNow; await users.ResetAccessFailedCountAsync(user!); }
        else if (user != null && user.Ativo) await users.AccessFailedAsync(user);
        await db.SaveChangesAsync(token);
        await tx.CommitAsync(token);
        return valid ? user : null;
    }
}
