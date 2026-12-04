using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Grav8Workflow.Modules.Anexos;

namespace Grav8Workflow.Modules.Identidade;

public sealed class FotoUsuario
{
    public Guid UsuarioId { get; set; }
    public Guid Versao { get; set; } = Guid.NewGuid();
    public required string Chave { get; set; }
    public required string ContentType { get; set; }
    public long TamanhoBytes { get; set; }
    public long TamanhoOriginalBytes { get; set; }
    public CompressaoAnexo Compressao { get; set; }
}
public sealed class FotoUsuarioConfiguration : IEntityTypeConfiguration<FotoUsuario>
{
    public void Configure(EntityTypeBuilder<FotoUsuario> e)
    {
        e.ToTable("FotosUsuarios", t => t.HasCheckConstraint("CK_FotosUsuarios_Tamanho", "[TamanhoOriginalBytes] > 0 AND [TamanhoOriginalBytes] <= 2097152 AND [TamanhoBytes] > 0 AND [TamanhoBytes] <= [TamanhoOriginalBytes]"));
        e.HasKey(x => x.UsuarioId);
        e.HasOne<Usuario>().WithOne().HasForeignKey<FotoUsuario>(x => x.UsuarioId).OnDelete(DeleteBehavior.NoAction);
        e.Property(x => x.Chave).HasMaxLength(200);
        e.HasIndex(x => x.Chave).IsUnique();
        e.Property(x => x.ContentType).HasMaxLength(100);
    }
}
