using Microsoft.AspNetCore.Identity;

namespace Grav8Workflow.Modules.Identidade;

public sealed class Usuario : IdentityUser<Guid>
{
    public Usuario() { Id = Guid.NewGuid(); }
    public required string Nome { get; set; }
    public bool Ativo { get; set; } = true;
    public DateTimeOffset CriadoEm { get; set; }
    public byte[] Versao { get; set; } = [];
}
