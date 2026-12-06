import { test } from 'node:test';
import assert from 'node:assert/strict';
import { app } from './helpers.js';
import { horariosLivres, listaHorarios, marcarHorario, lembretesReunioes, tokenAgendamento } from '../src/app/agendamento.js';
import { processarAtendimentos, receberMensagemCliente } from '../src/app/atendimento.js';

const S = 'super@hs.com';
// AGORA = quarta 11/11/2026, 11h em Brasília. Ocupado no Google: quarta 15:00–16:00 (Brasília).
async function base({ ligar = true } = {}) {
  const t = app();
  const sup = await t.db.UsuarioPlataforma.create({ nome: 'Hugo Sousa', email: S, perfil: 'SUPERADMIN_HS', empresa_id: null, status: 'ATIVO' });
  t.sup = sup;
  t.eventos = [];
  t.estado.extras.googleAgenda = {
    disponivel: true,
    ocupados: async () => [{ inicio: Date.parse('2026-11-11T18:00:00Z'), fim: Date.parse('2026-11-11T19:00:00Z') }],
    criarEvento: async (ref, ev) => { t.eventos.push(ev); return { id: `ev${t.eventos.length}`, link_meet: `https://meet.google.com/aaa-bbbb-c${t.eventos.length}`, link_evento: 'https://calendar.google.com/x' }; },
    cancelarEvento: async () => {},
  };
  t.emails = []; t.zaps = []; t.modelos = [];
  t.estado.extras.email = { disponivel: true, enviar: async (m) => { t.emails.push(m); return { ok: true }; } };
  t.estado.extras.whatsapp = { disponivel: true, enviarTexto: async (para, texto) => { t.zaps.push({ para, texto }); return 'wamid'; }, enviarModelo: async (...a) => { t.modelos.push(a); return 'wamid'; } };
  t.sys = (x = {}) => ({ db: t.db, user: { id: 'sistema', perfil: 'SISTEMA', nome: 'Sistema' }, now: () => t.estado.agora, ...t.estado.extras, ...x });
  if (ligar) {
    await t.db.GoogleConexao.create({ usuario_id: sup.id, email_google: 'hugo@gmail.com', refresh_cifrado: 'cifrado', conectado_em: t.estado.agora.toISOString() });
    await t.ok(S, 'salvarAgendamento', { ativo: true, dias: [1, 2, 3, 4, 5], inicio: '09:00', fim: '18:00', pausa_inicio: '12:00', pausa_fim: '13:30', duracao: 30, antecedencia_h: 3, dias_frente: 7, modelo_whatsapp: 'lembrete_reuniao' });
  }
  return t;
}

test('agendamento: configuração exige Google conectado; horários livres respeitam expediente, pausa, antecedência e o que está ocupado', async () => {
  const t = await base({ ligar: false });
  const e = await t.falha(S, 'salvarAgendamento', { ativo: true }, 422);
  assert.match(e.error, /Conecte a sua Google Agenda/);
  await t.falha(S, 'salvarAgendamento', { ativo: false, inicio: '18:00', fim: '09:00' }, 422);
  assert.equal((await horariosLivres(t.sys())).ativo, false);

  await t.db.GoogleConexao.create({ usuario_id: t.sup.id, email_google: 'hugo@gmail.com', refresh_cifrado: 'cifrado', conectado_em: t.estado.agora.toISOString() });
  const c = await t.ok(S, 'salvarAgendamento', { ativo: true, dias_frente: 7 });
  assert.equal(c.ativo, true);
  assert.equal(c.sou_dono, true);
  assert.match(c.link, /\/agendar$/);
  const l = await horariosLivres(t.sys());
  assert.equal(l.ativo, true);
  const quarta = l.dias.find((d) => d.dia === '2026-11-11');
  assert.deepEqual(quarta.horas, ['14:00', '14:30', '16:00', '16:30', '17:00', '17:30'], 'a partir de 14h (3 h de antecedência), sem 15h–16h ocupado');
  const quinta = l.dias.find((d) => d.dia === '2026-11-12');
  assert.ok(quinta.horas.includes('09:00') && quinta.horas.includes('11:30') && !quinta.horas.includes('12:00') && !quinta.horas.includes('13:00') && quinta.horas.includes('13:30'));
  assert.ok(!l.dias.some((d) => ['sábado', 'domingo'].includes(d.semana)), 'só dias úteis');
  assert.deepEqual(listaHorarios(await horariosLivres(t.sys(), { limite: 3 })), ['2026-11-11T14:00', '2026-11-11T14:30', '2026-11-11T16:00']);
});

test('agendamento pelo link: cria o Meet, leva o contato da sala de vendas para "Reunião marcada", bloqueia o horário e lembra na véspera e 1 h antes', async () => {
  const t = await base();
  const p = await t.db.Prospect.create({ empresa: 'Colégio Aurora', segmento: 'ESCOLA_CURSO', status: 'A_ABORDAR', telefone: '7133334444', cidade: 'Salvador' });
  const token = await tokenAgendamento(t.sys(), 'PROSPECT', p);
  const sala = await t.ok(S, 'salaDeVendas');
  assert.match(sala.fila.find((x) => x.id === p.id).agendar_link, new RegExp(`/agendar/${token}$`));

  await assert.rejects(marcarHorario(t.sys(), { inicio: '2026-11-11T15:00', nome: 'Marta', empresa: 'Colégio Aurora', email: 'marta@aurora.com.br', whatsapp: '71 98888-1111', token, origem: 'LINK', exigir_completo: true }), /ocupado/);
  await assert.rejects(marcarHorario(t.sys(), { inicio: '2026-11-12T10:00', nome: 'Marta', empresa: 'Colégio Aurora', token, origem: 'LINK', exigir_completo: true }), /e-mail/);
  const m = await marcarHorario(t.sys(), { inicio: '2026-11-12T10:00', nome: 'Marta Lima', empresa: 'Colégio Aurora', email: 'marta@aurora.com.br', whatsapp: '71 98888-1111', token, origem: 'LINK', exigir_completo: true });
  assert.equal(m.quando, 'quinta, 12/11 às 10:00');
  assert.match(m.link_meet, /meet\.google\.com/);
  assert.equal(t.eventos[0].inicioLocal, '2026-11-12T10:00:00');
  assert.deepEqual(t.eventos[0].convidados, ['marta@aurora.com.br']);
  assert.equal(m.reuniao.inicio, '2026-11-12T13:00:00.000Z');
  assert.equal(m.reuniao.origem, 'LINK');
  assert.equal(m.reuniao.prospect_id, p.id);
  const p2 = (await t.db.Prospect.filter({ id: p.id }))[0];
  assert.equal(p2.venda_etapa, 'REUNIAO');
  assert.equal(p2.contato_nome, 'Marta Lima');
  assert.equal((await t.db.AtividadeVenda.filter({ prospect_id: p.id }))[0].resultado, 'REUNIAO_MARCADA');
  assert.equal((await t.db.Notificacao.filter({ usuario_id: t.sup.id })).length, 1);
  assert.ok(!listaHorarios(await horariosLivres(t.sys())).includes('2026-11-12T10:00'), 'horário marcado sai da lista');
  await assert.rejects(marcarHorario(t.sys(), { inicio: '2026-11-12T10:00', nome: 'Outra', origem: 'LINK' }), /ocupado/);

  // Sem token, de alguém desconhecido: vira lead novo de origem AGENDAMENTO
  await marcarHorario(t.sys(), { inicio: '2026-11-13T09:00', nome: 'Rui', empresa: 'Administradora Sol', email: 'rui@sol.adm.br', whatsapp: '11 97777-2222', segmento: 'CONDOMINIO', origem: 'LINK', exigir_completo: true });
  const lead = (await t.db.Lead.filter({ origem: 'AGENDAMENTO' }))[0];
  assert.equal(lead.segmento, 'CONDOMINIO');
  assert.equal(lead.venda_etapa, 'REUNIAO');

  // Lembretes: ainda longe (quinta 10h): nada. Quarta 12h (22 h antes, marcada há > 6 h): véspera.
  assert.deepEqual(await lembretesReunioes(t.sys()), { vespera: 0, uma_hora: 0 });
  t.estado.agora = new Date('2026-11-11T21:00:00Z');
  const v = await lembretesReunioes(t.sys());
  assert.equal(v.vespera, 1);
  assert.match(t.emails[0].assunto, /quinta, 12\/11 às 10:00/);
  assert.equal(t.modelos.length, 1, 'fora da janela de 24 h vai pelo modelo aprovado');
  assert.deepEqual(t.modelos[0].slice(0, 2), ['5571988881111', 'lembrete_reuniao']);
  assert.deepEqual(await lembretesReunioes(t.sys()), { vespera: 0, uma_hora: 0 }, 'não repete');
  // Com a conversa aberta no WhatsApp, o lembrete de 1 hora vai como texto
  await t.db.ConversaWhatsApp.create({ telefone: '5571988881111', ultima_cliente_em: '2026-11-12T11:30:00Z' });
  t.estado.agora = new Date('2026-11-12T12:05:00Z');
  assert.equal((await lembretesReunioes(t.sys())).uma_hora, 1);
  assert.match(t.zaps[0].texto, /começa em 1 hora \(10:00/);
  assert.match(t.zaps[0].texto, /meet\.google\.com/);
});

test('IA do WhatsApp oferece os horários livres e marca a conversa quando a pessoa escolhe', async () => {
  const t = await base();
  const TEL = '5571966665555';
  const Q = (x = {}) => ({ nome: '', cargo: '', empresa: '', segmento: '', cidade: '', email: '', clientes_em_atraso: '', valor_em_atraso: '', tempo_atraso: '', interesse: '', ...x });
  const pedidos = [];
  const decisoes = [];
  const ia = { responder: async (p) => { pedidos.push(p); return decisoes.shift(); } };
  const whats = t.estado.extras.whatsapp;
  const sys = () => t.sys({ ia });
  const rodar = () => processarAtendimentos({ transacao: (fn) => fn([]), ctxDe: () => sys(), ia, whatsapp: whats });
  await receberMensagemCliente(sys(), { telefone: TEL, texto: 'Quero marcar uma conversa sobre a escola', nome: 'Paula', quando: t.estado.agora.toISOString() });
  decisoes.push({ resposta: 'Claro, Paula! Pode ser quarta às 14h ou quinta às 9h?', chamar_equipe: false, motivo: '', encerrar: false, resumo: 'Quer conversar', agendar_horario: '', qualificacao: Q({ nome: 'Paula', empresa: 'Escola Lápis', segmento: 'ESCOLA_CURSO' }) });
  await rodar();
  const sistema = pedidos[0].mensagens.filter((m) => m.role === 'system').map((m) => m.content).join(' ');
  assert.match(sistema, /quarta, 11\/11 às 14:00 \[2026-11-11T14:00\]/);
  assert.doesNotMatch(sistema, /2026-11-11T15:00/, 'horário ocupado não é oferecido');

  t.estado.agora = new Date(t.estado.agora.getTime() + 60e3);
  await receberMensagemCliente(sys(), { telefone: TEL, texto: 'Quinta às 9h. Meu e-mail é paula@lapis.com.br', nome: 'Paula', quando: t.estado.agora.toISOString() });
  decisoes.push({ resposta: 'Perfeito, Paula! Vou confirmar.', chamar_equipe: false, motivo: '', encerrar: false, resumo: 'Marcou conversa', agendar_horario: '2026-11-12T09:00', qualificacao: Q({ nome: 'Paula', empresa: 'Escola Lápis', segmento: 'ESCOLA_CURSO', email: 'paula@lapis.com.br' }) });
  await rodar();
  const ultima = t.zaps.at(-1).texto;
  assert.match(ultima, /Conversa marcada: quinta, 12\/11 às 09:00/);
  assert.match(ultima, /meet\.google\.com/);
  const r = (await t.db.Reuniao.filter({ origem: 'WHATSAPP_IA' }))[0];
  assert.equal(r.convidado_whatsapp, TEL);
  assert.equal(r.convidado_email, 'paula@lapis.com.br');
  assert.deepEqual(t.eventos.at(-1).convidados, ['paula@lapis.com.br']);

  // Código fora da lista oferecida: não marca, manda o link
  t.estado.agora = new Date(t.estado.agora.getTime() + 60e3);
  await receberMensagemCliente(sys(), { telefone: TEL, texto: 'E domingo às 7h?', nome: 'Paula', quando: t.estado.agora.toISOString() });
  decisoes.push({ resposta: 'Vou ver.', chamar_equipe: false, motivo: '', encerrar: false, resumo: '', agendar_horario: '2026-11-15T07:00', qualificacao: Q({ nome: 'Paula' }) });
  await rodar();
  assert.match(t.zaps.at(-1).texto, /acorly\.com\.br\/agendar/);
  assert.equal((await t.db.Reuniao.filter({ origem: 'WHATSAPP_IA' })).length, 1);
});
