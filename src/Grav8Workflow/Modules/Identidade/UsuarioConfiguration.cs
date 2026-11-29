using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Grav8Workflow.Modules.Identidade;

public sealed class UsuarioConfiguration : IEntityTypeConfiguration<Usuario>
{
    public void Configure(EntityTypeBuilder<Usuario> entity)
    {
        entity.ToTable("Usuarios", table =>
        {
            table.HasCheckConstraint("CK_Usuarios_Nome", "LEN(LTRIM(RTRIM([Nome]))) > 0");
            table.HasCheckConstraint("CK_Usuarios_Email", "LEN(LTRIM(RTRIM([Email]))) > 0");
        });
        entity.HasKey(x => x.Id);
        entity.Property(x => x.Id).HasDefaultValueSql("NEWSEQUENTIALID()");
        entity.Property(x => x.Nome).HasMaxLength(150).IsRequired();
        entity.Property(x => x.Email).HasMaxLength(254).IsRequired();
        entity.HasIndex(x => x.Email).IsUnique();
        entity.Property(x => x.Ativo).HasDefaultValue(true);
        entity.Property(x => x.CriadoEm).HasDefaultValueSql("SYSUTCDATETIME()");
        entity.Property(x => x.Versao).IsRowVersion();
    }
}
