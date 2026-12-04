namespace Grav8Workflow.Modules.Chamados;

public enum StatusChamado { Aberto = 1, EmAndamento = 2, Resolvido = 3, Cancelado = 4 }
public enum PrioridadeChamado { Baixa = 1, Normal = 2, Alta = 3, Urgente = 4 }

public sealed class Chamado
{
    public Guid Id { get; set; }
    public long Numero { get; set; }
    public Guid AreaTrabalhoId { get; set; }
    public required string Titulo { get; set; }
    public required string Descricao { get; set; }
    public string? DescricaoHtml { get; set; }
    public StatusChamado Status { get; set; } = StatusChamado.Aberto;
    public PrioridadeChamado Prioridade { get; set; } = PrioridadeChamado.Normal;
    public Guid CriadoPorId { get; set; }
    public Guid? ResponsavelId { get; set; }
    public DateTimeOffset CriadoEm { get; set; }
    public DateTimeOffset? AtualizadoEm { get; set; }
    public byte[] Versao { get; set; } = [];
}
