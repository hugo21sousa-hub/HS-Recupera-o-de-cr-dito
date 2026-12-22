// Extrato bancário (OFX ou CSV, de qualquer banco) → lançamentos { data, valor_centavos, descricao, chave }.
// E a conciliação: qual mensalidade em aberto cada crédito pagou.
import { parseCSV, dataFlexivel } from './csvImport.js';
import { valorComEncargos } from './encargos.js';

const sem = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Valor em reais (texto do banco) → centavos com sinal. Aceita 1.234,56 / 1234.56 / -50,00 / 50,00 C / 50,00 D. */
export function valorExtrato(v) {
  let s = String(v ?? '').trim().replace(/^R\$\s*/i, '').replace(/\s/g, '');
  if (!s) return null;
  let sinal = 1;
  if (/[Dd-]$/.test(s) && !/^-/.test(s)) { sinal = -1; s = s.slice(0, -1); } else if (/[Cc+]$/.test(s)) s = s.slice(0, -1);
  if (s.startsWith('(') && s.endsWith(')')) { sinal = -1; s = s.slice(1, -1); }
  if (s.startsWith('-')) { sinal *= -1; s = s.slice(1); } else if (s.startsWith('+')) s = s.slice(1);
  if (s.includes(',') && s.includes('.')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (s.includes(',')) s = s.replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [i, d = ''] = s.split('.');
  return sinal * (Number(i) * 100 + Number(d.padEnd(2, '0')));
}

function chaveDe(l) { return `${l.data}|${l.valor_centavos}|${sem(l.descricao).replace(/\s+/g, ' ').trim().slice(0, 80)}`; }

/** OFX (SGML ou XML): blocos <STMTTRN>. */
export function lerOFX(texto) {
  const out = [];
  const tag = (bloco, t) => { const m = new RegExp(`<${t}>([^<\\r\\n]*)`, 'i').exec(bloco); return m ? m[1].trim() : ''; };
  for (const m of String(texto).matchAll(/<STMTTRN>([\s\S]*?)(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>)/gi)) {
    const b = m[1];
    const dt = tag(b, 'DTPOSTED');
    const valor = valorExtrato(tag(b, 'TRNAMT'));
    if (!/^\d{8}/.test(dt) || valor == null) continue;
    const descricao = [tag(b, 'NAME'), tag(b, 'MEMO')].filter(Boolean).join(' - ');
    const l = { data: `${dt.slice(0, 4)}-${dt.slice(4, 6)}-${dt.slice(6, 8)}`, valor_centavos: valor, descricao, fitid: tag(b, 'FITID') };
    out.push({ ...l, chave: l.fitid ? `ofx:${l.fitid}|${l.data}|${l.valor_centavos}` : chaveDe(l) });
  }
  return out;
}

const COLS = {
  data: ['data', 'data_lancamento', 'data_do_lancamento', 'dt_lancamento', 'data_movimento', 'data_mov', 'dia'],
  descricao: ['descricao', 'historico', 'lancamento', 'detalhes', 'descricao_do_lancamento', 'memo', 'complemento', 'identificacao'],
  valor: ['valor', 'valor_r', 'valor_rs', 'montante', 'quantia'],
  credito: ['credito', 'entrada', 'entradas', 'valor_credito', 'creditos'],
  debito: ['debito', 'saida', 'saidas', 'valor_debito', 'debitos'],
};
const col = (linha, nomes) => nomes.find((n) => Object.prototype.hasOwnProperty.call(linha, n));

/** CSV exportado do internet banking (qualquer banco). Linhas que não parecem lançamento são puladas. */
export function lerCSVExtrato(texto) {
  // pula linhas de cabeçalho do banco (nome da conta, período…) até achar a linha com "data" e "valor"/"crédito"
  const linhas = String(texto).replace(/^﻿/, '').split(/\r?\n/);
  const ini = linhas.findIndex((l) => /data/i.test(l) && /(valor|cr[eé]dito|entrada)/i.test(l));
  const rows = parseCSV(linhas.slice(Math.max(0, ini)).join('\n'));
  if (!rows.length) return [];
  const r0 = rows[0];
  const cData = col(r0, COLS.data); const cDesc = col(r0, COLS.descricao);
  const cValor = col(r0, COLS.valor); const cCred = col(r0, COLS.credito); const cDeb = col(r0, COLS.debito);
  if (!cData || (!cValor && !cCred)) return [];
  const out = [];
  for (const r of rows) {
    const data = dataFlexivel(r[cData]);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) continue;
    let valor = null;
    if (cValor) valor = valorExtrato(r[cValor]);
    if ((valor == null || valor === 0) && cCred && r[cCred]) valor = Math.abs(valorExtrato(r[cCred]) ?? 0) || null;
    if ((valor == null || valor === 0) && cDeb && r[cDeb]) { const d = valorExtrato(r[cDeb]); valor = d ? -Math.abs(d) : null; }
    if (valor == null) continue;
    const l = { data, valor_centavos: valor, descricao: cDesc ? r[cDesc] : '' };
    out.push({ ...l, chave: chaveDe(l) });
  }
  return out;
}

export function lerExtrato(texto, nome = '') {
  if (/\.ofx$/i.test(nome) || /<OFX>|OFXHEADER/i.test(String(texto).slice(0, 2000))) return lerOFX(texto);
  return lerCSVExtrato(texto);
}

// ---------- Conciliação ----------
const PALAVRAS_BANCO = new Set(['pix', 'recebido', 'recebida', 'transf', 'transferencia', 'ted', 'doc', 'credito', 'de', 'da', 'do', 'dos', 'das', 'e', 'cp', 'ltda', 'me', 'sa', 'pagamento', 'pgto', 'pag', 'dep', 'deposito', 'em', 'conta', 'qr', 'code', 'cod', 'rem', 'inst']);
const palavras = (t) => sem(t).split(/[^a-z]+/).filter((w) => w.length >= 3 && !PALAVRAS_BANCO.has(w));

/** Quantas palavras do nome aparecem na descrição do lançamento (nomes cortados pelo banco contam pelo começo). */
export function nomeConfere(nome, descricao) {
  const ns = palavras(nome);
  const ds = palavras(descricao);
  if (!ns.length || !ds.length) return 0;
  return ns.filter((n) => ds.some((d) => d === n || (d.length >= 4 && n.startsWith(d)) || (n.length >= 4 && d.startsWith(n)))).length;
}

const diaAntes = (iso, d) => new Date(Date.parse(`${iso}T12:00:00Z`) - d * 864e5).toISOString().slice(0, 10);
/**
 * Valores que pagam a mensalidade num crédito desta data: o original e, com multa/juros ligados, o atualizado
 * na data do crédito ou até 3 dias antes (Pix copiado da página ou do lembrete e pago depois).
 */
export function valoresAceitos(c, data) {
  const vs = new Set([c.valor_centavos]);
  if (c.encargos && data) for (let d = 0; d <= 3; d++) vs.add(valorComEncargos(c.valor_centavos, c.vencimento, diaAntes(data, d), c.encargos).valor_centavos);
  return vs;
}

/**
 * Para um crédito, escolhe a mensalidade. candidatas: [{ id, valor_centavos, vencimento, txid, nome, encargos? }].
 * encargos ({ multa_bps, juros_mes_bps }): aceita também o valor com multa e juros.
 * Devolve { tipo: 'AUTO' | 'SUGESTAO' | 'SEM_PAR', mensalidade_id?, candidatas? }.
 * AUTO só quando é seguro: identificador do Pix no extrato, ou valor exato + nome de quem pagou.
 */
export function conciliar(lanc, candidatas) {
  const desc = sem(lanc.descricao).replace(/\s+/g, '');
  const porTxid = candidatas.find((c) => c.txid && c.txid.length >= 10 && desc.includes(sem(c.txid)) && valoresAceitos(c, lanc.data).has(lanc.valor_centavos));
  if (porTxid) return { tipo: 'AUTO', mensalidade_id: porTxid.id, motivo: 'Identificador do Pix' };
  const dataL = Date.parse(`${lanc.data}T12:00:00Z`);
  // atrasadas podem ser pagas meses depois (até 1 ano); adiantadas, até 40 dias antes do vencimento
  const mesmoValor = candidatas.filter((c) => { const dv = (dataL - Date.parse(`${c.vencimento}T12:00:00Z`)) / 864e5; return valoresAceitos(c, lanc.data).has(lanc.valor_centavos) && dv <= 365 && dv >= -40; });
  if (!mesmoValor.length) return { tipo: 'SEM_PAR' };
  const pontos = mesmoValor.map((c) => ({ c, p: nomeConfere(c.nome, lanc.descricao) }));
  const melhor = Math.max(...pontos.map((x) => x.p));
  const comNome = pontos.filter((x) => x.p === melhor && x.p >= 2);
  // mesmo responsável com várias mensalidades do mesmo valor: paga a de vencimento mais próximo da data do crédito
  if (comNome.length && new Set(comNome.map((x) => x.c.nome)).size === 1) {
    const alvo = comNome.map((x) => x.c).sort((a, b) => Math.abs(Date.parse(a.vencimento) - dataL) - Math.abs(Date.parse(b.vencimento) - dataL))[0];
    return { tipo: 'AUTO', mensalidade_id: alvo.id, motivo: 'Valor e nome de quem pagou' };
  }
  const ordenadas = pontos.sort((a, b) => b.p - a.p || Math.abs(Date.parse(a.c.vencimento) - dataL) - Math.abs(Date.parse(b.c.vencimento) - dataL));
  return { tipo: 'SUGESTAO', candidatas: ordenadas.slice(0, 5).map((x) => x.c.id) };
}
