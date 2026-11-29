using System.IO.Compression;
using System.Text;

namespace Grav8Workflow.Modules.Anexos;

public sealed class AnexoInvalidoException(string message) : Exception(message);

public static class FormatosAnexos
{
    public const long LimiteRequisicao = 52 * 1024 * 1024;
    public static readonly string[] Extensoes = [".jpg", ".jpeg", ".png", ".webp", ".gif", ".mp4", ".webm", ".pdf", ".txt", ".csv", ".docx", ".xlsx", ".pptx", ".zip"];

    public static (TipoAnexo Tipo, string Mime, long Limite) Formato(string nome)
    {
        var extension = Path.GetExtension(nome).ToLowerInvariant();
        var (tipo, mime) = extension switch
        {
            ".jpg" or ".jpeg" => (TipoAnexo.Foto, "image/jpeg"),
            ".png" => (TipoAnexo.Foto, "image/png"),
            ".webp" => (TipoAnexo.Foto, "image/webp"),
            ".gif" => (TipoAnexo.Foto, "image/gif"),
            ".mp4" => (TipoAnexo.Video, "video/mp4"),
            ".webm" => (TipoAnexo.Video, "video/webm"),
            ".pdf" => (TipoAnexo.Arquivo, "application/pdf"),
            ".txt" => (TipoAnexo.Arquivo, "text/plain"),
            ".csv" => (TipoAnexo.Arquivo, "text/csv"),
            ".zip" => (TipoAnexo.Arquivo, "application/zip"),
            ".docx" => (TipoAnexo.Arquivo, "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
            ".xlsx" => (TipoAnexo.Arquivo, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
            ".pptx" => (TipoAnexo.Arquivo, "application/vnd.openxmlformats-officedocument.presentationml.presentation"),
            _ => throw new AnexoInvalidoException("Formato não permitido. Use fotos JPG, PNG, WebP ou GIF; vídeos MP4 ou WebM; PDF, TXT, CSV, DOCX, XLSX, PPTX ou ZIP.")
        };
        return (tipo, mime, (tipo == TipoAnexo.Video ? 50L : tipo == TipoAnexo.Foto ? 10L : 20L) * 1024 * 1024);
    }

    public static async Task Validar(string path, string nome, CancellationToken token)
    {
        await using var stream = File.OpenRead(path);
        var header = new byte[16];
        var read = await stream.ReadAsync(header, token);
        var extension = Path.GetExtension(nome).ToLowerInvariant();
        bool Starts(byte[] prefix) => read >= prefix.Length && header.AsSpan(0, prefix.Length).SequenceEqual(prefix);
        bool Ascii(int offset, string value) => read >= offset + value.Length && Encoding.ASCII.GetString(header, offset, value.Length) == value;
        var valid = extension switch
        {
            ".jpg" or ".jpeg" => Starts([0xFF, 0xD8, 0xFF]),
            ".png" => Starts([137, 80, 78, 71, 13, 10, 26, 10]),
            ".gif" => Ascii(0, "GIF87a") || Ascii(0, "GIF89a"),
            ".webp" => Ascii(0, "RIFF") && Ascii(8, "WEBP"),
            ".mp4" => Ascii(4, "ftyp"),
            ".webm" => Starts([0x1A, 0x45, 0xDF, 0xA3]),
            ".pdf" => Ascii(0, "%PDF-"),
            ".zip" or ".docx" or ".xlsx" or ".pptx" => Starts([0x50, 0x4B, 0x03, 0x04]) || Starts([0x50, 0x4B, 0x05, 0x06]),
            ".txt" or ".csv" => true,
            _ => false
        };
        if (!valid) throw new AnexoInvalidoException("O conteúdo do arquivo não corresponde ao formato informado.");
        stream.Position = 0;
        if (extension is ".txt" or ".csv")
        {
            try
            {
                using var reader = new StreamReader(stream, new UTF8Encoding(false, true), detectEncodingFromByteOrderMarks: false);
                var buffer = new char[4096];
                int count;
                while ((count = await reader.ReadAsync(buffer.AsMemory(), token)) > 0)
                    if (buffer.AsSpan(0, count).Contains('\0')) throw new AnexoInvalidoException("Arquivo de texto contém dados binários.");
            }
            catch (DecoderFallbackException) { throw new AnexoInvalidoException("Salve o arquivo TXT ou CSV em UTF-8 antes de enviar."); }
        }
        else if (extension is ".zip" or ".docx" or ".xlsx" or ".pptx")
        {
            try
            {
                using var archive = new ZipArchive(stream, ZipArchiveMode.Read, leaveOpen: true);
                if (archive.Entries.Count > 10000) throw new AnexoInvalidoException("Arquivo ZIP contém entradas demais.");
                var expected = extension switch { ".docx" => "word/document.xml", ".xlsx" => "xl/workbook.xml", ".pptx" => "ppt/presentation.xml", _ => null };
                if (expected != null && (archive.GetEntry(expected) == null || archive.GetEntry("[Content_Types].xml") == null))
                    throw new AnexoInvalidoException("Documento Office inválido para a extensão informada.");
                // Nenhum conteúdo de ZIP/Office é extraído ou executado no servidor.
            }
            catch (InvalidDataException) { throw new AnexoInvalidoException("Arquivo ZIP ou documento Office inválido."); }
        }
    }
}
