-- Apply after supabase-chat.sql, on a separate test database first.
-- Existing conversations keep their history and stay active; new ones require acceptance.
begin;

alter table public.nexum_conversations
  add column consent_state text not null default 'active',
  add column had_consent boolean not null default true,
  add column invited_by uuid references auth.users(id) on delete cascade,
  add column updated_at timestamptz not null default now(),
  add constraint nexum_consent_state_valid check (
    consent_state in ('pending','active','declined','blocked')
    and (invited_by is null or invited_by in (participant_a, participant_b))
    and (consent_state <> 'pending' or invited_by is not null)
  );

create table public.nexum_invite_quota (
  actor_id uuid primary key references auth.users(id) on delete cascade,
  window_started timestamptz not null,
  attempts int not null check (attempts between 1 and 5)
);
create table public.nexum_chat_reports (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.nexum_conversations(id) on delete cascade,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reported_id uuid not null references auth.users(id) on delete cascade,
  reason text not null check (reason in ('assédio','spam','outro')),
  created_at timestamptz not null default now(),
  unique (conversation_id, reporter_id)
);
alter table public.nexum_invite_quota enable row level security;
alter table public.nexum_chat_reports enable row level security;
revoke all on public.nexum_invite_quota, public.nexum_chat_reports from public, anon, authenticated;

-- Hide outstanding/declined invites from the requester to avoid disclosing account existence.
drop policy "Participants read conversations" on public.nexum_conversations;
create policy "Participants read conversations"
on public.nexum_conversations for select to authenticated using (
  (select auth.uid()) in (participant_a, participant_b) and
  (consent_state = 'active' or (consent_state = 'blocked' and had_consent) or
    (consent_state in ('pending','blocked') and (select auth.uid()) <> invited_by))
);

drop policy "Participants send their own messages" on public.nexum_messages;
create policy "Participants send their own messages" on public.nexum_messages
for insert to authenticated with check (sender_id = (select auth.uid()) and exists (
  select 1 from public.nexum_conversations c
  where c.id = conversation_id and c.consent_state = 'active'
    and (select auth.uid()) in (c.participant_a, c.participant_b)
));

-- Serialize a message against concurrent block actions using a row lock.
create function public.nexum_guard_active_chat()
returns trigger language plpgsql security definer set search_path = '' as $$
declare state_now text;
begin
  if new.sender_id is distinct from auth.uid() then
    raise exception 'Mensagem não permitida.' using errcode = '42501';
  end if;
  select c.consent_state into state_now
    from public.nexum_conversations c
    where c.id = new.conversation_id and new.sender_id in (c.participant_a, c.participant_b)
    for share;
  if state_now is distinct from 'active' then
    raise exception 'Esta conversa não está disponível para envio.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.nexum_guard_active_chat() from public, anon, authenticated;
create trigger nexum_require_active_chat before insert on public.nexum_messages
for each row execute function public.nexum_guard_active_chat();

-- Prevent the old client/API from opening conversations without consent.
revoke all on function public.nexum_start_conversation(text) from public, anon, authenticated;

create function public.nexum_request_chat(p_email text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  recipient uuid;
  now_at timestamptz := clock_timestamp();
  since_at timestamptz;
  used int;
begin
  if me is null or not exists (
    select 1 from auth.users u where u.id = me and u.email_confirmed_at is not null
  ) then
    raise exception 'Entre com uma conta confirmada.' using errcode = '42501';
  end if;
  if p_email is null or char_length(trim(p_email)) not between 3 and 254 then return; end if;
  insert into public.nexum_invite_quota(actor_id, window_started, attempts)
    values (me, now_at, 1) on conflict (actor_id) do nothing;
  if not found then
    select window_started, attempts into since_at, used
      from public.nexum_invite_quota where actor_id = me for update;
    now_at := clock_timestamp();
    if since_at <= now_at - interval '1 hour' then
      update public.nexum_invite_quota set window_started = now_at, attempts = 1 where actor_id = me;
    elsif used >= 5 then
      raise exception 'Limite de convites atingido. Tente novamente mais tarde.';
    else
      update public.nexum_invite_quota set attempts = attempts + 1 where actor_id = me;
    end if;
  end if;

  select u.id into recipient from auth.users u
    where lower(u.email) = lower(trim(p_email)) and u.email_confirmed_at is not null;
  if recipient is null or recipient = me then return; end if;

  insert into public.nexum_conversations (participant_a, participant_b, consent_state, invited_by, had_consent)
    values (least(me, recipient), greatest(me, recipient), 'pending', me, false)
    on conflict (participant_a, participant_b) do nothing;
end;
$$;

create function public.nexum_chat_invites()
returns table (conversation_id uuid, sender_label text)
language sql stable security definer set search_path = '' as $$
  select c.id, coalesce(nullif(left(trim(u.raw_user_meta_data ->> 'nome'),80),''), 'Participante')
  from public.nexum_conversations c join auth.users u on u.id = c.invited_by
  where c.consent_state = 'pending' and auth.uid() in (c.participant_a, c.participant_b)
    and auth.uid() <> c.invited_by;
$$;

create function public.nexum_respond_chat(p_conversation uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_accept is null then raise exception 'Resposta inválida.'; end if;
  update public.nexum_conversations
    set consent_state = case when p_accept then 'active' else 'declined' end, had_consent = p_accept, updated_at = now()
    where id = p_conversation and consent_state = 'pending'
      and auth.uid() in (participant_a, participant_b) and auth.uid() <> invited_by;
  if not found then
    raise exception 'Convite indisponível.' using errcode = '42501';
  end if;
end;
$$;

create function public.nexum_block_chat(p_conversation uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.nexum_conversations set consent_state = 'blocked', updated_at = now()
    where id = p_conversation and auth.uid() in (participant_a, participant_b)
      and (consent_state = 'active' or (consent_state = 'blocked' and had_consent) or
        (consent_state in ('pending','blocked') and auth.uid() <> invited_by));
  if not found then
    raise exception 'Conversa indisponível.' using errcode = '42501';
  end if;
end;
$$;

create function public.nexum_report_chat(p_conversation uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); other_id uuid;
begin
  if p_reason is null or p_reason not in ('assédio','spam','outro') then
    raise exception 'Escolha um motivo válido.';
  end if;
  select case when c.participant_a = me then c.participant_b else c.participant_a end
    into other_id from public.nexum_conversations c where c.id = p_conversation
      and me in (c.participant_a, c.participant_b)
      and (c.consent_state = 'active' or (c.consent_state = 'blocked' and c.had_consent) or
        (c.consent_state in ('pending','blocked') and me <> c.invited_by));
  if other_id is null then raise exception 'Conversa indisponível.' using errcode = '42501'; end if;
  insert into public.nexum_chat_reports(conversation_id, reporter_id, reported_id, reason)
    values (p_conversation, me, other_id, p_reason) on conflict (conversation_id, reporter_id) do nothing;
end;
$$;

revoke all on function public.nexum_request_chat(text), public.nexum_chat_invites(),
  public.nexum_respond_chat(uuid,boolean), public.nexum_block_chat(uuid),
  public.nexum_report_chat(uuid,text) from public, anon, authenticated;
grant execute on function public.nexum_request_chat(text), public.nexum_chat_invites(),
  public.nexum_respond_chat(uuid,boolean), public.nexum_block_chat(uuid),
  public.nexum_report_chat(uuid,text) to authenticated;

commit;
