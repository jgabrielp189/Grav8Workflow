using Grav8Workflow.Modules.Chamados;
using Grav8Workflow.Modules.Quadros;

namespace Grav8Workflow.Modules.Anexos;

public sealed class EventosAnexos(ConteudoChamados chamados, CapasCards cards, Grav8Workflow.Modules.Helpers.HelpersService helpers)
{
    public void Registrar(DestinoAnexo destino, Guid usuario, string detalhes)
    {
        if (destino.HelperId != null) helpers.Historico(destino.HelperId.Value, usuario, detalhes);
        else if (destino.ChamadoId != null) chamados.EventoAnexo(destino.ChamadoId.Value, usuario, detalhes);
        else if (destino.CardId != null) cards.EventoAnexo(destino.CardId.Value, usuario, detalhes);
    }
}
