namespace Grav8Workflow.Modules.AreasDeTrabalho;

public sealed class AreaTrabalho
{
    public Guid Id { get; set; }
    public required string Nome { get; set; }
    public bool Ativa { get; set; } = true;
    public DateTimeOffset CriadaEm { get; set; }
    public byte[] Versao { get; set; } = [];
}
