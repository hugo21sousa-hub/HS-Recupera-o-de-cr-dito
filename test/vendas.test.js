import { test } from 'node:test';
import assert from 'node:assert/strict';
import { app } from './helpers.js';
import { diaUtil } from '../src/app/actions/vendas.js';

const C = (x) => ({ cidade: 'Salvador/BA', fonte_url: 'https://www.exemplo.com.br/lista', ...x });

async function base() {
  const t = app();
  await t.db.UsuarioPlataforma.create({ nome: 'Hugo Sousa', email: 'super@hs.com', perfil: 'SUPERADMIN_HS', empresa_id: null, status: 'ATIVO' });
  await t.ok('super@hs.com', 'adicionarProspects', { contatos: [
    C({ empresa: 'Colégio Sol', segmento: 'ESCOLA_CURSO', telefone: '7132490001' }),
    C({ empresa: 'Residencial Mar Azul', segmento: 'CONDOMINIO', telefone: '7132490002' }),
    C({ empresa: 'Clínica Fora do Foco', segmento: 'SAUDE', telefone: '7132490003' }),
  ] });
  await t.db.Lead.create({ nome: 'Ana', empresa: 'Escola do Site', segmento: 'ESCOLA_CURSO', whatsapp: '71988887777', status: 'NOVO', origem: 'diagnostico', valor_aberto_centavos: 4500000 });
  return t;
}

test('dias úteis pulam o fim de semana', () => {
  assert.equal(diaUtil('2026-12-04', 1), '2026-12-07'); // sexta → segunda
  assert.equal(diaUtil('2026-12-07', 2), '2026-12-09');
});

test('sala de vendas: escolas, condomínios e cooperativas; pedido do site primeiro; resultado agenda o próximo contato', async () => {
  const t = await base();
  let s = await t.ok('super@hs.com', 'salaDeVendas', {});
  assert.deepEqual(s.segmentos, ['ESCOLA_CURSO', 'ACADEMIA', 'SAUDE', 'CONTABILIDADE', 'CONDOMINIO', 'COOPERATIVA_CREDITO']);
  assert.deepEqual(s.fila.map((i) => i.empresa), ['Escola do Site', 'Clínica Fora do Foco', 'Colégio Sol', 'Residencial Mar Azul'], 'clínicas agora entram no foco; lead do site na frente');
  assert.deepEqual(s.metas, { ligacoes: 60, decisores: 15, reunioes: 3, pilotos: 1 });
  const sol = s.fila.find((i) => i.empresa === 'Colégio Sol');

  // não atendeu: volta no próximo dia útil e não vira lead
  let r = await t.ok('super@hs.com', 'registrarAtividadeVenda', { tipo: 'PROSPECT', id: sol.id, canal: 'LIGACAO', resultado: 'NAO_ATENDEU' });
  assert.equal(r.etapa, 'TENTANDO');
  assert.ok(r.proximo > s.hoje);
  assert.equal((await t.db.Prospect.filter({ id: sol.id }))[0].status, 'A_ABORDAR');
  s = await t.ok('super@hs.com', 'salaDeVendas', {});
  assert.ok(!s.fila.some((i) => i.id === sol.id), 'sai da fila de hoje');
  assert.equal(s.feito_hoje.ligacoes, 1);

  // secretaria passou o contato da diretora: vira lead, guarda quem decide
  r = await t.ok('super@hs.com', 'registrarAtividadeVenda', { tipo: 'PROSPECT', id: sol.id, resultado: 'FALOU_RECEPCAO', decisor_nome: 'Márcia Lima', decisor_cargo: 'Diretora', decisor_telefone: '71999990000', melhor_horario: 'depois das 14h', retorno_em: s.hoje });
  assert.equal(r.etapa, 'RECEPCAO');
  assert.match(r.recado.texto, /recado para Márcia Lima \(Diretora\):/);
  assert.match(r.recado.texto, /acorly\.com\.br\/diagnostico/);
  assert.match(r.recado.texto, /\/agendar\/\w+/);
  assert.match(r.recado.texto, /^Olá! Aqui é Hugo Sousa, da Acorly Recuperação de Crédito/);

  // robô do seu dia: a recepção com retorno hoje entra no plano, com a frase pedindo pela diretora pelo nome
  const plano = await t.ok('super@hs.com', 'planoDoDia', {});
  const item = plano.ligacoes.find((l) => l.empresa === 'Colégio Sol');
  assert.match(item.motivo, /secretaria: ligar depois das 14h/);
  assert.match(item.frase, /a Márcia está/);
  const p = (await t.db.Prospect.filter({ id: sol.id }))[0];
  assert.deepEqual([p.status, p.contato_nome, p.decisor_telefone, p.melhor_horario], ['ABORDADO', 'Márcia Lima', '71999990000', 'depois das 14h']);
  assert.ok(p.lead_id);

  // reunião marcada e depois piloto fechado: lead convertido
  await t.falha('super@hs.com', 'registrarAtividadeVenda', { tipo: 'PROSPECT', id: sol.id, resultado: 'REUNIAO_MARCADA' });
  r = await t.ok('super@hs.com', 'registrarAtividadeVenda', { tipo: 'PROSPECT', id: sol.id, resultado: 'REUNIAO_MARCADA', reuniao_em: `${diaUtil(s.hoje, 1)}T10:00` });
  assert.equal(r.etapa, 'REUNIAO');
  s = await t.ok('super@hs.com', 'salaDeVendas', {});
  assert.equal(s.reunioes[0].empresa, 'Colégio Sol');
  assert.equal(s.feito_hoje.reunioes, 1);
  assert.equal(s.feito_hoje.decisores, 1);
  await t.ok('super@hs.com', 'registrarAtividadeVenda', { tipo: 'PROSPECT', id: sol.id, canal: 'REUNIAO', resultado: 'PILOTO_FECHADO' });
  s = await t.ok('super@hs.com', 'salaDeVendas', {});
  assert.equal(s.feito_hoje.pilotos, 1);
  assert.equal(s.funil.PILOTO, 1);
  assert.equal((await t.db.Lead.filter({ id: p.lead_id }))[0].status, 'CONVERTIDO');
  const hist = await t.ok('super@hs.com', 'historicoVenda', { tipo: 'PROSPECT', id: sol.id });
  assert.deepEqual(hist.map((a) => a.resultado), ['PILOTO_FECHADO', 'REUNIAO_MARCADA', 'FALOU_RECEPCAO', 'NAO_ATENDEU']);

  // pedido do site: quem decide pede retorno (data obrigatória)
  const site = s.fila.find((i) => i.tipo === 'LEAD');
  await t.falha('super@hs.com', 'registrarAtividadeVenda', { tipo: 'LEAD', id: site.id, resultado: 'DECISOR_RETORNAR' });
  r = await t.ok('super@hs.com', 'registrarAtividadeVenda', { tipo: 'LEAD', id: site.id, resultado: 'DECISOR_RETORNAR', retorno_em: diaUtil(s.hoje, 3) });
  assert.equal(r.etapa, 'DECISOR');
  assert.equal((await t.db.Lead.filter({ id: site.id }))[0].status, 'EM_CONTATO');
});

test('6 tentativas sem resposta encerram; telefone errado encerra; cadastro manual e metas', async () => {
  const t = await base();
  const mar = (await t.ok('super@hs.com', 'salaDeVendas', { segmento: 'CONDOMINIO' })).fila[0];
  assert.equal(mar.empresa, 'Residencial Mar Azul');
  let r;
  for (let i = 0; i < 6; i++) r = await t.ok('super@hs.com', 'registrarAtividadeVenda', { tipo: 'PROSPECT', id: mar.id, resultado: 'NAO_ATENDEU' });
  assert.equal(r.etapa, 'PERDIDO');

  const novo = await t.ok('super@hs.com', 'adicionarContatoVenda', { empresa: 'Administradora Prédio Bom', segmento: 'CONDOMINIO', telefone: '(71) 3333-4444', contato_nome: 'Carlos', contato_cargo: 'Gerente' });
  assert.equal(novo.decisor_nome, 'Carlos');
  await t.falha('super@hs.com', 'adicionarContatoVenda', { empresa: 'Repetida', segmento: 'CONDOMINIO', telefone: '7133334444' });
  await t.falha('super@hs.com', 'adicionarContatoVenda', { empresa: 'Sem telefone', segmento: 'CONDOMINIO' });
  r = await t.ok('super@hs.com', 'registrarAtividadeVenda', { tipo: 'PROSPECT', id: novo.id, resultado: 'NUMERO_ERRADO' });
  assert.equal(r.etapa, 'PERDIDO');

  await t.ok('super@hs.com', 'salvarMetasVendas', { metas: { ligacoes: 40, pilotos: 2 }, segmentos: ['ESCOLA_CURSO'] });
  const s = await t.ok('super@hs.com', 'salaDeVendas', {});
  assert.deepEqual([s.metas.ligacoes, s.metas.pilotos, s.metas.reunioes], [40, 2, 3]);
  assert.deepEqual(s.segmentos, ['ESCOLA_CURSO']);
  assert.ok(s.fila.every((i) => i.segmento === 'ESCOLA_CURSO'));
  await t.falha('super@hs.com', 'salvarMetasVendas', { segmentos: ['VAREJO'] });
});

test('busca diária: telefone do decisor entra no contato, conta como telefone e evita repetidos', async () => {
  const { app } = await import('./helpers.js');
  const { importarProspects } = await import('../src/app/actions/prospects.js');
  const t = app();
  await t.db.UsuarioPlataforma.create({ nome: 'Hugo', email: 'super@hs.com', perfil: 'SUPERADMIN_HS', empresa_id: null, status: 'ATIVO' });
  const sys = { db: t.db, user: { id: 'sistema', perfil: 'SUPERADMIN_HS', nome: 'Sistema' }, now: () => t.estado.agora };
  const r = await importarProspects(sys, [
    { empresa: 'Wizard Unidade Centro', segmento: 'ESCOLA_CURSO', cidade: 'Natal/RN', decisor_telefone: '(84) 99999-1111', contato_nome: 'Paula', contato_cargo: 'Franqueada', fonte_url: 'https://exemplo.com/unidade' },
    { empresa: 'Outro nome, mesmo número', segmento: 'ESCOLA_CURSO', whatsapp: '84999991111', fonte_url: 'https://exemplo.com/x' },
  ]);
  assert.equal(r.criados, 1);
  assert.equal(r.duplicados, 1);
  const p = (await t.db.Prospect.filter({}))[0];
  assert.equal(p.decisor_telefone, '84999991111');
  const sala = await t.ok('super@hs.com', 'salaDeVendas');
  const it = sala.fila.find((x) => x.id === p.id);
  assert.equal(it.decisor_telefone, '84999991111');
});

test('e-mail comercial ganha link "Prefere WhatsApp?" antes da assinatura, uma vez só', async () => {
  const { comWhatsApp } = await import('../src/app/actions/prospeccao.js');
  const corpo = 'Olá, tudo bem?\n\nTexto.\n\nAbraço,\n**Hugo**\nHS Recuperação de Crédito · Acorly\ncontato@acorly.com.br';
  const r = comWhatsApp(corpo, { whatsapp: '+5571999990000', empresa: 'Colégio X' });
  assert.match(r, /Texto\.\n\[\[link:Prefere WhatsApp\? Chame a gente aqui\|https:\/\/wa\.me\/5571999990000\?text=.*Col%C3%A9gio%20X.*\]\]\n+Abraço,/);
  assert.equal(comWhatsApp(r, { whatsapp: '5571999990000' }), r);
  assert.equal(comWhatsApp(corpo, { whatsapp: '' }), corpo);
});

test('marca: usuário com nome de empresa assina como Hugo Sousa; textos antigos são atualizados no envio', async () => {
  const { apresentacao, nomePessoa, atualizarMarca } = await import('../src/app/marca.js');
  assert.equal(apresentacao('HS RECUPERA'), 'Sou Hugo Sousa, da Acorly Recuperação de Crédito, uma plataforma da HS Recuperação de Crédito.');
  assert.equal(apresentacao('Maria Silva'), 'Sou Maria Silva, da Acorly Recuperação de Crédito, uma plataforma da HS Recuperação de Crédito.');
  assert.equal(nomePessoa('HS RECUPERA'), 'Hugo Sousa');
  assert.equal(nomePessoa('sistema'), 'Hugo Sousa');
  const velho = 'Olá!\n\nSou {{remetente}}, da HS Recuperação de Crédito, de Salvador. Ajudamos escolas.\n\nAbraço,\n**{{remetente}}**\nHS Recuperação de Crédito · Acorly\ncontato@acorly.com.br';
  const novo = atualizarMarca(velho);
  assert.match(novo, /\{\{apresentacao\}\} Ajudamos escolas/);
  assert.match(novo, /\nAcorly Recuperação de Crédito, uma plataforma da HS Recuperação de Crédito\n/);
  assert.doesNotMatch(novo, /Salvador/);
});

test('rastreio Brevo: entregue, aberto (proxy não conta), clique avisa; devolução marca e-mail inválido', async () => {
  const { app } = await import('./helpers.js');
  const { registrarEventoEmail, rastreioEmails } = await import('../src/app/sdr.js');
  const t = app();
  await t.db.UsuarioPlataforma.create({ nome: 'Hugo', email: 'super@hs.com', perfil: 'SUPERADMIN_HS', empresa_id: null, status: 'ATIVO' });
  const sys = { db: t.db, user: { id: 'sistema', perfil: 'SUPERADMIN_HS', nome: 'Sistema' }, now: () => t.estado.agora };
  const agora = t.estado.agora.toISOString();
  const l1 = await t.db.Lead.create({ nome: 'x', empresa: 'Colégio A', email: 'a@a.com', whatsapp: '71999990000', origem: 'PROSPECCAO', status: 'EM_CONTATO' });
  const l2 = await t.db.Lead.create({ nome: 'y', empresa: 'Curso B', email: 'b@b.com', origem: 'PROSPECCAO', status: 'EM_CONTATO', proximo_followup: '2099-01-01' });
  const e1 = await t.db.EnvioComercial.create({ lead_id: l1.id, email: 'a@a.com', assunto: 'Oi', enviado_em: agora, mensagem_id: '<abc@smtp>' });
  await t.db.EnvioComercial.create({ lead_id: l2.id, email: 'b@b.com', assunto: 'Oi', enviado_em: agora, mensagem_id: '<def@smtp>' });
  assert.equal(await registrarEventoEmail(sys, { event: 'delivered', 'message-id': '<abc@smtp>' }), true);
  assert.equal(await registrarEventoEmail(sys, { event: 'delivered', 'message-id': '<desconhecido@x>' }), false);
  await registrarEventoEmail(sys, { event: 'proxy_open', 'message-id': '<abc@smtp>' });
  let e = (await t.db.EnvioComercial.filter({ id: e1.id }))[0];
  assert.equal(e.situacao, 'ENTREGUE'); assert.equal(e.aberturas, undefined);
  await registrarEventoEmail(sys, { event: 'opened', 'message-id': '<abc@smtp>' });
  await registrarEventoEmail(sys, { event: 'click', 'message-id': '<abc@smtp>', link: 'https://acorly.com.br/diagnostico' });
  await registrarEventoEmail(sys, { event: 'delivered', 'message-id': '<abc@smtp>' });
  e = (await t.db.EnvioComercial.filter({ id: e1.id }))[0];
  assert.equal(e.situacao, 'CLICOU');
  assert.ok(e.clicou_em && e.aberto_em);
  await registrarEventoEmail(sys, { event: 'hard_bounce', 'message-id': 'def@smtp', reason: 'mailbox not found' });
  const b = (await t.db.Lead.filter({ id: l2.id }))[0];
  assert.equal(b.email_invalido, true); assert.equal(b.proximo_followup, null);
  const r = await rastreioEmails(sys);
  assert.equal(r.rastreio_ativo, true);
  assert.equal(r.enviados, 2); assert.equal(r.entregues, 1); assert.equal(r.clicaram, 1); assert.equal(r.falharam, 1);
  assert.deepEqual(r.quentes.map((q) => [q.empresa, q.clicou]), [['Colégio A', true]]);
});

test('robô do seu dia: e-mail às 7h de dia útil, uma vez só', async () => {
  const { app } = await import('./helpers.js');
  const { enviarPlanoDoDia } = await import('../src/app/planoDia.js');
  const t = app();
  await t.db.UsuarioPlataforma.create({ nome: 'Hugo Sousa', email: 'hugo@acorly.com.br', perfil: 'SUPERADMIN_HS', empresa_id: null, status: 'ATIVO' });
  await t.db.Prospect.create({ empresa: 'Microlins Centro', segmento: 'ESCOLA_CURSO', decisor_telefone: '71988887777', contato_nome: 'Paula', status: 'A_ABORDAR', fonte_url: 'https://x.com/a' });
  const enviados = [];
  let agora = new Date('2026-12-14T09:30:00Z'); // segunda, 6h30 em Brasília
  const ctx = { db: t.db, user: { id: 'sistema', perfil: 'SUPERADMIN_HS', nome: 'Sistema' }, now: () => agora, email: { enviar: async (m) => { enviados.push(m); return true; } } };
  assert.equal(await enviarPlanoDoDia(ctx), null, 'antes das 7h não envia');
  agora = new Date('2026-12-14T10:05:00Z'); // 7h05
  const r = await enviarPlanoDoDia(ctx);
  assert.deepEqual(r, { ligacoes: 1, emails: 1 });
  assert.match(enviados[0].assunto, /1 ligações/);
  assert.ok(enviados[0].paragrafos.some((p) => /Microlins Centro \(Paula\) · 71988887777/.test(p) && /telefone de quem decide/.test(p)));
  agora = new Date('2026-12-14T11:00:00Z');
  assert.equal(await enviarPlanoDoDia(ctx), null, 'só uma vez por dia');
  agora = new Date('2026-12-19T10:05:00Z'); // sábado
  assert.equal(await enviarPlanoDoDia(ctx), null, 'fim de semana não envia');
});

test('cooperativa de crédito: recado e roteiro próprios', async () => {
  const { recadoSecretaria } = await import('../src/app/actions/vendas.js');
  const { ROTEIROS, NOME_SEGMENTO } = await import('../web/src/vendas/roteiros.js');
  const t = recadoSecretaria({ segmento: 'COOPERATIVA_CREDITO', empresa: 'Coop X' }, { vendedor: 'HS RECUPERA' });
  assert.match(t, /cooperativas de crédito/);
  assert.match(t, /diretoria/);
  assert.equal(NOME_SEGMENTO.COOPERATIVA_CREDITO, 'Cooperativas de crédito');
  assert.equal(ROTEIROS.COOPERATIVA_CREDITO.etapas.length, 5);
});
