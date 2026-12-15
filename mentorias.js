import { supabase } from './supabase-client.js';

const $ = id => document.getElementById(id);
const catalog = $('mentor-search');
const agenda = $('agenda-status');
const dateFormat = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Sao_Paulo'
});
const subjects = ['Matemática','Física','Química','Biologia','Redação','Português','História','Programação',
  'Inglês','Espanhol','Filosofia','Sociologia','Geografia','Artes'];
const safePhoto = /^assets\/mentores\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$/;
const safeMeet = /^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/;
let user = null, generation = 0, listings = 0, busy = false;
let activeFilter = { p_subject: null, p_date: null };

function el(tag, content, className) {
  const node = document.createElement(tag);
  if (content) node.textContent = content;
  if (className) node.className = className;
  return node;
}
function link(label, href, className) {
  const node = el('a', label, className);
  node.href = href;
  return node;
}
function option(text, value) {
  const node = el('option', text);
  node.value = value;
  return node;
}
function button(text, className = 'botao contorno') {
  const node = el('button', text, className);
  node.type = 'button';
  return node;
}
function notify(text) { (agenda || $('mentor-result-status')).textContent = text; }
function explain(error) {
  if (['PGRST202','42883'].includes(error?.code)) return 'O agendamento ainda não foi configurado neste ambiente.';
  if (error?.code === '42501') return 'Esta ação não está disponível para sua conta.';
  if (error?.code === 'P0001') {
    const allowed = [
      'Horário ou matéria indisponível.',
      'Esse horário acabou de ficar indisponível.',
      'Escolha um horário futuro em intervalos de 30 minutos, nos próximos 60 dias.',
      'Limite de horários futuros atingido.',
      'Limite de pedidos atingido. Tente mais tarde.',
      'Você já tem três pedidos pendentes.',
      'Você já tem um pedido para esse horário.',
      'Informe um link válido do Google Meet.',
      'Resolva o pedido vinculado antes de retirar o horário.'
    ];
    if (allowed.includes(error.message)) return error.message;
  }
  return 'Não foi possível concluir. Atualize a página e tente novamente.';
}
function getSearchSubject(form) {
  return subjects.includes(form.value) ? form.value : null;
}

async function mutate(name, args, done) {
  if (busy || !user) return;
  busy = true;
  const version = generation;
  const controls = Array.from(document.querySelectorAll('[data-agenda-action]:not(:disabled)'));
  controls.forEach(x => { x.disabled = true; });
  try {
    const { error } = await supabase.rpc(name, args);
    if (version !== generation) return;
    if (error) throw error;
    if (agenda) await loadAgenda(); else await loadCatalog(true);
    if (generation !== version) return;
    notify(done);
  } catch (error) { if (version === generation) notify(explain(error)); }
  finally {
    controls.forEach(x => { x.disabled = false; });
    busy = false;
  }
}
function renderMentor(profile) {
  const card = el('article', '', 'mentor-card agenda-profile');
  if (profile.photo_path && safePhoto.test(profile.photo_path)) {
    const photo = el('img', '', 'mentor-retrato');
    photo.src = profile.photo_path;
    photo.alt = '';
    photo.loading = 'lazy';
    card.append(photo);
  }
  const panel = el('div', '', 'mentor-card-conteudo');
  panel.append(el('p', 'Perfil aprovado', 'mentor-card-area'), el('h3', profile.display_name), el('p', profile.bio));
  const list = el('ul', '', 'mentor-tags');
  for (const subject of profile.subjects) list.append(el('li', subject));
  panel.append(list);
  if (!profile.slots.length) {
    panel.append(el('p', 'Nenhum horário aberto.', 'agenda-hint'));
  } else if (!user) {
    panel.append(link('Entrar para pedir um horário', 'entrar.html', 'botao contorno agenda-hint'));
  } else {
    const form = el('form', '', 'agenda-booking-form');
    const subject = el('select');
    const slot = el('select');
    subject.required = slot.required = true;
    for (const item of profile.subjects) subject.append(option(item, item));
    if (activeFilter.p_subject) subject.value = activeFilter.p_subject;
    slot.append(option('Escolha um horário', ''));
    for (const entry of profile.slots) slot.append(option(dateFormat.format(new Date(entry.starts_at)), entry.id));
    const lbl1 = el('label', 'Matéria'); lbl1.append(subject);
    const lbl2 = el('label', 'Horário de Brasília'); lbl2.append(slot);
    const submit = el('button', 'Pedir mentoria', 'botao vinho');
    submit.type = 'submit'; submit.dataset.agendaAction = '';
    form.append(lbl1, lbl2, submit);
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      void mutate('nexum_agenda_request', { p_slot: slot.value, p_subject: subject.value },
        'Pedido enviado. Acompanhe o aceite em Minhas mentorias.');
    });
    panel.append(form);
  }
  card.append(panel);
  return card;
}
async function loadCatalog(silent = false) {
  const ticket = ++listings, version = generation;
  if (!silent) notify('Buscando mentores...');
  const { data, error } = await supabase.rpc('nexum_mentor_catalog', activeFilter);
  if (ticket !== listings || version !== generation) return;
  const target = $('mentor-results');
  if (error) {
    target.replaceChildren();
    $('mentor-example-profiles').hidden = false;
    notify(explain(error));
    return;
  }
  target.replaceChildren(...data.map(renderMentor));
  $('mentor-example-profiles').hidden = !!data.length || !!activeFilter.p_subject || !!activeFilter.p_date;
  notify(data.length
    ? data.length + ' perfil(is) encontrado(s).'
    : (activeFilter.p_subject || activeFilter.p_date ? 'Nenhum mentor encontrado com esses filtros.' : 'Ainda não há perfis de mentores publicados.'));
}

function renderBooking(booking) {
  const past = new Date(booking.starts_at).getTime() <= Date.now();
  const card = el('article', '', 'agenda-card');
  const labels = {pending:'Aguardando aceite',confirmed:'Confirmada',declined:'Recusada',cancelled:'Cancelada'};
  const label = booking.status === 'pending' && past ? 'Horário expirado' : labels[booking.status];
  const badge = el('p', label, 'agenda-badge');
  badge.dataset.status = booking.status === 'pending' && past ? 'expired' : booking.status;
  card.append(badge, el('h3', booking.subject),
    el('p', dateFormat.format(new Date(booking.starts_at)) + ' · horário de Brasília'),
    el('p', booking.is_mentor ? 'Pedido #' + booking.id.slice(0,8) : 'Mentor: ' + booking.mentor_name));
  const actions = el('div', '', 'agenda-actions');
  if (booking.status === 'confirmed' && booking.meet_url && safeMeet.test(booking.meet_url)) {
    const meet = link('Abrir Google Meet', booking.meet_url, 'botao vinho');
    meet.target = '_blank'; meet.rel = 'noopener noreferrer'; actions.append(meet);
  }
  const perform = (act, url = null) => mutate('nexum_agenda_decide',
    { p_booking: booking.id, p_action: act, p_meet: url },
    { confirm:'Mentoria confirmada.', decline:'Pedido recusado.', cancel:'Mentoria ou pedido cancelado.' }[act]);
  if (!past && booking.is_mentor && booking.status === 'pending') {
    const form = el('form', '', 'agenda-booking-form');
    const label = el('label', 'Link do Google Meet');
    const input = el('input');
    input.type = 'url'; input.placeholder = 'https://meet.google.com/abc-defg-hij';
    input.required = true; input.maxLength = 50;
    label.append(input);
    const submit = el('button', 'Aceitar e confirmar', 'botao vinho');
    submit.type = 'submit'; submit.dataset.agendaAction = '';
    form.append(label, submit);
    form.addEventListener('submit', e => {
      e.preventDefault();
      if (!safeMeet.test(input.value.trim())) { notify('Informe um link válido do Google Meet.'); input.focus(); return; }
      void perform('confirm', input.value.trim());
    });
    const decline = button('Recusar pedido'); decline.dataset.agendaAction = '';
    decline.addEventListener('click', () => { void perform('decline'); });
    card.append(form);
    actions.append(decline);
  } else if (!past && ['pending','confirmed'].includes(booking.status)) {
    const cancel = button('Cancelar'); cancel.dataset.agendaAction = '';
    cancel.addEventListener('click', () => {
      if (window.confirm('Cancelar este pedido ou horário confirmado?')) void perform('cancel');
    });
    actions.append(cancel);
  }
  if (actions.childElementCount) card.append(actions);
  return card;
}

async function loadAgenda() {
  const version = generation;
  if (!user) return;
  const { data, error } = await supabase.rpc('nexum_agenda_mine');
  if (version !== generation) return;
  if (error) throw error;
  $('agenda-list').replaceChildren(...data.bookings.map(renderBooking));
  $('agenda-empty').hidden = !!data.bookings.length;
  $('mentor-availability').hidden = !data.mentor_enabled;
  $('mentor-slots').replaceChildren(...data.open_slots.map(slot => {
    const row = el('li', '', 'agenda-slot');
    const remove = button('Retirar');
    remove.dataset.agendaAction = '';
    remove.addEventListener('click', () => { void mutate('nexum_agenda_withdraw', { p_slot:slot.id }, 'Horário retirado.'); });
    row.append(el('span', dateFormat.format(new Date(slot.starts_at))), remove);
    return row;
  }));
}
function toSaoPauloTimestamp(localTime) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(localTime)) return null;
  const asUtc = new Date(localTime + 'Z');
  if (Number.isNaN(asUtc.getTime())) return null;
  const offset = new Intl.DateTimeFormat('en-US', { timeZone:'America/Sao_Paulo', timeZoneName:'shortOffset' })
    .formatToParts(asUtc).find(part => part.type === 'timeZoneName')?.value.match(/^GMT([+-])(\d{1,2})(?::(\d{2}))?$/);
  if (!offset) return null;
  return localTime + ':00' + offset[1] + offset[2].padStart(2,'0') + ':' + (offset[3] || '00');
}
async function showSession(session) {
  const next = session?.user ?? null;
  if (next?.id === user?.id && generation) return;
  generation++;
  user = next;
  if (agenda) {
    $('agenda-login').hidden = !!user;
    $('agenda-account').hidden = !user;
    $('mentor-availability').hidden = true;
    $('agenda-list').replaceChildren();
    $('agenda-empty').hidden = true;
    $('mentor-slots').replaceChildren();
    $('slot-start').value = '';
    notify(user ? 'Buscando suas mentorias...' : 'Entre para consultar seus pedidos e horários.');
    if (user) {
      await loadAgenda();
      if (user?.id === next.id) notify('Agenda atualizada.');
    }
  } else if (catalog) {
    await loadCatalog();
  }
}
if (catalog) {
  for (const subject of subjects) $('mentor-filter-subject').append(option(subject, subject));
  const initialSubject = new URLSearchParams(window.location.search).get('materia');
  if (initialSubject && subjects.includes(initialSubject)) {
    $('mentor-filter-subject').value = initialSubject;
    activeFilter = { p_subject: initialSubject, p_date: null };
  }
  catalog.addEventListener('submit', event => {
    event.preventDefault();
    activeFilter = {
      p_subject: getSearchSubject($('mentor-filter-subject')),
      p_date: $('mentor-filter-date').value || null
    };
    void loadCatalog().catch(error => notify(explain(error)));
  });
}
if (agenda) {
  $('agenda-refresh').addEventListener('click', () => {
    void loadAgenda().then(() => notify('Agenda atualizada.')).catch(error => notify(explain(error)));
  });
  $('slot-form').addEventListener('submit', event => {
    event.preventDefault();
    const stamp = toSaoPauloTimestamp($('slot-start').value);
    if (!stamp) { notify('Informe uma data e um horário válidos.'); return; }
    void mutate('nexum_agenda_offer', { p_start:stamp }, 'Horário disponibilizado.');
  });
}
if (catalog || agenda) {
  supabase.auth.onAuthStateChange((_event, session) => {
    window.setTimeout(() => { void showSession(session).catch(error => notify(explain(error))); },0);
  });
  try {
    const { data,error } = await supabase.auth.getSession();
    if (error) throw error;
    await showSession(data.session);
  } catch (error) { notify(explain(error)); }
}
