using Grav8Workflow.Modules.AreasDeTrabalho;
using Grav8Workflow.Modules.Identidade;
using Microsoft.EntityFrameworkCore;

namespace Grav8Workflow.Modules.Helpers;

public sealed class Projeto
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid AreaTrabalhoId { get; set; }
    public string Nome { get; set; } = "";
}
public sealed class Helper
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ProjetoId { get; set; }
    public Guid AutorId { get; set; }
    public string Titulo { get; set; } = "";
    public string ConteudoHtml { get; set; } = "";
    public string ConteudoTexto { get; set; } = "";
    public DateTimeOffset CriadoEm { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset AlteradoEm { get; set; } = DateTimeOffset.UtcNow;
    public byte[] Versao { get; set; } = [];
}
public sealed class ComentarioHelper
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid HelperId { get; set; }
    public Guid AutorId { get; set; }
    public Guid EnvioId { get; set; }
    public string Texto { get; set; } = "";
    public DateTimeOffset CriadoEm { get; set; } = DateTimeOffset.UtcNow;
}
public sealed class HistoricoHelper
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid HelperId { get; set; }
    public Guid UsuarioId { get; set; }
    public string Detalhes { get; set; } = "";
    public DateTimeOffset CriadoEm { get; set; } = DateTimeOffset.UtcNow;
}
public static class ModeloHelpers
{
    public static void Configurar(ModelBuilder b)
    {
        b.Entity<Projeto>(e =>
        {
            e.ToTable("Projetos"); e.HasKey(x => x.Id); e.Property(x => x.Nome).HasMaxLength(150);
            e.HasIndex(x => new { x.AreaTrabalhoId, x.Nome }).IsUnique();
            e.HasOne<AreaTrabalho>().WithMany().HasForeignKey(x => x.AreaTrabalhoId).OnDelete(DeleteBehavior.NoAction);
        });
        b.Entity<Helper>(e =>
        {
            e.ToTable("Helpers"); e.HasKey(x => x.Id); e.Property(x => x.Titulo).HasMaxLength(200);
            e.Property(x => x.ConteudoHtml).HasMaxLength(50000); e.Property(x => x.ConteudoTexto).HasMaxLength(10000);
            e.Property(x => x.Versao).IsRowVersion(); e.HasIndex(x => new { x.ProjetoId, x.AlteradoEm });
            e.HasOne<Projeto>().WithMany().HasForeignKey(x => x.ProjetoId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<Usuario>().WithMany().HasForeignKey(x => x.AutorId).OnDelete(DeleteBehavior.NoAction);
        });
        b.Entity<ComentarioHelper>(e =>
        {
            e.ToTable("ComentariosHelpers"); e.HasKey(x => x.Id); e.Property(x => x.Texto).HasMaxLength(5000);
            e.HasIndex(x => new { x.HelperId, x.AutorId, x.EnvioId }).IsUnique();
            e.HasOne<Helper>().WithMany().HasForeignKey(x => x.HelperId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<Usuario>().WithMany().HasForeignKey(x => x.AutorId).OnDelete(DeleteBehavior.NoAction);
        });
        b.Entity<HistoricoHelper>(e =>
        {
            e.ToTable("HistoricoHelpers"); e.HasKey(x => x.Id); e.Property(x => x.Detalhes).HasMaxLength(1000);
            e.HasIndex(x => new { x.HelperId, x.CriadoEm });
            e.HasOne<Helper>().WithMany().HasForeignKey(x => x.HelperId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<Usuario>().WithMany().HasForeignKey(x => x.UsuarioId).OnDelete(DeleteBehavior.NoAction);
        });
    }
}
