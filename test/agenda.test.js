import { test } from 'node:test';
import assert from 'node:assert/strict';
import { app } from './helpers.js';
import { criarGoogleAgenda } from '../src/server/googleAgenda.js';

const S = 'super@hs.com';
async function base() {
  const t = app();
  await t.db.UsuarioPlataforma.create({ nome: 'Hugo Sousa', email: S, perfil: 'SUPERADMIN_HS', empresa_id: null, status: 'ATIVO' });
  await t.db.UsuarioPlataforma.create({ nome: 'Op', email: 'op@hs.com', perfil: 'OPERADOR_HS', empresa_id: null, status: 'ATIVO' });
  t.eventos = [];
  t.estado.extras.googleAgenda = {
    disponivel: true,
    criarEvento: async (ref, ev) => { t.eventos.push({ ref, ...ev }); return { id: `ev${t.eventos.length}`, link_meet: `https://meet.google.com/abc-defg-h${t.eventos.length}`, link_evento: 'https://calendar.google.com/x' }; },
    cancelarEvento: async (ref, id) => { t.cancelado = id; },
  };
  return t;
}

test('agenda: conecta o Google, agenda com Meet (horário de Brasília), lista, reenvia e cancela; só o superadmin', async () => {
  const t = await base();
  const sup = (await t.db.UsuarioPlataforma.filter({ email: S }))[0];
  assert.deepEqual(await t.ok(S, 'statusAgenda'), { google_configurado: true, conectado: false, email_google: null, conectado_em: null });
  const e = await t.falha(S, 'agendarReuniao', { titulo: 'Reunião', inicio: '2026-11-12T10:00', duracao_min: 30 }, 422);
  assert.match(e.error, /Conecte sua Google Agenda/);
  await t.db.GoogleConexao.create({ usuario_id: sup.id, email_google: 'hugo@gmail.com', refresh_cifrado: 'cifrado', conectado_em: t.estado.agora.toISOString() });
  const r = await t.ok(S, 'agendarReuniao', { titulo: 'Diagnóstico · Colégio Horizonte', inicio: '2026-11-12T10:00', duracao_min: 45, convidado_nome: 'Ana Souza', convidado_email: 'ana@horizonte.com.br', convidado_whatsapp: '71 99999-1234' });
  assert.equal(t.eventos[0].inicioLocal, '2026-11-12T10:00:00');
  assert.equal(t.eventos[0].fimLocal, '2026-11-12T10:45:00');
  assert.deepEqual(t.eventos[0].convidados, ['ana@horizonte.com.br']);
  assert.equal(r.reuniao.inicio, '2026-11-12T13:00:00.000Z', '10h em Brasília = 13h UTC');
  assert.equal(r.reuniao.link_meet, 'https://meet.google.com/abc-defg-h1');
  assert.equal(r.reuniao.convidado_whatsapp, '5571999991234');
  assert.match(r.mensagem, /Olá, Ana!/);
  assert.match(r.mensagem, /12\/11\/2026 às 10:00/);
  assert.match(r.mensagem, /meet\.google\.com/);
  assert.equal((await t.ok(S, 'listarReunioes')).length, 1);
  assert.match((await t.ok(S, 'mensagemReuniao', { id: r.reuniao.id })).mensagem, /12\/11\/2026 às 10:00/);
  await t.falha(S, 'agendarReuniao', { titulo: 'Passado', inicio: '2026-11-01T10:00' }, 422);
  await t.falha(S, 'agendarReuniao', { titulo: 'X', inicio: '2026-11-12T10:00', convidado_email: 'nao-e-email' }, 422);
  await t.falha('op@hs.com', 'listarReunioes', {}, 403);
  await t.ok(S, 'cancelarReuniao', { id: r.reuniao.id });
  assert.equal(t.cancelado, 'ev1');
  assert.equal((await t.ok(S, 'listarReunioes')).length, 0);
  await t.ok(S, 'desconectarGoogle');
  assert.equal((await t.ok(S, 'statusAgenda')).conectado, false);
});

test('capa do painel: padrão, troca por imagem enviada e volta ao padrão', async () => {
  const t = await base();
  assert.deepEqual(await t.ok(S, 'capaPainel'), { url: null, personalizada: false, atualizada_em: null });
  const c = await t.ok(S, 'salvarCapaPainel', { file_uri: 'arq_capa' });
  assert.equal(c.personalizada, true);
  assert.match(c.url, /arq_capa/);
  assert.equal((await t.ok(S, 'salvarCapaPainel', {})).personalizada, false);
  await t.falha('op@hs.com', 'salvarCapaPainel', {}, 403);
});

test('Google Agenda: state assinado, troca do código, evento com Meet e convite, cancelamento', async () => {
  const chamadas = [];
  const fetchImpl = async (url, op = {}) => {
    chamadas.push({ url, op });
    const j = (o, status = 200) => ({ ok: status < 400, status, json: async () => o });
    if (url.includes('oauth2.googleapis.com/token')) {
      const b = new URLSearchParams(op.body);
      if (b.get('grant_type') === 'authorization_code') return j({ refresh_token: 'R1', access_token: 'A0', id_token: `x.${Buffer.from(JSON.stringify({ email: 'hugo@gmail.com' })).toString('base64url')}.y` });
      return j({ access_token: 'A1' });
    }
    if (op.method === 'DELETE') return j({}, 410);
    return j({ id: 'E1', hangoutLink: 'https://meet.google.com/xyz-abcd-efg', htmlLink: 'https://calendar.google.com/e1' });
  };
  const g = criarGoogleAgenda({ clientId: 'cid', clientSecret: 'sec', urlBase: 'https://acorly.com.br', segredo: 's3', fetchImpl });
  assert.equal(g.disponivel, true);
  const st = g.estado('usr_1', 1000);
  assert.equal(g.validarEstado(st, 2000), 'usr_1');
  assert.equal(g.validarEstado(st.replace(/.$/, (c) => (c === 'a' ? 'b' : 'a')), 2000), null, 'assinatura conferida');
  assert.equal(g.validarEstado(st, 1000 + 11 * 60e3), null, 'expira em 10 minutos');
  const url = new URL(g.urlAutorizacao(st));
  assert.equal(url.searchParams.get('redirect_uri'), 'https://acorly.com.br/api/integracao/google/callback');
  assert.equal(url.searchParams.get('access_type'), 'offline');
  assert.match(url.searchParams.get('scope'), /calendar\.events/);
  const t = await g.trocarCodigo('CODE');
  assert.equal(t.email, 'hugo@gmail.com');
  assert.notEqual(t.refresh_cifrado, 'R1', 'token guardado cifrado');
  const ev = await g.criarEvento(t.refresh_cifrado, { titulo: 'Reunião', inicioLocal: '2026-12-10T10:00:00', fimLocal: '2026-12-10T10:30:00', convidados: ['ana@x.com'], requestId: 'req1' });
  assert.deepEqual(ev, { id: 'E1', link_meet: 'https://meet.google.com/xyz-abcd-efg', link_evento: 'https://calendar.google.com/e1' });
  const ins = chamadas.find((c) => c.url.includes('/events?'));
  assert.match(ins.url, /conferenceDataVersion=1&sendUpdates=all/);
  assert.equal(ins.op.headers.Authorization, 'Bearer A1');
  const corpo = JSON.parse(ins.op.body);
  assert.deepEqual([corpo.start.timeZone, corpo.conferenceData.createRequest.conferenceSolutionKey.type, corpo.attendees[0].email], ['America/Sao_Paulo', 'hangoutsMeet', 'ana@x.com']);
  await g.cancelarEvento(t.refresh_cifrado, 'E1'); // 410 (já apagado) não é erro
  assert.equal(criarGoogleAgenda({}).disponivel, false);
});
