# Codex no cadastro do usuário

O vínculo fica no formulário **Usuários → Editar**, junto ao e-mail e à senha. O próprio usuário também encontra o mesmo controle em **Helper → Minha conta**. Não há nova aba de configurações. O prompt consolidado está em [prompts/vinculo-codex.md](prompts/vinculo-codex.md).

## Conectar

1. Salve o cadastro do usuário. Entre no Grav8Workflow com essa conta.
2. Clique no botão **Vincular Codex**, com a marca do ChatGPT. Um modal apresenta as permissões e pede sua senha atual. Clique em **Continuar**. O estado será **Aguardando autorização no Codex**, sem mostrar conexão fictícia.
3. O modal apresenta endereço MCP e client_id copiáveis para a configuração no Codex, com instrução de autenticar. Os comandos ficam recolhidos em **Configuração pelo terminal** como alternativa. Exemplo local:

```powershell
codex mcp add grav8 --url http://localhost:5080/mcp --oauth-client-id grav8-codex
codex mcp login grav8
```

4. No navegador, entre no Grav8Workflow se necessário, confira o usuário e autorize com sua senha atual. O estado só passa a **Conectado** quando houver credencial válida emitida. Voltar à janela atualiza o estado; recarregar também funciona.
5. No Codex, peça explicitamente a consulta ou criação. Para retomar outra conversa, informe número/título do chamado. Nenhum histórico de conversa é importado automaticamente.

O cliente é pré-registrado e público, com callback loopback nativo e porta variável conforme RFC 8252. Não há registro dinâmico irrestrito. O nome Codex identifica a integração; não comprova a identidade de uma conta OpenAI nem vincula o login OpenAI ao banco. A identidade usada nas ações é a conta Grav8Workflow autenticada e autorizada. Não cole senha ou token no chat. A instalação/configuração do Codex de cada pessoa ainda é necessária.

O botão não é um login social com a OpenAI. Não foi identificada na documentação consultada uma URL pública para instalar e autorizar automaticamente um servidor MCP arbitrário a partir de um site. Links de plugins dependem de um plugin previamente publicado; os deep links de MCP Apps não substituem a instalação/consentimento. O projeto ainda não tem plugin publicado. A autorização de acesso aos dados ocorre no próprio Grav8Workflow após iniciada pelo cliente Codex. Não há redirecionamento inventado nem geração de tokens fora do fluxo PKCE.

A marca local `frontend/public/brand/openai.svg` foi obtida de [openai.com/favicon.svg](https://openai.com/favicon.svg), sem modificar o desenho. Ela identifica o serviço conectado, sem indicar parceria ou aprovação oficial. O modal usa também a marca própria do Grav8Workflow e ícones Lucide já instalados.

## Contrato e limites

- MCP Streamable HTTP stateless em `/mcp`, autenticado exclusivamente por bearer emitido pelo OAuth local. Cookie de navegador não autoriza ferramentas; token MCP não abre sessão nem administra `/api`.
- Ferramentas: `consultar_destinos` (até 100 quadros/500 listas), `buscar_chamados` (até 20 identificações), `consultar_chamado` (descrição sob demanda) e `criar_chamado_com_card`. Respostas compactas e busca sob demanda evitam enviar toda a base ao modelo.
- Criar recebe `entrada`: `requisicaoId` UUID, `quadroId`, `listaId`, `versaoQuadro`, `titulo` e `descricao`. Consulte destinos antes. Reutilize exatamente a mesma entrada/UUID ao repetir uma operação cuja resposta se perdeu; UUID já usado com outro conteúdo é recusado. Para uma nova intenção, gere outro UUID.
- Chamado é a fonte; o card referencia-o. Criação/histórico/ordenação usam os serviços dos módulos e uma transação compartilhada. Erro na lista/card reverte também o chamado. Status inicial permanece Aberto; não há ligação automática de coluna e status.
- A identidade nunca vem de um `usuarioId` escolhido pelo modelo. Cada operação verifica usuário ativo, vínculo, security stamp e permissões atuais da área/quadro. Não há ferramentas de excluir, alterar usuários/permissões, upload ou executar comandos.
- Cada usuário mantém uma autorização vigente; uma nova autorização substitui a anterior. O próprio usuário e administradores podem revogar; só o próprio usuário pode habilitar/consentir.
- OAuth Authorization Code com PKCE **S256 obrigatório**, código de dois minutos e uso único, audiência `/mcp`, access token de cinco minutos e renovação rotativa por até sete dias. Replay de código/refresh revoga a família. Grant expira em sete dias, sem prolongamento indefinido.
- Tokens de referência opacos, payloads criptografados no armazenamento do OpenIddict e validação de token/autorização no banco a cada requisição. Revogação, desativação e mudança de security stamp bloqueiam o uso sem aguardar expiração. Alterações sensíveis no cadastro já mudam esse stamp.
- Gestão e consentimento exigem cookie/CSRF; habilitar e consentir também exigem senha com bloqueio por tentativas existente. Antes da autenticação há cota de 120 requisições/minuto/IP em `/mcp` e `/connect`, incluindo erros de protocolo (`Codex:LimiteIpPorMinuto`, de 1 a 1000). Depois da autenticação, MCP limita 60 chamadas/minuto/usuário; OAuth/gestão reutilizam limite de login. Cotas HTTP são por instância; criação limitada no SQL a dez operações por cinco minutos/usuário, inclusive entre instâncias. Corpo máximo de 64 KiB, origens arbitrárias recusadas, sem CORS amplo.
- `EventosCodex` registra autor, alvo, ação e data; `OperacoesCodex` guarda hash da entrada e IDs criados para idempotência. Não grava conversa, senha ou token em auditoria. `UltimoUsoEm` é atualizado nas ferramentas. Logs OpenIddict estão em Warning para evitar diagnóstico de mensagens sensíveis em Information.

## Ambientes e publicação

Dependências fixadas: **OpenIddict.AspNetCore/EntityFrameworkCore 7.10.1** e **ModelContextProtocol.AspNetCore 2.4.0**, compatíveis com net10.0; lockfile atualizado. Migration **20261203234105_VinculoCodexOAuth** cria tabelas de protocolo, vínculos, eventos e operações, sem modificar dados existentes. Antes de iniciar outra instalação:

```powershell
dotnet restore --locked-mode
dotnet ef database update --project src/Grav8Workflow --configuration Release
```

Development está habilitado para API `http://localhost:5080/`, interface Vite `http://127.0.0.1:5173/`, retorno `http://127.0.0.1/callback` e certificados de desenvolvimento locais persistidos pelo OpenIddict. O Vite encaminha `/api` e `/connect`. Ao testar o frontend compilado na própria API, sobrescreva `Codex__InterfaceDesenvolvimento` com string vazia. Não use certificados de desenvolvimento em produção.

Por padrão **produção fica desabilitada**. Configure via ambiente/secrets:

| Chave | Valor necessário |
| --- | --- |
| `Codex__Habilitado` | `true` somente após preparar a infraestrutura |
| `Codex__Emissor` | Origem pública HTTPS fixa, com `/` final, por exemplo `https://workflow.exemplo.com/` |
| `Codex__Retornos__0` | Callback exato exibido pelo Codex; exemplo de cliente nativo estável `http://127.0.0.1/callback` |
| `Codex__InterfaceDesenvolvimento` | Vazio/ausente fora de Development |
| `Codex__CertificadoCaminho` | PFX privado persistente, fora de wwwroot/repositório, com chave para assinatura e criptografia |
| `Codex__CertificadoSenha` | Senha do PFX em secret |

Configure também `AllowedHosts`, HTTPS, SQL e diretórios privados, conta de serviço restrita e backups das chaves/certificados. Homologação deve ter banco e certificado próprios. HTTP no emissor só é aceito em loopback Development. Configuração habilitada e incompleta falha fechada. Desabilitar `Codex__Habilitado` e reiniciar fecha MCP, OAuth e descoberta; gestão continua disponível para revogar vínculos.

Esta implementação não inclui MFA, WAF, detecção externa de intrusão, gestão automática de certificados, auditoria de segurança independente ou configuração de proxy/rede. A hospedagem e o domínio continuam pendentes. Se usar proxy, configure encaminhamento confiável de HTTPS/host conforme a infraestrutura; não confie indiscriminadamente em headers encaminhados. Não foi feita publicação na internet nem autorização de uma instalação real do Codex nesta tarefa.

## Verificar

```powershell
dotnet build src/Grav8Workflow -c Release -o artifacts/codex-api
npm --prefix frontend run build
node tests/codex/check.cjs
```

A suíte usa somente `Grav8Workflow_IdentityChecks` já migrado, SQL Express e administrador configurado em User Secrets, sem imprimir suas credenciais. Requer Playwright/Microsoft Edge; `PLAYWRIGHT_MODULE` pode indicar a instalação do Playwright. Fixtures permanecem apenas no banco isolado. Resultados e limitações em [VALIDACAO.md](VALIDACAO.md).

Fontes: [Codex MCP/OAuth](https://learn.chatgpt.com/docs/extend/mcp?surface=app), [OpenIddict](https://documentation.openiddict.com/guides/getting-started/creating-your-own-server-instance.html), [SDK MCP C#](https://github.com/modelcontextprotocol/csharp-sdk).
