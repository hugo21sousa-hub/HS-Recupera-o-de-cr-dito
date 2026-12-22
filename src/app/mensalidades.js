// Mensalidades: a empresa (ex.: escola) cadastra os clientes e o que cada um paga por mês.
// O sistema manda o lembrete pelo WhatsApp alguns dias antes do vencimento, com o link de pagamento,
// controla quem pagou (baixa automática pelo Asaas da empresa ou manual) e, depois de alguns dias de atraso,
// transforma a mensalidade em dívida e passa para a cobrança da Acorly (se a empresa autorizou).
// O dinheiro sempre vai direto para a conta da empresa. Os custos da Meta são da empresa.
import { somenteDigitos, telefoneBR, emailValido } from '../core/documento.js';
import { formatBRL } from '../core/money.js';
import { brCodePix, txidPix } from '../core/pix.js';
import { regrasEncargos, valorComEncargos, MULTA_MAX_BPS, JUROS_MES_MAX_BPS } from '../core/encargos.js';
import {
  AccessError, ValidationError, requirePerm, isHS, getById, find, criar, alterar, auditar, notificar, empresaAlvo, paginar, exigir,
} from './context.js';
import { criarDevedorInterno, criarDividaInterna } from './actions/devedores.js';
import { actions as carteiras } from './actions/carteiras.js';
import { contratoAtivoDaEmpresa } from './actions/comercial.js';
import { situacaoAcesso } from './acesso.js';
import { concluirImplantacaoWhatsApp } from './implantacao.js';

export const DIAS_ANTES_PADRAO = 2;
export const DIAS_ACORLY_PADRAO = 5;
export const MODELO_LEMBRETE = 'lembrete_mensalidade';
const ABERTAS = ['A_VENCER', 'ATRASADA'];
export const TEXTO_PASSAGEM = 'Autorizo a HS Recuperação de Crédito (Acorly) a cobrar, de forma extrajudicial e cordial, em nome da minha empresa, as mensalidades que continuarem sem pagamento depois do prazo configurado, nos limites da minha última autorização de cobrança (ou, sem ela, até 20% de desconto, 6 parcelas e entrada mínima de 10%). O pagamento continua indo direto para a conta da minha empresa, e a comissão da Acorly incide somente sobre o que for recuperado. Posso desligar a passagem automática a qualquer momento.';

/** Texto do modelo de lembrete (categoria Utilidade) que precisa ser aprovado pela Meta. */
export const CORPO_MODELO = 'Olá, {{1}}! Aqui é da {{2}}. Passando para lembrar que {{3}} vence em {{4}}, no valor de {{5}}. Para pagar com Pix ou boleto, use este link: {{6}} Se já pagou, por favor desconsidere esta mensagem. Obrigado!';
export const EXEMPLO_MODELO = ['Maria', 'Escola Exemplo', 'o pagamento de Mensalidade (dezembro/2026)', '10/12/2026', 'R$ 850,00', 'https://acorly.com.br/pagar/exemplo'];
export const definicaoModelo = (nome = MODELO_LEMBRETE) => ({
  name: nome, language: 'pt_BR', category: 'UTILITY',
  components: [{ type: 'BODY', text: CORPO_MODELO, example: { body_text: [EXEMPLO_MODELO] } }],
});

const hojeDe = (ctx) => new Date(ctx.now().getTime() - 3 * 3600e3).toISOString().slice(0, 10); // dia em Brasília
const somaDias = (iso, d) => new Date(Date.parse(`${iso}T12:00:00Z`) + d * 864e5).toISOString().slice(0, 10);
const dataBR = (iso) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');
const primeiroNome = (n) => String(n || '').trim().split(/\s+/)[0] || 'tudo bem';
/** Como cumprimentar quem paga: pessoa física pelo primeiro nome; empresa (CNPJ) pelo nome, sem Ltda/ME/EIRELI. */
export function saudacao(devedor) {
  const nome = String(devedor?.nome || '').trim();
  const pj = devedor?.tipo_pessoa === 'PJ' || somenteDigitos(devedor?.cpf_cnpj).length === 14;
  if (!pj) return primeiroNome(nome);
  return nome.replace(/[\s,.-]+(ltda|me|epp|eireli|s\/?a|sa|mei|limitada)\.?$/i, '').trim() || nome || 'tudo bem';
}
const nomeEmpresa = (e) => e?.nome_fantasia || e?.razao_social || 'sua escola';
const novoToken = () => { const b = new Uint8Array(18); globalThis.crypto.getRandomValues(b); return [...b].map((x) => x.toString(36).padStart(2, '0')).join('').slice(0, 24); };
// ---------------- Texto que o cliente final lê ----------------
// Procedimentos e termos de saúde nunca vão na mensagem (dado sensível pela LGPD): viram "a parcela do seu tratamento"
const TERMOS_SAUDE = /botox|toxina|preenchimento|harmoniza|bichectomia|lipo|cirurgi|implante|ortodon|aparelho|canal|clareamento|protese|prótese|extra[cç][aã]o|consulta|exame|terapia|fisioter|psic|nutri|estétic|estetic|depila|laser|peeling|microagulh|tratamento|procedimento|dermat|fono|acupunt|quiropr|vacina|medic|odont|dentist/i;
export function saudeNaDescricao(texto) { return TERMOS_SAUDE.test(String(texto || '')); }
/** O que aparece na mensagem, no boleto e na página de pagamento: a descrição cadastrada, ou um texto neutro quando envolve saúde. */
export function descricaoPublica(m, cfg) {
  const desc = String(m.descricao || 'Mensalidade');
  const mes = (desc.match(/\(([a-zç]+\/\d{4})\)\s*$/i) || [])[1];
  if (cfg?.mens_descricao_generica || saudeNaDescricao(desc)) return `Parcela do tratamento${mes ? ` (${mes})` : ''}`;
  return desc;
}
const fraseCobranca = (m, cfg) => `o pagamento de ${descricaoPublica(m, cfg)}`;
const PERIODICIDADES = { 1: 'todo mês', 2: 'a cada 2 meses', 3: 'a cada 3 meses', 6: 'a cada 6 meses', 12: 'uma vez por ano' };
const mesesEntre = (a, b) => { const [y1, m1] = a.split('-').map(Number); const [y2, m2] = b.split('-').map(Number); return (y2 - y1) * 12 + (m2 - m1); };

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** Vencimento do mês (AAAA-MM) no dia escolhido, sem passar do último dia do mês. */
export function vencimentoNoMes(competencia, dia) {
  const [a, m] = competencia.split('-').map(Number);
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return `${competencia}-${String(Math.min(dia, ultimo)).padStart(2, '0')}`;
}
const proximoMes = (comp) => { const [a, m] = comp.split('-').map(Number); return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`; };

// ---------------- Configuração ----------------
export async function configDe(ctx, empresa_id) {
  return (await find(ctx, 'ConfiguracaoEmpresa', { empresa_id }))[0] || null;
}
async function garantirConfig(ctx, empresa_id) {
  return (await configDe(ctx, empresa_id)) || ctx.db.ConfiguracaoEmpresa.create({ empresa_id });
}
const diasAntes = (cfg) => (Number.isInteger(cfg?.mens_dias_antes) ? cfg.mens_dias_antes : DIAS_ANTES_PADRAO);
const diasAcorly = (cfg) => (Number.isInteger(cfg?.mens_dias_acorly) ? cfg.mens_dias_acorly : DIAS_ACORLY_PADRAO);
/** Multa e juros por atraso configurados pela empresa ({ multa_bps, juros_mes_bps }), ou null (desligados, o padrão). */
export const encargosDe = (cfg) => regrasEncargos({ multa_bps: cfg?.mens_multa_bps, juros_mes_bps: cfg?.mens_juros_mes_bps });
/** Valor da mensalidade para pagar hoje: com multa e juros se estiver em aberto e vencida. */
export function valorAtualizado(ctx, m, cfg, data = hojeDe(ctx)) {
  const emAberto = ABERTAS.includes(m.status) || m.status === 'COM_ACORLY';
  return valorComEncargos(m.valor_centavos, m.vencimento, data, emAberto ? encargosDe(cfg) : null);
}
const textoEncargos = (v) => (v.encargos_centavos ? ` (${formatBRL(v.original_centavos)} + multa e juros de ${v.dias_atraso} dia${v.dias_atraso > 1 ? 's' : ''} de atraso)` : '');
/** Pix com a chave da empresa no valor atualizado (mesmo identificador, para a baixa pelo extrato reconhecer). */
function pixNoValor(empresa, m, valorCentavos) {
  if (m.forma !== 'PIX_CHAVE' || !empresa?.pix_chave) return m.pix_copia_cola || null;
  if (valorCentavos === m.valor_centavos && m.pix_copia_cola) return m.pix_copia_cola;
  try { return brCodePix({ chave: empresa.pix_chave, nome: empresa.pix_nome || nomeEmpresa(empresa), cidade: empresa.pix_cidade, valorCentavos, txid: m.txid || txidPix(m.id) }); } catch { return m.pix_copia_cola || null; }
}

function asaasDaEmpresa(ctx, cfg) {
  if (!cfg?.asaas_chave_cifrada || !ctx.cofre || !ctx.asaasDe) return null;
  try { return ctx.asaasDe(ctx.cofre.decifrar(cfg.asaas_chave_cifrada), cfg.asaas_ambiente); } catch { return null; }
}
/**
 * WhatsApp oficial do CLIENTE (número próprio, API da Meta paga por ele, cadastrado pela equipe Acorly na contratação).
 * O número da Acorly nunca fala com os clientes dos clientes: é só para a Acorly conseguir clientes.
 */
export function whatsappDoCliente(ctx, cfg) {
  if (!cfg?.zap_phone_id || !cfg?.zap_token_cifrado || !ctx.cofre || !ctx.whatsappDe) return null;
  try { return { wa: ctx.whatsappDe({ token: ctx.cofre.decifrar(cfg.zap_token_cifrado), phoneId: cfg.zap_phone_id }), modelo: cfg.zap_modelo || MODELO_LEMBRETE, canal: 'WHATSAPP_EMPRESA', phoneId: cfg.zap_phone_id }; } catch { return null; }
}
/** Empresa dona de um número (phone_number_id do webhook da Meta). */
export async function empresaDoNumero(ctx, phoneId) {
  if (!phoneId) return null;
  return (await find(ctx, 'ConfiguracaoEmpresa', { zap_phone_id: String(phoneId) })).find((c) => c.zap_conectado_em) || null;
}

// ---------------- Geração das cobranças do mês ----------------
export async function gerarMensalidades(ctx, { empresa_id = null } = {}) {
  const hoje = hojeDe(ctx);
  const limite = somaDias(hoje, 40);
  let n = 0;
  const contratos = (await find(ctx, 'ContratoMensalidade', empresa_id ? { empresa_id, status: 'ATIVO' } : { status: 'ATIVO' }));
  for (const k of contratos) {
    const existentes = new Set((await find(ctx, 'Mensalidade', { contrato_id: k.id })).map((m) => m.competencia));
    let comp = hoje.slice(0, 7);
    for (let i = 0; i < 2; i++, comp = proximoMes(comp)) {
      if (existentes.has(comp)) continue;
      const per = Number(k.periodicidade_meses) || 1;
      if (per > 1 && k.primeira_competencia && (mesesEntre(k.primeira_competencia, comp) < 0 || mesesEntre(k.primeira_competencia, comp) % per !== 0)) continue;
      const venc = vencimentoNoMes(comp, k.dia_vencimento);
      if (venc < (k.inicio || hoje) || venc > limite || (k.fim && venc > k.fim)) continue;
      const [a, m] = comp.split('-').map(Number);
      await ctx.db.Mensalidade.create({
        empresa_id: k.empresa_id, devedor_id: k.devedor_id, contrato_id: k.id, competencia: comp,
        descricao: `${k.descricao || 'Mensalidade'}${k.total_parcelas && k.primeira_competencia ? ` - parcela ${Math.floor(mesesEntre(k.primeira_competencia, comp) / (Number(k.periodicidade_meses) || 1)) + 1}/${k.total_parcelas}` : ''} (${MESES[m - 1]}/${a})`, valor_centavos: k.valor_centavos, vencimento: venc,
        status: 'A_VENCER', segurar: false, criada_em: ctx.now().toISOString(),
      });
      n++;
    }
  }
  return n;
}

// ---------------- Forma de pagamento ----------------
/** Garante o link de pagamento: cobrança no Asaas da empresa (baixa automática) ou Pix com a chave da empresa. */
export async function prepararPagamento(ctx, m, { empresa = null, cfg = null } = {}) {
  if (m.link_pagamento || m.pix_copia_cola) return m;
  empresa ||= await getById(ctx, 'Empresa', m.empresa_id);
  cfg ||= await configDe(ctx, m.empresa_id);
  const asaas = asaasDaEmpresa(ctx, cfg);
  const devedor = await getById(ctx, 'Devedor', m.devedor_id);
  let falha = null;
  if (asaas && somenteDigitos(devedor?.cpf_cnpj)) {
    try {
      let cliente = devedor.asaas_cliente_id;
      if (!cliente) {
        cliente = (await asaas.criarClienteSemAvisos({ nome: devedor.nome, cpfCnpj: somenteDigitos(devedor.cpf_cnpj), email: emailValido(devedor.email) ? devedor.email : '', telefone: somenteDigitos(devedor.whatsapp || devedor.telefone), referencia: devedor.id })).id;
        await ctx.db.Devedor.update(devedor.id, { asaas_cliente_id: cliente });
      }
      const enc = encargosDe(cfg);
      const c = await asaas.criarCobranca({ cliente, valorCentavos: m.valor_centavos, vencimento: m.vencimento, descricao: `${descricaoPublica(m, cfg)} - ${nomeEmpresa(empresa)}`, referencia: m.id, multaBps: enc?.multa_bps || 0, jurosMesBps: enc?.juros_mes_bps || 0 });
      return ctx.db.Mensalidade.update(m.id, { forma: 'ASAAS', asaas_cobranca_id: c.id, link_pagamento: c.invoiceUrl || null, boleto_url: c.bankSlipUrl || null });
    } catch (e) { falha = `Asaas: ${e.message}`.slice(0, 300); }
  } else if (asaas) falha = 'Sem CPF/CNPJ do responsável: o Asaas exige o documento; usado o Pix com a chave da escola.';
  if (empresa?.pix_chave) {
    const token = m.token_publico || novoToken();
    const pix = brCodePix({ chave: empresa.pix_chave, nome: empresa.pix_nome || nomeEmpresa(empresa), cidade: empresa.pix_cidade, valorCentavos: m.valor_centavos, txid: txidPix(m.id) });
    return ctx.db.Mensalidade.update(m.id, { forma: 'PIX_CHAVE', pix_copia_cola: pix, txid: txidPix(m.id), token_publico: token, link_pagamento: `${ctx.urlBase || 'https://acorly.com.br'}/pagar/${token}`, lembrete_falha: falha });
  }
  return ctx.db.Mensalidade.update(m.id, { forma: 'NENHUMA', lembrete_falha: falha });
}

// ---------------- Lembrete ----------------
const listaE = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`);
/**
 * Cobranças do mesmo responsável com o mesmo vencimento (ex.: irmãos) vão num lembrete só: um texto, o total
 * e um link para a página de pagamento com cada item (e o Pix de cada um).
 */
async function pacoteLembrete(ctx, m, { empresa, cfg }) {
  const doDia = (await find(ctx, 'Mensalidade', { empresa_id: m.empresa_id, devedor_id: m.devedor_id, vencimento: m.vencimento }))
    .filter((x) => x.id === m.id || (ABERTAS.includes(x.status) && !x.enviada_acorly_em));
  const grupo = [];
  for (const x of doDia.sort((a, b) => (a.id < b.id ? -1 : 1))) grupo.push(await prepararPagamento(ctx, x.id === m.id ? m : x, { empresa, cfg }));
  // em atraso, com multa e juros ligados: o lembrete já diz o valor atualizado de hoje
  const vals = grupo.map((x) => valorAtualizado(ctx, x, cfg));
  const comEncargos = vals.some((v) => v.encargos_centavos);
  if (grupo.length === 1) return { grupo, oque: fraseCobranca(grupo[0], cfg), valor: vals[0].valor_centavos, valorTexto: `${formatBRL(vals[0].valor_centavos)}${textoEncargos(vals[0])}`, link: grupo[0].link_pagamento };
  let lider = grupo[0];
  if (!lider.token_publico) lider = await ctx.db.Mensalidade.update(lider.id, { token_publico: novoToken() });
  const nomes = [...new Set(grupo.map((x) => descricaoPublica(x, cfg)))];
  return {
    grupo, valor: vals.reduce((a, v) => a + v.valor_centavos, 0), link: `${ctx.urlBase || 'https://acorly.com.br'}/pagar/${lider.token_publico}`,
    valorTexto: `${formatBRL(vals.reduce((a, v) => a + v.valor_centavos, 0))} no total${comEncargos ? ', já com multa e juros pelo atraso' : ''}`,
    oque: `o pagamento de ${listaE(nomes)}${nomes.length < grupo.length ? ` (${grupo.length} cobranças)` : ''}`,
  };
}

/** Envia o lembrete (WhatsApp; sem WhatsApp, e-mail). O envio acontece depois do COMMIT. */
export async function enviarLembrete(ctx, m, { empresa = null, cfg = null, forcar = false } = {}) {
  empresa ||= await getById(ctx, 'Empresa', m.empresa_id);
  cfg ||= await configDe(ctx, m.empresa_id);
  if (m.lembrete_em && !forcar) return { enviado: false, motivo: 'Lembrete já enviado' };
  const devedor = await getById(ctx, 'Devedor', m.devedor_id);
  if (!devedor || devedor.nao_contatar || devedor.status !== 'ATIVO') return { enviado: false, motivo: 'Responsável pediu para não ser contatado' };
  const pac = await pacoteLembrete(ctx, m, { empresa, cfg });
  m = pac.grupo.find((x) => x.id === m.id) || m;
  const ids = pac.grupo.map((x) => x.id);
  const marcar = (patch) => Promise.all(ids.map((id) => ctx.db.Mensalidade.update(id, patch)));
  const link = pac.link || `fale com a ${nomeEmpresa(empresa)}${empresa.telefone ? ` (${empresa.telefone})` : ''}`;
  const oque = pac.oque;
  const params = [saudacao(devedor), nomeEmpresa(empresa), oque, dataBR(m.vencimento), pac.valorTexto, link];
  const fone = telefoneBR(devedor.whatsapp || devedor.telefone);
  const zap = fone && whatsappDoCliente(ctx, cfg);
  const agora = ctx.now().toISOString();
  if (zap) {
    await marcar({ lembrete_em: agora, lembrete_canal: zap.canal, lembrete_falha: null });
    ctx.aposConfirmar.push(async () => {
      try {
        const id = await zap.wa.enviarModelo(fone, zap.modelo, 'pt_BR', params);
        await marcar({ mensagem_id: id });
      } catch (e) {
        await marcar({ lembrete_falha: String(e.message).slice(0, 300), lembrete_em: null });
      }
    });
    return { enviado: true, canal: zap.canal, ids };
  }
  if (emailValido(devedor.email) && ctx.email?.enviar) {
    await marcar({ lembrete_em: agora, lembrete_canal: 'EMAIL', lembrete_falha: null });
    ctx.aposConfirmar.push(() => ctx.email.enviar({
      para: devedor.email, assunto: `${nomeEmpresa(empresa)}: ${oque} vence em ${dataBR(m.vencimento)}`, titulo: `Lembrete de pagamento - ${nomeEmpresa(empresa)}`,
      paragrafos: [`Olá, ${saudacao(devedor)}!`, `Passando para lembrar que ${oque} vence em ${dataBR(m.vencimento)}, no valor de ${pac.valorTexto}.`, 'Se já pagou, por favor desconsidere esta mensagem. Obrigado!'],
      ...(pac.link ? { botao: { texto: 'Pagar com Pix ou boleto', url: pac.link } } : {}),
    }).catch(async (e) => { await marcar({ lembrete_falha: String(e.message).slice(0, 300), lembrete_em: null }); }));
    return { enviado: true, canal: 'EMAIL', ids };
  }
  // Sem o WhatsApp oficial (teste grátis ou implantação em andamento): não é falha; o lembrete fica na lista para a empresa mandar pelo próprio WhatsApp
  if (fone) return { enviado: false, ids, motivo: 'Envie pelo seu WhatsApp: o lembrete está na lista "Lembretes para enviar pelo seu WhatsApp", no painel de Mensalidades', manual: true };
  await ctx.db.Mensalidade.update(m.id, { lembrete_falha: 'Responsável sem WhatsApp válido e sem e-mail' });
  return { enviado: false, motivo: 'Sem WhatsApp nem e-mail para enviar' };
}

/** Lembrete enviado pelo WhatsApp do próprio cliente da Acorly (teste grátis ou sem o número oficial): texto pronto + link wa.me. */
export async function lembreteManual(ctx, m) {
  const empresa = await getById(ctx, 'Empresa', m.empresa_id);
  const cfg = await configDe(ctx, m.empresa_id);
  const devedor = await getById(ctx, 'Devedor', m.devedor_id);
  exigir(devedor && !devedor.nao_contatar && devedor.status === 'ATIVO', 'Este responsável pediu para não ser contatado');
  const fone = telefoneBR(devedor.whatsapp || devedor.telefone);
  exigir(fone, 'Cadastre o WhatsApp deste responsável para enviar o lembrete');
  const pac = await pacoteLembrete(ctx, m, { empresa, cfg });
  m = pac.grupo.find((x) => x.id === m.id) || m;
  const oque = pac.oque;
  const vencida = m.vencimento < hojeDe(ctx);
  const texto = [
    `Olá, ${saudacao(devedor)}! Aqui é da ${nomeEmpresa(empresa)}.`,
    vencida
      ? `Passando para lembrar que ${oque}, que venceu em ${dataBR(m.vencimento)}, no valor de ${pac.valorTexto}, ainda está em aberto.`
      : `Passando para lembrar que ${oque} vence em ${dataBR(m.vencimento)}, no valor de ${pac.valorTexto}.`,
    pac.link ? `Para pagar com Pix ou boleto: ${pac.link}` : '',
    'Se já pagou, por favor desconsidere. Obrigado!',
  ].filter(Boolean).join('\n\n');
  for (const x of pac.grupo) await ctx.db.Mensalidade.update(x.id, { lembrete_em: ctx.now().toISOString(), lembrete_canal: 'MANUAL', lembrete_falha: null });
  return { cobrancas: pac.grupo.length, texto, telefone: fone, url: `https://wa.me/${fone}?text=${encodeURIComponent(texto)}` };
}

// ---------------- Baixa ----------------
export async function darBaixa(ctx, m, { valor = null, quando = null, baixa, por }) {
  const patch = { status: 'PAGA', pago_em: quando || ctx.now().toISOString(), pago_valor_centavos: valor ?? m.valor_centavos, baixa, baixa_por: por };
  const atualizada = await ctx.db.Mensalidade.update(m.id, patch);
  if (m.divida_id) {
    // Já tinha virado dívida/cobrança: avisa para registrar o pagamento no caso (não some sozinho do caso)
    const quem = m.status === 'COM_ACORLY' ? ['GESTOR_OPERACOES_HS', 'SUPERADMIN_HS'] : null;
    const devedor = await getById(ctx, 'Devedor', m.devedor_id);
    const msg = `${devedor?.nome || 'Responsável'} pagou ${m.descricao} (${formatBRL(patch.pago_valor_centavos)}) ${baixa === 'ASAAS' ? 'pelo Asaas' : baixa === 'EXTRATO' ? '(conferido no extrato do banco)' : '(baixa manual)'}. A cobrança dessa mensalidade já estava aberta: registre o pagamento na dívida.`;
    await notificar(ctx, m.empresa_id, { perfis: ['ADMIN_EMPRESA', 'FINANCEIRO_EMPRESA'], tipo: 'MENSALIDADE_PAGA', titulo: 'Mensalidade em cobrança foi paga', mensagem: msg, link: `/dividas/${m.divida_id}` });
    if (quem) await notificar(ctx, null, { perfis: quem, tipo: 'MENSALIDADE_PAGA', titulo: 'Mensalidade em cobrança foi paga', mensagem: msg });
  }
  return atualizada;
}

const PAGO = new Set(['PAYMENT_RECEIVED', 'PAYMENT_CONFIRMED']);
/** Webhook do Asaas da empresa: pagamento recebido = baixa automática. */
export async function processarWebhookAsaasEmpresa(ctx, empresa_id, ev) {
  const p = ev?.payment;
  if (!p?.id) return { ignorado: true };
  const m = (await find(ctx, 'Mensalidade', { empresa_id, asaas_cobranca_id: p.id }))[0];
  if (!m) return { ignorado: true };
  if (PAGO.has(ev.event)) {
    if (m.status === 'PAGA' || m.status === 'CANCELADA') return { ja_estava: true };
    await darBaixa(ctx, m, { valor: Math.round(Number(p.value || 0) * 100) || m.valor_centavos, quando: p.paymentDate ? `${p.paymentDate}T12:00:00.000Z` : null, baixa: 'ASAAS', por: 'Asaas' });
    return { baixa: true };
  }
  if ((ev.event === 'PAYMENT_REFUNDED' || ev.event === 'PAYMENT_RECEIVED_IN_CASH_UNDONE') && m.status === 'PAGA' && m.baixa === 'ASAAS') {
    await ctx.db.Mensalidade.update(m.id, { status: m.vencimento < hojeDe(ctx) ? 'ATRASADA' : 'A_VENCER', pago_em: null, pago_valor_centavos: null, baixa: null, baixa_por: null });
    await notificar(ctx, m.empresa_id, { perfis: ['ADMIN_EMPRESA', 'FINANCEIRO_EMPRESA'], tipo: 'MENSALIDADE_ESTORNADA', titulo: 'Pagamento de mensalidade estornado', mensagem: `${m.descricao}: o Asaas informou estorno; a mensalidade voltou para em aberto.`, link: '/mensalidades' });
    return { estornada: true };
  }
  return { ignorado: true };
}

// ---------------- Atraso e passagem para a cobrança ----------------
/** Mensalidade em atraso vira dívida; com a passagem automática ligada, vai para a cobrança da Acorly. */
export async function virarCobranca(ctx, m, { cfg = null, empresa = null, enviarAgora = false } = {}) {
  cfg ||= await configDe(ctx, m.empresa_id);
  empresa ||= await getById(ctx, 'Empresa', m.empresa_id);
  // antes de cobrar, confere no Asaas: nunca cobra quem já pagou
  const asaas = m.asaas_cobranca_id && asaasDaEmpresa(ctx, cfg);
  if (asaas) {
    try {
      const c = await asaas.cobranca(m.asaas_cobranca_id);
      if (['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'].includes(c.status)) { await darBaixa(ctx, m, { valor: Math.round(Number(c.value || 0) * 100), baixa: 'ASAAS', por: 'Asaas (conferência)' }); return { paga: true }; }
    } catch { return { adiada: true }; } // Asaas fora do ar: tenta na próxima rodada
  }
  let divida_id = m.divida_id;
  if (!divida_id) {
    // multa e juros até hoje entram como encargos da dívida (o original fica como valor original)
    const { encargos_centavos } = valorAtualizado(ctx, m, cfg);
    const div = await criarDividaInterna(ctx, m.empresa_id, m.devedor_id, { valor_original_centavos: m.valor_centavos, encargos_centavos, data_vencimento: m.vencimento, descricao: m.descricao, origem: 'MENSALIDADE', documento_referencia: `MENS-${m.competencia || m.vencimento}-${m.id}` });
    divida_id = div.id;
    await ctx.db.Mensalidade.update(m.id, { divida_id });
  }
  if (!cfg?.mens_passar_auto && !enviarAgora) return { divida_id, passou: false, motivo: 'Passagem automática desligada' };
  // enviarAgora: a própria empresa mandou (usa o usuário dela); senão, a passagem automática que ela autorizou
  const ctxEmp = enviarAgora ? ctx : { ...ctx, user: { id: 'sistema', nome: `Passagem automática (autorizada por ${cfg.mens_passar_aceite_nome || 'a empresa'})`, perfil: 'ADMIN_EMPRESA', empresa_id: m.empresa_id, status: 'ATIVO' } };
  try {
    const r = await carteiras.encaminharAcorly.run(ctxEmp, { empresa_id: m.empresa_id, divida_ids: [divida_id], confirmacao: true });
    if (r.encaminhado) {
      await ctx.db.Mensalidade.update(m.id, { status: 'COM_ACORLY', enviada_acorly_em: ctx.now().toISOString(), passagem_falha: null });
      return { divida_id, passou: true };
    }
    await ctx.db.Mensalidade.update(m.id, { passagem_falha: 'Não entrou na cobrança' });
  } catch (e) {
    await ctx.db.Mensalidade.update(m.id, { passagem_falha: String(e.message).slice(0, 300) });
    return { divida_id, passou: false, motivo: e.message };
  }
  return { divida_id, passou: false };
}

/** Rotina (de hora em hora, em horário comercial): gera, lembra, marca atrasos e passa para a cobrança. */
export async function rodarMensalidades(ctx) {
  const hoje = hojeDe(ctx);
  const r = { geradas: await gerarMensalidades(ctx), lembretes: 0, atrasadas: 0, viraram_divida: 0, com_acorly: 0 };
  const cache = new Map();
  const dados = async (empresa_id) => {
    if (!cache.has(empresa_id)) cache.set(empresa_id, { empresa: await getById(ctx, 'Empresa', empresa_id), cfg: await configDe(ctx, empresa_id) });
    return cache.get(empresa_id);
  };
  const resumo = new Map();
  const jaLembradas = new Set();
  for (const m of (await find(ctx, 'Mensalidade', {})).filter((x) => ABERTAS.includes(x.status))) {
    const { empresa, cfg } = await dados(m.empresa_id);
    if (!cfg?.mens_ativo || !empresa || ['CANCELADA', 'SUSPENSA'].includes(empresa.status)) continue;
    if (m.status === 'A_VENCER' && !m.lembrete_em && !jaLembradas.has(m.id) && hoje >= somaDias(m.vencimento, -diasAntes(cfg)) && hoje <= m.vencimento) {
      const e = await enviarLembrete(ctx, m, { empresa, cfg });
      for (const id of e.ids || []) jaLembradas.add(id); // irmãos já foram no mesmo lembrete
      if (e.enviado) r.lembretes++;
    }
    if (m.status === 'A_VENCER' && m.vencimento < hoje) {
      await ctx.db.Mensalidade.update(m.id, { status: 'ATRASADA' });
      m.status = 'ATRASADA';
      r.atrasadas++;
    }
    if (m.status === 'ATRASADA' && !m.segurar && !m.enviada_acorly_em && !m.passagem_falha && hoje >= somaDias(m.vencimento, diasAcorly(cfg)) && (!m.divida_id || cfg.mens_passar_auto)) {
      const v = await virarCobranca(ctx, m, { cfg, empresa });
      if (v.divida_id && !m.divida_id) r.viraram_divida++;
      if (v.passou) r.com_acorly++;
      if (v.divida_id) {
        const x = resumo.get(m.empresa_id) || { dividas: 0, acorly: 0 };
        x.dividas += v.divida_id && !m.divida_id ? 1 : 0; x.acorly += v.passou ? 1 : 0;
        resumo.set(m.empresa_id, x);
      }
    }
  }
  for (const [empresa_id, x] of resumo) {
    if (!x.dividas && !x.acorly) continue;
    await notificar(ctx, empresa_id, {
      perfis: ['ADMIN_EMPRESA', 'FINANCEIRO_EMPRESA'], tipo: 'MENSALIDADES_ATRASADAS',
      titulo: x.acorly ? `${x.acorly} mensalidade(s) em atraso passaram para a cobrança da Acorly` : `${x.dividas} mensalidade(s) em atraso viraram dívida`,
      mensagem: x.acorly ? 'A equipe Acorly começa a cobrar em nome da sua empresa. O pagamento continua indo direto para a sua conta.' : 'Ligue a passagem automática em Mensalidades → Configurar para a Acorly cobrar, ou encaminhe pela tela de Dívidas.',
      link: '/mensalidades',
    });
  }
  return r;
}

// ---------------- Resposta do responsável no WhatsApp do cliente (agente básico) ----------------
/**
 * Responsável respondeu ao lembrete no número oficial da empresa: responde uma vez com o link e o contato da
 * empresa (dentro da janela de 24 h, sem custo) e avisa a empresa com a mensagem. Devolve true se tratou.
 */
export async function respostaAoLembrete(ctx, empresa_id, devedores, tel, texto) {
  const desde = new Date(ctx.now().getTime() - 15 * 864e5).toISOString();
  let alvo = null;
  for (const d of devedores.filter((x) => x.empresa_id === empresa_id)) {
    const ms = (await find(ctx, 'Mensalidade', { devedor_id: d.id })).filter((m) => m.lembrete_em && m.lembrete_em >= desde && m.lembrete_canal === 'WHATSAPP_EMPRESA').sort((a, b) => (a.lembrete_em < b.lembrete_em ? 1 : -1));
    if (ms[0] && (!alvo || ms[0].lembrete_em > alvo.m.lembrete_em)) alvo = { m: ms[0], d };
  }
  if (!alvo) return false;
  const { m, d } = alvo;
  const empresa = await getById(ctx, 'Empresa', empresa_id);
  if ((await configDe(ctx, empresa_id))?.agente_ativo) return true; // o agente de IA responde e chama a equipe se precisar
  await notificar(ctx, empresa_id, { perfis: ['ADMIN_EMPRESA', 'FINANCEIRO_EMPRESA'], tipo: 'MENSALIDADE_RESPOSTA', titulo: `${d.nome} respondeu ao lembrete`, mensagem: `"${String(texto).slice(0, 300)}" (WhatsApp ${tel}).`, link: '/mensalidades' });
  const cfgEmp = await configDe(ctx, empresa_id);
  const zap = !m.resposta_auto_em && !cfgEmp?.agente_ativo && whatsappDoCliente(ctx, cfgEmp);
  if (zap) {
    await ctx.db.Mensalidade.update(m.id, { resposta_auto_em: ctx.now().toISOString() });
    const pago = m.status === 'PAGA';
    const txt = [
      `Olá, ${primeiroNome(d.nome)}! Recebemos sua mensagem e já avisamos a equipe da ${nomeEmpresa(empresa)}, que vai te responder por aqui.`,
      pago ? 'Seu pagamento já consta como recebido. Obrigado!' : m.link_pagamento ? `Se quiser pagar agora, com Pix ou boleto: ${m.link_pagamento}` : '',
    ].filter(Boolean).join('\n\n');
    ctx.aposConfirmar.push(() => zap.wa.enviarTexto(tel, txt).catch(() => {}));
  }
  return true;
}

// ---------------- Página pública de pagamento (Pix com a chave da escola) ----------------
export async function mensalidadePublica(ctx, token) {
  const t = String(token || '').trim();
  if (!/^[a-z0-9]{12,40}$/.test(t)) return null;
  const m = (await find(ctx, 'Mensalidade', { token_publico: t }))[0];
  if (!m) return null;
  const empresa = await getById(ctx, 'Empresa', m.empresa_id);
  const situacao = m.status === 'PAGA' ? 'PAGA' : m.status === 'CANCELADA' ? 'CANCELADA' : m.status === 'COM_ACORLY' ? 'EXPIRADA' : 'ABERTA';
  const cnpj = String(empresa.cnpj || '').replace(/\D/g, '').length === 14 ? String(empresa.cnpj).replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : null;
  const cfgPub = await configDe(ctx, m.empresa_id);
  // cobranças do mesmo responsável no mesmo vencimento (ex.: irmãos): a página mostra todas, cada uma com o seu Pix
  const doDia = situacao !== 'ABERTA' ? [] : (await find(ctx, 'Mensalidade', { empresa_id: m.empresa_id, devedor_id: m.devedor_id, vencimento: m.vencimento }))
    .filter((x) => ABERTAS.includes(x.status) && !x.enviada_acorly_em).sort((a, b) => (a.id < b.id ? -1 : 1));
  // vencida, com multa e juros ligados: valor de hoje e Pix gerado de novo nesse valor (mesmo identificador)
  const atual = (x) => valorAtualizado(ctx, x, cfgPub);
  const itens = doDia.length > 1 ? doDia.map((x) => { const v = atual(x); return { descricao: descricaoPublica(x, cfgPub), valor_centavos: v.valor_centavos, valor_original_centavos: x.valor_centavos, multa_centavos: v.multa_centavos, juros_centavos: v.juros_centavos, pix_copia_cola: x.forma === 'PIX_CHAVE' ? pixNoValor(empresa, x, v.valor_centavos) : null, link: x.forma === 'ASAAS' ? x.link_pagamento || null : null }; }) : null;
  const v = atual(m);
  return {
    itens, total_centavos: itens ? itens.reduce((a, x) => a + x.valor_centavos, 0) : null,
    credor: nomeEmpresa(empresa), razao_social: empresa.razao_social, cnpj, descricao: descricaoPublica(m, cfgPub), valor_centavos: situacao === 'ABERTA' ? v.valor_centavos : m.valor_centavos, valor_original_centavos: m.valor_centavos,
    multa_centavos: situacao === 'ABERTA' ? v.multa_centavos : 0, juros_centavos: situacao === 'ABERTA' ? v.juros_centavos : 0, dias_atraso: situacao === 'ABERTA' ? v.dias_atraso : 0, data_calculo: hojeDe(ctx),
    vencimento: m.vencimento, situacao, pix_copia_cola: situacao === 'ABERTA' ? pixNoValor(empresa, m, v.valor_centavos) : null, linha_digitavel: null, txid: m.txid || null, contato: empresa.telefone || empresa.email || null,
  };
}

// ---------------- Ações ----------------
const CAMPOS_CLIENTE = ['nome', 'cpf_cnpj', 'whatsapp', 'telefone', 'email'];
function validarValor(v) { exigir(Number.isSafeInteger(v) && v > 0 && v <= 100_000_000, 'Valor da mensalidade inválido'); }
function validarDia(d) { exigir(Number.isInteger(d) && d >= 1 && d <= 31, 'Dia do vencimento deve ser de 1 a 31 (em meses mais curtos, vence no último dia)'); }

async function salvarClienteMensalidade(ctx, empresa_id, input) {
  const doc = somenteDigitos(input.cpf_cnpj);
  const { devedor } = await criarDevedorInterno(ctx, empresa_id, {
    ...Object.fromEntries(CAMPOS_CLIENTE.map((k) => [k, input[k] || ''])), tipo_pessoa: doc.length === 14 ? 'PJ' : 'PF', base_legal: 'EXECUCAO_CONTRATO',
  });
  // atualiza contato (WhatsApp/e-mail novos) de quem já existia
  const patch = {};
  if (input.whatsapp && !devedor.whatsapp) patch.whatsapp = input.whatsapp;
  if (input.email && !devedor.email && emailValido(input.email)) patch.email = input.email;
  return Object.keys(patch).length ? ctx.db.Devedor.update(devedor.id, patch) : devedor;
}

const normTexto = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
async function criarContrato(ctx, empresa_id, devedor_id, { descricao, valor_centavos, dia_vencimento, inicio, fim, periodicidade_meses, num_parcelas }) {
  validarValor(valor_centavos); validarDia(dia_vencimento);
  const per = Number(periodicidade_meses) || 1;
  exigir(PERIODICIDADES[per], 'Periodicidade inválida: use 1 (mensal), 2, 3 (trimestral), 6 (semestral) ou 12 (anual)');
  const hoje = hojeDe(ctx);
  if (inicio) exigir(/^\d{4}-\d{2}-\d{2}$/.test(inicio), 'Data de início inválida');
  if (fim) exigir(/^\d{4}-\d{2}-\d{2}$/.test(fim) && fim >= (inicio || hoje), 'Data de fim inválida');
  const desc = String(descricao || 'Mensalidade').slice(0, 120);
  // a mesma cobrança já cadastrada (ex.: planilha enviada de novo) não é criada duas vezes
  const igual = (await find(ctx, 'ContratoMensalidade', { empresa_id, devedor_id, status: 'ATIVO' }))
    .find((k) => normTexto(k.descricao) === normTexto(desc) && k.valor_centavos === valor_centavos && k.dia_vencimento === dia_vencimento && (Number(k.periodicidade_meses) || 1) === per);
  if (igual) return { ...igual, ja_existia: true };
  const ini = inicio || hoje;
  const mesIni = ini.slice(0, 7);
  const primeira = vencimentoNoMes(mesIni, dia_vencimento) >= ini ? mesIni : proximoMes(mesIni);
  // número de parcelas: calcula sozinho a data da última
  const total = num_parcelas === undefined || num_parcelas === null || num_parcelas === '' ? null : Number(num_parcelas);
  if (total !== null) exigir(Number.isInteger(total) && total >= 1 && total <= 240, 'Número de parcelas: de 1 a 240');
  let ultima = fim || null;
  if (total) { let comp = primeira; for (let i = 1; i < total; i++) for (let j = 0; j < per; j++) comp = proximoMes(comp); ultima = vencimentoNoMes(comp, dia_vencimento); }
  return criar(ctx, 'ContratoMensalidade', { empresa_id, devedor_id, descricao: desc, valor_centavos, dia_vencimento, inicio: ini, fim: ultima, periodicidade_meses: per, primeira_competencia: primeira, total_parcelas: total, status: 'ATIVO', criado_em: ctx.now().toISOString() });
}

async function criarAvulsa(ctx, empresa_id, devedor_id, { descricao, valor_centavos, vencimento }) {
  validarValor(valor_centavos);
  exigir(/^\d{4}-\d{2}-\d{2}$/.test(vencimento || ''), 'Informe o vencimento (AAAA-MM-DD)');
  const desc = String(descricao || 'Mensalidade').slice(0, 160);
  const igual = (await find(ctx, 'Mensalidade', { empresa_id, devedor_id, vencimento }))
    .find((m) => m.status !== 'CANCELADA' && !m.contrato_id && normTexto(m.descricao) === normTexto(desc) && m.valor_centavos === valor_centavos);
  if (igual) return { ...igual, ja_existia: true };
  return criar(ctx, 'Mensalidade', { empresa_id, devedor_id, contrato_id: null, competencia: vencimento.slice(0, 7), descricao: String(descricao || 'Mensalidade').slice(0, 160), valor_centavos, vencimento, status: vencimento < hojeDe(ctx) ? 'ATRASADA' : 'A_VENCER', segurar: false, criada_em: ctx.now().toISOString() });
}

/** Empresa do WhatsApp oficial: a própria (administrador da empresa) ou a informada (superadmin Acorly). */
export async function empresaDoWhatsApp(ctx, input, editar, { soAcorly = false } = {}) {
  if (soAcorly && !isHS(ctx.user)) throw new AccessError('A implantação do WhatsApp oficial é feita pela equipe Acorly, em até 7 dias após a assinatura do plano.');
  if (isHS(ctx.user)) {
    if (ctx.user.perfil !== 'SUPERADMIN_HS') throw new AccessError('Somente o superadmin configura o WhatsApp dos clientes');
    exigir(input.empresa_id && await getById(ctx, 'Empresa', input.empresa_id), 'Empresa não encontrada');
    return input.empresa_id;
  }
  if (input.empresa_id && input.empresa_id !== ctx.user?.empresa_id) throw new AccessError('Empresa não encontrada', 404);
  requirePerm(ctx.user, editar ? 'empresa.editar' : 'empresa.ler');
  return ctx.user.empresa_id;
}

function exigirEmpresa(ctx) { if (!ctx.user?.empresa_id) throw new AccessError('Somente a empresa gerencia as mensalidades dos clientes dela'); }
async function daEmpresa(ctx, id) {
  const m = await getById(ctx, 'Mensalidade', id);
  if (!m || m.empresa_id !== ctx.user.empresa_id) throw new AccessError('Mensalidade não encontrada', 404);
  return m;
}

export const actions = {
  /** Painel: números do mês, configuração e lista. */
  painelMensalidades: {
    perm: 'divida.ler',
    async run(ctx, input = {}) {
      const empresa_id = await empresaAlvo(ctx, input);
      const cfg = await configDe(ctx, empresa_id);
      const hoje = hojeDe(ctx);
      const todas = await find(ctx, 'Mensalidade', { empresa_id });
      const mes = hoje.slice(0, 7);
      const doMes = todas.filter((m) => m.vencimento.slice(0, 7) === mes);
      const soma = (xs) => xs.reduce((a, m) => a + (m.valor_centavos || 0), 0);
      const por = (st, xs = todas) => xs.filter((m) => m.status === st);
      const contratos = await find(ctx, 'ContratoMensalidade', { empresa_id, status: 'ATIVO' });
      return {
        configuracao: {
          ativo: !!cfg?.mens_ativo, descricao_generica: !!cfg?.mens_descricao_generica, dias_antes: diasAntes(cfg), dias_acorly: diasAcorly(cfg), multa_bps: cfg?.mens_multa_bps || 0, juros_mes_bps: cfg?.mens_juros_mes_bps || 0, passar_auto: !!cfg?.mens_passar_auto, passar_aceite_em: cfg?.mens_passar_aceite_em || null, passar_aceite_nome: cfg?.mens_passar_aceite_nome || null,
          asaas: cfg?.asaas_conectado_em ? { conta: cfg.asaas_conta_nome || '', ambiente: cfg.asaas_ambiente, conectado_em: cfg.asaas_conectado_em } : null,
          whatsapp_proprio: cfg?.zap_conectado_em ? { numero: cfg.zap_numero, nome: cfg.zap_nome, modelo: cfg.zap_modelo || MODELO_LEMBRETE } : null,
          pix_chave: !!(await getById(ctx, 'Empresa', empresa_id))?.pix_chave,
          texto_passagem: TEXTO_PASSAGEM, corpo_modelo: CORPO_MODELO,
        },
        mes: {
          a_vencer: { qtd: por('A_VENCER', doMes).length, centavos: soma(por('A_VENCER', doMes)) },
          pagas: { qtd: por('PAGA', doMes).length, centavos: soma(por('PAGA', doMes)) },
          atrasadas: { qtd: por('ATRASADA').length, centavos: soma(por('ATRASADA')) },
          com_acorly: { qtd: por('COM_ACORLY').length, centavos: soma(por('COM_ACORLY')) },
        },
        clientes_ativos: new Set(contratos.map((k) => k.devedor_id)).size, recorrentes: contratos.length,
        clientes_cadastrados: new Set(todas.map((m) => m.devedor_id)).size, contrato_cobranca: !!(await contratoAtivoDaEmpresa(ctx, empresa_id)),
        lembretes_manuais_enviados: todas.filter((m) => m.lembrete_canal === 'MANUAL').length,
        lembretes_com_falha: todas.filter((m) => m.lembrete_falha && ABERTAS.includes(m.status)).length,
        // Sem o WhatsApp oficial (teste grátis): lembretes para o cliente mandar pelo próprio WhatsApp, com um clique
        lembretes_manuais: cfg?.zap_conectado_em ? [] : await (async () => {
          const limite = somaDias(hoje, diasAntes(cfg));
          const xs = todas.filter((m) => ['A_VENCER', 'ATRASADA'].includes(m.status) && !m.enviada_acorly_em && m.vencimento <= limite && m.vencimento >= somaDias(hoje, -30) && (!m.lembrete_em || m.lembrete_canal !== 'MANUAL'))
            .sort((x, y) => x.vencimento.localeCompare(y.vencimento)).slice(0, 50);
          const out = []; const juntos = new Map();
          for (const m of xs) {
            const chave = `${m.devedor_id}|${m.vencimento}`;
            if (juntos.has(chave)) { const g = juntos.get(chave); g.valor_centavos += m.valor_centavos; g.cobrancas++; continue; }
            const d = await getById(ctx, 'Devedor', m.devedor_id);
            if (!d || d.nao_contatar || d.status !== 'ATIVO' || !telefoneBR(d.whatsapp || d.telefone)) continue;
            const item = { id: m.id, nome: d.nome, vencimento: m.vencimento, valor_centavos: m.valor_centavos, status: m.status, descricao: m.descricao || '', cobrancas: 1 };
            juntos.set(chave, item); out.push(item);
          }
          return out;
        })(),
        // em atraso e ainda fora da cobrança da Acorly (cadastrados já devendo, segurados ou antes do prazo)
        atrasadas_fora: (() => { const xs = todas.filter((m) => m.status === 'ATRASADA' && !m.enviada_acorly_em); return { qtd: xs.length, centavos: xs.reduce((a, m) => a + m.valor_centavos, 0) }; })(),
      };
    },
  },

  listarMensalidades: {
    perm: 'divida.ler',
    async run(ctx, input = {}) {
      const empresa_id = await empresaAlvo(ctx, input);
      let rows = await find(ctx, 'Mensalidade', { empresa_id });
      const f = { ...(input.filtros || {}), ...input };
      if (f.status) rows = rows.filter((m) => m.status === f.status);
      if (f.mes) rows = rows.filter((m) => m.vencimento.slice(0, 7) === f.mes);
      const nomes = new Map();
      for (const m of rows) if (!nomes.has(m.devedor_id)) { const d = await getById(ctx, 'Devedor', m.devedor_id); nomes.set(m.devedor_id, d ? { nome: d.nome, whatsapp: d.whatsapp || d.telefone || '' } : { nome: '—', whatsapp: '' }); }
      const cfg = await configDe(ctx, empresa_id);
      const itens = rows.map((m) => ({ ...m, valor_atualizado_centavos: valorAtualizado(ctx, m, cfg).valor_centavos, devedor_nome: nomes.get(m.devedor_id).nome, devedor_whatsapp: nomes.get(m.devedor_id).whatsapp }));
      return paginar(itens, { ...input, camposBusca: ['devedor_nome', 'descricao'], ordenarPor: input.ordenarPor || 'vencimento', ordem: input.ordem || 'asc' });
    },
  },

  /** Cadastra o cliente e a mensalidade (recorrente com dia do vencimento, ou avulsa com data). */
  salvarClienteMensalidade: {
    perm: 'devedor.editar',
    async run(ctx, input) {
      exigirEmpresa(ctx);
      const empresa_id = ctx.user.empresa_id;
      const devedor = await salvarClienteMensalidade(ctx, empresa_id, input);
      if (input.vencimento) {
        const mensalidade = await criarAvulsa(ctx, empresa_id, devedor.id, input);
        exigir(!mensalidade.ja_existia, 'Este cliente já tem esta cobrança cadastrada, com o mesmo valor e vencimento.');
        // já chegou em atraso: a tela pergunta se a empresa quer enviar para a equipe Acorly cobrar
        return { devedor, mensalidade, em_atraso: mensalidade.status === 'ATRASADA' ? 1 : 0 };
      }
      const contrato = await criarContrato(ctx, empresa_id, devedor.id, input);
      exigir(!contrato.ja_existia, 'Este cliente já tem esta cobrança cadastrada, com o mesmo valor e dia de vencimento.');
      await gerarMensalidades(ctx, { empresa_id });
      return { devedor, contrato };
    },
  },

  /** Importa a planilha: nome, cpf, whatsapp, email, descricao, valor_centavos e dia_vencimento (ou vencimento). */
  importarMensalidades: {
    perm: 'devedor.editar',
    async run(ctx, input) {
      exigirEmpresa(ctx);
      const empresa_id = ctx.user.empresa_id;
      exigir(Array.isArray(input.linhas) && input.linhas.length, 'Planilha vazia');
      exigir(input.linhas.length <= 3000, 'Envie no máximo 3.000 linhas por vez');
      const r = { importadas: 0, ja_existiam: 0, erros: [], em_atraso: 0, em_atraso_centavos: 0 };
      for (const [i, l] of input.linhas.entries()) {
        try {
          const devedor = await salvarClienteMensalidade(ctx, empresa_id, l);
          let criado;
          if (l.vencimento) {
            criado = await criarAvulsa(ctx, empresa_id, devedor.id, l);
            if (!criado.ja_existia && criado.status === 'ATRASADA') { r.em_atraso++; r.em_atraso_centavos += criado.valor_centavos; }
          }
          else criado = await criarContrato(ctx, empresa_id, devedor.id, l);
          if (criado.ja_existia) r.ja_existiam++; else r.importadas++;
        } catch (e) {
          if (e instanceof AccessError) throw e;
          if (/^Limite de \d+ (devedores|clientes)/.test(e.message)) { r.limite = e.message; break; }
          r.erros.push({ linha: (l.linha || i + 2), erro: e.message });
        }
      }
      await gerarMensalidades(ctx, { empresa_id });
      return r;
    },
  },

  /**
   * Envia para a equipe Acorly cobrar as mensalidades que já estão em atraso (ex.: clientes cadastrados já devendo).
   * Sem lista, envia todas as atrasadas que ainda não estão com a Acorly e não foram seguradas.
   */
  enviarAtrasadasAcorly: {
    perm: 'carteira.encaminhar_hs',
    async run(ctx, input = {}) {
      exigirEmpresa(ctx);
      const empresa_id = ctx.user.empresa_id;
      const ids = Array.isArray(input.mensalidade_ids) ? new Set(input.mensalidade_ids) : null;
      const alvo = (await find(ctx, 'Mensalidade', { empresa_id })).filter((m) => m.status === 'ATRASADA' && !m.enviada_acorly_em && (ids ? ids.has(m.id) : !m.segurar));
      exigir(alvo.length, 'Nenhuma mensalidade em atraso para enviar');
      const cfg = await configDe(ctx, empresa_id);
      const empresa = await getById(ctx, 'Empresa', empresa_id);
      const r = { enviadas: 0, pagas: 0, falhas: [] };
      for (const m of alvo) {
        const v = await virarCobranca(ctx, { ...m, passagem_falha: null }, { cfg, empresa, enviarAgora: true });
        if (v.passou) r.enviadas++;
        else if (v.paga) r.pagas++;
        else if (v.motivo) r.falhas.push(v.motivo);
      }
      if (!r.enviadas && r.falhas.length) throw new ValidationError(r.falhas[0]);
      r.falhas = [...new Set(r.falhas)];
      return r;
    },
  },

  listarContratosMensalidade: {
    perm: 'divida.ler',
    async run(ctx, input = {}) {
      const empresa_id = await empresaAlvo(ctx, input);
      const rows = [];
      for (const k of await find(ctx, 'ContratoMensalidade', { empresa_id })) rows.push({ ...k, devedor_nome: (await getById(ctx, 'Devedor', k.devedor_id))?.nome || '—' });
      return paginar(rows, { ...input, camposBusca: ['devedor_nome', 'descricao'] });
    },
  },

  encerrarContratoMensalidade: {
    perm: 'devedor.editar',
    async run(ctx, input) {
      exigirEmpresa(ctx);
      const k = await getById(ctx, 'ContratoMensalidade', input.contrato_id);
      if (!k || k.empresa_id !== ctx.user.empresa_id) throw new AccessError('Mensalidade não encontrada', 404);
      await alterar(ctx, 'ContratoMensalidade', k, { status: 'ENCERRADO', fim: hojeDe(ctx) }, 'ENCERRAR_MENSALIDADE');
      for (const m of (await find(ctx, 'Mensalidade', { contrato_id: k.id })).filter((x) => x.status === 'A_VENCER' && x.vencimento > hojeDe(ctx))) {
        await ctx.db.Mensalidade.update(m.id, { status: 'CANCELADA', motivo_cancelamento: 'Mensalidade encerrada' });
      }
      return { ok: true };
    },
  },

  /** Baixa manual (pagou em dinheiro, no banco, Pix com a chave da escola). */
  marcarMensalidadePaga: {
    perm: 'pagamento.confirmar',
    async run(ctx, input) {
      exigirEmpresa(ctx);
      const m = await daEmpresa(ctx, input.mensalidade_id);
      exigir(['A_VENCER', 'ATRASADA', 'COM_ACORLY'].includes(m.status), 'Esta mensalidade não está em aberto');
      const valor = input.valor_centavos ?? m.valor_centavos;
      validarValor(valor);
      return darBaixa(ctx, m, { valor, baixa: 'MANUAL', por: ctx.user.nome || ctx.user.email });
    },
  },

  /** Segurar (não passar para a cobrança) ou liberar de novo. */
  segurarMensalidade: {
    perm: 'pagamento.confirmar',
    async run(ctx, input) {
      exigirEmpresa(ctx);
      const m = await daEmpresa(ctx, input.mensalidade_id);
      exigir(ABERTAS.includes(m.status), 'Só dá para segurar mensalidade em aberto');
      return ctx.db.Mensalidade.update(m.id, { segurar: input.segurar !== false, passagem_falha: null });
    },
  },

  cancelarMensalidade: {
    perm: 'devedor.editar',
    async run(ctx, input) {
      exigirEmpresa(ctx);
      const m = await daEmpresa(ctx, input.mensalidade_id);
      exigir(ABERTAS.includes(m.status), 'Só dá para cancelar mensalidade em aberto');
      exigir(String(input.motivo || '').trim(), 'Informe o motivo');
      return alterar(ctx, 'Mensalidade', m, { status: 'CANCELADA', motivo_cancelamento: String(input.motivo).slice(0, 300) }, 'CANCELAR_MENSALIDADE');
    },
  },

  /** Envia (ou reenvia) o lembrete agora. */
  /** Lembrete pelo WhatsApp do próprio cliente: devolve o texto e o link para abrir o WhatsApp. */
  lembreteManualMensalidade: {
    perm: 'interacao.registrar',
    async run(ctx, input) {
      exigirEmpresa(ctx);
      const m = await daEmpresa(ctx, input.mensalidade_id);
      exigir(ABERTAS.includes(m.status), 'Esta mensalidade não está em aberto');
      return lembreteManual(ctx, m);
    },
  },

  enviarLembreteMensalidade: {
    perm: 'interacao.registrar',
    async run(ctx, input) {
      exigirEmpresa(ctx);
      const m = await daEmpresa(ctx, input.mensalidade_id);
      exigir(ABERTAS.includes(m.status), 'Esta mensalidade não está em aberto');
      const r = await enviarLembrete(ctx, m, { forcar: true });
      if (!r.enviado) throw new ValidationError(r.motivo);
      return r;
    },
  },

  /** Configuração: lembrete, prazos e passagem automática (com aceite). */
  configurarMensalidades: {
    perm: 'empresa.editar',
    async run(ctx, input) {
      exigirEmpresa(ctx);
      const cfg = await garantirConfig(ctx, ctx.user.empresa_id);
      const patch = {};
      if (input.ativo === true) {
        const empresa = await getById(ctx, 'Empresa', ctx.user.empresa_id);
        exigir(empresa?.pix_chave || cfg.asaas_conectado_em, 'Para ligar os lembretes, cadastre a chave Pix da empresa em Configurações ou conecte o Asaas: o lembrete leva o link de pagamento.');
      }
      if (input.ativo !== undefined) patch.mens_ativo = input.ativo === true;
      if (input.descricao_generica !== undefined) patch.mens_descricao_generica = input.descricao_generica === true;
      if (input.dias_antes !== undefined) { exigir(Number.isInteger(input.dias_antes) && input.dias_antes >= 0 && input.dias_antes <= 10, 'Dias antes: de 0 a 10'); patch.mens_dias_antes = input.dias_antes; }
      if (input.dias_acorly !== undefined) { exigir(Number.isInteger(input.dias_acorly) && input.dias_acorly >= 1 && input.dias_acorly <= 90, 'Dias de atraso: de 1 a 90'); patch.mens_dias_acorly = input.dias_acorly; }
      // multa e juros por atraso (desligados por padrão): percentuais em pontos-base (200 = 2%)
      if (input.multa_bps !== undefined) { exigir(Number.isInteger(input.multa_bps) && input.multa_bps >= 0 && input.multa_bps <= MULTA_MAX_BPS, `Multa: de 0% a ${MULTA_MAX_BPS / 100}%`); patch.mens_multa_bps = input.multa_bps; }
      if (input.juros_mes_bps !== undefined) { exigir(Number.isInteger(input.juros_mes_bps) && input.juros_mes_bps >= 0 && input.juros_mes_bps <= JUROS_MES_MAX_BPS, `Juros: de 0% a ${JUROS_MES_MAX_BPS / 100}% ao mês`); patch.mens_juros_mes_bps = input.juros_mes_bps; }
      if (input.passar_auto === true && !cfg.mens_passar_auto) {
        exigir(input.aceite === true, 'Para ligar a passagem automática, confirme a autorização');
        Object.assign(patch, { mens_passar_auto: true, mens_passar_aceite_em: ctx.now().toISOString(), mens_passar_aceite_nome: ctx.user.nome || ctx.user.email, mens_passar_aceite_id: ctx.user.id, mens_passar_texto: TEXTO_PASSAGEM });
      } else if (input.passar_auto === false) patch.mens_passar_auto = false;
      return alterar(ctx, 'ConfiguracaoEmpresa', cfg, patch, 'CONFIGURAR_MENSALIDADES');
    },
  },

  /** Conecta a conta Asaas da empresa (baixa automática): guarda a chave cifrada e cria o webhook. */
  conectarAsaasEmpresa: {
    perm: 'empresa.editar',
    async run(ctx, input) {
      exigirEmpresa(ctx);
      if (!ctx.cofre || !ctx.asaasDe) throw new ValidationError('Conexão com o Asaas indisponível neste servidor.');
      const chave = String(input.chave || '').trim();
      exigir(/^\$?aact_[A-Za-z0-9_$:\-]{10,}$/.test(chave) || chave.length >= 30, 'Cole a chave de API completa do Asaas (começa com $aact_)');
      const ambiente = input.ambiente === 'sandbox' ? 'sandbox' : 'producao';
      const asaas = ctx.asaasDe(chave, ambiente);
      await asaas.saldo(); // valida a chave
      const nome = await asaas.dadosConta().then((d) => d.companyName || d.name || '').catch(() => '');
      const empresa = await getById(ctx, 'Empresa', ctx.user.empresa_id);
      const token = ctx.cofre.token();
      await asaas.criarWebhook({ url: `${ctx.urlBase || 'https://acorly.com.br'}/webhooks/asaas-empresa/${empresa.id}`, email: empresa.email || ctx.user.email, token });
      const cfg = await garantirConfig(ctx, empresa.id);
      await ctx.db.ConfiguracaoEmpresa.update(cfg.id, { asaas_chave_cifrada: ctx.cofre.cifrar(chave), asaas_ambiente: ambiente, asaas_webhook_hash: ctx.cofre.hash(token), asaas_conta_nome: String(nome).slice(0, 120), asaas_conectado_em: ctx.now().toISOString() });
      await auditar(ctx, { acao: 'CONECTAR_ASAAS', entidade: 'ConfiguracaoEmpresa', registro_id: cfg.id, empresa_id: empresa.id, depois: { ambiente, conta: nome } });
      return { conectado: true, conta: nome, ambiente };
    },
  },

  desconectarAsaasEmpresa: {
    perm: 'empresa.editar',
    async run(ctx) {
      exigirEmpresa(ctx);
      const cfg = await garantirConfig(ctx, ctx.user.empresa_id);
      await ctx.db.ConfiguracaoEmpresa.update(cfg.id, { asaas_chave_cifrada: null, asaas_webhook_hash: null, asaas_conectado_em: null, asaas_conta_nome: null });
      await auditar(ctx, { acao: 'DESCONECTAR_ASAAS', entidade: 'ConfiguracaoEmpresa', registro_id: cfg.id, empresa_id: cfg.empresa_id });
      return { ok: true };
    },
  },

  /** Situação do WhatsApp oficial do cliente, com o endereço de Webhook e o token de verificação do app dele. */
  whatsappDoClienteStatus: {
    perm: null,
    async run(ctx, input = {}) {
      const empresa_id = await empresaDoWhatsApp(ctx, input, false);
      const cfg = await configDe(ctx, empresa_id);
      const webhook = { url: `${ctx.urlBase || 'https://acorly.com.br'}/webhooks/whatsapp/empresa/${empresa_id}`, verify_token: cfg?.zap_verify_cifrado && ctx.cofre ? ctx.cofre.decifrar(cfg.zap_verify_cifrado) : null, ultima_notificacao_em: cfg?.zap_webhook_em || null };
      const agente = { ativo: !!cfg?.agente_ativo, nome: cfg?.agente_nome || '', instrucoes: cfg?.agente_instrucoes || '', ia_configurada: !!ctx.ia?.agente };
      // o cliente só vê se está conectado; IDs, Webhook e modelo ficam com a equipe Acorly
      if (!isHS(ctx.user)) return cfg?.zap_conectado_em ? { conectado: true, numero: cfg.zap_numero, nome: cfg.zap_nome, conectado_em: cfg.zap_conectado_em, agente } : { conectado: false, agente, implantacao_prazo: cfg?.zap_implantacao_prazo || null };
      return cfg?.zap_conectado_em
        ? { conectado: true, numero: cfg.zap_numero, nome: cfg.zap_nome, phone_number_id: cfg.zap_phone_id, waba_id: cfg.zap_waba_id, modelo: cfg.zap_modelo || MODELO_LEMBRETE, conectado_em: cfg.zap_conectado_em, webhook, agente, aviso: cfg.zap_aviso || null }
        : { conectado: false, webhook, agente };
    },
  },

  /**
   * Conecta o número oficial do cliente, que tem o PRÓPRIO app na Meta (as mensagens são pagas pela Acorly, inclusas no plano).
   * Feito só pela equipe Acorly (ficha da empresa), em até 7 dias após a assinatura; o cliente não mexe na Meta.
   * Guarda o token e a chave secreta do app cifrados e gera o token de verificação do Webhook.
   */
  conectarWhatsAppEmpresa: {
    perm: null,
    async run(ctx, input) {
      const empresa_id = await empresaDoWhatsApp(ctx, input, true, { soAcorly: true });
      if (!ctx.cofre || !ctx.whatsappDe) throw new ValidationError('Conexão de WhatsApp do cliente indisponível neste servidor.');
      const phoneId = somenteDigitos(input.phone_number_id);
      const wabaId = somenteDigitos(input.waba_id);
      const token = String(input.token || '').trim();
      const appSecret = String(input.app_secret || '').trim();
      exigir(phoneId.length >= 10 && wabaId.length >= 10, 'Informe o ID do número e o ID da conta do WhatsApp (WABA), que aparecem no app da Meta em WhatsApp → Configuração da API');
      exigir(token.length >= 50, 'Cole o token permanente (usuário do sistema) da conta do cliente');
      exigir(/^[a-f0-9]{32}$/i.test(appSecret), 'Cole a Chave secreta do app (Configurações do app → Básico): 32 letras e números');
      const outro = await empresaDoNumero(ctx, phoneId);
      exigir(!outro || outro.empresa_id === empresa_id, 'Este número já está ligado a outra empresa');
      const acesso = await situacaoAcesso(ctx, empresa_id);
      exigir(acesso.modo !== 'TESTE' && acesso.modo !== 'SOMENTE_LEITURA', 'Esta empresa ainda está no teste grátis: o WhatsApp oficial é implantado depois da assinatura de um plano. No teste, os lembretes saem pelo WhatsApp da própria empresa, com um clique, em Mensalidades.');
      const wa = ctx.whatsappDe({ token, phoneId });
      const st = await wa.statusNumero();
      // liga a conta do WhatsApp ao app do cliente, para as mensagens recebidas chegarem ao Webhook
      let aviso = null;
      try { await wa.assinarApp(wabaId); } catch (e) { aviso = `A Meta não ligou a conta ao app (${e.message}). Confira no app do cliente se o Webhook está configurado.`; }
      const modelo = String(input.modelo || MODELO_LEMBRETE).trim().toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 60) || MODELO_LEMBRETE;
      const cfg = await garantirConfig(ctx, empresa_id);
      const verify = cfg.zap_verify_cifrado ? ctx.cofre.decifrar(cfg.zap_verify_cifrado) : ctx.cofre.token();
      await ctx.db.ConfiguracaoEmpresa.update(cfg.id, {
        zap_phone_id: phoneId, zap_waba_id: wabaId, zap_token_cifrado: ctx.cofre.cifrar(token), zap_app_secret_cifrado: ctx.cofre.cifrar(appSecret), zap_verify_cifrado: ctx.cofre.cifrar(verify),
        zap_numero: st.display_phone_number || '', zap_nome: st.verified_name || '', zap_modelo: modelo, zap_conectado_em: ctx.now().toISOString(), zap_aviso: aviso,
      });
      await auditar(ctx, { acao: 'CONECTAR_WHATSAPP_EMPRESA', entidade: 'ConfiguracaoEmpresa', registro_id: cfg.id, empresa_id, depois: { numero: st.display_phone_number || '', modelo } });
      if (!cfg.zap_conectado_em) await concluirImplantacaoWhatsApp(ctx, empresa_id, st.display_phone_number || '');
      return { conectado: true, numero: st.display_phone_number || '', nome: st.verified_name || '', modelo, aviso, webhook: { url: `${ctx.urlBase || 'https://acorly.com.br'}/webhooks/whatsapp/empresa/${empresa_id}`, verify_token: verify } };
    },
  },

  desconectarWhatsAppEmpresa: {
    perm: null,
    async run(ctx, input = {}) {
      const empresa_id = await empresaDoWhatsApp(ctx, input, true, { soAcorly: true });
      const cfg = await garantirConfig(ctx, empresa_id);
      await ctx.db.ConfiguracaoEmpresa.update(cfg.id, { zap_phone_id: null, zap_waba_id: null, zap_token_cifrado: null, zap_app_secret_cifrado: null, zap_conectado_em: null, agente_ativo: false });
      await auditar(ctx, { acao: 'DESCONECTAR_WHATSAPP_EMPRESA', entidade: 'ConfiguracaoEmpresa', registro_id: cfg.id, empresa_id });
      return { ok: true };
    },
  },

  /** Cria (ou consulta) o modelo de lembrete na conta do WhatsApp do cliente. */
  modeloLembreteMeta: {
    perm: null,
    async run(ctx, input = {}) {
      const empresa_id = await empresaDoWhatsApp(ctx, input, true, { soAcorly: true });
      const cfg = await configDe(ctx, empresa_id);
      const zap = whatsappDoCliente(ctx, cfg);
      exigir(zap, 'Conecte primeiro o WhatsApp oficial');
      const nome = zap.modelo;
      const atual = (await zap.wa.modelo(cfg.zap_waba_id, nome)).data?.find((x) => x.name === nome && x.language === 'pt_BR');
      if (atual || input.criar !== true) return { nome, status: atual?.status || 'NAO_CRIADO', corpo: CORPO_MODELO };
      const r = await zap.wa.criarModelo(cfg.zap_waba_id, definicaoModelo(nome));
      return { nome, status: r.status || 'PENDING', corpo: CORPO_MODELO };
    },
  },
};
