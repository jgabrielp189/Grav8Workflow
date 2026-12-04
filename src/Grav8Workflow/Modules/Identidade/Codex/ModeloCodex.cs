using Grav8Workflow.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Grav8Workflow.Modules.Identidade.Codex;

public sealed class VinculoCodex
{
    public Guid UsuarioId { get; set; }
    public bool Habilitado { get; set; }
    public Guid Versao { get; set; } = Guid.NewGuid();
    public string? AutorizacaoId { get; set; }
    public string? SecurityStamp { get; set; }
    public DateTimeOffset? AutorizadoEm { get; set; }
    public DateTimeOffset? UltimoUsoEm { get; set; }
}

public sealed class OperacaoCodex
{
    public Guid UsuarioId { get; set; }
    public Guid RequisicaoId { get; set; }
    public required string HashEntrada { get; set; }
    public Guid ChamadoId { get; set; }
    public Guid CardId { get; set; }
    public long Numero { get; set; }
    public DateTimeOffset CriadoEm { get; set; }
}

public sealed class EventoCodex
{
    public long Id { get; set; }
    public Guid UsuarioId { get; set; }
    public Guid AtorId { get; set; }
    public required string Acao { get; set; }
    public DateTimeOffset CriadoEm { get; set; } = DateTimeOffset.UtcNow;
}

public static class ModeloCodex
{
    public static void Configurar(ModelBuilder model)
    {
        var v = model.Entity<VinculoCodex>();
        v.ToTable("VinculosCodex").HasKey(x => x.UsuarioId);
        v.Property(x => x.Versao).IsConcurrencyToken();
        v.Property(x => x.AutorizacaoId).HasMaxLength(100);
        v.Property(x => x.SecurityStamp).HasMaxLength(256);
        v.HasOne<Usuario>().WithOne().HasForeignKey<VinculoCodex>(x => x.UsuarioId).OnDelete(DeleteBehavior.NoAction);
        var o = model.Entity<OperacaoCodex>();
        o.ToTable("OperacoesCodex").HasKey(x => new { x.UsuarioId, x.RequisicaoId });
        o.Property(x => x.HashEntrada).HasMaxLength(64).IsUnicode(false);
        o.HasIndex(x => new { x.UsuarioId, x.CriadoEm });
        o.HasOne<Usuario>().WithMany().HasForeignKey(x => x.UsuarioId).OnDelete(DeleteBehavior.NoAction);
        o.HasOne<Grav8Workflow.Modules.Chamados.Chamado>().WithMany().HasForeignKey(x => x.ChamadoId).OnDelete(DeleteBehavior.NoAction);
        o.HasOne<Grav8Workflow.Modules.Quadros.Card>().WithMany().HasForeignKey(x => x.CardId).OnDelete(DeleteBehavior.NoAction);
        var e = model.Entity<EventoCodex>();
        e.ToTable("EventosCodex").HasKey(x => x.Id);
        e.Property(x => x.Acao).HasMaxLength(80);
        e.HasIndex(x => new { x.UsuarioId, x.CriadoEm });
        e.HasOne<Usuario>().WithMany().HasForeignKey(x => x.UsuarioId).OnDelete(DeleteBehavior.NoAction);
        e.HasOne<Usuario>().WithMany().HasForeignKey(x => x.AtorId).OnDelete(DeleteBehavior.NoAction);
    }
}
