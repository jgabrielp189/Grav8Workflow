using Grav8Workflow.Modules.Identidade;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Grav8Workflow.Modules.Chamados;

public sealed class HistoricoChamadoConfiguration : IEntityTypeConfiguration<HistoricoChamado>
{
    public void Configure(EntityTypeBuilder<HistoricoChamado> entity)
    {
        entity.ToTable("HistoricoChamados", table =>
        {
            table.HasCheckConstraint("CK_HistoricoChamados_Tipo", "[Tipo] IN (1, 2, 3, 4)");
            table.HasCheckConstraint("CK_HistoricoChamados_Detalhes", "LEN(LTRIM(RTRIM([Detalhes]))) > 0 AND DATALENGTH([Detalhes]) <= 20000");
            table.HasCheckConstraint("CK_HistoricoChamados_StatusAnterior", "[StatusAnterior] IS NULL OR [StatusAnterior] IN (1, 2, 3, 4)");
            table.HasCheckConstraint("CK_HistoricoChamados_StatusNovo", "[StatusNovo] IS NULL OR [StatusNovo] IN (1, 2, 3, 4)");
            table.HasCheckConstraint("CK_HistoricoChamados_AlteracaoStatus", "[Tipo] <> 3 OR ([StatusAnterior] IS NOT NULL AND [StatusNovo] IS NOT NULL AND [StatusAnterior] <> [StatusNovo])");
        });
        entity.HasKey(x => x.Id);
        entity.Property(x => x.Id).HasDefaultValueSql("NEWSEQUENTIALID()");
        entity.Property(x => x.Detalhes).HasMaxLength(10000).IsRequired();
        entity.Property(x => x.CriadoEm).HasDefaultValueSql("SYSUTCDATETIME()");
        entity.HasOne<Chamado>().WithMany().HasForeignKey(x => x.ChamadoId).OnDelete(DeleteBehavior.NoAction);
        entity.HasOne<Usuario>().WithMany().HasForeignKey(x => x.UsuarioId).OnDelete(DeleteBehavior.NoAction);
        entity.HasIndex(x => new { x.ChamadoId, x.CriadoEm });
    }
}
