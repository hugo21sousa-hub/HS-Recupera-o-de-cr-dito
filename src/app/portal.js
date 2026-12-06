// Portal do devedor (autoatendimento): o devedor abre o link, confirma a identidade, vê o que deve, escolhe
// uma condição dentro das regras do credor (e, nos casos Acorly, dos limites da autorização), aceita e paga
// com Pix. O acordo é formalizado na hora, com o termo aceito eletronicamente.
import { simular } from '../core/negotiation.js';
import { aplicarPercentual, formatBRL } from '../core/money.js';
import { podeTransitar, transicao, casoAtivo } from '../core/caseStatus.js';
import { addMeses, diasAtraso } from '../core/dates.js';
import { somenteDigitos, telefoneBR } from '../core/documento.js';
import { hashTexto } from '../core/contrato.js';
import { getById, find, criar, alterar, exigir, AccessError } from './context.js';
import { formalizarNegociacao } from './actions/negociacao.js';
import { textoTermo } from './actions/termo.js';
import { garantirPixAcordo, linkBoleto } from './actions/boletos.js';

export const PADRAO_PORTAL = { desconto_bps: 1000, max_pagamentos: 6, entrada_min_bps: 2000, parcela_min_centavos: 5000 };
export const DIAS_LINK_PORTAL = 90;
const MAX_FALHAS = 5;
const MIN_BLOQUEIO = 30;
const FORA = new Set(['AGUARDANDO_VALIDACAO', 'AGUARDANDO_AUTORIZACAO', 'SUSPENSO', 'CONTESTACAO']);
const novoToken = () => { const b = new Uint8Array(18); globalThis.crypto.getRandomValues(b); return [...b].map((x) => x.toString(16).padStart(2, '0')).join(''); };
const somaDias = (iso, d) => new Date(Date.parse(`${iso}T12:00:00Z`) + d * 864e5).toISOString().slice(0, 10);

/** Regras que valem para o devedor fechar sozinho: as do credor, limitadas pela autorização nos casos Acorly. */
export function politicaPortal(cfg, autorizacao = null) {
  const base = {
    ativo: cfg?.portal_ativo !== false,
    desconto_bps: cfg?.portal_desconto_avista_bps ?? PADRAO_PORTAL.desconto_bps,
    max_pagamentos: cfg?.portal_max_parcelas ?? PADRAO_PORTAL.max_pagamentos,
    entrada_min_bps: cfg?.portal_entrada_min_bps ?? PADRAO_PORTAL.entrada_min_bps,
    parcela_min_centavos: cfg?.portal_parcela_min_centavos ?? PADRAO_PORTAL.parcela_min_centavos,
  };
  if (!autorizacao) return base;
  return {
    ...base,
    ativo: base.ativo && autorizacao.status === 'ATIVA' && !autorizacao.exige_aprovacao_sempre,
    desconto_bps: Math.min(base.desconto_bps, autorizacao.limite_desconto_bps ?? 0),
    max_pagamentos: Math.min(base.max_pagamentos, autorizacao.limite_parcelamento ?? 1),
    entrada_min_bps: Math.max(base.entrada_min_bps, autorizacao.entrada_minima_bps ?? 0),
  };
}

/** Condições oferecidas ao devedor para um saldo: à vista com desconto e parcelamentos sem desconto. */
export function ofertasPortal(saldo, pol, hoje) {
  if (!pol.ativo || saldo <= 0) return [];
  const data_entrada = somaDias(hoje, 2);
  const primeira = addMeses(hoje, 1);
  const ofertas = [];
  const vista = simular({ saldo_centavos: saldo, desconto_bps: pol.desconto_bps, entrada_centavos: saldo - aplicarPercentual(saldo, pol.desconto_bps), quantidade_parcelas: 0 });
  ofertas.push({ id: 'AVISTA', rotulo: pol.desconto_bps ? `À vista com ${(pol.desconto_bps / 100).toLocaleString('pt-BR')}% de desconto` : 'À vista', ...vista, data_entrada, pagamentos: 1 });
  for (let n = 2; n <= pol.max_pagamentos; n++) {
    const entrada = Math.max(Math.round(saldo / n), aplicarPercentual(saldo, pol.entrada_min_bps));
    if (entrada >= saldo) break;
    const sim = simular({ saldo_centavos: saldo, desconto_bps: 0, entrada_centavos: entrada, quantidade_parcelas: n - 1, primeira_data_vencimento: primeira });
    if (sim.valor_parcela_centavos < pol.parcela_min_centavos) break;
    ofertas.push({ id: `P${n}`, rotulo: `${n}x: entrada de ${formatBRL(entrada)} + ${n - 1}x de ${formatBRL(sim.valor_parcela_centavos)}`, ...sim, data_entrada, pagamentos: n });
  }
  return ofertas;
}

// ---------- eventos para o painel do superadmin (sem dados pessoais) ----------
const diaBR = (d) => new Date(d.getTime() - 3 * 3600e3).toISOString().slice(0, 10);
export async function registrarEventoPortal(ctx, dados) {
  const agora = ctx.now();
  try { await ctx.db.EventoPortal.create({ empresa_id: null, devedor_id: null, portal_id: null, ...dados, em: agora.toISOString(), dia: diaBR(agora) }); } catch { /* o painel não pode travar o devedor */ }
}

// ---------- link e verificação ----------
export async function linkDoPortal(ctx, devedor, { origem = 'LINK' } = {}) {
  const agora = ctx.now();
  let p = (await find(ctx, 'PortalDevedor', { devedor_id: devedor.id })).find((x) => Date.parse(x.expira_em) > agora.getTime() + 7 * 864e5);
  if (!p) {
    p = await criar(ctx, 'PortalDevedor', {
      empresa_id: devedor.empresa_id, devedor_id: devedor.id, token: novoToken(), criado_por: ctx.user?.id || null,
      criado_em: agora.toISOString(), expira_em: new Date(agora.getTime() + DIAS_LINK_PORTAL * 864e5).toISOString(), acessos: 0, falhas: 0, bloqueado_ate: null,
    }, 'GERAR_PORTAL_DEVEDOR');
  }
  if (origem === 'LINK') await registrarEventoPortal(ctx, { tipo: 'LINK_GERADO', origem: 'LINK', empresa_id: devedor.empresa_id, devedor_id: devedor.id, portal_id: p.id });
  return p;
}

async function portalDoToken(ctx, token) {
  if (!/^[a-f0-9]{36}$/.test(String(token || ''))) return null;
  const p = (await find(ctx, 'PortalDevedor', { token }))[0];
  if (!p || Date.parse(p.expira_em) < ctx.now().getTime()) return null;
  const devedor = await getById(ctx, 'Devedor', p.devedor_id);
  if (!devedor || devedor.status === 'ANONIMIZADO') return null;
  return { p, devedor, empresa: await getById(ctx, 'Empresa', p.empresa_id) };
}

/** Como o devedor confirma a identidade: 3 primeiros dígitos do CPF/CNPJ ou 4 últimos do celular. */
function verificacao(devedor) {
  const doc = somenteDigitos(devedor.cpf_cnpj || '');
  if (doc.length >= 11) return { tipo: 'DOCUMENTO', esperado: doc.slice(0, 3), pergunta: `Digite os 3 primeiros números do seu ${doc.length === 14 ? 'CNPJ' : 'CPF'}`, tamanho: 3 };
  const fone = telefoneBR(devedor.whatsapp) || telefoneBR(devedor.telefone);
  if (fone) return { tipo: 'TELEFONE', esperado: fone.slice(-4), pergunta: 'Digite os 4 últimos números do seu celular', tamanho: 4 };
  return null;
}

export async function inicioPortal(ctx, token) {
  const x = await portalDoToken(ctx, token);
  if (!x) return null;
  const v = verificacao(x.devedor);
  return { credor: x.empresa.nome_fantasia || x.empresa.razao_social, nome: x.devedor.nome.split(' ')[0], pergunta: v?.pergunta || null, tamanho: v?.tamanho || 0 };
}

/** Confere o código. Depois de 5 erros seguidos, bloqueia por 30 minutos. */
export async function conferirCodigo(ctx, token, codigo) {
  const x = await portalDoToken(ctx, token);
  if (!x) throw new AccessError('Link inválido ou vencido. Peça um novo a quem enviou.', 404);
  const agora = ctx.now();
  exigir(!x.p.bloqueado_ate || Date.parse(x.p.bloqueado_ate) < agora.getTime(), `Muitas tentativas erradas. Tente de novo em ${MIN_BLOQUEIO} minutos.`);
  const v = verificacao(x.devedor);
  exigir(v, 'Não foi possível confirmar sua identidade por aqui. Fale com quem enviou o link.');
  if (somenteDigitos(codigo) !== v.esperado) {
    const falhas = (x.p.falhas || 0) + 1;
    await ctx.db.PortalDevedor.update(x.p.id, falhas >= MAX_FALHAS ? { falhas: 0, bloqueado_ate: new Date(agora.getTime() + MIN_BLOQUEIO * 60e3).toISOString() } : { falhas });
    exigir(false, falhas >= MAX_FALHAS ? `Muitas tentativas erradas. Tente de novo em ${MIN_BLOQUEIO} minutos.` : 'Número não confere. Confira e tente de novo.');
  }
  await ctx.db.PortalDevedor.update(x.p.id, { falhas: 0, bloqueado_ate: null, ultimo_acesso_em: agora.toISOString(), acessos: (x.p.acessos || 0) + 1 });
  await registrarEventoPortal(ctx, { tipo: 'ACESSO', origem: 'LINK', empresa_id: x.p.empresa_id, devedor_id: x.p.devedor_id, portal_id: x.p.id });
  return { ok: true };
}

// ---------- dados e aceite ----------
async function situacaoCaso(ctx, caso, hoje) {
  const div = await getById(ctx, 'Divida', caso.divida_id);
  const base = {
    caso_id: caso.id, descricao: div.descricao || 'Dívida', documento: div.documento_referencia || '', vencimento: div.data_vencimento,
    dias_atraso: div.data_vencimento ? diasAtraso(div.data_vencimento, hoje) : 0, valor_original_centavos: div.valor_original_centavos, saldo_centavos: div.saldo_atual_centavos,
  };
  const acordo = (await find(ctx, 'Acordo', { caso_id: caso.id })).find((a) => a.status === 'ATIVO');
  if (acordo) {
    await garantirPixAcordo(ctx, acordo);
    const formas = (await find(ctx, 'PagamentoParcela', { acordo_id: acordo.id })).filter((f) => f.status === 'ATIVO');
    const informados = (await find(ctx, 'Pagamento', { acordo_id: acordo.id })).filter((pg) => ['INFORMADO', 'EM_CONFIRMACAO'].includes(pg.status_confirmacao));
    const parcelas = [];
    for (const p of (await find(ctx, 'Parcela', { acordo_id: acordo.id })).filter((x) => !['SUBSTITUIDA', 'CANCELADA'].includes(x.status) && x.valor_original_centavos > 0).sort((a, b) => a.numero - b.numero)) {
      const saldo = Math.max(0, p.saldo_centavos ?? p.valor_original_centavos);
      const paga = p.status === 'PAGA' || saldo <= 0;
      const f = paga ? null : formas.filter((x) => x.parcela_id === p.id).pop();
      let boleto_url = null;
      if (f?.arquivo_uri) { try { boleto_url = await linkBoleto(ctx, f, p); } catch { boleto_url = null; } }
      parcelas.push({
        numero: p.numero, valor_centavos: p.valor_original_centavos, saldo_centavos: saldo, pago_centavos: p.valor_original_centavos - saldo, vencimento: p.vencimento,
        paga, vencida: !paga && p.vencimento < hoje, em_confirmacao: !paga && informados.some((pg) => pg.parcela_id === p.id),
        pagar_token: f?.token_publico || null,
        forma: f ? { pix: !!f.pix_copia_cola, pix_copia_cola: f.pix_copia_cola || null, linha_digitavel: f.linha_digitavel || null, boleto_url, link_pagamento: f.link_pagamento || null } : null,
      });
    }
    const total = parcelas.reduce((t, p) => t + p.valor_centavos, 0);
    const pago = parcelas.reduce((t, p) => t + p.pago_centavos, 0);
    const proxima = parcelas.find((p) => !p.paga);
    const resumo = { total_centavos: total, pago_centavos: pago, falta_centavos: total - pago, pagas: parcelas.filter((p) => p.paga).length, quantidade: parcelas.length, vencidas: parcelas.filter((p) => p.vencida).length, proxima_numero: proxima?.numero ?? null };
    return { ...base, tipo: 'ACORDO', acordo: { valor_centavos: acordo.valor_acordado_centavos, termo_token: acordo.termo_token || null }, parcelas, resumo };
  }
  if (div.saldo_atual_centavos <= 0) return null;
  const negs = await find(ctx, 'Negociacao', { caso_id: caso.id });
  if (negs.some((n) => n.status === 'AGUARDANDO_APROVACAO_CREDOR')) return { ...base, tipo: 'EM_ANALISE' };
  const podeFechar = !FORA.has(caso.status_operacional) && (caso.status_operacional === 'EM_NEGOCIACAO' || podeTransitar(caso.status_operacional, 'EM_NEGOCIACAO'));
  if (!podeFechar) return { ...base, tipo: 'CONTATO' };
  const cfg = (await find(ctx, 'ConfiguracaoEmpresa', { empresa_id: caso.empresa_id }))[0];
  const aut = caso.modalidade_cobranca === 'HS_GERENCIADA' ? await getById(ctx, 'AutorizacaoCobranca', caso.autorizacao_id) : null;
  if (caso.modalidade_cobranca === 'HS_GERENCIADA' && !aut) return { ...base, tipo: 'CONTATO' };
  const ofertas = ofertasPortal(div.saldo_atual_centavos, politicaPortal(cfg, aut), hoje);
  // Proposta já aprovada pela equipe ou pelo credor também pode ser aceita aqui
  const aprovada = negs.find((n) => ['APROVADA_ALCADA', 'APROVADA_CREDOR'].includes(n.status) && n.saldo_base_centavos === div.saldo_atual_centavos);
  if (aprovada) ofertas.unshift({ id: `N:${aprovada.id}`, rotulo: 'Proposta que combinamos com você', valor_proposto_centavos: aprovada.valor_proposto_centavos, desconto_centavos: aprovada.desconto_centavos, desconto_bps: aprovada.desconto_bps, entrada_centavos: aprovada.entrada_centavos, quantidade_parcelas: aprovada.quantidade_parcelas, valor_parcela_centavos: aprovada.valor_parcela_centavos, parcelas: JSON.parse(aprovada.plano_parcelas || '[]'), data_entrada: aprovada.data_entrada, pagamentos: aprovada.quantidade_parcelas + (aprovada.entrada_centavos > 0 ? 1 : 0) });
  return ofertas.length ? { ...base, tipo: 'OFERTAS', ofertas } : { ...base, tipo: 'CONTATO' };
}

async function casosDoDevedor(ctx, devedor) {
  return (await find(ctx, 'CasoCobranca', { devedor_id: devedor.id })).filter((c) => c.empresa_id === devedor.empresa_id && casoAtivo(c));
}

export async function dadosPortal(ctx, token) {
  const x = await portalDoToken(ctx, token);
  if (!x) return null;
  const hoje = ctx.now().toISOString().slice(0, 10);
  const dividas = [];
  for (const c of await casosDoDevedor(ctx, x.devedor)) { const d = await situacaoCaso(ctx, c, hoje); if (d) dividas.push(d); }
  return {
    credor: x.empresa.nome_fantasia || x.empresa.razao_social, contato: { telefone: x.empresa.telefone || '', email: x.empresa.email || '' },
    nome: x.devedor.nome, dividas, pix_disponivel: !!x.empresa.pix_chave,
  };
}

export async function aceitarOferta(ctx, token, { caso_id, oferta_id, nome, ip, aparelho }) {
  const x = await portalDoToken(ctx, token);
  if (!x) throw new AccessError('Link inválido ou vencido. Peça um novo a quem enviou.', 404);
  const nomeLimpo = String(nome || '').trim().replace(/\s+/g, ' ').slice(0, 150);
  exigir(nomeLimpo.split(' ').length >= 2, 'Digite o seu nome completo para confirmar');
  const caso = (await casosDoDevedor(ctx, x.devedor)).find((c) => c.id === caso_id);
  exigir(caso, 'Dívida não encontrada');
  const hoje = ctx.now().toISOString().slice(0, 10);
  const sit = await situacaoCaso(ctx, caso, hoje);
  exigir(sit?.tipo === 'OFERTAS', 'Esta dívida não pode ser negociada por aqui agora. Fale com quem enviou o link.');
  const of = sit.ofertas.find((o) => o.id === oferta_id);
  exigir(of, 'Condição indisponível. Atualize a página e escolha de novo.');
  const div = await getById(ctx, 'Divida', caso.divida_id);
  let neg;
  if (of.id.startsWith('N:')) neg = await getById(ctx, 'Negociacao', of.id.slice(2));
  else {
    neg = await criar(ctx, 'Negociacao', {
      empresa_id: caso.empresa_id, caso_id: caso.id, divida_id: div.id, valor_original_centavos: div.valor_original_centavos, saldo_base_centavos: div.saldo_atual_centavos,
      valor_proposto_centavos: of.valor_proposto_centavos, desconto_bps: of.desconto_bps, desconto_centavos: of.desconto_centavos, entrada_centavos: of.entrada_centavos,
      quantidade_parcelas: of.quantidade_parcelas, valor_parcela_centavos: of.valor_parcela_centavos, primeira_data_vencimento: of.parcelas[0]?.vencimento || null,
      data_entrada: of.data_entrada, plano_parcelas: JSON.stringify(of.parcelas), condicoes: 'Escolhida pelo devedor no portal, dentro das regras do credor', violacoes_alcada: [],
      status: caso.modalidade_cobranca === 'HS_GERENCIADA' ? 'APROVADA_ALCADA' : 'APROVADA_CREDOR', criado_por: null, data_proposta: ctx.now().toISOString(),
    }, 'PROPOR_NEGOCIACAO_PORTAL');
  }
  let c = caso;
  if (c.status_operacional !== 'EM_NEGOCIACAO' && podeTransitar(c.status_operacional, 'EM_NEGOCIACAO')) c = await alterar(ctx, 'CasoCobranca', c, transicao(c, 'EM_NEGOCIACAO', { agora: ctx.now().toISOString() }), 'ALTERAR_STATUS_CASO');
  const { acordo } = await formalizarNegociacao(ctx, neg, await getById(ctx, 'CasoCobranca', caso.id), { meio_aceite: 'DOCUMENTO_ASSINADO', origem: 'PORTAL' });
  // O aceite no portal é o aceite eletrônico do termo do acordo (texto fixado + hash + IP)
  const texto = await textoTermo(ctx, acordo);
  const agora = ctx.now().toISOString();
  await ctx.db.Acordo.update(acordo.id, {
    termo_status: 'ACEITO', termo_token: novoToken(), termo_texto: texto, termo_hash: await hashTexto(texto), termo_gerado_em: agora, termo_gerado_por: null,
    termo_aceito_em: agora, termo_aceite_ip: String(ip || '').slice(0, 64), termo_aceite_aparelho: String(aparelho || '').slice(0, 300), termo_aceite_nome: nomeLimpo,
  });
  await ctx.db.Interacao.create({
    empresa_id: caso.empresa_id, caso_id: caso.id, operador_id: null, canal: 'INTERNO', data_hora: agora, tipo_interacao: 'NOTA_INTERNA',
    mensagem: `Acordo fechado pelo próprio devedor no portal: ${of.rotulo} (total ${formatBRL(of.valor_proposto_centavos)}). Termo aceito por "${nomeLimpo}".`,
    resposta: '', resultado: null, proxima_acao: '', observacoes: `Aceite em ${agora} · IP ${ip || '—'}`, envio_automatico: false, recebida_por_integracao: true,
  });
  const ultimoAcesso = (await find(ctx, 'EventoPortal', { portal_id: x.p.id, tipo: 'ACESSO' }).catch(() => [])).sort((a, b) => (a.em < b.em ? 1 : -1))[0];
  await registrarEventoPortal(ctx, { tipo: 'ACORDO', origem: ultimoAcesso?.origem || 'LINK', empresa_id: caso.empresa_id, devedor_id: x.devedor.id, portal_id: x.p.id, acordo_id: acordo.id, valor_centavos: of.valor_proposto_centavos });
  if (caso.operador_id) await ctx.db.Notificacao.create({ empresa_id: null, usuario_id: caso.operador_id, tipo: 'ACORDO_PORTAL', titulo: 'Devedor fechou acordo pelo portal', mensagem: `${x.devedor.nome}: ${of.rotulo}`, link: `/casos/${caso.id}`, lida: false, data_criacao: agora });
  const final = await situacaoCaso(ctx, await getById(ctx, 'CasoCobranca', caso.id), hoje);
  return { acordo_id: acordo.id, situacao: final };
}

/**
 * Acesso pelo site (acorly.com.br/negociar): o devedor informa o CPF/CNPJ completo e os 4 últimos números do
 * celular cadastrado. Se baterem, devolve os credores com débito em aberto e o link do portal de cada um.
 * Sem correspondência, não revela se o documento existe.
 */
export async function buscarPorDocumento(ctx, { documento, final_celular }) {
  const doc = somenteDigitos(documento);
  const fim = somenteDigitos(final_celular);
  exigir([11, 14].includes(doc.length), 'Digite o CPF ou CNPJ completo');
  exigir(fim.length === 4, 'Digite os 4 últimos números do celular');
  const achados = [];
  for (const d of await find(ctx, 'Devedor', { cpf_cnpj: doc })) {
    if (d.status === 'ANONIMIZADO' || d.nao_contatar) continue;
    const fones = [telefoneBR(d.whatsapp), telefoneBR(d.telefone)].filter(Boolean);
    if (!fones.some((f) => f.endsWith(fim))) continue;
    const cfg = (await find(ctx, 'ConfiguracaoEmpresa', { empresa_id: d.empresa_id }))[0];
    if (cfg?.portal_ativo === false) continue;
    const casos = await casosDoDevedor(ctx, d);
    if (!casos.length) continue;
    const empresa = await getById(ctx, 'Empresa', d.empresa_id);
    if (!empresa || empresa.status === 'CANCELADA') continue;
    const p = await linkDoPortal(ctx, d, { origem: 'SITE' });
    await ctx.db.PortalDevedor.update(p.id, { ultimo_acesso_em: ctx.now().toISOString(), acessos: (p.acessos || 0) + 1 });
    await registrarEventoPortal(ctx, { tipo: 'ACESSO', origem: 'SITE', empresa_id: d.empresa_id, devedor_id: d.id, portal_id: p.id });
    achados.push({ token: p.token, credor: empresa.nome_fantasia || empresa.razao_social });
  }
  await registrarEventoPortal(ctx, { tipo: 'BUSCA_SITE', origem: 'SITE', encontrou: achados.length > 0 });
  return achados;
}

/** Mensagem pronta para mandar o link ao devedor. */
export function mensagemPortal({ nome, credor, link }) {
  return `Olá, ${String(nome || '').split(' ')[0]}! Aqui é da ${credor}. Preparamos um link para você ver o seu débito, escolher a melhor forma de pagamento (à vista com desconto ou parcelado) e pagar com Pix, sem precisar falar com ninguém:\n\n${link}\n\nSe preferir conversar, é só responder esta mensagem.`;
}

