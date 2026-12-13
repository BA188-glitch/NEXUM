-- Execute uma vez no SQL Editor do projeto Supabase.
create table public.nexum_conversations (
  id uuid primary key default gen_random_uuid(),
  participant_a uuid not null references auth.users(id) on delete cascade,
  participant_b uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  check (participant_a < participant_b),
  unique (participant_a, participant_b)
);
create table public.nexum_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.nexum_conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index nexum_messages_history on public.nexum_messages(conversation_id, created_at);
alter table public.nexum_conversations enable row level security;
alter table public.nexum_messages enable row level security;
revoke all on public.nexum_conversations, public.nexum_messages from anon, authenticated;
grant select on public.nexum_conversations to authenticated;
grant select, insert on public.nexum_messages to authenticated;
create policy "Participants read conversations" on public.nexum_conversations
for select to authenticated using (auth.uid() in (participant_a, participant_b));
create policy "Participants read messages" on public.nexum_messages
for select to authenticated using (exists (
  select 1 from public.nexum_conversations c
  where c.id = conversation_id and auth.uid() in (c.participant_a, c.participant_b)
));
create policy "Participants send their own messages" on public.nexum_messages
for insert to authenticated with check (sender_id = auth.uid() and exists (
  select 1 from public.nexum_conversations c
  where c.id = conversation_id and auth.uid() in (c.participant_a, c.participant_b)
));
-- Inicia uma conversa com uma conta existente sem expor a lista de usuarios.
create or replace function public.nexum_start_conversation(recipient_email text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  recipient uuid;
  first_id uuid;
  second_id uuid;
  conversation uuid;
begin
  if me is null then raise exception 'Entre na sua conta primeiro.'; end if;
  select id into recipient from auth.users
  where lower(email) = lower(trim(recipient_email)) and email_confirmed_at is not null;
  if recipient is null or recipient = me then
    raise exception 'Nao foi possivel iniciar. Confira se a outra conta existe e confirmou o e-mail.';
  end if;
  first_id := least(me, recipient);
  second_id := greatest(me, recipient);
  insert into public.nexum_conversations(participant_a, participant_b)
  values (first_id, second_id) on conflict (participant_a, participant_b) do nothing;
  select id into conversation from public.nexum_conversations
  where participant_a = first_id and participant_b = second_id;
  return conversation;
end;
$$;
revoke all on function public.nexum_start_conversation(text) from public, anon;
grant execute on function public.nexum_start_conversation(text) to authenticated;
-- Permite receber novas mensagens via Realtime, respeitando as politicas acima.
do $$ begin
  if not exists (select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'nexum_messages') then
    alter publication supabase_realtime add table public.nexum_messages;
  end if;
end $$;
