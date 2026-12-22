import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cenario, cpf } from './helpers.js';
import { rodarMensalidades, processarWebhookAsaasEmpresa, mensalidadePublica, respostaAoLembrete, vencimentoNoMes } from '../src/app/mensalidades.js';
import { processarWebhookWhatsApp } from '../src/app/actions/whatsapp.js';

const SISTEMA = { id: 'sistema', nome: 'Sistema', email: 'sistema', perfil: 'SISTEMA', status: 'ATIVO' };
const PIX = '11222333000181';

function zapFalso() {
  const enviados = [];
  return { enviados, disponivel: true, enviarModelo: async (para, nome, idioma, params) => { enviados.push({ para, nome, params }); return `wamid.${enviados.length}`; }, enviarTexto: async (para, texto) => { enviados.push({ para, texto }); return 'wamid.t'; } };
}
const cofreFalso = { cifrar: (t) => `c:${t}`, decifrar: (t) => String(t).slice(2), hash: (t) => `h:${t}`, token: () => 'tok123' };

const acorlyArmadilha = { disponivel: true, enviarModelo: async () => { throw new Error('número da Acorly usado com cliente'); }, enviarTexto: async () => { throw new Error('número da Acorly usado com cliente'); } };
const doCliente = (zap) => ({ whatsapp: acorlyArmadilha, cofre: cofreFalso, whatsappDe: ({ token, phoneId }) => { assert.equal(token, 'tok-escola'); assert.equal(phoneId, '5550001112'); return zap; } });

async function rodar(t, quando, extras = {}) {
  const pos = [];
  const ctx = { db: t.db, user: SISTEMA, authEmail: 'sistema', now: () => new Date(quando), urlBase: 'https://acorly.com.br', aposConfirmar: pos, ...extras };
  const r = await rodarMensalidades(ctx);
  for (const f of pos) await f();
  return r;
}

async function preparar() {
  const t = await cenario();
  const A = t.empresas.A;
  await t.db.Empresa.update(A.empresa.id, { pix_chave: PIX, pix_nome: 'Loja A', pix_cidade: 'Salvador' });
  // número oficial do cliente, cadastrado pela equipe Acorly
  await t.db.ConfiguracaoEmpresa.create({ empresa_id: A.empresa.id, zap_phone_id: '5550001112', zap_waba_id: '5550009999', zap_token_cifrado: 'c:tok-escola', zap_conectado_em: '2026-11-01T00:00:00Z' });
  return { t, A };
}

test('vencimento no mês respeita o último dia', () => {
  assert.equal(vencimentoNoMes('2027-02', 28), '2027-02-28');
  assert.equal(vencimentoNoMes('2026-12', 5), '2026-12-05');
});

test('mensalidade recorrente: gera o mês, lembra 2 dias antes com Pix, atrasa e passa para a Acorly', async () => {
  const { t, A } = await preparar();
  assert.match((await t.falha(A.adm, 'configurarMensalidades', { passar_auto: true }, 422)).error, /confirme a autorização/);
  await t.ok(A.adm, 'configurarMensalidades', { ativo: true, passar_auto: true, aceite: true });
  const { devedor } = await t.ok(A.adm, 'salvarClienteMensalidade', { nome: 'Maria Souza', cpf_cnpj: cpf(91), whatsapp: '71988887777', descricao: 'Mensalidade - Ana (5º ano)', valor_centavos: 85000, dia_vencimento: 15 });
  const ms = (await t.db.Mensalidade.filter({ devedor_id: devedor.id })).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  assert.deepEqual(ms.map((m) => m.vencimento), ['2026-11-15', '2026-12-15']);
  assert.equal(ms[0].status, 'A_VENCER');

  // visualizador não cadastra; outra empresa não mexe
  await t.falha(A.vis, 'salvarClienteMensalidade', { nome: 'X', cpf_cnpj: cpf(92), valor_centavos: 100, dia_vencimento: 5 }, 403);
  await t.falha(t.empresas.B.adm, 'marcarMensalidadePaga', { mensalidade_id: ms[0].id }, 404);

  // 3 dias antes: nada; 2 dias antes: lembrete com o link de pagamento
  const zap = zapFalso();
  assert.equal((await rodar(t, '2026-11-12T14:00:00Z', doCliente(zap))).lembretes, 0);
  assert.equal((await rodar(t, '2026-11-13T14:00:00Z', doCliente(zap))).lembretes, 1);
  assert.equal(zap.enviados.length, 1);
  const env = zap.enviados[0];
  assert.equal(env.para, '5571988887777');
  assert.equal(env.nome, 'lembrete_mensalidade');
  assert.deepEqual(env.params.slice(0, 5).map((x) => x.replace(/\s/g, ' ')), ['Maria', 'Loja A', 'o pagamento de Mensalidade - Ana (5º ano) (novembro/2026)', '15/11/2026', 'R$ 850,00']);
  assert.match(env.params[5], /^https:\/\/acorly\.com\.br\/pagar\/[a-z0-9]+$/);
  let m = await t.db.Mensalidade.filter({ id: ms[0].id }).then((x) => x[0]);
  assert.equal(m.forma, 'PIX_CHAVE');
  assert.equal(m.mensagem_id, 'wamid.1');
  const pub = await mensalidadePublica({ db: t.db, now: () => new Date('2026-11-13T14:00:00Z') }, m.token_publico);
  assert.equal(pub.credor, 'Loja A');
  assert.equal(pub.valor_centavos, 85000);
  assert.match(pub.pix_copia_cola, /^000201/);
  // não repete
  assert.equal((await rodar(t, '2026-11-14T14:00:00Z', doCliente(zap))).lembretes, 0);

  // venceu e não pagou: atrasada; no 5º dia vira dívida e vai para a cobrança da Acorly
  assert.equal((await rodar(t, '2026-11-16T14:00:00Z', doCliente(zap))).atrasadas, 1);
  assert.equal((await rodar(t, '2026-11-19T14:00:00Z', doCliente(zap))).com_acorly, 0);
  const r = await rodar(t, '2026-11-20T14:00:00Z', doCliente(zap));
  assert.equal(r.com_acorly, 1);
  m = (await t.db.Mensalidade.filter({ id: ms[0].id }))[0];
  assert.equal(m.status, 'COM_ACORLY');
  const div = (await t.db.Divida.filter({ id: m.divida_id }))[0];
  assert.equal(div.valor_original_centavos, 85000);
  assert.equal(div.modalidade_cobranca, 'HS_GERENCIADA');
  assert.equal((await t.db.CasoCobranca.filter({ divida_id: div.id }))[0].status_operacional, 'AGUARDANDO_VALIDACAO');
  assert.ok((await t.db.Notificacao.filter({ empresa_id: A.empresa.id })).some((n) => n.tipo === 'MENSALIDADES_ATRASADAS'));

  const painel = await t.ok(A.fin, 'painelMensalidades');
  assert.equal(painel.mes.com_acorly.qtd, 1);
  assert.equal(painel.configuracao.passar_auto, true);
});

test('sem passagem automática: atraso vira dívida da própria empresa; segurar e baixa manual impedem a cobrança', async () => {
  const { t, A } = await preparar();
  await t.ok(A.adm, 'configurarMensalidades', { ativo: true, dias_acorly: 3 });
  const a = await t.ok(A.adm, 'salvarClienteMensalidade', { nome: 'João Lima', cpf_cnpj: cpf(93), whatsapp: '71977776666', descricao: 'Curso de inglês', valor_centavos: 30000, vencimento: '2026-11-12' });
  const b = await t.ok(A.adm, 'salvarClienteMensalidade', { nome: 'Rita Alves', cpf_cnpj: cpf(94), whatsapp: '71966665555', descricao: 'Curso de inglês', valor_centavos: 30000, vencimento: '2026-11-12' });
  const c = await t.ok(A.adm, 'salvarClienteMensalidade', { nome: 'Caio Reis', cpf_cnpj: cpf(95), whatsapp: '71955554444', descricao: 'Curso de inglês', valor_centavos: 30000, vencimento: '2026-11-12' });
  await t.ok(A.fin, 'segurarMensalidade', { mensalidade_id: b.mensalidade.id });
  await t.ok(A.fin, 'marcarMensalidadePaga', { mensalidade_id: c.mensalidade.id });
  await rodar(t, '2026-11-16T14:00:00Z', doCliente(zapFalso()));
  const [ma, mb, mc] = await Promise.all([a, b, c].map(async (x) => (await t.db.Mensalidade.filter({ id: x.mensalidade.id }))[0]));
  assert.equal(ma.status, 'ATRASADA');
  assert.ok(ma.divida_id, 'virou dívida');
  assert.equal((await t.db.Divida.filter({ id: ma.divida_id }))[0].modalidade_cobranca, 'AUTOCONTRATADA');
  assert.ok(!mb.divida_id, 'segurada');
  assert.equal(mc.status, 'PAGA');
  assert.equal(mc.baixa, 'MANUAL');
});

test('Asaas da escola: conecta, cria a cobrança no lembrete e dá baixa pelo webhook', async () => {
  const { t, A } = await preparar();
  const chamadas = [];
  const asaasFalso = (chave, ambiente) => ({
    saldo: async () => { chamadas.push(['saldo', chave, ambiente]); return { balance: 0 }; },
    dadosConta: async () => ({ companyName: 'Loja A Ltda' }),
    criarWebhook: async (w) => { chamadas.push(['webhook', w]); return { id: 'wh1' }; },
    criarClienteSemAvisos: async (c) => { chamadas.push(['cliente', c]); return { id: 'cus_1' }; },
    criarCobranca: async (c) => { chamadas.push(['cobranca', c]); return { id: 'pay_1', invoiceUrl: 'https://www.asaas.com/i/pay_1', bankSlipUrl: 'https://www.asaas.com/b/pay_1' }; },
    cobranca: async () => ({ status: 'PENDING' }),
  });
  t.estado.extras = { cofre: cofreFalso, asaasDe: asaasFalso, urlBase: 'https://acorly.com.br' };
  const r = await t.ok(A.adm, 'conectarAsaasEmpresa', { chave: '$aact_prod_000000000000000000000000000000', ambiente: 'producao' });
  assert.equal(r.conta, 'Loja A Ltda');
  const wh = chamadas.find((c) => c[0] === 'webhook')[1];
  assert.equal(wh.url, `https://acorly.com.br/webhooks/asaas-empresa/${A.empresa.id}`);
  const cfg = (await t.db.ConfiguracaoEmpresa.filter({ empresa_id: A.empresa.id }))[0];
  assert.equal(cfg.asaas_chave_cifrada, 'c:$aact_prod_000000000000000000000000000000');
  assert.equal(cfg.asaas_webhook_hash, 'h:tok123');
  assert.ok(!JSON.stringify(await t.db.HistoricoAuditoria.filter({})).includes('aact_'), 'chave fora da auditoria');

  await t.ok(A.adm, 'configurarMensalidades', { ativo: true });
  const { mensalidade } = await t.ok(A.adm, 'salvarClienteMensalidade', { nome: 'Paula Dias', cpf_cnpj: cpf(96), whatsapp: '71944443333', descricao: 'Matrícula 2027', valor_centavos: 50000, vencimento: '2026-11-13' });
  const zap = zapFalso();
  await rodar(t, '2026-11-12T14:00:00Z', { ...doCliente(zap), asaasDe: asaasFalso });
  assert.equal(zap.enviados[0].params[5], 'https://www.asaas.com/i/pay_1');
  assert.deepEqual(chamadas.find((c) => c[0] === 'cobranca')[1].valorCentavos, 50000);
  let m = (await t.db.Mensalidade.filter({ id: mensalidade.id }))[0];
  assert.equal(m.forma, 'ASAAS');

  const ctx = { db: t.db, user: SISTEMA, now: () => new Date('2026-11-13T15:00:00Z'), aposConfirmar: [] };
  assert.equal((await processarWebhookAsaasEmpresa(ctx, t.empresas.B.empresa.id, { event: 'PAYMENT_RECEIVED', payment: { id: 'pay_1', value: 500 } })).ignorado, true, 'cobrança de outra empresa');
  assert.equal((await processarWebhookAsaasEmpresa(ctx, A.empresa.id, { event: 'PAYMENT_RECEIVED', payment: { id: 'pay_1', value: 500, paymentDate: '2026-11-13' } })).baixa, true);
  m = (await t.db.Mensalidade.filter({ id: mensalidade.id }))[0];
  assert.equal(m.status, 'PAGA');
  assert.equal(m.baixa, 'ASAAS');
  assert.equal(m.pago_valor_centavos, 50000);
});

test('responsável responde ao lembrete no WhatsApp oficial da escola: resposta automática e aviso à escola', async () => {
  const { t, A } = await preparar();
  await t.ok(A.adm, 'configurarMensalidades', { ativo: true });
  await t.ok(A.adm, 'salvarClienteMensalidade', { nome: 'Carla Nunes', cpf_cnpj: cpf(97), whatsapp: '71933332222', descricao: 'Mensalidade', valor_centavos: 70000, vencimento: '2026-11-13' });
  const zap = zapFalso();
  await rodar(t, '2026-11-12T14:00:00Z', doCliente(zap));
  const pos = [];
  const ctx = { db: t.db, user: SISTEMA, now: () => new Date('2026-11-12T16:00:00Z'), ...doCliente(zap), aposConfirmar: pos };
  const r = await processarWebhookWhatsApp(ctx, { entry: [{ changes: [{ value: { metadata: { phone_number_id: '5550001112' }, messages: [{ id: 'm1', from: '5571933332222', type: 'text', text: { body: 'Já paguei ontem' } }] } }] }] });
  for (const f of pos) await f();
  assert.equal(r.mensalidades, 1);
  assert.match(zap.enviados.at(-1).texto, /já avisamos a equipe da Loja A/);
  assert.ok((await t.db.Notificacao.filter({ empresa_id: A.empresa.id })).some((n) => n.tipo === 'MENSALIDADE_RESPOSTA' && /Já paguei/.test(n.mensagem)));
  assert.equal(await respostaAoLembrete(ctx, A.empresa.id, [], '5571900000000', 'oi'), false);
  assert.equal((await t.db.ConversaWhatsApp.filter({})).length, 0, 'nada no atendimento da Acorly');
});

test('ligar o lembrete exige forma de pagamento; importação para no limite do plano', async () => {
  const t = await cenario();
  const A = t.empresas.A;
  assert.match((await t.falha(A.adm, 'configurarMensalidades', { ativo: true }, 422)).error, /chave Pix/);
  const r = await t.ok(A.adm, 'importarMensalidades', { linhas: [
    { nome: 'Ana', cpf_cnpj: cpf(98), whatsapp: '71922221111', descricao: 'Mensalidade', valor_centavos: 40000, dia_vencimento: 20 },
    { nome: 'Bia', cpf_cnpj: '123', whatsapp: '71922221112', valor_centavos: 40000, dia_vencimento: 20 },
    { nome: 'Cid', cpf_cnpj: cpf(99), whatsapp: '71922221113', valor_centavos: 40000, dia_vencimento: 40 },
  ] });
  assert.equal(r.importadas, 1);
  assert.equal(r.erros.length, 2);
});

test('baixa pelo extrato (OFX e CSV de qualquer banco): automática quando é seguro, sugestão quando há dúvida', async () => {
  const { lerExtrato, valorExtrato, nomeConfere } = await import('../src/core/extrato.js');
  assert.equal(valorExtrato('1.234,56'), 123456);
  assert.equal(valorExtrato('-50,00'), -5000);
  assert.equal(valorExtrato('850.00'), 85000);
  assert.equal(valorExtrato('120,00 D'), -12000);
  assert.equal(nomeConfere('Maria Souza Lima', 'PIX RECEBIDO MARIA S LIMA'), 2);

  const { t, A } = await preparar();
  const cad = async (nome, seed, valor, venc) => (await t.ok(A.adm, 'salvarClienteMensalidade', { nome, cpf_cnpj: cpf(seed), whatsapp: `7198888${String(seed).padStart(4, '0')}`, descricao: 'Mensalidade', valor_centavos: valor, vencimento: venc })).mensalidade;
  const maria = await cad('Maria Souza Lima', 61, 85000, '2026-11-10');
  const joao = await cad('João Pedro Alves', 62, 60000, '2026-11-10');
  const rita = await cad('Rita Gomes', 63, 60000, '2026-11-10');

  const ofx = `OFXHEADER:100
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261109120000[-3:BRT]<TRNAMT>850.00<FITID>A1<MEMO>PIX RECEBIDO - MARIA S LIMA</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261110<TRNAMT>600.00<FITID>A2<MEMO>PIX RECEBIDO - FULANO DE TAL</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261110<TRNAMT>-600.00<FITID>A3<MEMO>PAGAMENTO FORNECEDOR</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261110<TRNAMT>1999.00<FITID>A4<MEMO>TED RECEBIDA</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
  assert.equal(lerExtrato(ofx).length, 4);
  await t.falha(A.vis, 'importarExtrato', { conteudo: ofx, nome_arquivo: 'extrato.ofx' }, 403);
  const r = await t.ok(A.fin, 'importarExtrato', { conteudo: ofx, nome_arquivo: 'extrato.ofx' });
  assert.equal(r.creditos, 3);
  assert.equal(r.baixados.length, 1, 'Maria: valor + nome');
  assert.equal(r.sugestoes, 1, '600 de "Fulano": João ou Rita, a empresa confirma');
  assert.equal(r.sem_par, 1);
  assert.equal((await t.db.Mensalidade.filter({ id: maria.id }))[0].baixa, 'EXTRATO');

  // o mesmo arquivo de novo não dá baixa em dobro
  assert.equal((await t.ok(A.fin, 'importarExtrato', { conteudo: ofx, nome_arquivo: 'extrato.ofx' })).repetidos, 3);

  const conf = await t.ok(A.fin, 'conferenciaExtrato');
  assert.equal(conf.itens.length, 1);
  assert.deepEqual(conf.itens[0].opcoes.map((o) => o.id).sort(), [joao.id, rita.id].sort());
  await t.falha(t.empresas.B.adm, 'confirmarExtrato', { lancamento_id: conf.itens[0].id, mensalidade_id: rita.id }, 404);
  await t.ok(A.fin, 'confirmarExtrato', { lancamento_id: conf.itens[0].id, mensalidade_id: rita.id });
  assert.equal((await t.db.Mensalidade.filter({ id: rita.id }))[0].status, 'PAGA');
  assert.equal((await t.db.Mensalidade.filter({ id: joao.id }))[0].status, 'ATRASADA', 'João ainda não pagou');

  // CSV com colunas de crédito e débito e linhas do banco antes do cabeçalho
  const csv = 'Banco Exemplo;Conta 123\nPeríodo: 01/11 a 30/11\nData;Histórico;Crédito;Débito\n12/11/2026;PIX REC JOAO PEDRO ALVES;600,00;\n12/11/2026;TARIFA;;12,90\n';
  const r2 = await t.ok(A.fin, 'importarExtrato', { conteudo: csv, nome_arquivo: 'extrato.csv' });
  assert.equal(r2.creditos, 1);
  assert.equal(r2.baixados.length, 1);
  assert.equal((await t.db.Mensalidade.filter({ id: joao.id }))[0].status, 'PAGA');
});

test('sem o número oficial do cliente o lembrete não usa o da Acorly; só a equipe Acorly cadastra o número', async () => {
  const t = await cenario();
  const A = t.empresas.A;
  await t.db.Empresa.update(A.empresa.id, { pix_chave: PIX });
  await t.ok(A.adm, 'configurarMensalidades', { ativo: true });
  const { mensalidade } = await t.ok(A.adm, 'salvarClienteMensalidade', { nome: 'Lia Prado', cpf_cnpj: cpf(71), whatsapp: '71911110000', descricao: 'Mensalidade', valor_centavos: 50000, vencimento: '2026-11-13' });
  const r = await rodar(t, '2026-11-12T14:00:00Z', { whatsapp: acorlyArmadilha });
  assert.equal(r.lembretes, 0);
  // sem o número oficial não é falha: o lembrete fica na lista para a empresa mandar pelo próprio WhatsApp
  assert.ok(!(await t.db.Mensalidade.filter({ id: mensalidade.id }))[0].lembrete_falha);

  const zap = { ...zapFalso(), statusNumero: async () => ({ display_phone_number: '+55 71 3333-4444', verified_name: 'Loja A' }), assinarApp: async () => ({ success: true }) };
  t.estado.extras = { cofre: cofreFalso, whatsappDe: () => zap };
  const dados = { empresa_id: A.empresa.id, phone_number_id: '5550001112', waba_id: '5550009999', token: 'x'.repeat(60), app_secret: 'a'.repeat(32) };
  // a implantação na Meta é só da equipe Acorly: o cliente não conecta, não vê IDs nem Webhook
  assert.match((await t.falha(A.adm, 'conectarWhatsAppEmpresa', dados, 403)).error, /equipe Acorly, em até 7 dias/);
  await t.falha(A.adm, 'modeloLembreteMeta', {}, 403);
  // no teste grátis o número oficial não é conectado: os lembretes saem pelo WhatsApp da própria empresa
  assert.match((await t.falha('super@hs.com', 'conectarWhatsAppEmpresa', dados, 422)).error, /depois da assinatura/);
  assert.match((await t.falha('super@hs.com', 'conectarWhatsAppEmpresa', { ...dados, app_secret: '123' }, 422)).error, /Chave secreta do app/);
  const [plano] = await t.db.Plano.filter({});
  await t.db.Assinatura.create({ empresa_id: A.empresa.id, plano_id: plano?.id || 'p1', status: 'ATIVA', data_inicio: '2026-11-01', data_vencimento: '2027-11-01' });
  const c = await t.ok('super@hs.com', 'conectarWhatsAppEmpresa', dados);
  assert.equal(c.numero, '+55 71 3333-4444');
  assert.equal(c.webhook.verify_token, 'tok123');
  assert.match(c.webhook.url, new RegExp(`/webhooks/whatsapp/empresa/${A.empresa.id}$`));
  const cfg = (await t.db.ConfiguracaoEmpresa.filter({ empresa_id: A.empresa.id }))[0];
  assert.equal(cfg.zap_app_secret_cifrado, `c:${'a'.repeat(32)}`);
  const doCliente = await t.ok(A.fin, 'whatsappDoClienteStatus');
  assert.equal(doCliente.conectado, true);
  assert.equal(doCliente.webhook, undefined);
  assert.equal(doCliente.phone_number_id, undefined);
  assert.match((await t.falha('super@hs.com', 'conectarWhatsAppEmpresa', { ...dados, empresa_id: t.empresas.B.empresa.id }, 422)).error, /outra empresa/);
  assert.equal((await t.ok('super@hs.com', 'whatsappDoClienteStatus', { empresa_id: A.empresa.id })).conectado, true);
});

test('cliente cadastrado já em atraso: o sistema avisa e, com um clique, envia para a equipe Acorly cobrar', async () => {
  const { t, A } = await preparar();
  const r = await t.ok(A.adm, 'salvarClienteMensalidade', { nome: 'Davi Rocha', cpf_cnpj: cpf(81), whatsapp: '71900001111', descricao: 'Mensalidade de outubro', valor_centavos: 70000, vencimento: '2026-10-10' });
  assert.equal(r.em_atraso, 1);
  const imp = await t.ok(A.adm, 'importarMensalidades', { linhas: [
    { nome: 'Eva Lins', cpf_cnpj: cpf(82), whatsapp: '71900002222', descricao: 'Mensalidade', valor_centavos: 50000, vencimento: '2026-09-05' },
    { nome: 'Gil Prado', cpf_cnpj: cpf(83), whatsapp: '71900003333', descricao: 'Mensalidade', valor_centavos: 50000, dia_vencimento: 20 },
  ] });
  assert.deepEqual([imp.em_atraso, imp.em_atraso_centavos], [1, 50000]);
  assert.equal((await t.ok(A.fin, 'painelMensalidades')).atrasadas_fora.qtd, 2);
  await t.falha(A.fin, 'enviarAtrasadasAcorly', {}, 403);
  const env = await t.ok(A.adm, 'enviarAtrasadasAcorly', {});
  assert.equal(env.enviadas, 2);
  const m = (await t.db.Mensalidade.filter({ id: r.mensalidade.id }))[0];
  assert.equal(m.status, 'COM_ACORLY');
  assert.equal((await t.db.CasoCobranca.filter({ divida_id: m.divida_id }))[0].modalidade_cobranca, 'HS_GERENCIADA');
  assert.equal((await t.ok(A.fin, 'painelMensalidades')).atrasadas_fora.qtd, 0);
  assert.match((await t.falha(A.adm, 'enviarAtrasadasAcorly', {}, 422)).error, /Nenhuma mensalidade em atraso/);
});

test('extrato: Pix de mensalidade vencida há mais de 2 meses é reconhecido pelo nome', async () => {
  const { conciliar } = await import('../src/core/extrato.js');
  const c = conciliar({ data: '2026-12-16', valor_centavos: 78000, descricao: 'PIX RECEBIDO CARLOS PEREIRA' }, [
    { id: 'velha', valor_centavos: 78000, vencimento: '2026-10-10', nome: 'Carlos Pereira' },
    { id: 'outro', valor_centavos: 78000, vencimento: '2027-01-10', nome: 'Responsavel 13' },
  ]);
  assert.deepEqual([c.tipo, c.mensalidade_id], ['AUTO', 'velha']);
});

test('contrato online: a escola contrata sozinha, aceita e já envia os atrasados (empresa ainda em validação)', async () => {
  const { app: novoApp, cnpj: c2, cpf: cpf2 } = await import('./helpers.js');
  const t = novoApp();
  await t.db.UsuarioPlataforma.create({ nome: 'Super', email: 'super@hs.com', perfil: 'SUPERADMIN_HS', empresa_id: null, status: 'ATIVO' });
  await t.ok('super@hs.com', 'seedPlanos');
  const adm = 'dona@escola.com';
  await t.ok(adm, 'registrarEmpresa', { razao_social: 'Escola Nova Ltda', nome_fantasia: 'Escola Nova', cnpj: c2(77), email: 'contato@nova.com', telefone: '71999990000', endereco: 'Rua A, 1', responsavel_legal: 'Dona', admin_nome: 'Dona', aceite_termos: true, aceite_privacidade: true });
  await t.ok(adm, 'escolherServico', { modalidade_servico: 'AMBOS', tipo_carteira: 'TODOS_ELEGIVEIS' });
  const { mensalidade } = await t.ok(adm, 'salvarClienteMensalidade', { nome: 'Pai Atrasado', cpf_cnpj: cpf2(70), whatsapp: '71988880000', descricao: 'Mensalidade', valor_centavos: 60000, vencimento: '2026-09-10' });
  assert.match((await t.falha(adm, 'enviarAtrasadasAcorly', {}, 422)).error, /aceite o contrato de cobrança online/);
  const c = await t.ok(adm, 'proporContratoOnline', {});
  assert.equal(c.status, 'PROPOSTO');
  assert.equal((await t.ok(adm, 'proporContratoOnline', {})).id, c.id, 'não duplica');
  await t.ok(adm, 'aceitarContrato', { contrato_id: c.id, aceite: true });
  const r = await t.ok(adm, 'enviarAtrasadasAcorly', {});
  assert.equal(r.enviadas, 1);
  const m = (await t.db.Mensalidade.filter({ id: mensalidade.id }))[0];
  assert.equal((await t.db.CasoCobranca.filter({ divida_id: m.divida_id }))[0].status_operacional, 'AGUARDANDO_VALIDACAO', 'a Acorly confere antes de contatar');
  assert.equal((await t.db.ContratoServico.filter({ status: 'SOLICITADO' })).length, 0);
});

test('sem o WhatsApp oficial: lembrete pelo WhatsApp da própria empresa, com texto e link prontos', async () => {
  const t = await cenario();
  const A = t.empresas.A;
  await t.db.Empresa.update(A.empresa.id, { pix_chave: PIX, pix_nome: 'Loja A', pix_cidade: 'Salvador' });
  const { devedor } = await t.ok(A.adm, 'salvarClienteMensalidade', { nome: 'Maria Souza', cpf_cnpj: cpf(93), whatsapp: '71988887777', descricao: 'Mensalidade', valor_centavos: 85000, dia_vencimento: 15 });
  const ms = (await t.db.Mensalidade.filter({ devedor_id: devedor.id })).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  const painel = await t.ok(A.adm, 'painelMensalidades', {});
  assert.ok(Array.isArray(painel.lembretes_manuais));
  const r = await t.ok(A.adm, 'lembreteManualMensalidade', { mensalidade_id: ms[0].id });
  assert.equal(r.telefone, '5571988887777');
  assert.match(r.url, /^https:\/\/wa\.me\/5571988887777\?text=/);
  assert.match(r.texto, /Maria/);
  assert.match(r.texto, /R\$\s850,00/);
  assert.match(r.texto, /acorly\.com\.br\/pagar\//);
  const m = (await t.db.Mensalidade.filter({ id: ms[0].id }))[0];
  assert.equal(m.lembrete_canal, 'MANUAL');
  await t.falha(t.empresas.B.adm, 'lembreteManualMensalidade', { mensalidade_id: ms[0].id }, 404);
});

test('assinatura ativada: abre a implantação do WhatsApp oficial com prazo de 7 dias e avisa a equipe e o cliente', async () => {
  const t = await cenario();
  const A = t.empresas.A;
  const [plano] = await t.db.Plano.filter({});
  await t.ok('super@hs.com', 'salvarAssinatura', { empresa_id: A.empresa.id, plano_id: plano.id, data_inicio: '2026-12-18', data_vencimento: '2027-01-18' });
  const cfg = (await t.db.ConfiguracaoEmpresa.filter({ empresa_id: A.empresa.id }))[0];
  assert.ok(cfg.zap_implantacao_inicio);
  const dias = (Date.parse(cfg.zap_implantacao_prazo) - Date.parse(cfg.zap_implantacao_inicio)) / 864e5;
  assert.equal(dias, 7);
  const lista = await t.ok('super@hs.com', 'listarImplantacoesWhatsApp', {});
  assert.equal(lista.itens.length, 1);
  assert.equal(lista.itens[0].empresa_id, A.empresa.id);
  await t.falha(A.adm, 'listarImplantacoesWhatsApp', {}, 403);
  const notifs = await t.db.Notificacao.filter({});
  assert.ok(notifs.some((n) => /implantar o WhatsApp oficial/.test(n.titulo) && n.empresa_id === null));
  assert.ok(notifs.some((n) => /Implantação do seu WhatsApp oficial começou/.test(n.titulo) && n.empresa_id === A.empresa.id));
  assert.equal((await t.ok(A.adm, 'whatsappDoClienteStatus')).implantacao_prazo, cfg.zap_implantacao_prazo);
});

test('planilha enviada de novo não duplica; cadastro repetido é recusado', async () => {
  const { t, A } = await preparar();
  const linhas = [
    { nome: 'Maria Souza', cpf_cnpj: cpf(71), whatsapp: '71988887777', descricao: 'Mensalidade - Ana', valor_centavos: 85000, dia_vencimento: 15 },
    { nome: 'João Lima', cpf_cnpj: cpf(72), whatsapp: '71988886666', descricao: 'Matrícula', valor_centavos: 50000, vencimento: '2026-12-20' },
  ];
  const r1 = await t.ok(A.adm, 'importarMensalidades', { linhas });
  const r2 = await t.ok(A.adm, 'importarMensalidades', { linhas });
  assert.deepEqual([r1.importadas, r1.ja_existiam, r2.importadas, r2.ja_existiam], [2, 0, 0, 2]);
  assert.equal((await t.db.ContratoMensalidade.filter({ empresa_id: A.empresa.id })).length, 1);
  assert.equal((await t.db.Mensalidade.filter({ empresa_id: A.empresa.id, descricao: 'Matrícula' })).length, 1);
  assert.match((await t.falha(A.adm, 'salvarClienteMensalidade', linhas[0], 422)).error, /já tem esta cobrança/);
  // valor diferente é outra cobrança (ex.: segundo filho)
  await t.ok(A.adm, 'salvarClienteMensalidade', { ...linhas[0], descricao: 'Mensalidade - Pedro', valor_centavos: 70000 });
});

test('lembrete usa a descrição cadastrada e esconde procedimento de saúde', async () => {
  const { descricaoPublica, saudeNaDescricao } = await import('../src/app/mensalidades.js');
  assert.equal(descricaoPublica({ descricao: 'Aluguel - Rua das Flores, 45 (janeiro/2027)' }), 'Aluguel - Rua das Flores, 45 (janeiro/2027)');
  assert.equal(descricaoPublica({ descricao: 'Botox + preenchimento labial - 3x' }), 'Parcela do tratamento');
  assert.equal(descricaoPublica({ descricao: 'Aparelho ortodôntico (março/2027)' }), 'Parcela do tratamento (março/2027)');
  assert.equal(descricaoPublica({ descricao: 'Plano mensal (março/2027)' }, { mens_descricao_generica: true }), 'Parcela do tratamento (março/2027)');
  assert.ok(!saudeNaDescricao('Mensalidade - Ana (5º ano)'));
  const { t, A } = await preparar();
  const { mensalidade } = await t.ok(A.adm, 'salvarClienteMensalidade', { nome: 'Larissa Gomes', whatsapp: '71988880051', descricao: 'Botox + preenchimento labial - 3x', valor_centavos: 70000, vencimento: '2026-12-24' });
  t.estado.extras = { cofre: cofreFalso };
  const r = await t.ok(A.adm, 'lembreteManualMensalidade', { mensalidade_id: mensalidade.id });
  assert.doesNotMatch(r.texto, /botox|preenchimento/i);
  assert.match(r.texto, /Parcela do tratamento/);
});

test('plano trimestral gera cobrança a cada 3 meses, não todo mês', async () => {
  const { t, A } = await preparar();
  const { contrato } = await t.ok(A.adm, 'salvarClienteMensalidade', { nome: 'Fernanda Cruz', cpf_cnpj: cpf(73), whatsapp: '71988880022', descricao: 'Plano trimestral', valor_centavos: 32990, dia_vencimento: 20, periodicidade_meses: 3 });
  assert.equal(contrato.periodicidade_meses, 3);
  const meses = [];
  for (const dia of ['2026-11-01', '2026-12-01', '2027-01-01', '2027-02-01', '2027-03-01', '2027-04-01']) {
    await rodar(t, `${dia}T14:00:00Z`);
  }
  for (const m of await t.db.Mensalidade.filter({ contrato_id: contrato.id })) meses.push(m.competencia);
  meses.sort();
  // a cada 3 meses a partir do primeiro
  for (let i = 1; i < meses.length; i++) {
    const [y1, m1] = meses[i - 1].split('-').map(Number); const [y2, m2] = meses[i].split('-').map(Number);
    assert.equal((y2 - y1) * 12 + (m2 - m1), 3, meses.join(','));
  }
  assert.ok(meses.length >= 2, meses.join(','));
  await t.falha(A.adm, 'salvarClienteMensalidade', { nome: 'X', whatsapp: '71988880023', valor_centavos: 100, dia_vencimento: 5, periodicidade_meses: 5 }, 422);
});

test('irmãos: o mesmo responsável recebe um lembrete só, com o total e um link para pagar cada item', async () => {
  const { t, A } = await preparar();
  await t.ok(A.adm, 'configurarMensalidades', { ativo: true });
  const base = { nome: 'Ana Souza', cpf_cnpj: cpf(81), whatsapp: '71988880001', dia_vencimento: 15 };
  await t.ok(A.adm, 'salvarClienteMensalidade', { ...base, descricao: 'Mensalidade - Lucas', valor_centavos: 98000 });
  await t.ok(A.adm, 'salvarClienteMensalidade', { ...base, descricao: 'Mensalidade - Júlia', valor_centavos: 90000 });
  const zap = zapFalso();
  assert.equal((await rodar(t, '2026-11-13T14:00:00Z', doCliente(zap))).lembretes, 1);
  assert.equal(zap.enviados.length, 1);
  const p = zap.enviados[0].params;
  assert.match(p[2], /Lucas.*Júlia|Júlia.*Lucas/);
  assert.equal(p[4].replace(/\s/g, ' '), 'R$ 1.880,00 no total');
  const ms = await t.db.Mensalidade.filter({ empresa_id: A.empresa.id, vencimento: '2026-11-15' });
  assert.ok(ms.every((m) => m.lembrete_em));
  const lider = ms.find((m) => p[5].endsWith(m.token_publico));
  const pub = await mensalidadePublica({ db: t.db, now: () => new Date('2026-11-13T14:00:00Z') }, lider.token_publico);
  assert.equal(pub.itens.length, 2);
  assert.equal(pub.total_centavos, 188000);
  assert.ok(pub.itens.every((i) => /^000201/.test(i.pix_copia_cola)));
});

test('pagador empresa (CNPJ) é cumprimentado pelo nome; dia 31 vence no último dia do mês; parcelas numeradas param no fim', async () => {
  const { saudacao } = await import('../src/app/mensalidades.js');
  assert.equal(saudacao({ nome: 'Salão Beleza Pura ME', cpf_cnpj: '61186680000174' }), 'Salão Beleza Pura');
  assert.equal(saudacao({ nome: 'Mercadinho Bom Preço Ltda', tipo_pessoa: 'PJ' }), 'Mercadinho Bom Preço');
  assert.equal(saudacao({ nome: 'Maria Souza', cpf_cnpj: '12345678909' }), 'Maria');
  assert.equal(vencimentoNoMes('2027-02', 31), '2027-02-28');
  const { t, A } = await preparar();
  await t.ok(A.adm, 'salvarClienteMensalidade', { nome: 'Helena Prado', whatsapp: '71988880031', descricao: 'Pilates', valor_centavos: 38000, dia_vencimento: 31 });
  await t.falha(A.adm, 'salvarClienteMensalidade', { nome: 'X', whatsapp: '71988880032', descricao: 'Y', valor_centavos: 100, dia_vencimento: 32 }, 422);
  const { contrato } = await t.ok(A.adm, 'salvarClienteMensalidade', { nome: 'Joana Freitas', cpf_cnpj: cpf(82), whatsapp: '71988880041', descricao: 'Aparelho ortodôntico', valor_centavos: 18000, dia_vencimento: 12, num_parcelas: 3 });
  assert.equal(contrato.total_parcelas, 3);
  for (const dia of ['2026-11-01', '2026-12-01', '2027-01-01', '2027-02-01', '2027-03-01']) await rodar(t, `${dia}T14:00:00Z`);
  const ms = (await t.db.Mensalidade.filter({ contrato_id: contrato.id })).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  assert.deepEqual(ms.map((m) => m.descricao.replace(/ \(.*\)$/, '')), ['Aparelho ortodôntico - parcela 1/3', 'Aparelho ortodôntico - parcela 2/3', 'Aparelho ortodôntico - parcela 3/3']);
});

test('multa e juros por atraso: cálculo pro rata, configuração por empresa (desligados por padrão)', async () => {
  const { valorComEncargos, diasAtraso } = await import('../src/core/encargos.js');
  const regras = { multa_bps: 200, juros_mes_bps: 100 };
  assert.equal(diasAtraso('2026-10-12', '2026-11-11'), 30);
  assert.deepEqual(valorComEncargos(62000, '2026-10-12', '2026-11-11', regras), { valor_centavos: 63860, original_centavos: 62000, multa_centavos: 1240, juros_centavos: 620, encargos_centavos: 1860, dias_atraso: 30 });
  assert.equal(valorComEncargos(62000, '2026-10-12', '2026-10-12', regras).valor_centavos, 62000, 'no dia do vencimento não há atraso');
  assert.equal(valorComEncargos(62000, '2026-10-12', '2026-10-13', regras).valor_centavos, 62000 + 1240 + 21, '1 dia: multa + juros de 1/30 do mês');
  assert.equal(valorComEncargos(62000, '2026-10-12', '2026-11-11', null).valor_centavos, 62000);
  assert.equal(valorComEncargos(62000, '2026-10-12', '2026-11-11', { multa_bps: 200 }).valor_centavos, 63240);

  const { t, A } = await preparar();
  let painel = await t.ok(A.fin, 'painelMensalidades');
  assert.deepEqual([painel.configuracao.multa_bps, painel.configuracao.juros_mes_bps], [0, 0]);
  assert.match((await t.falha(A.adm, 'configurarMensalidades', { multa_bps: 2000 }, 422)).error, /Multa/);
  assert.match((await t.falha(A.adm, 'configurarMensalidades', { juros_mes_bps: 500 }, 422)).error, /Juros/);
  await t.falha(A.fin, 'configurarMensalidades', { multa_bps: 200 }, 403);
  // desligado: atrasada continua no valor original
  const { mensalidade: m0 } = await t.ok(A.adm, 'salvarClienteMensalidade', { nome: 'Rui Teles', cpf_cnpj: cpf(71), whatsapp: '71900007777', descricao: 'Taxa condominial', valor_centavos: 62000, vencimento: '2026-10-12' });
  assert.equal((await t.ok(A.fin, 'listarMensalidades', {})).itens.find((x) => x.id === m0.id).valor_atualizado_centavos, 62000);
  await t.ok(A.adm, 'configurarMensalidades', { multa_bps: 200, juros_mes_bps: 100 });
  painel = await t.ok(A.fin, 'painelMensalidades');
  assert.deepEqual([painel.configuracao.multa_bps, painel.configuracao.juros_mes_bps], [200, 100]);
  assert.equal((await t.ok(A.fin, 'listarMensalidades', {})).itens.find((x) => x.id === m0.id).valor_atualizado_centavos, 63860);
});

test('multa 2% e juros 1% a.m.: R$ 620 com 30 dias de atraso vira R$ 638,60 na página, no Pix e no lembrete; o extrato com R$ 638,60 dá baixa', async () => {
  const { crc16 } = await import('../src/core/pix.js');
  const { t, A } = await preparar();
  await t.ok(A.adm, 'configurarMensalidades', { multa_bps: 200, juros_mes_bps: 100 });
  const { mensalidade } = await t.ok(A.adm, 'salvarClienteMensalidade', { nome: 'Marta Queiroz Dias', cpf_cnpj: cpf(72), whatsapp: '71900008888', descricao: 'Taxa condominial - Apto 302', valor_centavos: 62000, vencimento: '2026-10-12' });
  assert.equal(mensalidade.status, 'ATRASADA');

  // lembrete de atraso (pelo WhatsApp da empresa) já diz o valor atualizado
  const lem = await t.ok(A.adm, 'lembreteManualMensalidade', { mensalidade_id: mensalidade.id });
  assert.match(lem.texto.replace(/\s/g, ' '), /venceu em 12\/10\/2026, no valor de R\$ 638,60 \(R\$ 620,00 \+ multa e juros de 30 dias de atraso\)/);

  // página pública: valor de hoje e Pix gerado de novo em R$ 638,60, com o mesmo identificador
  const m = (await t.db.Mensalidade.filter({ id: mensalidade.id }))[0];
  assert.equal(m.forma, 'PIX_CHAVE');
  assert.match(m.pix_copia_cola, /5406620\.00/, 'o Pix guardado continua no valor original');
  const pub = await mensalidadePublica({ db: t.db, now: () => new Date('2026-11-11T14:00:00Z') }, m.token_publico);
  assert.deepEqual([pub.valor_centavos, pub.valor_original_centavos, pub.multa_centavos, pub.juros_centavos, pub.dias_atraso], [63860, 62000, 1240, 620, 30]);
  assert.match(pub.pix_copia_cola, /5406638\.60/);
  assert.ok(pub.pix_copia_cola.includes(m.txid));
  assert.equal(pub.pix_copia_cola.slice(-4), crc16(pub.pix_copia_cola.slice(0, -4)), 'CRC do BR Code confere');
  // antes do vencimento (ou no dia), sem encargos
  const noDia = await mensalidadePublica({ db: t.db, now: () => new Date('2026-10-12T14:00:00Z') }, m.token_publico);
  assert.equal(noDia.valor_centavos, 62000);
  assert.equal(noDia.pix_copia_cola, m.pix_copia_cola);

  // extrato: crédito de R$ 638,60 com o nome de quem pagou dá baixa automática
  const ofx = `OFXHEADER:100
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261111<TRNAMT>638.60<FITID>J1<MEMO>PIX RECEBIDO - MARTA Q DIAS</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
  const r = await t.ok(A.fin, 'importarExtrato', { conteudo: ofx, nome_arquivo: 'extrato.ofx' });
  assert.equal(r.baixados.length, 1);
  const paga = (await t.db.Mensalidade.filter({ id: mensalidade.id }))[0];
  assert.deepEqual([paga.status, paga.baixa, paga.pago_valor_centavos], ['PAGA', 'EXTRATO', 63860]);
});

test('extrato aceita o valor original ou o atualizado (pelo identificador do Pix ou pelo nome)', async () => {
  const { conciliar } = await import('../src/core/extrato.js');
  const encargos = { multa_bps: 200, juros_mes_bps: 100 };
  const cand = [{ id: 'm1', valor_centavos: 62000, vencimento: '2026-10-12', txid: 'ACMENS1234567890', nome: 'Marta Queiroz', encargos }];
  assert.deepEqual(conciliar({ data: '2026-11-11', valor_centavos: 63860, descricao: 'PIX ACMENS1234567890' }, cand), { tipo: 'AUTO', mensalidade_id: 'm1', motivo: 'Identificador do Pix' });
  assert.equal(conciliar({ data: '2026-11-11', valor_centavos: 62000, descricao: 'PIX RECEBIDO MARTA QUEIROZ' }, cand).tipo, 'AUTO', 'pagou só o original');
  assert.equal(conciliar({ data: '2026-11-13', valor_centavos: 63860, descricao: 'PIX RECEBIDO MARTA QUEIROZ' }, cand).tipo, 'AUTO', 'Pix copiado 2 dias antes');
  assert.equal(conciliar({ data: '2026-11-11', valor_centavos: 63900, descricao: 'PIX RECEBIDO MARTA QUEIROZ' }, cand).tipo, 'SEM_PAR');
  assert.equal(conciliar({ data: '2026-11-11', valor_centavos: 63860, descricao: 'PIX RECEBIDO MARTA QUEIROZ' }, [{ ...cand[0], encargos: null }]).tipo, 'SEM_PAR', 'sem multa e juros ligados, só o original');
});

test('atraso com multa e juros vira dívida com a diferença nos encargos', async () => {
  const { t, A } = await preparar();
  await t.ok(A.adm, 'configurarMensalidades', { multa_bps: 200, juros_mes_bps: 100 });
  const { mensalidade } = await t.ok(A.adm, 'salvarClienteMensalidade', { nome: 'Caio Brito', cpf_cnpj: cpf(73), whatsapp: '71900009999', descricao: 'Aluguel - Sala 4', valor_centavos: 62000, vencimento: '2026-10-12' });
  assert.equal((await t.ok(A.adm, 'enviarAtrasadasAcorly', {})).enviadas, 1);
  const m = (await t.db.Mensalidade.filter({ id: mensalidade.id }))[0];
  const div = (await t.db.Divida.filter({ id: m.divida_id }))[0];
  assert.deepEqual([div.valor_original_centavos, div.encargos_centavos, div.saldo_atual_centavos], [62000, 1860, 63860]);
});
