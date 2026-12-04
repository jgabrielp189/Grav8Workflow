# Revisão de alinhamento da interface — 04/12/2026

## Causas corrigidas

- Regras gerais e regras específicas de controles competiam entre si: botões tinham alturas diferentes de campos e filtros. A altura compartilhada é 44 pixels, com espaçamentos de campo de 8 pixels e grupos de 16 pixels. A borda do campo de pesquisa faz parte da altura total; os controles internos respeitam esse limite. Rótulos, checkboxes, campos de data e ícones receberam regras próprias coerentes.
- A marca disputava largura com as ações no celular e quebrava Grav8 em duas linhas. A marca permanece inteira, a navegação passa para duas linhas quando necessário e Sair mantém ícone, nome acessível e tooltip nas telas pequenas. O cabeçalho de desktop só usa uma linha quando há espaço.
- Barras de pesquisa e ações tinham botões soltos, espaçamentos divergentes e labels com tipografia diferente. As ações de chamados foram agrupadas, e o título/projeto e a busca do Helper têm linhas com funções claras. Botões de linhas e listas preservam alinhamento à esquerda.
- O layout das ações de formulário estava definido no CSS da conexão Codex e não atendia os demais módulos. Formulários e modais compartilham Flexbox, espaçamento e quebra por botão inteiro, evitando rótulos apertados e botões de alturas diferentes.
- Modais rolavam o cabeçalho junto com o conteúdo e os rodapés sticky com deslocamento negativo podiam cobrir campos. O componente Modal agora separa cabeçalho e conteúdo rolável. O formulário de chamado segue o mesmo comportamento, com ações no fluxo normal. O recorte em orientação horizontal usa Grid, mantendo a prévia e os controles lado a lado.
- O menu de perfil podia sair pela borda esquerda. Ele usa o Popover nativo, com posicionamento limitado à área visível, compartilhado com o popover de avatares. Clique externo, Escape e redimensionamento continuam fechando o menu. Nenhuma camada adicional de autorização foi introduzida.
- Os formulários de usuário/perfil agrupam nome/login e e-mail/senha em colunas quando há espaço. Situação e perfil administrativo usam um grupo próprio; foto, formulário e verificação de e-mail possuem espaçamento entre seções. Campos não herdam o peso visual dos labels.
- Cards usam Grid para separar conteúdo, puxador e responsáveis. Capas não dependem mais de margens negativas; arrastar continua restrito ao puxador. A rolagem horizontal permanece dentro do quadro.
- O deslocamento necessário para foco/âncoras é calculado a partir da altura real do cabeçalho com ResizeObserver, em vez de offsets fixos. Alertas de descarte recebem foco quando abertos, inclusive com o modal rolado.

## Telas e estados inspecionados

Microsoft Edge 158.0.4370.45 no Windows, executado com Playwright. Foram renderizadas e capturadas as telas reais, com conferência visual de capturas representativas e verificações geométricas em todas as larguras.

| Área | Componentes e estados |
| --- | --- |
| Login | Senha, erro de autenticação, alternativa por e-mail e controles de tema |
| Chamados | Lista, busca, vazio, carregamento, erro, detalhes, formulário novo, validação obrigatória e seleção de destino do card |
| Área de Trabalho | Seleção de área/quadro, nova área, criação/configuração de quadro e região horizontal do Kanban |
| Listas e cards | Menu de lista, criação/configuração, ícones, confirmação de arquivamento, card, editor, responsáveis, datas, checklists, comentários, anexos, mover, histórico e descarte de rascunho |
| Helper | Projetos, criação de projeto, listagem/pesquisa, conteúdo e editor |
| Usuários | Busca, listagem, cadastro, campos em colunas e ações de formulário |
| Perfil | Menu, formulário, foto/recorte, verificação de e-mail e modal de conexão Codex |
| Popovers | Perfil e avatar do card, limites da tela e fechamento |

O estado de disponibilidade da conexão Codex foi fornecido como fixture de leitura apenas no navegador de teste para abrir seu modal. Nenhuma autorização externa foi feita e nenhuma operação bem-sucedida foi simulada na aplicação publicada.

## Verificação

- Larguras: **320, 375, 768, 1024 e 1440 pixels CSS**, com altura de 900 pixels.
- Adicionalmente, toque emulado a **375 × 812** e orientação horizontal a **812 × 375**, incluindo o perfil e recorte com ações visíveis.
- `tests/layout/check.cjs`: banco SQL e armazenamento isolados; capturas antes/depois em `artifacts/layout/baseline` e `artifacts/layout/after`. Verifica limites dos diálogos/popovers, altura dos controles e ações, permanência dos cabeçalhos ao rolar, ausência de rolagem horizontal da página e erros JavaScript.
- `tests/workflow-adjustments/check.cjs`: regressão de pesquisa, ordenação, arraste, criação/vínculo de cards, Helpers, comentários, imagens/vídeos, perfil e foto, incluindo toque.
- Backend Release compilou com zero erros e avisos. Frontend TypeScript/Vite compilou sem erros ou avisos. `git diff --check` passou.
- Não há alteração de esquema de banco ou migration nesta tarefa. Dados de desenvolvimento/produção não foram usados nem alterados pelos testes.

Para repetir a revisão, publique o backend em `artifacts/workflow-check-api` e configure Playwright como na suíte workflow-adjustments. Execute `node tests/layout/check.cjs`; `LAYOUT_PHASE=baseline` grava a referência anterior e `LAYOUT_WIDTHS=320,375` permite uma conferência direcionada. O teste usa a porta 5098, distinta da regressão na porta 5097. FFMPEG_PATH pode indicar o binário de geração da amostra de vídeo da suíte de regressão.

## Limitações

Chrome, Firefox e Safari não foram executados. Não houve teste em aparelhos físicos, leitores de tela ou teclado virtual real. O uso de toque é emulação do Edge. A instalação/página hospedada na Hostinger não foi alterada nesta tarefa.
