using Grav8Workflow.Modules.AreasDeTrabalho;
using Grav8Workflow.Modules.Identidade;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Grav8Workflow.Modules.Chamados;

public sealed class ChamadoConfiguration : IEntityTypeConfiguration<Chamado>
{
    public void Configure(EntityTypeBuilder<Chamado> entity)
    {
        entity.ToTable("Chamados", table =>
        {
            table.HasCheckConstraint("CK_Chamados_Numero", "[Numero] > 0");
            table.HasCheckConstraint("CK_Chamados_Titulo", "LEN(LTRIM(RTRIM([Titulo]))) > 0");
            table.HasCheckConstraint("CK_Chamados_Descricao", "LEN(LTRIM(RTRIM([Descricao]))) > 0 AND DATALENGTH([Descricao]) <= 20000");
            table.HasCheckConstraint("CK_Chamados_Status", "[Status] IN (1, 2, 3, 4)");
            table.HasCheckConstraint("CK_Chamados_Prioridade", "[Prioridade] IN (1, 2, 3, 4)");
            table.HasCheckConstraint("CK_Chamados_Datas", "[AtualizadoEm] IS NULL OR [AtualizadoEm] >= [CriadoEm]");
        });
        entity.HasKey(x => x.Id);
        entity.Property(x => x.Id).HasDefaultValueSql("NEWSEQUENTIALID()");
        entity.Property(x => x.Numero).HasDefaultValueSql("NEXT VALUE FOR [dbo].[NumerosChamados]");
        entity.HasIndex(x => x.Numero).IsUnique();
        entity.Property(x => x.Titulo).HasMaxLength(200).IsRequired();
        entity.Property(x => x.Descricao).HasMaxLength(10000).IsRequired();
        entity.Property(x => x.Status).HasDefaultValue(StatusChamado.Aberto).HasSentinel(StatusChamado.Aberto);
        entity.Property(x => x.Prioridade).HasDefaultValue(PrioridadeChamado.Normal).HasSentinel(PrioridadeChamado.Normal);
        entity.Property(x => x.CriadoEm).HasDefaultValueSql("SYSUTCDATETIME()");
        entity.Property(x => x.Versao).IsRowVersion();
        entity.HasOne<AreaTrabalho>().WithMany().HasForeignKey(x => x.AreaTrabalhoId).OnDelete(DeleteBehavior.NoAction);
        entity.HasOne<Usuario>().WithMany().HasForeignKey(x => x.CriadoPorId).OnDelete(DeleteBehavior.NoAction);
        entity.HasOne<Usuario>().WithMany().HasForeignKey(x => x.ResponsavelId).OnDelete(DeleteBehavior.NoAction);
        entity.HasIndex(x => new { x.AreaTrabalhoId, x.Status, x.CriadoEm });
        entity.HasIndex(x => new { x.ResponsavelId, x.Status });
    }
}
