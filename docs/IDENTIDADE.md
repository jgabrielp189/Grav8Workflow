# Identidade e autenticação

ASP.NET Core Identity EF **10.0.15**, MailKit **5.0.0**, SQL Server e DbContext compartilhado. Senhas usam o hasher salgado do Identity; cookies são HttpOnly, SameSite=Lax e Secure fora de Development. Sessões expiram em oito horas, sem renovação deslizante. Não há token de acesso em localStorage.

## Preparação e secrets

Aplique migrations antes de iniciar: `dotnet ef database update --project src/Grav8Workflow --configuration Release`. O bootstrap é executado na inicialização, de forma idempotente, em transação. Sem banco disponível, a API inicia e os endpoints dependentes retornam indisponibilidade; não existe acesso alternativo.

Configure `Provisionamento:Administradores:0:Login`, `:Senha`, `:Email` (opcional), depois os mesmos campos no índice `1`. Cada conta é criada somente se o login ainda não existir. Não use o bootstrap para redefinir senha ou promover uma conta existente. Os dois administradores solicitados já estão configurados nos User Secrets desta máquina.

Para inserir uma senha sem gravá-la no histórico do terminal ou mostrá-la no console, em PowerShell 7:

```powershell
$segredo = Read-Host 'Senha inicial' -AsSecureString
$valor = [System.Net.NetworkCredential]::new('', $segredo).Password
@{ 'Provisionamento:Administradores:0:Senha' = $valor } |
    ConvertTo-Json -Compress |
    dotnet user-secrets set --project src/Grav8Workflow
Remove-Variable valor, segredo
```

Login e e-mail podem ser configurados com `dotnet user-secrets set CHAVE VALOR --project src/Grav8Workflow`. User Secrets ficam fora do repositório, mas não são um cofre criptografado; restrinja o acesso ao perfil do Windows. Em hospedagem, use o gerenciador de secrets ou variáveis `Provisionamento__Administradores__0__Login`, `...__Senha`, `...__Email`. Não versionar nem imprimir essas configurações.

## Envio real de e-mail

Configure por User Secrets em desenvolvimento e secrets/ambiente na hospedagem:

| Chave | Configuração |
| --- | --- |
| Email:Host | Servidor SMTP do provedor |
| Email:Porta | 587 com StartTls, ou a porta informada pelo provedor |
| Email:Seguranca | StartTls (padrão) ou SslOnConnect para TLS desde a conexão |
| Email:Remetente | Endereço autorizado para envio |
| Email:Usuario | Credencial SMTP, quando exigida |
| Email:Senha | Segredo SMTP, fora dos arquivos versionados |

Variáveis usam `__`, por exemplo `Email__Host`. Não desabilitar validação de certificado. Nenhum provedor real está configurado nesta máquina. Sem configuração, a interface informa a pendência e o endpoint retorna 503, sem simular envio. Se o provedor configurado falhar durante uma solicitação, o código é invalidado e a resposta pública continua genérica para evitar revelar contas; o log registra somente o tipo da falha. Verifique o serviço de e-mail quando não houver entrega.

Após entrar com senha, abra **Helper → Minha conta** e solicite a verificação de e-mail. Depois de confirmar o código recebido, poderá usar **Entrar com código por e-mail**. E-mails não verificados, desconhecidos, inativos ou bloqueados não recebem código de login; a resposta tem o mesmo formato. Ramon pode entrar com senha sem cadastrar e-mail.

Códigos têm seis dígitos gerados com RNG criptográfico, expiração de cinco minutos, no máximo cinco tentativas, reenvio após 60 segundos e consumo atômico único. Novo envio invalida o desafio anterior. O banco guarda hash salgado, nunca o código original. A confirmação de e-mail inclui token protegido do Identity. Nunca habilite logs de conteúdo SMTP ou dados sensíveis do EF.

## Autorização e sessões

- Somente administradores gerenciam usuários; não há cadastro público. Login aceita identificador de 3 a 64 letras, números, ponto, hífen ou sublinhado. E-mail é opcional, único sem distinguir maiúsculas. Senha inicial: pelo menos oito caracteres, minúscula e número.
- Usuários comuns recebem consulta/criação na área Geral. Administradores têm acesso às áreas ativas. A matriz detalhada por área continua pendente. Responsáveis devem ser usuários ativos vinculados à área; registros antigos permanecem referenciados.
- Alterações de ativo, perfil, login, e-mail e senha atualizam o security stamp e revogam sessões e códigos pendentes. Desativar não exclui o usuário nem seus vínculos. O último administrador ativo é protegido em transação e lock exclusivo SQL.
- Logout revoga a sessão no servidor, impedindo reutilização de cópia do cookie. APIs validam sessão, ativo e stamp em cada requisição.
- Cinco falhas de autenticação bloqueiam por dez minutos. Limites padrão por IP: 20 tentativas de login/minuto e cinco solicitações de código/cinco minutos. A aplicação retorna 429 ao exceder. Não habilitar confiança irrestrita em cabeçalhos de proxy; configure proxies confiáveis conforme a hospedagem.
- Operações mutáveis `/api` exigem token CSRF no cabeçalho `X-CSRF-TOKEN`, obtido de `GET /api/auth/csrf` com o cookie correspondente. O frontend solicita token atualizado após mudanças de identidade. Permissões sempre são verificadas também no backend.

## Data Protection e publicação

O key ring persiste em `private-storage/{Ambiente}/identity-keys`, fora de wwwroot. Configure `Identidade__KeyRingDiretorio` para armazenamento privado persistente e inclua-o no backup. No Windows, chaves são protegidas por DPAPI da identidade do processo. Use a mesma conta de serviço e permissões restritas; outra conta não poderá descriptografar esse key ring.

Opcionalmente configure `Identidade__CertificadoCaminho` e `Identidade__CertificadoSenha` via secrets para proteger as chaves por certificado PKCS#12. Em produção fora do Windows, o certificado é obrigatório nesta implementação. Preserve o certificado e sua chave privada de forma segura. Em múltiplas instâncias, será necessário key ring compartilhado e certificado acessível às instâncias. Em Linux Development, o diretório tem permissão 0700.

Use HTTPS em homologação/produção. Cookies são Secure nesses ambientes e HSTS/redirect já estão habilitados. Configure certificados, AllowedHosts, conexão SQL e armazenamento próprios. Usuários devem ter a preferência de senha inicial alterada por um administrador se necessário; não há fluxo público de recuperação de senha nesta entrega.

## Verificações

`tests/identity/check.cjs` executa testes de API, SMTP local em memória e UI Edge headless contra **Grav8Workflow_IdentityChecks**, sem modificar contas do banco de uso. Requer SQL Express, sqlcmd, o build Release, frontend compilado, administradores nos User Secrets e Playwright disponível pelo módulo indicado em `PLAYWRIGHT_MODULE` (ou instalado externamente). Portas 5086 e 4025 precisam estar livres.

```powershell
$env:ConnectionStrings__Workflow = 'Server=.\SQLEXPRESS;Database=Grav8Workflow_IdentityChecks;Integrated Security=True;TrustServerCertificate=True;Connect Timeout=3'
dotnet ef database update --project src/Grav8Workflow --configuration Release
Remove-Item Env:ConnectionStrings__Workflow
node tests/identity/check.cjs
```

O script recusa seleção de outro banco por configuração: o nome de teste é fixo. Ele mantém fixtures exclusivamente nesse banco separado. Não registra senhas nem códigos e não envia mensagens à internet. A permissão `Email:PermitirLocalSemTls=true` só é aceita em Development com destino loopback, exclusivamente para esse SMTP local. A aplicação de uso permanece com envio real pendente.
