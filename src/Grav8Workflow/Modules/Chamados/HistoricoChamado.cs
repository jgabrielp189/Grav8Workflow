namespace Grav8Workflow.Modules.Chamados;

public enum TipoEventoChamado { Criacao = 1, Edicao = 2, AlteracaoStatus = 3, Atribuicao = 4 }

public sealed class HistoricoChamado
{
    public Guid Id { get; set; }
    public Guid ChamadoId { get; set; }
    public Guid UsuarioId { get; set; }
    public TipoEventoChamado Tipo { get; set; }
    public required string Detalhes { get; set; }
    public StatusChamado? StatusAnterior { get; set; }
    public StatusChamado? StatusNovo { get; set; }
    public DateTimeOffset CriadoEm { get; set; }
}
