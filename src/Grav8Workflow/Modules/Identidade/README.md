# Identidade

Identity EF sobre Usuarios (GUID preservado), perfis Administrador/Usuario, gestão administrativa, cookies e sessões revogáveis, verificação e login por código de e-mail. Regras ficam em UsuariosService e CodigosEmailService; endpoints em IdentidadeEndpoints; envio real por MailKit. Todo o módulo usa WorkflowDbContext compartilhado.

Consulte [configuração, segurança e verificações](../../../../docs/IDENTIDADE.md). Cadastro público, recuperação pública de senha e gestão granular de permissões por área não estão incluídos. Não existe mais autenticação automática de desenvolvimento.
