import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cenario } from './helpers.js';

const dia = (t, n) => new Date(t.estado.agora.getTime() + n * 864e5).toISOString().slice(0, 10);
const tipos = (f) => Object.fromEntries(Object.entries(f.por_tipo).filter(([, n]) => n));

test('cobrar hoje: sem contato, retorno, resposta esperando, promessa que venceu, sem resposta há dias', async () => {
  const t = await cenario();
  const A = t.empresas.A;
  const f0 = await t.ok(A.adm, 'cobrarHoje', {});
  assert.deepEqual([f0.total, f0.vencidas_sem_cobranca.quantidade, f0.vencidas_sem_cobranca.valor_centavos], [0, 3, 300000]);
  await t.ok(A.fin, 'abrirCobrancaPropria', { todas_vencidas: true });
  const casos = (await t.db.CasoCobranca.filter({ empresa_id: A.empresa.id })).sort((a, b) => (a.divida_id > b.divida_id ? 1 : -1));
  const [c1, c2, c3] = casos.map((c) => c.id);
  let f = await t.ok(A.adm, 'cobrarHoje', {});
  assert.deepEqual(tipos(f), { SEM_CONTATO: 3 });
  assert.equal(f.vencidas_sem_cobranca.quantidade, 0);
  assert.equal(f.grupos.SEM_CONTATO[0].saldo_centavos, 100000);

  // c1: contato com retorno para hoje → vira RETORNO; novo contato hoje tira da fila
  await t.ok(A.adm, 'registrarInteracao', { caso_id: c1, canal: 'TELEFONE', tipo_interacao: 'LIGACAO', resultado: 'SEM_RESPOSTA', proxima_acao_data: dia(t, 0) });
  f = await t.ok(A.adm, 'cobrarHoje', {});
  assert.deepEqual(tipos(f), { RETORNO: 1, SEM_CONTATO: 2 });
  await t.ok(A.adm, 'registrarInteracao', { caso_id: c1, canal: 'WHATSAPP', tipo_interacao: 'MENSAGEM_ENVIADA', mensagem: 'Olá, tudo bem? Podemos conversar sobre a mensalidade em aberto?' });
  assert.deepEqual(tipos(await t.ok(A.adm, 'cobrarHoje', {})), { SEM_CONTATO: 2 }, 'retorno feito sai da fila');

  // c2: promessa de pagamento para daqui a 2 dias (some até lá) · c3: respondeu e ninguém retornou
  await t.ok(A.fin, 'registrarInteracao', { caso_id: c2, canal: 'WHATSAPP', tipo_interacao: 'RESPOSTA_DEVEDOR', resposta: 'Pago na sexta', resultado: 'PROMESSA_PAGAMENTO', promessa_data: dia(t, 2), promessa_valor_centavos: 50000 });
  await t.falha(A.adm, 'registrarInteracao', { caso_id: c2, canal: 'WHATSAPP', tipo_interacao: 'RESPOSTA_DEVEDOR', resposta: 'x', resultado: 'PROMESSA_PAGAMENTO', promessa_data: dia(t, -1) }, 422);
  await t.ok(A.adm, 'registrarInteracao', { caso_id: c3, canal: 'WHATSAPP', tipo_interacao: 'RESPOSTA_DEVEDOR', resposta: 'Quero parcelar', resultado: 'RESPONDEU' });
  f = await t.ok(A.adm, 'cobrarHoje', {});
  assert.deepEqual(tipos(f), { RESPONDEU: 1 });
  assert.equal(f.grupos.RESPONDEU[0].texto, 'Quero parcelar');

  // dois dias depois: a promessa venceu; c1 está sem resposta há 2 dias (ainda não entra)
  t.estado.agora = new Date(t.estado.agora.getTime() + 2 * 864e5);
  f = await t.ok(A.adm, 'cobrarHoje', {});
  assert.deepEqual(tipos(f), { PROMESSA: 1, RESPONDEU: 1 });
  const p = f.grupos.PROMESSA[0];
  assert.match(p.texto, /Prometeu pagar R\$\s?500,00 em \d{2}\/\d{2}\/2026/);
  assert.equal(p.pagamento_informado, false);
  await t.ok(A.fin, 'informarPagamento', { caso_id: c2, valor_centavos: 50000, data_informada: dia(t, 0), forma_pagamento: 'PIX' });
  assert.equal((await t.ok(A.adm, 'cobrarHoje', {})).grupos.PROMESSA[0].pagamento_informado, true);
  // adiar e concluir pela fila
  await t.falha(A.adm, 'adiarTarefa', { tarefa_id: p.tarefa_id, data_prazo: dia(t, -1) }, 422);
  await t.ok(A.adm, 'adiarTarefa', { tarefa_id: p.tarefa_id, data_prazo: dia(t, 1) });
  assert.equal((await t.ok(A.adm, 'cobrarHoje', { resumo: true })).por_tipo.PROMESSA, 0);

  // mais um dia: c1 sem resposta há 3 dias
  t.estado.agora = new Date(t.estado.agora.getTime() + 864e5);
  f = await t.ok(A.adm, 'cobrarHoje', {});
  assert.equal(f.por_tipo.SEM_RETORNO, 1);
  assert.equal(f.grupos.SEM_RETORNO[0].caso_id, c1);
  await t.ok(A.adm, 'concluirTarefa', { tarefa_id: p.tarefa_id });
  assert.equal((await t.ok(A.adm, 'cobrarHoje', {})).por_tipo.PROMESSA, 0);

  // quem só visualiza não tem fila; outra empresa não vê nada daqui
  await t.falha(A.vis, 'cobrarHoje', {}, 403);
  assert.equal((await t.ok(t.empresas.B.adm, 'cobrarHoje', {})).total, 0);
  await t.falha(t.empresas.B.adm, 'adiarTarefa', { tarefa_id: p.tarefa_id, data_prazo: dia(t, 3) });
});

test('funil: cada devedor na etapa certa, com valores; arrastar muda o status permitido; valores de hoje', async () => {
  const t = await cenario();
  const A = t.empresas.A;
  await t.ok(A.fin, 'abrirCobrancaPropria', { todas_vencidas: true });
  const [c1, c2, c3] = (await t.db.CasoCobranca.filter({ empresa_id: A.empresa.id })).map((c) => c.id);
  await t.ok(A.adm, 'registrarInteracao', { caso_id: c1, canal: 'WHATSAPP', tipo_interacao: 'MENSAGEM_ENVIADA', mensagem: 'Olá, podemos conversar sobre a mensalidade em aberto?' });
  await t.ok(A.adm, 'registrarInteracao', { caso_id: c2, canal: 'WHATSAPP', tipo_interacao: 'RESPOSTA_DEVEDOR', resposta: 'Pago dia 20', resultado: 'PROMESSA_PAGAMENTO', promessa_data: dia(t, 0), promessa_valor_centavos: 40000 });
  let f = await t.ok(A.adm, 'funilCobranca', {});
  const qtd = (e) => f.colunas[e].quantidade;
  assert.deepEqual([qtd('SEM_CONTATO'), qtd('CONTATADO'), qtd('RESPONDEU')], [1, 1, 1]);
  assert.equal(f.colunas.SEM_CONTATO.valor_centavos, 100000);
  assert.equal(f.colunas.RESPONDEU.cartoes[0].na_fila_hoje, true, 'promessa vence hoje');
  // arrastar: Respondeu → Negociando; Parado exige motivo; Pago não é destino de arraste
  await t.ok(A.adm, 'alterarStatusCaso', { caso_id: c2, status: 'EM_NEGOCIACAO' });
  await t.falha(A.adm, 'alterarStatusCaso', { caso_id: c3, status: 'SEM_SUCESSO' }, 422);
  await t.ok(A.adm, 'alterarStatusCaso', { caso_id: c3, status: 'SEM_SUCESSO', motivo: 'Não localizado' });
  f = await t.ok(A.adm, 'funilCobranca', {});
  assert.deepEqual([qtd('NEGOCIANDO'), qtd('PARADO'), qtd('SEM_CONTATO')], [1, 1, 0]);
  assert.equal(f.destino_arraste.PAGO, undefined);
  assert.equal((await t.ok(A.adm, 'funilCobranca', { origem: 'ACORLY' })).colunas.SEM_CONTATO.quantidade, 0);
  await t.falha(A.vis, 'funilCobranca', {}, 403);
  // valores de hoje: promessa entra como "mais perto de entrar" pelo valor prometido
  const h = await t.ok(A.adm, 'cobrarHoje', {});
  assert.equal(h.valores.mais_perto_centavos, 40000);
  assert.equal(h.valores.em_jogo_centavos, 100000);
  assert.equal(h.valores.recuperado_mes_centavos, 0);
});

test('telefone fixo: sem botão de WhatsApp, com ligar', async () => {
  const t = await cenario();
  const A = t.empresas.A;
  const dev = await t.ok(A.adm, 'salvarDevedor', { nome: 'Colégio Fixo', tipo_pessoa: 'PF', cpf_cnpj: '', telefone: '7135053400' });
  const d = await t.ok(A.adm, 'salvarDivida', { devedor_id: dev.id, descricao: 'Mensalidade', valor_original_centavos: 202010, data_vencimento: '2026-09-10' });
  await t.ok(A.adm, 'abrirCobrancaPropria', { divida_ids: [d.id, A.dividas[0].id] });
  const i = (await t.ok(A.adm, 'cobrarHoje', {})).grupos.SEM_CONTATO.find((x) => x.devedor_nome === 'Colégio Fixo');
  assert.deepEqual([i.tem_whatsapp, i.telefone_fixo], [false, '557135053400']);
  const cel = (await t.ok(A.adm, 'cobrarHoje', {})).grupos.SEM_CONTATO.find((x) => x.devedor_nome !== 'Colégio Fixo');
  assert.equal(cel.tem_whatsapp, true);
});

test('passar para a Acorly a qualquer momento: a cobrança própria é encerrada e o histórico vai junto; com acordo em andamento, não', async () => {
  const t = await cenario();
  const A = t.empresas.A;
  const [d1, d2] = A.dividas;
  await t.ok(A.adm, 'abrirCobrancaPropria', { divida_ids: [d1.id, d2.id] });
  const proprio = (await t.db.CasoCobranca.filter({ divida_id: d1.id }))[0];
  await t.ok(A.adm, 'registrarInteracao', { caso_id: proprio.id, canal: 'WHATSAPP', tipo_interacao: 'MENSAGEM_ENVIADA', mensagem: 'Olá, podemos conversar sobre a mensalidade em aberto?', proxima_acao_data: dia(t, 2) });
  const previa = await t.ok(A.adm, 'encaminharAcorly', { divida_ids: [d1.id] });
  assert.equal(previa.entram.length, 1);
  assert.match(previa.entram[0].avisos[0], /cobrança própria.*encerrada/);
  const r = await t.ok(A.adm, 'encaminharAcorly', { divida_ids: [d1.id], confirmacao: true });
  assert.equal(r.casos_criados, 1);
  const casos = await t.db.CasoCobranca.filter({ divida_id: d1.id });
  const antigo = casos.find((c) => c.id === proprio.id);
  const novo = casos.find((c) => c.id !== proprio.id);
  assert.deepEqual([antigo.status_operacional, antigo.encerrado_por_transferencia, novo.modalidade_cobranca, novo.caso_anterior_id], ['SEM_SUCESSO', true, 'HS_GERENCIADA', proprio.id]);
  assert.equal((await t.db.Tarefa.filter({ caso_id: proprio.id }))[0].status, 'CANCELADA', 'retorno da cobrança própria sai da fila');
  const det = await t.ok(A.adm, 'detalheCaso', { caso_id: novo.id });
  assert.ok(det.interacoes.some((i) => i.do_caso_anterior && /mensalidade em aberto/.test(i.mensagem)));
  assert.equal((await t.ok(A.adm, 'funilCobranca', {})).colunas.PARADO.quantidade, 0, 'transferida não conta como parada');
  // de novo: já está com a Acorly
  const de_novo = await t.ok(A.adm, 'encaminharAcorly', { divida_ids: [d1.id] });
  assert.match(de_novo.nao_entram[0].motivos[0], /Já está em cobrança com a Acorly/);
  // acordo em andamento na cobrança própria: explica o que fazer
  const c2 = (await t.db.CasoCobranca.filter({ divida_id: d2.id }))[0];
  await t.db.CasoCobranca.update(c2.id, { status_operacional: 'ACORDO_AGUARDANDO_PAGAMENTO' });
  const p2 = await t.ok(A.adm, 'encaminharAcorly', { divida_ids: [d2.id] });
  assert.match(p2.nao_entram[0].motivos[0], /acordo ou pagamento em andamento/);
});
