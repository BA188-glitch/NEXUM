# Nexum: publicação automática do perfil

**Versão para NEXUM Teste. Não publique agora no site oficial.** Use este pacote no lugar do patch anterior com revisão da equipe, não em cima dele.

## Fluxo

Uma conta com e-mail confirmado abre **Minhas mentorias → Meu perfil de mentoria**, preenche nome, bio e matérias e marca a autorização de publicação. Ao clicar em **Publicar perfil**, o site mostra o perfil em **Mentores** e habilita o botão para abrir horários. Não existe aprovação manual nem SQL por mentor. Quem já tem conta confirmada, como o Leandro, não precisa se cadastrar de novo. Confirmar e-mail por si só não expõe o perfil.

Esta opção permite que qualquer conta confirmada se candidate a mentor ao optar por publicar. Verificar e-mail não verifica identidade nem qualificação. Para uso público com estudantes, defina regras de conduta e quem responde a denúncias antes de habilitar a publicação aberta.

## Testar

1. No checkout correspondente à sua versão visual, use uma branch de teste. Rode `git apply --check "CAMINHO/Perfis-Nexum-Automatico.patch"`, depois `git apply "CAMINHO/Perfis-Nexum-Automatico.patch"` apenas se a checagem passar.
2. No SQL Editor do **NEXUM Teste**, aplique **uma vez** `supabase-perfis-mentoria.sql`. A estrutura da agenda deve estar instalada; não reaplique o SQL antigo da agenda.
3. Rode a cópia local que aponta para NEXUM Teste e use uma conta confirmada que não tenha perfil público. Publique dados fictícios pelo formulário. Abra um horário para confirmar que a agenda liberou.
4. Em outra conta, procure o perfil, solicite um horário e aceite pela conta de mentor. Confirme que o catálogo não exibe e-mail nem UID da conta.
5. Retire a autorização e confira se o perfil sumiu. Horários futuros deixam de receber novos pedidos; reservas existentes não são apagadas.
6. No seu repositório de teste, com `@electric-sql/pglite` disponível, rode `node test-perfis-mentoria.mjs` para testar o banco em memória e repetir a regressão da agenda.

Nenhum commit, push, alteração de domínio ou publicação faz parte dessas etapas.
