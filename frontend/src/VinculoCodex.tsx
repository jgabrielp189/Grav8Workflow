import { useEffect, useId, useState } from "react";
import { ArrowRight, Check, CheckCircle2, Copy, Link2Off, LockKeyhole, Search, SquarePlus } from "lucide-react";
import { request } from "./api";
import { Modal } from "./kanban/Modal";
import type { Usuario } from "./Identidade";
import "./codex.css";

type Estado = {
  disponivel: boolean; proprio: boolean; status: "indisponivel" | "desconectado" | "aguardando" | "conectado";
  versao: string | null; autorizadoEm: string | null; ultimoUsoEm: string | null;
  endereco: string | null; clientId: string; podeRevogar: boolean;
};
function MarcaCodex() {
  return <img className="codex-logo" src="/brand/openai.svg" alt="" width="24" height="24" />;
}
function PonteCodex() {
  return <div className="codex-bridge" aria-hidden="true">
    <span className="codex-brand-tile"><MarcaCodex /></span><ArrowRight size={22} />
    <span className="codex-brand-tile"><img src="/brand/grav8-symbol.svg" alt="" width="36" height="36" /></span>
  </div>;
}
function PermissoesCodex() {
  return <ul className="codex-permissions">
    <li><Search size={18} />Consultar seus chamados e quadros</li>
    <li><SquarePlus size={18} />Criar chamados e cards nas suas áreas</li>
  </ul>;
}
function CopiarCampo({ nome, valor }: { nome: string; valor: string }) {
  const [copiado, setCopiado] = useState(false), [erro, setErro] = useState(false);
  return <div><span className="codex-copy-label">{nome}</span><div className="codex-copy-field"><code aria-label={nome}>{valor}</code>
    <button type="button" aria-label={`Copiar ${nome}`} title={`Copiar ${nome}`} onClick={async () => {
      try { await navigator.clipboard.writeText(valor); setCopiado(true); setErro(false); }
      catch { setCopiado(false); setErro(true); }
    }}>{copiado ? <Check size={18} /> : <Copy size={18} />}</button>
  </div>{copiado && <p role="status">Copiado.</p>}{erro && <p role="alert">Selecione e copie o texto acima.</p>}</div>;
}
export function VinculoCodex({ usuarioId }: { usuarioId?: string }) {
  const [estado, setEstado] = useState<Estado | null>(null), [erro, setErro] = useState(""),
    [busy, setBusy] = useState(false), [aberto, setAberto] = useState(false), [senha, setSenha] = useState(""), [tentativa, setTentativa] = useState(0);
  const id = useId();
  useEffect(() => {
    if (!usuarioId) return;
    const controller = new AbortController();
    const carregar = () => request<Estado>(`/api/usuarios/${usuarioId}/codex`, { signal: controller.signal })
      .then(setEstado).catch(e => { if (!controller.signal.aborted) setErro(e.message); });
    setEstado(null); setErro(""); setAberto(false); setSenha(""); void carregar();
    window.addEventListener("focus", carregar);
    return () => { controller.abort(); window.removeEventListener("focus", carregar); };
  }, [usuarioId, tentativa]);
  async function alterar(habilitar: boolean) {
    if (!estado || !usuarioId) return;
    setBusy(true); setErro("");
    try {
      setEstado(await request<Estado>(`/api/usuarios/${usuarioId}/codex`, { method: "POST",
        body: JSON.stringify({ habilitar, versao: estado.versao, senha: habilitar ? senha : null }) }));
      setSenha("");
      if (!habilitar) setAberto(false);
    } catch (e) { setErro((e as Error).message); }
    finally { setBusy(false); }
  }
  const fechar = () => { if (!busy) { setAberto(false); setSenha(""); } };
  const conectado = estado?.status === "conectado";
  return <section className="codex-field" aria-label="Conexão com Codex">
    {estado && !estado.proprio ? <div className="codex-admin">
      <MarcaCodex /><span>Codex · {conectado ? "Conectado" : "Desconectado"}</span>
      {estado.podeRevogar && <button className="codex-revoke" type="button" title="Revogar acesso do Codex" aria-label="Revogar acesso do Codex" disabled={busy} onClick={() => void alterar(false)}><Link2Off size={18} /></button>}
    </div> : <button className="codex-connect-button" type="button" disabled={!usuarioId || !estado?.disponivel || busy}
      onClick={() => { setErro(""); setAberto(true); }}>
      <MarcaCodex />{conectado ? "Codex vinculado" : "Vincular Codex"}{conectado && <CheckCircle2 className="codex-connected" size={17} />}
    </button>}
    {!usuarioId && <p>Salve o usuário para vincular.</p>}
    {usuarioId && !estado && !erro && <p role="status">Carregando conexão…</p>}
    {estado && !estado.disponivel && <p>Integração indisponível neste ambiente.</p>}
    {!aberto && erro && <p role="alert">{erro} <button type="button" onClick={() => setTentativa(v => v + 1)}>Recarregar conexão</button></p>}
    {aberto && estado && <Modal titulo={conectado ? "Conexão com Codex" : "Vincular Codex"} className="codex-link-dialog" fechar={fechar} busy={busy}>
      <div className="codex-link-body">
        <PonteCodex />
        {conectado ? <>
          <p role="status">Conectado</p>
          {estado.ultimoUsoEm && <p>Último uso: {new Date(estado.ultimoUsoEm).toLocaleString("pt-BR")}</p>}
          <PermissoesCodex />
          <div className="codex-actions"><button type="button" disabled={busy} onClick={() => void alterar(false)}><Link2Off size={16} /> Revogar acesso do Codex</button></div>
        </> : !estado.podeRevogar ? <>
          <PermissoesCodex />
          <label htmlFor={id}>Confirme sua senha atual</label>
          <input id={id} type="password" autoComplete="current-password" maxLength={256} value={senha} disabled={busy}
            onChange={e => setSenha(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); if (senha && !busy) void alterar(true); } }} />
          <div className="codex-actions">
            <button type="button" disabled={busy} onClick={fechar}>Cancelar</button>
            <button type="button" className="primary-button" disabled={busy || !senha} onClick={() => void alterar(true)}>Continuar</button>
          </div>
        </> : <>
          <p role="status">Aguardando autorização no Codex</p>
          <p>No Codex, abra Configurações → Servidores MCP → Adicionar servidor. Configure a conexão e escolha Autenticar.</p>
          <CopiarCampo nome="endereço MCP" valor={estado.endereco || ""} />
          <CopiarCampo nome="client_id" valor={estado.clientId} />
          <p className="codex-safe-note"><LockKeyhole size={15} />A autorização abre no Grav8Workflow. Nunca envie sua senha na conversa.</p>
          <details><summary>Configuração pelo terminal</summary>
            <CopiarCampo nome="comando de conexão" valor={`codex mcp add grav8 --url ${estado.endereco} --oauth-client-id ${estado.clientId}`} />
            <CopiarCampo nome="comando de autorização" valor="codex mcp login grav8" />
          </details>
          <div className="codex-actions">
            <button type="button" disabled={busy} onClick={() => void alterar(false)}>Cancelar vínculo</button>
            <button type="button" className="primary-button" onClick={fechar}>Concluir depois</button>
          </div>
        </>}
        {busy && <p role="status">Salvando conexão…</p>}
        {erro && <p className="codex-error" role="alert">{erro}</p>}
      </div>
    </Modal>}
  </section>;
}

export function AutorizarCodex({ usuario }: { usuario: Usuario }) {
  const [estado, setEstado] = useState<Estado | null>(null), [csrf, setCsrf] = useState(""), [erro, setErro] = useState("");
  const parametros = new URLSearchParams(location.search);
  const campos = ["client_id", "redirect_uri", "response_type", "scope", "state", "code_challenge", "code_challenge_method", "resource"];
  useEffect(() => {
    const c = new AbortController();
    void Promise.all([request<Estado>(`/api/usuarios/${usuario.id}/codex`, { signal: c.signal }),
      request<{ token: string }>("/api/auth/csrf", { signal: c.signal })]).then(([e, token]) => { setEstado(e); setCsrf(token.token); })
      .catch(e => { if (!c.signal.aborted) setErro(e.message); });
    return () => c.abort();
  }, [usuario.id]);
  return <main className="login-page"><section className="login-card codex-consent">
    <PonteCodex />
    <h1>Autorizar acesso ao Grav8Workflow</h1><p>{usuario.nome} · {usuario.login}</p>
    <PermissoesCodex />
    {estado && estado.status !== "desconectado" && estado.disponivel ? <form method="post" action="/connect/authorize">
      {campos.flatMap(nome => parametros.getAll(nome).map((valor, i) => <input key={`${nome}-${i}`} type="hidden" name={nome} value={valor} />))}
      <input type="hidden" name="__RequestVerificationToken" value={csrf} />
      <input type="hidden" name="versao" value={estado.versao || ""} />
      <label>Senha atual<input name="senha" type="password" autoComplete="current-password" required maxLength={256} /></label>
      <div className="codex-actions">
        <button className="primary-button" name="decisao" value="autorizar" disabled={!csrf}>Autorizar conexão</button>
        <button name="decisao" value="cancelar" formNoValidate disabled={!csrf}>Cancelar</button>
      </div>
    </form> : estado ? <p>Habilite a conexão no seu cadastro e reinicie a autorização pelo Codex.</p> : <p role="status">Carregando…</p>}
    {parametros.has("erro") && <p role="alert">Não foi possível autorizar. Confira a senha e o vínculo no seu cadastro.</p>}
    {erro && <p role="alert">{erro}</p>}
    <a href="/#helper">Voltar para minha conta</a>
  </section></main>;
}
