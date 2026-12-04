using Grav8Workflow.Infrastructure.Persistence;
using Grav8Workflow.Infrastructure.Text;
using Microsoft.EntityFrameworkCore;

namespace Grav8Workflow.Modules.Chamados;

// Operações usadas por Quadros: o chamado continua sendo a fonte, inclusive da auditoria.
public sealed class ConteudoChamados(WorkflowDbContext db, AcessoChamados acesso, TextoFormatado texto)
{
    public void EventoAnexo(Guid id, Guid usuario, string detalhes) => db.HistoricoChamados.Add(new() { ChamadoId = id, UsuarioId = usuario, Tipo = TipoEventoChamado.Edicao, Detalhes = detalhes });
    public async Task<Chamado> Obter(Guid id, Guid usuario, CancellationToken token)
    {
        if (!await acesso.PodeConsultar(id, usuario, token)) throw new ArgumentException("Chamado não encontrado ou sem acesso.");
        return await db.Chamados.SingleAsync(c => c.Id == id, token);
    }
    public async Task Atualizar(Guid id, Guid usuario, string titulo, string html, string? versao, CancellationToken token)
    {
        if (!await acesso.PodeAnexar(id, usuario, token)) throw new UnauthorizedAccessException();
        var c = await Obter(id, usuario, token);
        if (Convert.ToBase64String(c.Versao) != versao) throw new DbUpdateConcurrencyException();
        var safe = texto.Limpar(html);
        if (string.IsNullOrWhiteSpace(safe.Texto)) throw new ArgumentException("A descrição do chamado não pode ficar vazia.");
        if (c.Titulo == titulo && (c.DescricaoHtml ?? TextoFormatado.DeTexto(c.Descricao)) == safe.Html) return;
        c.Titulo = titulo; c.Descricao = safe.Texto; c.DescricaoHtml = safe.Html; c.AtualizadoEm = DateTimeOffset.UtcNow;
        db.HistoricoChamados.Add(new() { ChamadoId = id, UsuarioId = usuario, Tipo = TipoEventoChamado.Edicao, Detalhes = "Título/descrição atualizados pelo card vinculado." });
    }
    public async Task Comentar(Guid id, Guid usuario, string comentario, CancellationToken token)
    {
        if (!await acesso.PodeAnexar(id, usuario, token)) throw new UnauthorizedAccessException();
        db.ComentariosChamados.Add(new() { ChamadoId = id, AutorId = usuario, Texto = comentario });
        db.HistoricoChamados.Add(new() { ChamadoId = id, UsuarioId = usuario, Tipo = TipoEventoChamado.Edicao, Detalhes = "Comentário adicionado pelo card vinculado." });
    }
}
