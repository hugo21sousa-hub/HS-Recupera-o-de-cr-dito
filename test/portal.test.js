import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cenario, casosHS, cpf } from './helpers.js';
import { inicioPortal, conferirCodigo, dadosPortal, aceitarOferta, ofertasPortal, politicaPortal, buscarPorDocumento } from '../src/app/portal.js';

const sys = (t) => ({ db: t.db, now: () => t.estado.agora, user: { id: 'sistema', email: 'sistema', perfil: 'SISTEMA' }, urlBase: 'https://acorly.com.br' });
const tokenDe = (link) => link.split('/').pop();

test('ofertas do portal: à vista com desconto e parcelados respeitando entrada e parcela mínimas', () => {
  const pol = politicaPortal({ portal_desconto_avista_bps: 1000, portal_max_parcelas: 4, portal_entrada_min_bps: 3000, portal_parcela_min_centavos: 25000 });
  const of = ofertasPortal(100000, pol, '2026-11-11');
  assert.deepEqual(of.map((o) => o.id), ['AVISTA', 'P2', 'P3']); // 4x daria parcelas de R$ 233,33 (< R$ 250)
  assert.deepEqual([of[0].valor_proposto_centavos, of[0].entrada_centavos, of[0].quantidade_parcelas, of[0].data_entrada], [90000, 90000, 0, '2026-11-13']);
  assert.deepEqual([of[1].entrada_centavos, of[1].valor_parcela_centavos, of[1].parcelas[0].vencimento], [50000, 50000, '2026-12-11']);
  assert.equal(of[2].entrada_centavos, 33333, 'entrada igual às parcelas quando passa do mínimo');
  // autorização da Acorly limita: o mais restrito vale
  const lim = politicaPortal({ portal_desconto_avista_bps: 2000, portal_max_parcelas: 12 }, { status: 'ATIVA', limite_desconto_bps: 500, limite_parcelamento: 3, entrada_minima_bps: 1000 });
  assert.deepEqual([lim.desconto_bps, lim.max_pagamentos, lim.entrada_min_bps], [500, 3, 2000]);
  assert.equal(politicaPortal({}, { status: 'ATIVA', exige_aprovacao_sempre: true }).ativo, false);
});

test('portal do devedor: link, identidade (com bloqueio), escolha à vista, acordo formalizado com termo aceito e Pix', async () => {
  const t = await cenario();
  const A = t.empresas.A;
  await t.db.Empresa.update(A.empresa.id, { pix_chave: 'financeiro@loja-a.com.br', pix_tipo: 'EMAIL', pix_nome: 'Loja A', pix_cidade: 'Salvador' });
  const dev = await t.ok(A.adm, 'salvarDevedor', { nome: 'Pedro Lima Souza', tipo_pessoa: 'PF', cpf_cnpj: cpf(321), whatsapp: '71988880000' });
  const div = await t.ok(A.adm, 'salvarDivida', { devedor_id: dev.id, descricao: 'Mensalidades', valor_original_centavos: 120000, data_vencimento: '2026-09-05' });
  const caso = await t.ok(A.adm, 'abrirCobrancaPropria', { divida_id: div.id });
  const p = await t.ok(A.adm, 'portalDoDevedor', { devedor_id: dev.id });
  assert.match(p.link, /\/portal\/[a-f0-9]{36}$/);
  assert.match(p.mensagem, /Olá, Pedro!/);
  assert.equal(p.telefone, '5571988880000');
  await t.falha(t.empresas.B.adm, 'portalDoDevedor', { devedor_id: dev.id });
  const token = tokenDe(p.link);
  assert.equal((await t.ok(A.adm, 'portalDoDevedor', { devedor_id: dev.id })).link, p.link, 'mesmo link enquanto vale');

  const ini = await inicioPortal(sys(t), token);
  assert.deepEqual([ini.credor, ini.nome, ini.tamanho], ['Loja A', 'Pedro', 3]);
  assert.match(ini.pergunta, /3 primeiros números do seu CPF/);
  for (let i = 0; i < 4; i++) await assert.rejects(conferirCodigo(sys(t), token, '000'), /não confere/);
  await assert.rejects(conferirCodigo(sys(t), token, '000'), /Muitas tentativas/);
  await assert.rejects(conferirCodigo(sys(t), token, cpf(321).slice(0, 3)), /Muitas tentativas/, 'bloqueado mesmo com o código certo');
  t.estado.agora = new Date(t.estado.agora.getTime() + 31 * 60e3);
  assert.deepEqual(await conferirCodigo(sys(t), token, cpf(321).slice(0, 3)), { ok: true });

  const dados = await dadosPortal(sys(t), token);
  assert.equal(dados.dividas.length, 1);
  const d = dados.dividas[0];
  assert.equal(d.tipo, 'OFERTAS');
  assert.deepEqual(d.ofertas.map((o) => o.id), ['AVISTA', 'P2', 'P3', 'P4', 'P5', 'P6']);
  assert.equal(d.ofertas[0].valor_proposto_centavos, 108000, '10% à vista (padrão)');
  await assert.rejects(aceitarOferta(sys(t), token, { caso_id: d.caso_id, oferta_id: 'AVISTA', nome: 'Pedro' }), /nome completo/);
  const r = await aceitarOferta(sys(t), token, { caso_id: d.caso_id, oferta_id: 'AVISTA', nome: 'Pedro Lima Souza', ip: '177.1.2.3', aparelho: 'Android' });
  assert.equal(r.situacao.tipo, 'ACORDO');
  assert.equal(r.situacao.parcelas.length, 1);
  assert.match(r.situacao.parcelas[0].pagar_token, /^[a-z0-9]{12,40}$/, 'Pix da entrada gerado com a chave do credor');
  const ac = (await t.db.Acordo.filter({ caso_id: caso.id }))[0];
  assert.deepEqual([ac.valor_acordado_centavos, ac.meio_aceite, ac.termo_status, ac.termo_aceite_ip, ac.termo_aceite_nome], [108000, 'DOCUMENTO_ASSINADO', 'ACEITO', '177.1.2.3', 'Pedro Lima Souza']);
  assert.equal((await t.db.CasoCobranca.filter({ id: caso.id }))[0].status_operacional, 'ACORDO_AGUARDANDO_PAGAMENTO');
  assert.ok((await t.db.Notificacao.filter({})).some((n) => n.titulo === 'Devedor fechou acordo pelo portal'));
  // voltando ao link: mostra o acordo e as parcelas para pagar
  assert.equal((await dadosPortal(sys(t), token)).dividas[0].tipo, 'ACORDO');
  await assert.rejects(aceitarOferta(sys(t), token, { caso_id: d.caso_id, oferta_id: 'AVISTA', nome: 'Pedro Lima Souza' }), /não pode ser negociada/);
});

test('portal nos casos Acorly usa os limites da autorização; regras do credor e portal desligado', async () => {
  const t = await cenario();
  const A = t.empresas.A;
  const [caso] = await casosHS(t, 'A', [0]);
  const p = await t.ok('op1@hs.com', 'portalDoDevedor', { devedor_id: caso.devedor_id });
  const token = tokenDe(p.link);
  const d = (await dadosPortal(sys(t), token)).dividas.find((x) => x.caso_id === caso.id);
  assert.equal(d.tipo, 'OFERTAS');
  const r = await aceitarOferta(sys(t), token, { caso_id: caso.id, oferta_id: 'P3', nome: 'Devedor da Silva' });
  assert.equal(r.situacao.tipo, 'ACORDO');
  assert.equal((await t.db.Negociacao.filter({ caso_id: caso.id }))[0].status, 'CONVERTIDA_EM_ACORDO');
  // regras do credor
  const regras = await t.ok(A.adm, 'salvarRegrasPortal', { ativo: true, desconto_bps: 1500, max_pagamentos: 3, entrada_min_bps: 2500, parcela_min_centavos: 10000 });
  assert.deepEqual([regras.desconto_bps, regras.max_pagamentos], [1500, 3]);
  assert.equal(regras.exemplo.length, 3);
  await t.falha(A.vis, 'salvarRegrasPortal', { desconto_bps: 0, max_pagamentos: 1, entrada_min_bps: 0, parcela_min_centavos: 0 }, 403);
  await t.ok(A.adm, 'salvarRegrasPortal', { ativo: false, desconto_bps: 0, max_pagamentos: 1, entrada_min_bps: 0, parcela_min_centavos: 0 });
  await t.falha(A.adm, 'portalDoDevedor', { devedor_id: A.devedores[1].id }, 422);
});

test('negociar pelo site: CPF completo + 4 últimos do celular levam ao portal; dados errados não revelam nada', async () => {
  const t = await cenario();
  const A = t.empresas.A;
  const doc = cpf(777);
  const dev = await t.ok(A.adm, 'salvarDevedor', { nome: 'Lia Barros', tipo_pessoa: 'PF', cpf_cnpj: doc, whatsapp: '71987654321' });
  const div = await t.ok(A.adm, 'salvarDivida', { devedor_id: dev.id, descricao: 'Plano', valor_original_centavos: 50000, data_vencimento: '2026-09-05' });
  assert.deepEqual(await buscarPorDocumento(sys(t), { documento: doc, final_celular: '4321' }), [], 'sem cobrança aberta, nada aparece');
  await t.ok(A.adm, 'abrirCobrancaPropria', { divida_id: div.id });
  const r = await buscarPorDocumento(sys(t), { documento: doc.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4'), final_celular: '4321' });
  assert.equal(r.length, 1);
  assert.equal(r[0].credor, 'Loja A');
  assert.equal((await dadosPortal(sys(t), r[0].token)).dividas[0].tipo, 'OFERTAS');
  assert.deepEqual(await buscarPorDocumento(sys(t), { documento: doc, final_celular: '0000' }), [], 'celular errado');
  assert.deepEqual(await buscarPorDocumento(sys(t), { documento: cpf(778), final_celular: '4321' }), [], 'outro CPF');
  await assert.rejects(buscarPorDocumento(sys(t), { documento: '123', final_celular: '4321' }), /CPF ou CNPJ completo/);

  // painel do superadmin: consulta pelo site + acordo fechado sozinho
  const caso = (await dadosPortal(sys(t), r[0].token)).dividas[0];
  await aceitarOferta(sys(t), r[0].token, { caso_id: caso.caso_id, oferta_id: 'P2', nome: 'Lia Barros' });
  // voltando pelo site depois do acordo: parcelas, o que foi pago, o que falta e como pagar cada uma
  let ac = (await dadosPortal(sys(t), r[0].token)).dividas[0];
  assert.equal(ac.tipo, 'ACORDO');
  assert.deepEqual([ac.resumo.total_centavos, ac.resumo.pago_centavos, ac.resumo.falta_centavos, ac.resumo.pagas, ac.resumo.quantidade, ac.resumo.proxima_numero], [50000, 0, 50000, 0, 2, 0]);
  assert.equal(ac.parcelas[0].forma, null, 'Loja A sem chave Pix: aguarda o credor informar');
  const parc = (await t.db.Parcela.filter({})).filter((p) => p.acordo_id && p.divida_id === div.id).sort((x, y) => x.numero - y.numero);
  const linha = '2379'.padEnd(47, '1');
  await t.ok(A.adm, 'salvarPagamentoParcela', { parcela_id: parc[1].id, linha_digitavel: linha, arquivo_uri: null });
  await t.db.Parcela.update(parc[0].id, { saldo_centavos: 0, status: 'PAGA' });
  ac = (await dadosPortal(sys(t), r[0].token)).dividas[0];
  assert.deepEqual([ac.resumo.pago_centavos, ac.resumo.falta_centavos, ac.resumo.pagas, ac.resumo.proxima_numero], [25000, 25000, 1, 1]);
  assert.deepEqual([ac.parcelas[0].paga, ac.parcelas[0].valor_centavos], [true, 25000], 'parcela paga mostra o valor original');
  assert.equal(ac.parcelas[1].forma.linha_digitavel, linha, 'boleto informado pelo credor aparece para o devedor');

  const painel = await t.ok('super@hs.com', 'painelPortal', { dias: 30 });
  assert.deepEqual([painel.buscas_site, painel.buscas_encontradas, painel.acessos_site, painel.devedores_acessaram], [4, 1, 1, 1]);
  assert.deepEqual([painel.acordos, painel.acordos_site, painel.valor_acordado_centavos, painel.conversao_bps], [1, 1, 50000, 10000]);
  assert.equal(painel.ultimos[0].devedor, 'Lia Barros');
  assert.equal(painel.ultimos[0].origem, 'SITE');
  assert.equal(painel.por_empresa[0].empresa, 'Loja A');
  assert.equal(painel.serie.length, 30);
  const ev = await t.db.EventoPortal.filter({ tipo: 'BUSCA_SITE' });
  assert.ok(ev.every((e) => !('documento' in e) && !e.devedor_id), 'busca não guarda dados pessoais');
  await t.falha(A.adm, 'painelPortal', {});
});
