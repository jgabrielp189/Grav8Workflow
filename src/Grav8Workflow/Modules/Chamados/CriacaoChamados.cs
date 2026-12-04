using Grav8Workflow.Infrastructure.Persistence;
using Grav8Workflow.Modules.AreasDeTrabalho;
using Microsoft.EntityFrameworkCore;

namespace Grav8Workflow.Modules.Chamados;

public sealed class CriacaoChamados(WorkflowDbContext db, AcessoAreas acesso)
{
    public static Dictionary<string, string[]> Validar(ChamadosEndpoints.NovoChamado input)
    {
        var errors = new Dictionary<string, string[]>();
        if (string.IsNullOrWhiteSpace(input.Titulo) || input.Titulo.Trim().Length > 200)
            errors["titulo"] = ["Informe um título de até 200 caracteres."];
        if (string.IsNullOrWhiteSpace(input.Descricao) || input.Descricao.Trim().Length > 10000)
            errors["descricao"] = ["Informe uma descrição de até 10.000 caracteres."];
        if (!Enum.IsDefined(input.Prioridade)) errors["prioridade"] = ["Prioridade inválida."];
        return errors;
    }

    // Reutilizada por HTTP e MCP; participa da transação do chamador quando houver.
    public async Task<Chamado> Criar(ChamadosEndpoints.NovoChamado input, Guid usuario, CancellationToken token, bool codex = false)
    {
        var errors = Validar(input);
        if (errors.Count > 0) throw new ArgumentException(string.Join(" ", errors.Values.SelectMany(x => x)));
        await using var tx = db.Database.CurrentTransaction == null
            ? await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, token) : null;
        if (!await acesso.Criaveis(usuario).AnyAsync(a => a.Id == input.AreaTrabalhoId, token)) throw new UnauthorizedAccessException();
        if (input.ResponsavelId is { } r && !await acesso.ResponsavelValido(input.AreaTrabalhoId, r, token))
            throw new ArgumentException("Selecione um responsável ativo desta área.");
        var chamado = new Chamado { AreaTrabalhoId = input.AreaTrabalhoId, Titulo = input.Titulo!.Trim(), Descricao = input.Descricao!.Trim(),
            Prioridade = input.Prioridade, ResponsavelId = input.ResponsavelId, CriadoPorId = usuario };
        db.Chamados.Add(chamado);
        await db.SaveChangesAsync(token);
        db.HistoricoChamados.Add(new() { ChamadoId = chamado.Id, UsuarioId = usuario, Tipo = TipoEventoChamado.Criacao,
            Detalhes = codex ? "Chamado criado pela integração Codex." : "Chamado criado.", StatusNovo = chamado.Status });
        await db.SaveChangesAsync(token);
        if (tx != null) await tx.CommitAsync(token);
        return chamado;
    }
}
