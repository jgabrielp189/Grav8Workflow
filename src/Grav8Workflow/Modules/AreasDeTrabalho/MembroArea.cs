using Grav8Workflow.Modules.Identidade;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Grav8Workflow.Modules.AreasDeTrabalho;

public sealed class MembroArea
{
    public Guid AreaTrabalhoId { get; set; }
    public Guid UsuarioId { get; set; }
    public bool PodeConsultarChamados { get; set; }
    public bool PodeCriarChamados { get; set; }
    public byte[] Versao { get; set; } = [];
}

public sealed class MembroAreaConfiguration : IEntityTypeConfiguration<MembroArea>
{
    public void Configure(EntityTypeBuilder<MembroArea> entity)
    {
        entity.ToTable("MembrosAreas");
        entity.HasKey(x => new { x.AreaTrabalhoId, x.UsuarioId });
        entity.HasOne<AreaTrabalho>().WithMany().HasForeignKey(x => x.AreaTrabalhoId).OnDelete(DeleteBehavior.NoAction);
        entity.HasOne<Usuario>().WithMany().HasForeignKey(x => x.UsuarioId).OnDelete(DeleteBehavior.NoAction);
        entity.Property(x => x.Versao).IsRowVersion();
    }
}
