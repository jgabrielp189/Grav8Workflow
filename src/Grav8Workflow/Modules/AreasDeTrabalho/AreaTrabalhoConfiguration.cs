using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Grav8Workflow.Modules.AreasDeTrabalho;

public sealed class AreaTrabalhoConfiguration : IEntityTypeConfiguration<AreaTrabalho>
{
    public void Configure(EntityTypeBuilder<AreaTrabalho> entity)
    {
        entity.ToTable("AreasTrabalho", table =>
            table.HasCheckConstraint("CK_AreasTrabalho_Nome", "LEN(LTRIM(RTRIM([Nome]))) > 0"));
        entity.HasKey(x => x.Id);
        entity.Property(x => x.Id).HasDefaultValueSql("NEWSEQUENTIALID()");
        entity.Property(x => x.Nome).HasMaxLength(150).IsRequired();
        entity.Property(x => x.Ativa).HasDefaultValue(true);
        entity.Property(x => x.CriadaEm).HasDefaultValueSql("SYSUTCDATETIME()");
        entity.Property(x => x.Versao).IsRowVersion();
    }
}
