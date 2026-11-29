namespace Grav8Workflow.Modules.Identidade;

// Cadastro referenciado pela auditoria; credenciais e login serão implementados separadamente.
public sealed class Usuario
{
    public Guid Id { get; set; }
    public required string Nome { get; set; }
    public required string Email { get; set; }
    public bool Ativo { get; set; } = true;
    public DateTimeOffset CriadoEm { get; set; }
    public byte[] Versao { get; set; } = [];
}
