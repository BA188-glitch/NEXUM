import { supabase } from './supabase-client.js';

const $ = id => document.getElementById(id);
const options = ['Matemática','Física','Química','Biologia','Redação','Português','História','Programação',
  'Inglês','Espanhol','Filosofia','Sociologia','Geografia','Artes'];
const form = $('perfil-form');
const status = $('perfil-status');
let busy = false;
function node(tag, text) {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  return e;
}
for (const subject of options) {
  const label = node('label');
  const checkbox = node('input');
  checkbox.type = 'checkbox'; checkbox.name = 'materia'; checkbox.value = subject;
  label.append(checkbox, document.createTextNode(' ' + subject));
  const line = node('div'); line.append(label); $('perfil-materias').append(line);
}
function showError(error) {
  const errors = ['O pedido mudou; atualize e revise de novo.', 'Confira o nome, a bio e as matérias.',
    'Autorize a publicação para continuar.', 'Retire o perfil antes de editar.'];
  if (['PGRST202','42883'].includes(error?.code)) return 'Esta etapa ainda não foi configurada neste ambiente.';
  if (error?.code === '42501') return 'Entre com uma conta confirmada e com permissão para esta ação.';
  return errors.includes(error?.message) ? error.message : 'Não deu para concluir. Verifique sua conexão e tente novamente.';
}
function render(data) {
  const profile = data.profile;
  $('perfil-conta').hidden = false;
  form.hidden = Boolean(profile?.approved_at);
  $('perfil-retirar').hidden = !profile?.consent_at;
  $('perfil-nome').value = profile?.display_name ?? '';
  $('perfil-bio').value = profile?.bio ?? '';
  $('perfil-aceite').checked = false;
  for (const cb of form.querySelectorAll('[name="materia"]')) cb.checked = (profile?.subjects ?? []).includes(cb.value);
  $('perfil-estado').textContent = profile?.approved_at
    ? 'Publicado. Abra horários em Minhas mentorias.'
    : 'Seu perfil ainda não está publicado.';
}
async function load() {
  const { data, error } = await supabase.rpc('nexum_mentor_profile_portal');
  if (error) throw error;
  render(data);
}
async function run(name, args, notice, button) {
  if (busy) return;
  busy = true; button.disabled = true;
  try {
    const { error } = await supabase.rpc(name,args);
    if (error) throw error;
    status.textContent = notice;
    try { await load(); }
    catch { status.textContent = notice + ' Recarregue a página para atualizar a tela.'; }
  } catch (error) {
    status.textContent = showError(error);

  } finally { busy = false; button.disabled = false; }
}
form.addEventListener('submit',e => {
  e.preventDefault();
  const subjects = [...form.querySelectorAll('[name="materia"]:checked')].map(x=>x.value);
  if (subjects.length < 1 || subjects.length > 8) { status.textContent = 'Selecione de 1 a 8 matérias.'; return; }
  run('nexum_mentor_profile_submit',{p_name:$('perfil-nome').value,p_bio:$('perfil-bio').value,
    p_subjects:subjects,p_consent:$('perfil-aceite').checked},'Perfil publicado. Sua agenda já pode receber horários.', $('perfil-enviar'));
});
$('perfil-retirar').addEventListener('click',e => {
  if (busy || !window.confirm('Retirar o perfil e fechar seus horários futuros para novos pedidos? Pedidos existentes não são apagados.')) return;
  run('nexum_mentor_profile_withdraw',{},'Autorização retirada.',e.currentTarget);
});
async function init() {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (!data.session) {
    $('perfil-login').hidden = false;
    status.textContent = 'Entre para gerenciar seu perfil.';
    return;
  }
  await load(); status.textContent = '';
}
init().catch(error => { status.textContent = showError(error); });
