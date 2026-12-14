# Chat Nexum: proteção e roteiro de teste

## O que foi implementado

- As regras de acesso do Supabase continuam limitando a leitura às contas participantes.
- Um convite novo só vira uma conversa depois do aceite do destinatário. O resultado da solicitação não confirma se o e-mail existe. O destinatário vê apenas o nome informado pelo remetente, não seu endereço de e-mail.
- Existe limite de cinco pedidos por conta confirmada a cada janela de uma hora. Convites recusados não são reabertos pelo aplicativo.
- O bloqueio impede novas mensagens dos dois lados no banco. O histórico de uma conversa já existente continua visível aos participantes; o bloqueio não pode ser desfeito pelo aplicativo.
- A denúncia registra apenas a conversa, as duas contas, o motivo pré-definido e a data; não copia o texto da conversa. Contas comuns não podem consultar denúncias. Antes de abrir a alunos reais, defina quem analisa esses registros, em qual prazo, por qual canal de suporte e por quanto tempo os dados ficam guardados. Não há fila de atendimento nem aviso automático.
- Conversas anteriores à migração ficam ativas e preservam o histórico. Se houver conversas reais criadas sem consentimento, revise-as antes da liberação. Esta mudança não é criptografia de ponta a ponta.

## Teste automatizado, sem dados reais

O teste `test-chat-safety.mjs` usa PGlite (PostgreSQL local) com o mínimo da estrutura de contas do Supabase. Roda o SQL inicial e a migração em um banco temporário; não usa credenciais nem conecta ao projeto publicado. Com `@electric-sql/pglite` disponível para o Node, execute `node test-chat-safety.mjs` na raiz. Para instalar a dependência em uma pasta separada, configure a variável `NEXUM_PGLITE_ENTRY` com o caminho absoluto de `node_modules/@electric-sql/pglite/dist/index.js` dessa pasta. A versão usada foi 0.3.14.

## Teste de demonstração no navegador

Faça em um ambiente separado. Use três perfis de navegador ou dispositivos diferentes e três contas fictícias confirmadas. Use o banco e a versão da interface do mesmo ambiente. Na primeira instalação, aplique `supabase-chat.sql` seguido de `supabase-chat-safety.sql`; se as tabelas iniciais já existem, aplique apenas a segunda migração.

| Etapa | Resultado esperado |
|---|---|
| Abra Conversas sem login. | A tela pede login e não mostra mensagens. |
| A convida B; B clica em Atualizar conversas. | B vê o convite e ainda não consegue enviar mensagens. A não vê conversa aberta antes do aceite. |
| B aceita; A atualiza; A e B mandam uma mensagem fictícia cada. | As duas mensagens aparecem para ambos. Confirme se chegam ao vivo sem recarregar. |
| C entra e atualiza Conversas. | C não vê a conversa entre A e B. |
| B denuncia e, depois, bloqueia a conversa. A atualiza. | A e B não podem mais enviar. O histórico continua visível aos dois. A denúncia aparece para o administrador do banco, não no chat de usuários comuns. |
| Em outro par de teste, recuse um convite. | A conversa não é aberta e não é possível iniciar outra para o mesmo par pela interface. |
| Saia, volte à tela e entre com uma conta diferente. | A tela não reaproveita a conversa da sessão anterior. |

## Liberação

A migração desativa a abertura direta usada pelo cliente antigo. Atualize a página do chat e a migração na mesma janela de publicação, depois do teste com contas fictícias; durante a transição, o cliente novo bloqueia o fluxo se a migração não estiver disponível, e o cliente antigo não consegue mais abrir conversas novas após a migração. Não considere o chat pronto para uso real só com o teste local: ainda verifique autenticação, e-mail, tempo real, moderação, privacidade e tratamento de denúncias no ambiente de teste.

## Avisos no chat

- Convites pendentes aparecem no painel e são buscados periodicamente enquanto Conversas está aberta; Atualizar conversas antecipa a consulta.
- O contador de mensagens novas vale para eventos recebidos nesta aba, não é um recibo de leitura nem sincroniza entre aparelhos.
- O aviso de sistema é opcional e depende de permissão do navegador, de contexto seguro e de suporte no dispositivo. Só é mostrado em segundo plano com a página aberta e a conta conectada; não é push com o site fechado. O aviso não inclui nomes, e-mails nem o conteúdo das mensagens.
- Para verificar com duas contas, deixe o chat aberto, aceite a permissão só em uma delas, envie um convite e uma mensagem e confira o contador. Desative a permissão no aplicativo e confirme que o contador continua funcionando sem avisos de sistema.
