# Nexum: diretório de mentores e agenda

## Fluxo de demonstração

1. Use um Supabase de teste, com uma conta fictícia de mentor e duas contas fictícias de aluno, confirmadas. Aponte uma cópia do site local para esse projeto, não para o Supabase publicado.
2. Aplique `supabase-mentorias.sql` no ambiente de teste. Esta migração é independente das tabelas do chat e não aprova nenhum perfil automaticamente.
3. Para a demonstração, um administrador do banco cadastra **apenas o mentor fictício** em `nexum_mentor_profiles`: ID da conta, nome público, bio, lista de matérias e os registros de consentimento e de aprovação. Para mentores reais, a equipe deve obter e registrar a autorização antes de publicar nome, bio ou foto. A foto é opcional e, se usada, deve ser um arquivo autorizado em `assets/mentores/`. Não copie dados do Auth para um diretório público.
4. O mentor abre **Minhas mentorias** e disponibiliza um horário futuro. Os horários duram 30 minutos e são exibidos em Brasília.
5. O aluno encontra o perfil pela matéria ou data em **Mentores** e pede o horário. O estado inicial é **Aguardando aceite**.
6. O mentor atualiza a agenda, aceita o pedido e informa um link do Google Meet. O site não cria a reunião nem adiciona eventos a calendários. Nas duas contas, a sessão e o link devem aparecer em **Minhas mentorias**; confirme que a terceira conta não os vê. Não publique o link em um perfil ou em um grupo.
7. Teste recusar e cancelar. O horário volta a ficar disponível e o link privado é removido no cancelamento. Como teste de apresentação, use uma reunião fictícia e não abra o link.

## Permissões e operação

- O visitante só recebe nome público, bio, matérias, foto opcional autorizada e horários livres de perfis aprovados. Não recebe e-mails nem IDs das contas.
- Só mentores aprovados e com e-mail confirmado disponibilizam horários. Os pedidos são aceitos pelo mentor daquela sessão; cancelar é permitido aos dois participantes antes do início.
- As tabelas não são acessíveis diretamente a usuários do site. As operações verificam permissões no banco. Há limite de pedidos e não é permitida reserva dupla de um horário.
- Em uso com alunos reais, é necessário indicar responsáveis por aprovar mentores e atender denúncias do chat e definir saída de emergência e política de retenção. Nenhum alerta ou atribuição a moderadores foi configurado. Não há notificações de agendamento por e-mail, sincronização com calendário ou criação automática do Meet.

## Testes

`test-mentorias.mjs` verifica as regras em PGlite (PostgreSQL local com contas fictícias), sem conexão remota. Rode `node test-mentorias.mjs` com `@electric-sql/pglite` disponível (versão usada: 0.3.14). Para apontar para uma instalação separada, use `NEXUM_PGLITE_ENTRY` com o caminho absoluto de `node_modules/@electric-sql/pglite/dist/index.js`. A interface também foi exercitada em duas abas com um serviço simulado. Antes de publicar, repita o fluxo no Supabase de teste com o cliente real.
