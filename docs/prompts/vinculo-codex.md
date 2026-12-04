# Vínculo do Codex no cadastro — prompt consolidado

Implemente a integração do Grav8Workflow com o Codex, seguindo o AGENTS.md e preservando as funcionalidades e dados existentes.

O usuário conversa sobre ideias no Codex e solicita a criação de um chamado com um card vinculado. Use MCP conectado ao backend ASP.NET Core; não é necessário adicionar uma chamada à API da OpenAI. Toda persistência, validação e autorização permanece nos módulos responsáveis.

Inclua a opção de vínculo no próprio cadastro/edição de usuário, junto a e-mail e senha, sem nova aba de configurações. Reutilize o controle na conta do próprio usuário. Mostre status real, instrução para conectar e revogação. Um administrador pode revogar a conexão de outro usuário, mas não autorizá-la em seu nome.

Use OAuth Authorization Code com PKCE, autenticação individual e consentimento explícito. Nunca compartilhe cookie de sessão, senha, chave de administrador ou token na conversa. Use biblioteca consolidada, tokens curtos e revogáveis, proteção CSRF, limites de requisição e auditoria sem segredos. Configuração pública e certificados devem ser próprios de cada ambiente; mantenha a integração fechada em produção até configurar os requisitos. Não implemente registro público irrestrito de clientes.

Comece com consulta de destinos/chamados e criação consistente de chamado + card. Não ofereça exclusão, administração, upload nem execução arbitrária ao agente. Valide usuário ativo e permissões atuais a cada operação. Use transação e chave de idempotência para impedir falhas parciais e duplicações. Mudanças de senha/acesso e revogação devem invalidar a autorização.

Não dependa da memória entre conversas: decisões ficam no chamado; outra conversa pode consultar número, título ou identificador. Identifique o autor pela credencial autenticada, nunca por um usuarioId escolhido pelo modelo. client_id identifica a integração, não a pessoa.

Mantenha UI compacta, responsiva desde 320 px, com estados de carregamento/erro/sucesso e rótulos acessíveis. Não simule conexão bem-sucedida. Versione o banco com migration, restaure dependências e compile frontend/backend. Valide pela API e interface, incluindo isolamento entre usuários, PKCE, CSRF, revogação, concorrência, repetição e erro preservando os dados. Documente o que foi efetivamente testado e o que ainda depende da hospedagem/configuração do Codex.
