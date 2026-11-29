using Grav8Workflow.Modules.Identidade;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Grav8Workflow.Modules.Chamados;

public sealed class ComentarioChamadoConfiguration : IEntityTypeConfiguration<ComentarioChamado>
{
    public void Configure(EntityTypeBuilder<ComentarioChamado> entity)
    {
        entity.ToTable("ComentariosChamados", table =>
        {
            table.HasCheckConstraint("CK_ComentariosChamados_Texto", "LEN(LTRIM(RTRIM([Texto]))) > 0 AND DATALENGTH([Texto]) <= 10000");
            table.HasCheckConstraint("CK_ComentariosChamados_Datas", "[EditadoEm] IS NULL OR [EditadoEm] >= [CriadoEm]");
        });
        entity.HasKey(x => x.Id);
        entity.Property(x => x.Id).HasDefaultValueSql("NEWSEQUENTIALID()");
        entity.Property(x => x.Texto).HasMaxLength(5000).IsRequired();
        entity.Property(x => x.CriadoEm).HasDefaultValueSql("SYSUTCDATETIME()");
        entity.Property(x => x.Versao).IsRowVersion();
        entity.HasOne<Chamado>().WithMany().HasForeignKey(x => x.ChamadoId).OnDelete(DeleteBehavior.NoAction);
        entity.HasOne<Usuario>().WithMany().HasForeignKey(x => x.AutorId).OnDelete(DeleteBehavior.NoAction);
        entity.HasIndex(x => new { x.ChamadoId, x.CriadoEm });
    }
}
