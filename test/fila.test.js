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
