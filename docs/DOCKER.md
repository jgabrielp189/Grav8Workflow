# Docker e hospedagem do Grav8Workflow

## Estrutura

Uma VM Linux **Intel/AMD x64**, preferencialmente com 8 GB de RAM, executa:

| Serviço | Função | Portas públicas |
| --- | --- | --- |
| `caddy` | HTTPS automático e proxy | 80 e 443 |
| `app` | ASP.NET Core + React já compilado | Nenhuma |
| `sql` | SQL Server 2022 Express CU28 | Nenhuma |

`prepare`, `initialize` e `migrate` são tarefas explícitas de preparação; `backup` é tarefa temporária. Não são serviços permanentes. Não há Node.js, SDK .NET ou Vite na imagem final. O processo web executa como usuário `app` (UID 1654), com filesystem somente leitura, sem capabilities e com diretório temporário limitado. Arquivos privados ficam fora de wwwroot.

Imagens: `node:24-bookworm-slim` somente no build, `mcr.microsoft.com/dotnet/sdk:10.0-noble` somente no build, `mcr.microsoft.com/dotnet/aspnet:10.0-noble` no runtime, SQL `2022-CU28-ubuntu-22.04` e Caddy `2.11.9-alpine`. Node/.NET usam a linha estável escolhida, recebendo patches ao reconstruir com `--pull`; os pacotes npm/NuGet continuam fixados por lockfiles. SQL Express 2022 tem limite de 10 GB por banco; anexos ficam em disco e não entram nessa cota. Não use imagem ARM nem edição Developer em produção.

Versões efetivamente executadas nesta preparação: Node **24.23.0**, ASP.NET/.NET Runtime **10.0.15**, Caddy **2.11.9**, age **1.1.1** (pacote Ubuntu). O SQL Express do Windows está na linha 2022 (16.x), compatível com o destino 2022 CU28; nenhum dado dele foi transferido nesta tarefa.

## Primeira instalação na VPS

Instale Docker Engine e o plugin Compose **2.24.4 ou posterior** seguindo a [documentação oficial para Ubuntu](https://docs.docker.com/engine/install/ubuntu/). O override local usa `!override`. Clone o repositório privado por SSH em diretório acessível apenas ao administrador. Não dê acesso ao Docker a usuários comuns: ele equivale a acesso administrativo ao servidor.

```bash
cp .env.example .env
```

Edite `.env`: `GRAV8_HOST` e `GRAV8_ALLOWED_HOSTS` devem ser seu domínio, por exemplo `workflow.suaempresa.com.br` (sem https/caminho). Aponte o DNS para a VM e libere TCP 80/443 no firewall do provedor. SSH deve ficar restrito a IPs administrativos ou VPN, com chave e sem login root/senha. Ative MFA na conta da hospedagem. Não publique 1433 ou 8080. Uma camada adicional de proxy/CDN exige revisão explícita dos IPs confiáveis; inicialmente use DNS direto.

```bash
docker compose config --quiet
docker compose build --pull app
docker compose --profile setup run --rm --no-deps prepare
docker compose --profile setup run --rm initialize
docker compose --profile setup run --rm migrate
docker compose up -d app caddy
docker compose ps
```

O build restaura os dois lockfiles, compila TypeScript/React e publica .NET Release. Caddy só inicia após o probe da aplicação passar. A API pode continuar viva se o banco cair; `/api/health` é independente de autenticação/banco e `/api/health/database` informa o banco separadamente.

`prepare` cria senhas aleatórias, connection strings e PFX privado de identidade em **deploy/secrets**, sem imprimir valores. Recusa diretório não vazio e nunca regenera segredos existentes. O diretório é 0700 e os arquivos 0600 no Linux, com proprietário compatível com cada container (app 1654; segredo SA 10001). Isso é necessário porque Compose local preserva o dono dos arquivos montados e não aplica `uid/gid/mode` como o Swarm. Em Windows, proteja o diretório também pelas ACLs NTFS; o alvo de hospedagem é Linux.

Consulte `deploy/secrets/admin_login` e `admin_password` apenas em terminal privado para o primeiro login. Altere imediatamente a senha pelo cadastro. Não cole esses valores em chats, Git, capturas ou logs. A senha inicial permanece protegida no arquivo e não redefine um usuário já cadastrado.

`initialize` cria somente `Grav8Workflow`, os logins `grav8_app` e `grav8_migrations` e seus usuários. A aplicação recebe leitura/escrita, sem `db_owner` ou papel de servidor; a credencial de migrations é diferente, com `db_owner` somente nesse banco. SA fica restrito ao SQL/bootstrap/backup. A aplicação não monta a credencial SA nem a de migrations. Repetir initialize/migrate é permitido e não troca senhas; **não regenere arquivos para um SQL já inicializado**.

O certificado PFX gerado protege o key ring no Linux, não é o certificado HTTPS do site. Ele vence em um ano: registre a data e planeje rotação preservando as chaves/certificados anteriores. Não substitua o arquivo em uso sem plano de recuperação. HTTPS público é emitido/renovado separadamente pelo Caddy e requer DNS/portas corretos. `Codex`/MCP fica desativado nessa publicação inicial, até adaptar/configurar a conexão do ChatGPT e seus callbacks.

## Persistência e ambientes

Volumes nomeados preservam banco (`sql_data`), fotos/anexos/chaves (`app_data`) e certificados/configuração Caddy (`caddy_data`, `caddy_config`). `docker compose down` não remove esses volumes. **Nunca use `down -v`, prune de volumes ou exclusão de volumes em produção.** A imagem não contém dados nem senhas.

O SQL Express já usado no Windows não é alterado nem migrado automaticamente. A stack cria um banco novo. Se houver dados reais a transportar, faça backup/restauração do banco e copie os anexos correspondentes em uma janela controlada; não misture tabelas de um ambiente com arquivos de outro.

As chaves de desenvolvimento do Windows protegidas por DPAPI não podem ser simplesmente reutilizadas no Linux. Na primeira migração para produção, use o novo key ring/PFX e faça novo login; preserve usuários/senhas pelo banco e revogue sessões/autorizações antigas conforme a janela de migração. A recuperação de uma instalação Docker já existente, por outro lado, deve restaurar o key ring e o PFX originais juntos.

Produção usa `GRAV8_ENVIRONMENT=Production`. Para homologação, use outro checkout, `.env`, segredos, domínio e volumes; configure `GRAV8_PROJECT` diferente e outra sub-rede/IPs. Não suba duas stacks com os mesmos endereços ou ambas disputando 80/443 na mesma VM; um proxy compartilhado para dois ambientes é configuração adicional. Desenvolvimento pelo Visual Studio permanece inalterado.

O proxy tem IP fixo `172.30.8.2`, a aplicação `172.30.8.3`, rede `172.30.8.0/28`, configuráveis em `.env`. O backend aceita X-Forwarded-For/Proto de **um salto e somente desse proxy**. Não habilita confiança global em headers; o Caddy substitui os headers enviados pelo cliente. `localhost` é permitido internamente para o healthcheck; o site público continua selecionado pelo domínio do Caddy.

Segredos são arquivos montados em `/run/secrets`, carregados por KeyPerFile (nomes com `__` representam `:`), com prioridade sobre ambiente/JSON; PFX não é interpretado como configuração de texto. Docker Compose local **não criptografa esses arquivos no host**. Restrinja acesso à VM, ao diretório e ao daemon. A conexão SQL usa TLS com certificado autoassinado aceito **somente na rede Docker privada**; para separar o banco em outro servidor, configure certificado SQL validável e remova TrustServerCertificate.

## Backup externo e recuperação

Em um computador seguro **fora da VPS**, instale [age](https://github.com/FiloSottile/age) e gere uma chave:

```bash
age-keygen -o grav8-backup.key
```

Guarde a chave privada em dois locais seguros. Coloque **somente a chave pública** `age1...` em `GRAV8_BACKUP_RECIPIENT` do `.env`. Instale/configure `rclone` na VPS com uma conta de armazenamento externo de permissão limitada e proteja suas credenciais. A chave privada age não deve ficar na VPS.

```bash
bash deploy/backup.sh backup-remoto:grav8workflow
```

A rotina exige destino externo; pausa a API para manter banco e arquivos coerentes, cria backup SQL nativo com CHECKSUM e RESTORE VERIFYONLY, reúne o .bak, anexos, key ring, segredos e certificados Caddy, comprime e criptografa com age. Remove o .bak temporário somente após criptografia bem-sucedida, reinicia a API e envia o arquivo cifrado por `rclone copyto`. Há breve indisponibilidade e a API é reiniciada também em caso de erro. Falha na cópia externa termina com erro e mantém a cópia cifrada local para repetir o envio. O tar não copia os MDF/LDF vivos.

Agende diariamente e monitore o resultado; para um uso inicial essa política pode perder até um dia de alterações. Defina retenção conforme o volume (por exemplo, 7 diários e 4 semanais), acompanhe espaço livre e teste restauração regularmente. Não considere snapshot da VM ou cópia no mesmo disco como backup externo. A sincronização externa depende da conta configurada; não há conta/cloud contratada pelo projeto.

Em recuperação, use VM/volumes novos e confirme a origem do backup. **Não extraia nem restaure sobre uma instalação ativa.** Em computador seguro:

```bash
age -d -i grav8-backup.key backup.tar.gz.age | tar -tzf -
```

Para recuperação efetiva, extraia em diretório privado isolado (0700). O arquivo contém `sql/backups/*.bak`, `data/`, `bootstrap/` e `caddy-data/`. Reponha `bootstrap/` como deploy/secrets, mantendo donos/permissões, e restaure app_data e caddy_data com a stack parada. Inicie SQL, execute initialize com os segredos recuperados, copie o .bak para o SQL e faça RESTORE DATABASE para os caminhos de dados do container. Ao restaurar em servidor SQL novo, religue os usuários aos novos logins:

```sql
USE [Grav8Workflow];
ALTER USER [grav8_app] WITH LOGIN = [grav8_app];
ALTER USER [grav8_migrations] WITH LOGIN = [grav8_migrations];
```

Execute migrate, inicie app/caddy e confira login, chamados, fotos e download de anexos antes de trocar o DNS. Preservar key ring e PFX juntos é necessário para descriptografar os dados protegidos. SQL RESTORE/extração de volumes são operações de recuperação administrativas e devem ser conferidas antes da execução; não são feitas automaticamente pelo startup.

## Atualizações

Faça backup externo antes de atualizar. Use tags próprias de imagem por versão em `GRAV8_IMAGE`, mantendo a anterior disponível. Reconstrua com `docker compose build --pull app`, pare app, execute `docker compose --profile setup run --rm migrate` e depois `docker compose up -d app caddy`. Confira saúde, login e fluxos principais. Nunca inclua segredos no build. Em migração incompatível, rollback pode exigir também restauração do backup; trocar só a imagem não desfaz schema.

Quando alterar o Caddyfile, aplique com `docker compose exec caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile`. O proxy configura nosniff, proteção contra enquadramento e política no-referrer, preservando o sigilo de URLs de autorização. A política CSP cobre frames/base/objects; não substitui a sanitização nem constitui uma política completa de scripts.

Logs são limitados a três arquivos de 10 MB por serviço. Não habilite logs de dados sensíveis do EF nem logs detalhados OAuth em produção. Monitore disco, saúde, certificado, backup e atualizações do sistema/Docker/imagens. Uma VM única não oferece alta disponibilidade. O orçamento de R$100 depende do provedor, câmbio, domínio e tamanho de anexos/backups; nenhum recurso foi contratado.

## Validação local antes de hospedar

No Docker Desktop com engine Linux x64, configure variáveis públicas no terminal (`GRAV8_HOST=localhost:8443`, `GRAV8_ALLOWED_HOSTS=localhost`) ou em `.env`, execute build/prepare/initialize/migrate acima **sempre com `-p grav8workflow-check`** e depois:

```bash
docker compose -p grav8workflow-check -f compose.yaml -f compose.local.yaml up -d app caddy
node tests/docker/check.cjs
```

Em PowerShell, atribua `$env:GRAV8_HOST='localhost:8443'` e `$env:GRAV8_ALLOWED_HOSTS='localhost'`. O override publica **somente 127.0.0.1:8443**, com certificado de CA local do Caddy, não reconhecido automaticamente pelo navegador. Os testes ignoram a validação dessa CA **apenas nesse endereço local**; não desabilite validação de certificados em produção. Para navegação manual, confie na CA local de teste conforme a política da sua máquina ou use domínio/HTTPS público válido.

A suíte precisa de Playwright/Edge (`PLAYWRIGHT_MODULE` pode indicar a instalação). Ela cria dados só no SQL Docker do projeto de teste, recria o container app e interrompe/reinicia SQL para testar indisponibilidade. Não remove volumes nem acessa o banco do Windows. Veja resultados efetivos em [VALIDACAO.md](VALIDACAO.md).

`node tests/docker/prepare.cjs` verifica permissões/recusa de sobrescrita em volume Linux temporário e os papéis SQL; `node tests/docker/backup.cjs` valida criptografia, decifragem e restauração real em banco temporário. A chave age de teste fica em artifacts, nunca é uma chave de produção. O envio rclone para uma conta externa e a recuperação de uma VM inteira ainda dependem da infraestrutura escolhida.

Fontes: [ASP.NET em containers](https://learn.microsoft.com/en-us/dotnet/core/compatibility/containers/8.0/aspnet-port), [SQL Server em containers](https://learn.microsoft.com/en-us/sql/linux/sql-server-linux-docker-container-configure), [HTTPS Caddy](https://caddyserver.com/docs/automatic-https).
