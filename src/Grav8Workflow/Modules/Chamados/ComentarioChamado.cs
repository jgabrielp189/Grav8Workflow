namespace Grav8Workflow.Modules.Chamados;

public sealed class ComentarioChamado
{
    public Guid Id { get; set; }
    public Guid ChamadoId { get; set; }
    public Guid AutorId { get; set; }
    public required string Texto { get; set; }
    public DateTimeOffset CriadoEm { get; set; }
    public DateTimeOffset? EditadoEm { get; set; }
    public byte[] Versao { get; set; } = [];
}
