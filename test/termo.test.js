import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cenario } from './helpers.js';
import { termoPublico, aceitarTermo } from '../src/app/actions/termo.js';

async function acordo(t, valor) {
  const A = t.empresas.A;
  const dev = await t.ok(A.adm, 'salvarDevedor', { nome: 'Marcos Pereira Lima', tipo_pessoa: 'PF', cpf_cnpj: '52998224725', whatsapp: '71998761111' });
  const div = await t.ok(A.adm, 'salvarDivida', { devedor_id: dev.id, descricao: 'Contrato de serviços', documento_referencia: 'CT-77', valor_original_centavos: valor, data_vencimento: '2026-09-10' });
  const caso = await t.ok(A.adm, 'abrirCobrancaPropria', { divida_id: div.id });
  const neg = await t.ok(A.adm, 'proporNegociacao', { caso_id: caso.id, desconto_bps: 1000, entrada_centavos: 50000, quantidade_parcelas: 3, primeira_data_vencimento: '2026-12-10', data_entrada: '2026-11-14' });
  return { A, caso, neg };
}

test('termo de acordo: a partir de R$ 5.000 e só se escolher; o devedor aceita pelo link; fica a prova', async () => {
  const t = await cenario();
  const { A, caso, neg } = await acordo(t, 600000);
  const sys = { db: t.db, now: () => t.estado.agora, user: { id: 'sistema', perfil: 'SISTEMA' }, urlBase: 'https://acorly.com.br' };
  const r = await t.ok(A.adm, 'formalizarAcordo', { negociacao_id: neg.id, aceite_devedor: true, meio_aceite: 'WHATSAPP', enviar_termo: true });
  assert.ok(r.termo, 'gerou o termo');
  assert.match(r.termo.mensagem, /\/acordo\/[a-f0-9]{36}/);
  const token = r.termo.link.split('/').pop();
  const pub = await termoPublico(sys, token);
  assert.equal(pub.situacao, 'AGUARDANDO_ACEITE');
  assert.match(pub.texto, /TERMO DE ACORDO E CONFISSÃO DE DÍVIDA/);
  assert.match(pub.texto, /Marcos Pereira Lima, CPF •••\.•••\.•47-25/, 'CPF mascarado no link público');
  assert.match(pub.texto, /R\$\s?6\.000,00/);
  assert.match(pub.texto, /CT-77/);
  assert.match(pub.hash, /^[a-f0-9]{64}$/);
  // aceite: nome completo obrigatório; grava IP, aparelho e data; vira interação e aviso
  await assert.rejects(aceitarTermo(sys, token, { nome: 'Marcos', ip: '1.2.3.4', aparelho: 'X' }), /nome completo/);
  const ok = await aceitarTermo(sys, token, { nome: 'Marcos Pereira Lima', ip: '177.10.20.30', aparelho: 'Mozilla/5.0 (Android)' });
  assert.equal(ok.situacao, 'ACEITO');
  const ac = (await t.db.Acordo.filter({ caso_id: caso.id }))[0];
  assert.deepEqual([ac.termo_status, ac.termo_aceite_ip, ac.termo_aceite_nome, ac.meio_aceite], ['ACEITO', '177.10.20.30', 'Marcos Pereira Lima', 'DOCUMENTO_ASSINADO']);
  const det = await t.ok(A.adm, 'detalheCaso', { caso_id: caso.id });
  assert.ok(det.interacoes.some((i) => /Termo de acordo aceito/.test(i.mensagem)));
  assert.equal((await t.ok(A.adm, 'cobrarHoje', {})).por_tipo.RESPONDEU, 0, 'o aceite não vira pendência na fila');
  const v = await t.ok(A.adm, 'verTermoAcordo', { acordo_id: ac.id });
  assert.equal(v.aceite_ip, '177.10.20.30');
  await t.falha(t.empresas.B.adm, 'verTermoAcordo', { acordo_id: ac.id });
  // aceitar de novo não muda nada; link inválido é recusado
  assert.equal((await aceitarTermo(sys, token, { nome: 'Outra Pessoa', ip: '9.9.9.9' })).aceite_nome, 'Marcos Pereira Lima');
  assert.equal(await termoPublico(sys, 'a'.repeat(36)), null);
  await t.falha(A.adm, 'termoAcordo', { acordo_id: ac.id }, 422);
});

test('termo: abaixo de R$ 5.000 não existe; acima, só sai se escolher (e dá para enviar depois)', async () => {
  const t = await cenario();
  const { A, neg } = await acordo(t, 300000);
  const r = await t.ok(A.adm, 'formalizarAcordo', { negociacao_id: neg.id, aceite_devedor: true, enviar_termo: true });
  assert.equal(r.termo, null, 'abaixo do limite não gera');
  const e = await t.falha(A.adm, 'termoAcordo', { acordo_id: r.acordo.id }, 422);
  assert.match(e.error, /a partir de R\$\s?5\.000,00/);

  const t2 = await cenario();
  const x = await acordo(t2, 800000);
  const r2 = await t2.ok(x.A.adm, 'formalizarAcordo', { negociacao_id: x.neg.id, aceite_devedor: true, enviar_termo: false });
  assert.equal(r2.termo, null, 'não escolheu enviar');
  assert.equal((await t2.db.Acordo.filter({ id: r2.acordo.id }))[0].termo_status, 'NAO_ENVIADO');
  const depois = await t2.ok(x.A.adm, 'termoAcordo', { acordo_id: r2.acordo.id });
  const de_novo = await t2.ok(x.A.adm, 'termoAcordo', { acordo_id: r2.acordo.id });
  assert.equal(depois.link, de_novo.link, 'reenviar usa o mesmo termo');
  await t2.falha(x.A.vis, 'termoAcordo', { acordo_id: r2.acordo.id }, 403);
});
