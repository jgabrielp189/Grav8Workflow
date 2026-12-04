using Grav8Workflow.Modules.AreasDeTrabalho;
using Grav8Workflow.Modules.Chamados;
using Grav8Workflow.Modules.Identidade;
using Grav8Workflow.Modules.Anexos;
using Microsoft.EntityFrameworkCore;

namespace Grav8Workflow.Modules.Quadros;

public sealed class Quadro
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid AreaTrabalhoId { get; set; }
    public required string Nome { get; set; }
    public string Descricao { get; set; } = "";
    public DateTimeOffset AtualizadoEm { get; set; } = DateTimeOffset.UtcNow;
    public byte[] Versao { get; set; } = [];
}
public sealed class ListaQuadro
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid QuadroId { get; set; }
    public required string Nome { get; set; }
    public string? Icone { get; set; }
    public int Posicao { get; set; }
    public bool Arquivada { get; set; }
}
public sealed class Card
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid QuadroId { get; set; }
    public Guid ListaId { get; set; }
    public Guid? ChamadoId { get; set; }
    // Nulos quando o chamado é a fonte desses dados.
    public string? Titulo { get; set; }
    public string? DescricaoHtml { get; set; }
    public int Posicao { get; set; }
    public bool Arquivado { get; set; }
    public DateOnly? Inicio { get; set; }
    public DateOnly? Prazo { get; set; }
    public bool MetaConcluida { get; set; }
    public Guid? CapaAnexoId { get; set; }
    public DateTimeOffset CriadoEm { get; set; } = DateTimeOffset.UtcNow;
    public byte[] Versao { get; set; } = [];
}
public sealed class ResponsavelCard { public Guid CardId { get; set; } public Guid UsuarioId { get; set; } }
public sealed class ChecklistCard
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid CardId { get; set; }
    public required string Titulo { get; set; }
    public int Posicao { get; set; }
}
public sealed class ItemChecklist
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ChecklistId { get; set; }
    public required string Texto { get; set; }
    public bool Concluido { get; set; }
    public int Posicao { get; set; }
}
public sealed class ComentarioCard
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid CardId { get; set; }
    public Guid AutorId { get; set; }
    public required string Texto { get; set; }
    public DateTimeOffset CriadoEm { get; set; } = DateTimeOffset.UtcNow;
}
public sealed class HistoricoCard
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid CardId { get; set; }
    public Guid UsuarioId { get; set; }
    public required string Detalhes { get; set; }
    public DateTimeOffset CriadoEm { get; set; } = DateTimeOffset.UtcNow;
}

public static class ModeloQuadros
{
    public static void Configurar(ModelBuilder m)
    {
        var q = m.Entity<Quadro>(); q.ToTable("Quadros"); q.HasKey(x => x.Id);
        q.Property(x => x.Nome).HasMaxLength(150); q.Property(x => x.Descricao).HasMaxLength(2000);
        q.Property(x => x.Versao).IsRowVersion();
        q.HasOne<AreaTrabalho>().WithMany().HasForeignKey(x => x.AreaTrabalhoId).OnDelete(DeleteBehavior.NoAction);
        q.HasIndex(x => x.AreaTrabalhoId);
        var l = m.Entity<ListaQuadro>(); l.ToTable("ListasQuadros", t => t.HasCheckConstraint("CK_Listas_Posicao", "Posicao >= 0")); l.HasKey(x => x.Id);
        l.Property(x => x.Icone).HasMaxLength(24);
        l.Property(x => x.Nome).HasMaxLength(150); l.HasAlternateKey(x => new { x.Id, x.QuadroId });
        l.HasOne<Quadro>().WithMany().HasForeignKey(x => x.QuadroId).OnDelete(DeleteBehavior.NoAction);
        l.HasIndex(x => new { x.QuadroId, x.Arquivada, x.Posicao });
        var c = m.Entity<Card>(); c.ToTable("Cards", t => {
            t.HasCheckConstraint("CK_Cards_Posicao", "Posicao >= 0");
            t.HasCheckConstraint("CK_Cards_Fonte", "(ChamadoId IS NULL AND Titulo IS NOT NULL) OR (ChamadoId IS NOT NULL AND Titulo IS NULL AND DescricaoHtml IS NULL)");
            t.HasCheckConstraint("CK_Cards_Datas", "Inicio IS NULL OR Prazo IS NULL OR Inicio <= Prazo");
        }); c.HasKey(x => x.Id); c.Property(x => x.Versao).IsRowVersion(); c.Property(x => x.Titulo).HasMaxLength(200);
        c.Property(x => x.DescricaoHtml).HasMaxLength(50000);
        c.HasOne<Quadro>().WithMany().HasForeignKey(x => x.QuadroId).OnDelete(DeleteBehavior.NoAction);
        c.HasOne<ListaQuadro>().WithMany().HasForeignKey(x => new { x.ListaId, x.QuadroId }).HasPrincipalKey(x => new { x.Id, x.QuadroId }).OnDelete(DeleteBehavior.NoAction);
        c.HasOne<Chamado>().WithMany().HasForeignKey(x => x.ChamadoId).OnDelete(DeleteBehavior.NoAction);
        c.HasOne<AnexoChamado>().WithMany().HasForeignKey(x => x.CapaAnexoId).OnDelete(DeleteBehavior.NoAction);
        c.HasIndex(x => new { x.QuadroId, x.ChamadoId }).IsUnique().HasFilter("[ChamadoId] IS NOT NULL");
        c.HasIndex(x => new { x.ListaId, x.Arquivado, x.Posicao });
        var r = m.Entity<ResponsavelCard>(); r.ToTable("ResponsaveisCards"); r.HasKey(x => new { x.CardId, x.UsuarioId });
        r.HasOne<Card>().WithMany().HasForeignKey(x => x.CardId).OnDelete(DeleteBehavior.NoAction);
        r.HasOne<Usuario>().WithMany().HasForeignKey(x => x.UsuarioId).OnDelete(DeleteBehavior.NoAction);
        var ch = m.Entity<ChecklistCard>(); ch.ToTable("ChecklistsCards"); ch.HasKey(x => x.Id); ch.Property(x => x.Titulo).HasMaxLength(150);
        ch.HasOne<Card>().WithMany().HasForeignKey(x => x.CardId).OnDelete(DeleteBehavior.NoAction); ch.HasIndex(x => new { x.CardId, x.Posicao });
        var it = m.Entity<ItemChecklist>(); it.ToTable("ItensChecklist"); it.HasKey(x => x.Id); it.Property(x => x.Texto).HasMaxLength(1000);
        it.HasOne<ChecklistCard>().WithMany().HasForeignKey(x => x.ChecklistId).OnDelete(DeleteBehavior.NoAction); it.HasIndex(x => new { x.ChecklistId, x.Posicao });
        var co = m.Entity<ComentarioCard>(); co.ToTable("ComentariosCards"); co.HasKey(x => x.Id); co.Property(x => x.Texto).HasMaxLength(5000);
        co.HasOne<Card>().WithMany().HasForeignKey(x => x.CardId).OnDelete(DeleteBehavior.NoAction);
        co.HasOne<Usuario>().WithMany().HasForeignKey(x => x.AutorId).OnDelete(DeleteBehavior.NoAction); co.HasIndex(x => new { x.CardId, x.CriadoEm });
        var h = m.Entity<HistoricoCard>(); h.ToTable("HistoricoCards"); h.HasKey(x => x.Id); h.Property(x => x.Detalhes).HasMaxLength(2000);
        h.HasOne<Card>().WithMany().HasForeignKey(x => x.CardId).OnDelete(DeleteBehavior.NoAction);
        h.HasOne<Usuario>().WithMany().HasForeignKey(x => x.UsuarioId).OnDelete(DeleteBehavior.NoAction); h.HasIndex(x => new { x.CardId, x.CriadoEm });
    }
}
