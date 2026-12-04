# Helpers, pesquisa no quadro e perfil

## Decisões

- Não existia cadastro persistido de projetos ou helpers. O Helper anterior era um conjunto de orientações fixas no frontend. Nenhuma tabela anterior foi removida ou convertida.
- O módulo `Helpers` possui projetos vinculados a uma área de trabalho. Consulta usa a permissão de consulta da área; criação de projeto/helper, edição, comentários e anexos usam a permissão de criação da área. Administradores seguem as regras existentes de acesso às áreas ativas.
- A migration `20261204202245_HelpersPorProjeto` cria Projetos, Helpers, ComentariosHelpers e HistoricoHelpers. Acrescenta HelperId opcional aos metadados de anexos e mantém os vínculos de chamados/cards, com constraint exigindo exatamente um proprietário. Arquivos continuam no armazenamento privado existente.
- Conteúdo formatado é sanitizado pelo mesmo serviço dos cards. Edição usa rowversion, rejeitando alterações concorrentes com HTTP 409. Criação e comentários têm identificadores estáveis no frontend e índices que impedem duplicações em reenvios. Histórico e operação são gravados juntos.
- O Helper reutiliza editor, seletor/envio, compressão, visualização de imagens, controles de vídeo, download e exclusão de anexos. Os formatos e limites são os mesmos dos chamados. Não cria chamados ou cards auxiliares para guardar seu conteúdo.
- Pesquisa do quadro filtra apenas a cópia visual dos cards já carregados: título e número do chamado. Listas e posições permanecem intactas. Arraste e ações de movimentação/reordenação ficam bloqueados durante a pesquisa, inclusive no modal. Limpar o campo restaura a visualização e os controles.
- Criar card permite selecionar chamado, área, quadro e lista ativa. Chamado específico restringe a área à sua origem; quadros/listas são filtrados em cascata. O backend revalida área, acesso ao chamado, edição do quadro e lista. O bloqueio transacional por quadro e o índice único quadro/chamado retornam o card existente em reenvios, inclusive arquivado, sem criar outro. O destino existente não é movido silenciosamente. O link de resultado abre quadro e modal do card.
- O avatar do cabeçalho abre menu com Editar meu perfil; clique externo e Escape fecham o menu. O perfil reutiliza o formulário de usuários, foto e recorte, vínculo Codex e verificação de e-mail. O endpoint próprio ignora alterações de perfil administrativo e situação; alterar login/e-mail/senha exige senha atual. Nome pode ser alterado sem redefinir acesso. As sessões são renovadas ao salvar o próprio perfil; regras de revogação existentes permanecem.

## Execução

Em outro ambiente, antes de executar a nova versão:

```powershell
dotnet ef database update --project src/Grav8Workflow --configuration Release
```

No Docker, após atualizar a imagem, use o serviço `migrate` conforme DOCKER.md. Na transferência pendente para o VPS, restaure primeiro o banco de origem e aplique as migrations da nova versão. Não inicialize produção com um banco vazio para substituir os dados existentes.

## Verificações

Suíte: `tests/workflow-adjustments/check.cjs`. Requer uma publicação em `artifacts/workflow-check-api`, SQL Express local e Playwright (variável PLAYWRIGHT_MODULE para uma instalação existente). Cria banco aleatório `Grav8Workflow_Adjustments_*`, credenciais temporárias e armazenamento isolado em artifacts. Não acessa o banco de desenvolvimento e não exclui bancos ao terminar.

Aplicação local da migration: backup SQL nativo COPY_ONLY com CHECKSUM e RESTORE VERIFYONLY antes da alteração. Quantidades antes/depois: 3 usuários, 1 chamado, 1 card e 0 anexos. O backup ficou no diretório Backup da instância SQL, com prefixo Grav8Workflow_AntesHelpers. A pasta retornada por InstanceDefaultBackupPath é normalizada para aceitar caminhos sem barra final.

A publicação restaura npm, verifica TypeScript, compila React e .NET Release. Helper e editor são carregados sob demanda para manter o pacote inicial menor. Compilação/publicação concluíram sem avisos após encerrar o Vite que bloqueava o arquivo nativo do bundler no Windows.
## Resultado efetivo — 04/12/2026

- Migration criada, revisada e aplicada em desenvolvimento, após backup verificado. EF confirmou ausência de alterações de modelo sem migration.
- Backend Release, frontend TypeScript/Vite e publicação integrada passaram. npm ci restaurou os pacotes e npm audit não encontrou vulnerabilidades nessa execução.
- API em SQL Server real isolado: projetos, criação/consulta/edição/pesquisa de helpers, isolamento por projeto, HTML sanitizado, conflito de versão, comentários sem duplicação, upload/download privado de imagem, bloqueios de acesso, criação de card com vínculo único em reenvios simultâneos e proteção dos campos administrativos no perfil próprio.
- Interface automatizada no Microsoft Edge: filtro de cards por título e número, restauração ao limpar, ausência de alteração das posições ocultas, arraste com mouse após limpar, criação de helper com texto formatado, comentário, envio de imagem e vídeo WebM válido, reprodução de vídeo, persistência após recarregar, modal de destino do chamado e abertura do card, foto com recorte e atualização de nome no cabeçalho.
- Larguras verificadas: 320, 375, 768, 1024 e 1440 pixels CSS. Teste adicional com emulação de toque a 375 pixels, incluindo abertura do card filtrado sem ação de mover e perfil com foto persistida. Capturas ficam em artifacts/workflow-adjustments.
- Chrome, Firefox, Safari, dispositivos físicos e teclado virtual real não foram verificados nesta execução. O teste com toque é emulação no Edge, não um teste em Android/iOS físicos.
- O teste de vídeo usa ffmpeg apenas para gerar uma amostra de QA: configure FFMPEG_PATH se o binário do Playwright não estiver no caminho padrão. A aplicação não depende de ffmpeg.
- A publicação no VPS e a transferência definitiva do banco/arquivos continuam pendentes. Não houve conexão nem alteração no VPS nesta tarefa.
