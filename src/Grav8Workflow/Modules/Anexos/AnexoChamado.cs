namespace Grav8Workflow.Modules.Anexos;

public enum TipoAnexo { Foto = 1, Video = 2, Arquivo = 3 }
public enum CompressaoAnexo { Nenhuma = 0, Gzip = 1 }
public enum EstadoAnexo { Pendente = 1, Disponivel = 2, Falhou = 3 }

public sealed class AnexoChamado
{
    public Guid Id { get; set; }
    public Guid? ChamadoId { get; set; }
    public Guid? HelperId { get; set; }
    public Guid? CardId { get; set; }
    public Guid EnviadoPorId { get; set; }
    public required string NomeOriginal { get; set; }
    public required string ChaveArmazenamento { get; set; }
    public required string ContentType { get; set; }
    public TipoAnexo Tipo { get; set; }
    public long TamanhoBytes { get; set; }
    public long? TamanhoOriginalBytes { get; set; }
    public CompressaoAnexo Compressao { get; set; }
    public string? Sha256 { get; set; }
    public Guid? EnvioId { get; set; }
    public EstadoAnexo Estado { get; set; } = EstadoAnexo.Pendente;
    public DateTimeOffset CriadoEm { get; set; }
    public DateTimeOffset? DisponivelEm { get; set; }
    public byte[] Versao { get; set; } = [];
}
