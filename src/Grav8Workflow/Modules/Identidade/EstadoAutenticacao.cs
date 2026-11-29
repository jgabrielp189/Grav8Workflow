using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Grav8Workflow.Modules.Identidade;

public static class Perfis
{
    public const string Administrador = "Administrador";
    public const string Usuario = "Usuario";
}

public sealed class SessaoUsuario
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UsuarioId { get; set; }
    public DateTimeOffset CriadaEm { get; set; }
    public DateTimeOffset ExpiraEm { get; set; }
    public DateTimeOffset? RevogadaEm { get; set; }
}

public enum FinalidadeCodigo { Login = 1, ConfirmacaoEmail = 2 }

public sealed class DesafioEmail
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid? UsuarioId { get; set; }
    public required string ChaveEmail { get; set; }
    public FinalidadeCodigo Finalidade { get; set; }
    public string? CodigoHash { get; set; }
    public string? SeloSeguranca { get; set; }
    public string? TokenIdentity { get; set; }
    public DateTimeOffset CriadoEm { get; set; }
    public DateTimeOffset ExpiraEm { get; set; }
    public DateTimeOffset? UsadoEm { get; set; }
    public int Tentativas { get; set; }
}

public sealed class SessaoUsuarioConfiguration : IEntityTypeConfiguration<SessaoUsuario>
{
    public void Configure(EntityTypeBuilder<SessaoUsuario> e)
    {
        e.ToTable("SessoesUsuarios"); e.HasKey(x => x.Id);
        e.HasOne<Usuario>().WithMany().HasForeignKey(x => x.UsuarioId).OnDelete(DeleteBehavior.NoAction);
        e.HasIndex(x => new { x.UsuarioId, x.ExpiraEm });
    }
}
public sealed class DesafioEmailConfiguration : IEntityTypeConfiguration<DesafioEmail>
{
    public void Configure(EntityTypeBuilder<DesafioEmail> e)
    {
        e.ToTable("DesafiosEmail"); e.HasKey(x => x.Id);
        e.Property(x => x.ChaveEmail).HasMaxLength(64).IsUnicode(false);
        e.Property(x => x.CodigoHash).HasMaxLength(1000);
        e.Property(x => x.SeloSeguranca).HasMaxLength(256);
        e.Property(x => x.TokenIdentity).HasMaxLength(4000);
        e.HasIndex(x => new { x.ChaveEmail, x.Finalidade }).IsUnique();
        e.HasIndex(x => x.ExpiraEm);
        e.HasOne<Usuario>().WithMany().HasForeignKey(x => x.UsuarioId).OnDelete(DeleteBehavior.NoAction);
    }
}
