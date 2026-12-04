using Grav8Workflow.Infrastructure.Persistence;
using Grav8Workflow.Infrastructure.Text;
using Grav8Workflow.Modules.AreasDeTrabalho;
using Grav8Workflow.Modules.Chamados;
using Grav8Workflow.Modules.Anexos;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace Grav8Workflow.Modules.Quadros;

public sealed record QuadroInput(string Nome, string? Descricao, Guid AreaTrabalhoId, string? Versao);
public sealed record ListaInput(string Nome, string Versao, string? Icone = null);
public sealed record VersaoInput(string Versao);
public sealed record OrdemInput(Guid[] Ids, string Versao);
public sealed record ArquivarInput(bool Arquivado, string Versao);
public sealed record NovoCardInput(Guid ListaId, string? Titulo, Guid? ChamadoId, string Versao);
public sealed record CardInput(string Titulo, string? DescricaoHtml, Guid[] Responsaveis, DateOnly? Inicio, DateOnly? Prazo, bool MetaConcluida, Guid? CapaAnexoId, string? ChamadoVersao, string Versao, string? CardVersao = null);
public sealed record MoverInput(Guid ListaId, int Posicao, string Versao);
public sealed record TextoInput(string Texto, string Versao);
public sealed record ItemInput(string Texto, bool Concluido, string Versao);

public sealed class QuadrosService(WorkflowDbContext db, AcessoQuadros acesso, AcessoAreas areas, ConteudoChamados chamados, TextoFormatado texto)
{
    public static string Nome(string? value, int max = 150)
    {
        if (string.IsNullOrWhiteSpace(value) || value.Trim().Length > max) throw new ArgumentException($"Informe um texto de até {max} caracteres.");
        return value.Trim();
    }
    private Task Lock(Guid id, bool escrever, CancellationToken token) => db.Database.ExecuteSqlInterpolatedAsync($"DECLARE @r int; EXEC @r = sys.sp_getapplock @Resource={"Grav8Workflow.Quadro." + id}, @LockMode={(escrever ? "Exclusive" : "Shared")}, @LockOwner='Transaction', @LockTimeout=5000; IF @r < 0 THROW 51000, 'Quadro ocupado.', 1;", token);
    public async Task<object> Criar(QuadroInput input, Guid usuario, CancellationToken token)
    {
        if (!await areas.Criaveis(usuario).AnyAsync(a => a.Id == input.AreaTrabalhoId, token)) throw new UnauthorizedAccessException();
        var q = new Quadro { Nome = Nome(input.Nome), Descricao = input.Descricao?.Trim() ?? "", AreaTrabalhoId = input.AreaTrabalhoId };
        if (q.Descricao.Length > 2000) throw new ArgumentException("Descrição do quadro acima de 2.000 caracteres.");
        db.Quadros.Add(q); await db.SaveChangesAsync(token); return new { q.Id, Versao = Convert.ToBase64String(q.Versao) };
    }
    public async Task<object> Mutar(Guid id, Guid usuario, string versao, Func<Quadro, Task<Guid?>> operacao, CancellationToken token)
    {
        await using var tx = db.Database.CurrentTransaction == null ? await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, token) : null;
        await Lock(id, true, token);
        var q = await acesso.Editaveis(usuario).SingleOrDefaultAsync(q => q.Id == id, token) ?? throw new KeyNotFoundException("Quadro não encontrado ou sem permissão de edição.");
        if (Convert.ToBase64String(q.Versao) != versao) throw new DbUpdateConcurrencyException();
        var result = await operacao(q);
        q.AtualizadoEm = DateTimeOffset.UtcNow;
        db.Entry(q).Property(x => x.AtualizadoEm).IsModified = true;
        await db.SaveChangesAsync(token); if (tx != null) await tx.CommitAsync(token);
        return new { Id = result, Versao = Convert.ToBase64String(q.Versao) };
    }
    public async Task<object> VincularChamado(Guid quadroId, Guid areaId, Guid listaId, Guid chamadoId, Guid usuario, CancellationToken token)
    {
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, token);
        await Lock(quadroId, true, token);
        var q = await acesso.Editaveis(usuario).SingleOrDefaultAsync(q => q.Id == quadroId && q.AreaTrabalhoId == areaId, token) ?? throw new KeyNotFoundException();
        var chamado = await chamados.Obter(chamadoId, usuario, token);
        if (chamado.AreaTrabalhoId != areaId) throw new ArgumentException("O chamado e o quadro devem pertencer à mesma área.");
        var lista = await Lista(q, listaId, token);
        if (lista.Arquivada) throw new ArgumentException("Esta lista está arquivada.");
        var existente = await db.Cards.SingleOrDefaultAsync(c => c.QuadroId == quadroId && c.ChamadoId == chamadoId, token);
        if (existente != null) { await tx.CommitAsync(token); return new { existente.Id, QuadroId = quadroId, Existente = true, existente.Arquivado }; }
        var result = await Mutar(quadroId, usuario, Convert.ToBase64String(q.Versao), q => CriarCard(q, new(listaId, null, chamadoId, ""), usuario, token), token);
        await tx.CommitAsync(token);
        return result;
    }
    public async Task<object> Consultar(Guid id, Guid usuario, CancellationToken token)
    {
        await using var tx = await db.Database.BeginTransactionAsync(token);
        await Lock(id, false, token);
        var q = await acesso.Consultaveis(usuario).AsNoTracking().SingleOrDefaultAsync(q => q.Id == id, token) ?? throw new KeyNotFoundException();
        var listas = await db.ListasQuadros.AsNoTracking().Where(l => l.QuadroId == id).OrderBy(l => l.Posicao).ThenBy(l => l.Id).ToListAsync(token);
        var cards = await (from c in db.Cards.AsNoTracking()
                           where c.QuadroId == id
                           join ch in db.Chamados on c.ChamadoId equals (Guid?)ch.Id into chamadosGrupo
                           from ch in chamadosGrupo.DefaultIfEmpty()
                           orderby c.Posicao, c.Id
                           select new
                           {
                               c.Id,
                               c.ListaId,
                               c.Posicao,
                               c.Arquivado,
                               c.Inicio,
                               c.Prazo,
                               c.MetaConcluida,
                               c.CapaAnexoId,
                               c.ChamadoId,
                               CardVersao = Convert.ToBase64String(c.Versao),
                               Titulo = ch == null ? c.Titulo : ch.Titulo,
                               NumeroChamado = ch == null ? (long?)null : ch.Numero,
                               TotalAnexos = db.AnexosChamados.Count(a => a.Estado == EstadoAnexo.Disponivel && (c.ChamadoId != null ? a.ChamadoId == c.ChamadoId : a.CardId == c.Id)),
                               TotalComentarios = c.ChamadoId != null ? db.ComentariosChamados.Count(x => x.ChamadoId == c.ChamadoId) : db.ComentariosCards.Count(x => x.CardId == c.Id)
                           }).ToListAsync(token);
        var responsaveis = await (from r in db.ResponsaveisCards
                                  join c in db.Cards on r.CardId equals c.Id
                                  join u in db.Usuarios on r.UsuarioId equals u.Id
                                  where c.QuadroId == id
                                  select new { r.CardId, u.Id, u.Nome, u.Ativo, FotoVersao = db.FotosUsuarios.Where(f => f.UsuarioId == u.Id).Select(f => (Guid?)f.Versao).FirstOrDefault() }).ToListAsync(token);
        var checklists = await db.ChecklistsCards.AsNoTracking().Where(ch => db.Cards.Any(c => c.Id == ch.CardId && c.QuadroId == id)).OrderBy(ch => ch.Posicao).ToListAsync(token);
        var items = await db.ItensChecklist.AsNoTracking().Where(i => db.ChecklistsCards.Any(ch => ch.Id == i.ChecklistId && db.Cards.Any(c => c.Id == ch.CardId && c.QuadroId == id))).OrderBy(i => i.Posicao).ToListAsync(token);
        var usuarios = await acesso.Participantes(q.AreaTrabalhoId).AsNoTracking().OrderBy(u => u.Nome).Select(u => new { u.Id, u.Nome, FotoVersao = db.FotosUsuarios.Where(f => f.UsuarioId == u.Id).Select(f => (Guid?)f.Versao).FirstOrDefault() }).ToListAsync(token);
        var resultado = new
        {
            q.Id,
            q.Nome,
            q.Descricao,
            q.AreaTrabalhoId,
            Versao = Convert.ToBase64String(q.Versao),
            PodeEditar = await acesso.Editaveis(usuario).AnyAsync(x => x.Id == id, token),
            Listas = listas,
            Cards = cards.Select(c => new
            {
                c.Id,
                c.ListaId,
                c.Posicao,
                c.Arquivado,
                c.Inicio,
                c.Prazo,
                c.MetaConcluida,
                c.CapaAnexoId,
                c.ChamadoId,
                c.Titulo,
                c.NumeroChamado,
                c.CardVersao,
                c.TotalAnexos,
                c.TotalComentarios,
                Responsaveis = responsaveis.Where(r => r.CardId == c.Id),
                Checklists = checklists.Where(ch => ch.CardId == c.Id).Select(ch => new { ch.Id, ch.Titulo, Itens = items.Where(i => i.ChecklistId == ch.Id) }).ToList()
            }).ToList(),
            Usuarios = usuarios
        };
        await tx.CommitAsync(token); return resultado;
    }
    public async Task<object> Detalhes(Guid quadroId, Guid id, Guid usuario, CancellationToken token)
    {
        await using var tx = await db.Database.BeginTransactionAsync(token); await Lock(quadroId, false, token);
        if (!await acesso.Consultaveis(usuario).AnyAsync(q => q.Id == quadroId, token)) throw new KeyNotFoundException();
        var card = await db.Cards.AsNoTracking().SingleOrDefaultAsync(c => c.Id == id && c.QuadroId == quadroId, token) ?? throw new KeyNotFoundException();
        var ch = card.ChamadoId == null ? null : await chamados.Obter(card.ChamadoId.Value, usuario, token);
        var comentarios = card.ChamadoId == null
            ? await (from c in db.ComentariosCards join u in db.Usuarios on c.AutorId equals u.Id where c.CardId == id orderby c.CriadoEm, c.Id select new { c.Id, c.Texto, Autor = u.Nome, c.CriadoEm }).ToListAsync(token)
            : await (from c in db.ComentariosChamados join u in db.Usuarios on c.AutorId equals u.Id where c.ChamadoId == card.ChamadoId orderby c.CriadoEm, c.Id select new { c.Id, c.Texto, Autor = u.Nome, c.CriadoEm }).ToListAsync(token);
        var historico = await (from h in db.HistoricoCards join u in db.Usuarios on h.UsuarioId equals u.Id where h.CardId == id orderby h.CriadoEm descending, h.Id select new { h.Id, h.Detalhes, Usuario = u.Nome, h.CriadoEm }).ToListAsync(token);
        var historicoChamado = ch == null ? null : await (from h in db.HistoricoChamados join u in db.Usuarios on h.UsuarioId equals u.Id where h.ChamadoId == ch.Id orderby h.CriadoEm descending select new { h.Id, h.Detalhes, Usuario = u.Nome, h.CriadoEm }).ToListAsync(token);
        await tx.CommitAsync(token);
        return new { Titulo = ch == null ? card.Titulo : ch.Titulo, CardVersao = Convert.ToBase64String(card.Versao), DescricaoHtml = ch == null ? card.DescricaoHtml ?? "" : ch.DescricaoHtml ?? TextoFormatado.DeTexto(ch.Descricao), ChamadoVersao = ch == null ? null : Convert.ToBase64String(ch.Versao), Comentarios = comentarios, Historico = historico, HistoricoChamado = historicoChamado };
    }
    public async Task<Card> Card(Quadro q, Guid id, CancellationToken token) => await db.Cards.SingleOrDefaultAsync(c => c.Id == id && c.QuadroId == q.Id, token) ?? throw new KeyNotFoundException();
    public async Task<ListaQuadro> Lista(Quadro q, Guid id, CancellationToken token) => await db.ListasQuadros.SingleOrDefaultAsync(l => l.Id == id && l.QuadroId == q.Id, token) ?? throw new KeyNotFoundException();
    public void Auditar(Guid card, Guid usuario, string detalhes) => db.HistoricoCards.Add(new() { CardId = card, UsuarioId = usuario, Detalhes = detalhes });
    public async Task<Guid?> CriarLista(Quadro q, ListaInput input, CancellationToken token)
    {
        var l = new ListaQuadro { QuadroId = q.Id, Nome = Nome(input.Nome), Icone = IconesListas.Validar(input.Icone), Posicao = await db.ListasQuadros.CountAsync(l => l.QuadroId == q.Id && !l.Arquivada, token) };
        db.ListasQuadros.Add(l); return l.Id;
    }
    public async Task<Guid?> CriarCard(Quadro q, NovoCardInput input, Guid usuario, CancellationToken token)
    {
        var l = await Lista(q, input.ListaId, token); if (l.Arquivada) throw new ArgumentException("Esta lista está arquivada.");
        if (input.ChamadoId != null)
        {
            var ch = await chamados.Obter(input.ChamadoId.Value, usuario, token);
            if (ch.AreaTrabalhoId != q.AreaTrabalhoId) throw new ArgumentException("Selecione um chamado da mesma área do quadro.");
        }
        var c = new Card
        {
            QuadroId = q.Id,
            ListaId = l.Id,
            ChamadoId = input.ChamadoId,
            Titulo = input.ChamadoId == null ? Nome(input.Titulo, 200) : null,
            DescricaoHtml = input.ChamadoId == null ? "" : null,
            Posicao = await db.Cards.CountAsync(c => c.ListaId == l.Id && !c.Arquivado, token)
        };
        db.Cards.Add(c); Auditar(c.Id, usuario, "Card criado."); return c.Id;
    }
    public async Task<Guid?> SalvarCard(Quadro q, Guid id, CardInput input, Guid usuario, CancellationToken token)
    {
        var c = await Card(q, id, token); var title = Nome(input.Titulo, 200);
        if (Convert.ToBase64String(c.Versao) != input.CardVersao) throw new DbUpdateConcurrencyException();
        if (c.Arquivado) throw new ArgumentException("Restaure o card antes de editar.");
        if (input.Inicio != null && input.Prazo != null && input.Inicio > input.Prazo) throw new ArgumentException("Início não pode ser posterior ao prazo.");
        if (input.Responsaveis == null || input.Responsaveis.Length > 50) throw new ArgumentException("Selecione até 50 responsáveis.");
        var atuais = await db.ResponsaveisCards.Where(r => r.CardId == id).ToListAsync(token);
        foreach (var uid in input.Responsaveis.Distinct().Except(atuais.Select(r => r.UsuarioId)))
            if (!await acesso.Participantes(q.AreaTrabalhoId).AnyAsync(u => u.Id == uid, token)) throw new ArgumentException("Responsável inativo ou sem acesso à área.");
        db.ResponsaveisCards.RemoveRange(atuais.Where(r => !input.Responsaveis.Contains(r.UsuarioId)));
        foreach (var uid in input.Responsaveis.Distinct().Except(atuais.Select(r => r.UsuarioId))) db.ResponsaveisCards.Add(new() { CardId = id, UsuarioId = uid });
        if (c.ChamadoId == null) { c.Titulo = title; c.DescricaoHtml = texto.Limpar(input.DescricaoHtml).Html; }
        else await chamados.Atualizar(c.ChamadoId.Value, usuario, title, input.DescricaoHtml ?? "", input.ChamadoVersao, token);
        if (input.CapaAnexoId != null && !await db.AnexosChamados.AnyAsync(a => a.Id == input.CapaAnexoId && a.Tipo == TipoAnexo.Foto && a.Estado == EstadoAnexo.Disponivel && (c.ChamadoId != null ? a.ChamadoId == c.ChamadoId : a.CardId == c.Id), token)) throw new ArgumentException("Selecione uma imagem anexada a este card/chamado.");
        c.Inicio = input.Inicio; c.Prazo = input.Prazo; c.MetaConcluida = input.MetaConcluida; c.CapaAnexoId = input.CapaAnexoId;
        db.Entry(c).Property(x => x.MetaConcluida).IsModified = true;
        Auditar(id, usuario, "Dados do card, responsáveis ou meta atualizados."); return id;
    }
    private async Task Normalizar(Guid lista, CancellationToken token)
    {
        var cards = await db.Cards.Where(c => c.ListaId == lista && !c.Arquivado).ToListAsync(token);
        // Inclui mudanças rastreadas na mesma transação.
        cards = cards.Where(c => c.ListaId == lista && !c.Arquivado).OrderBy(c => c.Posicao).ThenBy(c => c.Id).ToList();
        for (var i = 0; i < cards.Count; i++) cards[i].Posicao = i;
    }
    public async Task<Guid?> Mover(Quadro q, Guid id, MoverInput input, Guid usuario, CancellationToken token)
    {
        var c = await Card(q, id, token); var l = await Lista(q, input.ListaId, token);
        if (l.Arquivada || c.Arquivado) throw new ArgumentException("Restaure o card/lista antes de mover.");
        var source = c.ListaId;
        var destino = (await db.Cards.Where(x => x.ListaId == l.Id && !x.Arquivado && x.Id != id).ToListAsync(token)).OrderBy(x => x.Posicao).ThenBy(x => x.Id).ToList();
        if (input.Posicao < 0 || input.Posicao > destino.Count) throw new ArgumentException("Posição inválida. Atualize o quadro.");
        c.ListaId = l.Id; destino.Insert(input.Posicao, c); for (var i = 0; i < destino.Count; i++) destino[i].Posicao = i;
        if (source != l.Id) await Normalizar(source, token);
        Auditar(id, usuario, $"Card movido para {l.Nome}, posição {input.Posicao + 1}. Status do chamado preservado."); return id;
    }
    public async Task<Guid?> ArquivarCard(Quadro q, Guid id, ArquivarInput input, Guid usuario, CancellationToken token)
    {
        var c = await Card(q, id, token); var l = await Lista(q, c.ListaId, token);
        if (!input.Arquivado && l.Arquivada) throw new ArgumentException("Restaure a lista antes de restaurar este card.");
        c.Arquivado = input.Arquivado;
        if (!input.Arquivado) c.Posicao = await db.Cards.CountAsync(x => x.ListaId == c.ListaId && !x.Arquivado && x.Id != id, token);
        else await Normalizar(c.ListaId, token);
        Auditar(id, usuario, input.Arquivado ? "Card arquivado." : "Card restaurado."); return id;
    }
    public async Task<Guid?> ArquivarLista(Quadro q, Guid id, ArquivarInput input, Guid usuario, CancellationToken token)
    {
        var l = await Lista(q, id, token);
        if (!input.Arquivado && l.Arquivada) l.Posicao = await db.ListasQuadros.CountAsync(x => x.QuadroId == q.Id && !x.Arquivada && x.Id != id, token);
        l.Arquivada = input.Arquivado;
        if (input.Arquivado)
        {
            var restantes = (await db.ListasQuadros.Where(x => x.QuadroId == q.Id && !x.Arquivada && x.Id != id).OrderBy(x => x.Posicao).ThenBy(x => x.Id).ToListAsync(token));
            for (var i = 0; i < restantes.Count; i++) restantes[i].Posicao = i;
        }
        if (input.Arquivado) foreach (var c in await db.Cards.Where(c => c.ListaId == id && !c.Arquivado).ToListAsync(token)) { c.Arquivado = true; Auditar(c.Id, usuario, "Card arquivado junto com a lista."); }
        return id;
    }
    public async Task<Guid?> OrdenarListas(Quadro q, OrdemInput input, CancellationToken token)
    {
        var listas = await db.ListasQuadros.Where(l => l.QuadroId == q.Id && !l.Arquivada).ToListAsync(token);
        ConferirOrdem(listas.Select(l => l.Id), input.Ids);
        for (var i = 0; i < input.Ids.Length; i++) listas.Single(l => l.Id == input.Ids[i]).Posicao = i;
        return null;
    }
    private static void ConferirOrdem(IEnumerable<Guid> existentes, Guid[] ids)
    {
        if (ids == null || ids.Length != ids.Distinct().Count() || !existentes.ToHashSet().SetEquals(ids)) throw new ArgumentException("Ordem inválida. Atualize o quadro.");
    }
    public async Task<Guid?> Checklist(Quadro q, Guid cardId, Guid? id, string titulo, bool excluir, Guid usuario, CancellationToken token)
    {
        var c = await Card(q, cardId, token); if (c.Arquivado) throw new ArgumentException("Card arquivado.");
        var checklist = id == null ? new ChecklistCard { CardId = cardId, Titulo = Nome(titulo), Posicao = (await db.ChecklistsCards.Where(ch => ch.CardId == cardId).MaxAsync(ch => (int?)ch.Posicao, token) ?? -1) + 1 } : await db.ChecklistsCards.SingleOrDefaultAsync(ch => ch.Id == id && ch.CardId == cardId, token) ?? throw new KeyNotFoundException();
        if (excluir) { db.ItensChecklist.RemoveRange(await db.ItensChecklist.Where(i => i.ChecklistId == id).ToListAsync(token)); db.ChecklistsCards.Remove(checklist); }
        else { checklist.Titulo = Nome(titulo); if (id == null) db.ChecklistsCards.Add(checklist); }
        Auditar(cardId, usuario, excluir ? "Checklist removido." : "Checklist criado/renomeado."); return checklist.Id;
    }
    public async Task<Guid?> Item(Quadro q, Guid cardId, Guid checklistId, Guid? id, ItemInput? input, Guid usuario, CancellationToken token)
    {
        var c = await Card(q, cardId, token); if (c.Arquivado) throw new ArgumentException("Card arquivado.");
        if (!await db.ChecklistsCards.AnyAsync(ch => ch.Id == checklistId && ch.CardId == cardId, token)) throw new KeyNotFoundException();
        var item = id == null ? new ItemChecklist { ChecklistId = checklistId, Texto = "", Posicao = (await db.ItensChecklist.Where(i => i.ChecklistId == checklistId).MaxAsync(i => (int?)i.Posicao, token) ?? -1) + 1 } : await db.ItensChecklist.SingleOrDefaultAsync(i => i.Id == id && i.ChecklistId == checklistId, token) ?? throw new KeyNotFoundException();
        if (input == null) db.ItensChecklist.Remove(item);
        else { item.Texto = Nome(input.Texto, 1000); item.Concluido = input.Concluido; if (id == null) db.ItensChecklist.Add(item); }
        Auditar(cardId, usuario, "Item de checklist criado, alterado ou removido."); return item.Id;
    }
    public async Task<Guid?> OrdenarItens(Quadro q, Guid cardId, Guid checklistId, OrdemInput input, Guid usuario, CancellationToken token)
    {
        var c = await Card(q, cardId, token); if (c.Arquivado) throw new ArgumentException("Card arquivado.");
        if (!await db.ChecklistsCards.AnyAsync(ch => ch.Id == checklistId && ch.CardId == cardId, token)) throw new KeyNotFoundException();
        var items = await db.ItensChecklist.Where(i => i.ChecklistId == checklistId).ToListAsync(token); ConferirOrdem(items.Select(i => i.Id), input.Ids);
        for (var i = 0; i < input.Ids.Length; i++) items.Single(x => x.Id == input.Ids[i]).Posicao = i;
        Auditar(cardId, usuario, "Itens do checklist reordenados."); return checklistId;
    }
    public async Task<Guid?> Comentar(Quadro q, Guid id, TextoInput input, Guid usuario, CancellationToken token)
    {
        var c = await Card(q, id, token); if (c.Arquivado) throw new ArgumentException("Card arquivado.");
        var mensagem = Nome(input.Texto, 5000);
        if (c.ChamadoId != null) await chamados.Comentar(c.ChamadoId.Value, usuario, mensagem, token);
        else db.ComentariosCards.Add(new() { CardId = id, AutorId = usuario, Texto = mensagem });
        Auditar(id, usuario, "Comentário adicionado."); return id;
    }
}
