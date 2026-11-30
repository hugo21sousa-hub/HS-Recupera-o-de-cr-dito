import { parseReais, ValidationError } from './money.js';
import { somenteDigitos, documentoValido, cpfValido, cnpjValido } from './documento.js';
import { parseDataISO } from './dates.js';

/** Cabeçalho → chave: minúsculas, sem acento, só letras/números separados por "_" ("CPF/CNPJ" → "cpf_cnpj"). */
export const chaveCabecalho = (h) => String(h ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

/** Parser CSV (RFC 4180, separador ; ou ,). Retorna array de objetos pelo cabeçalho; `linhas.cabecalhos` guarda os nomes originais. */
export function parseCSV(texto) {
  texto = texto.replace(/^﻿/, '');
  const primeira = texto.split(/\r?\n/, 1)[0];
  const sep = (primeira.match(/;/g) || []).length >= (primeira.match(/,/g) || []).length ? ';' : ',';
  const linhas = [];
  let campo = '', linha = [], aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) { linha.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      linha.push(campo); linhas.push(linha); linha = []; campo = '';
    } else campo += c;
  }
  if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
  const [cab, ...dados] = linhas.filter((l) => l.some((v) => v.trim()));
  if (!cab) return [];
  const usadas = new Map();
  const chaves = cab.map((h) => {
    const k = chaveCabecalho(h) || 'coluna';
    const n = (usadas.get(k) || 0) + 1;
    usadas.set(k, n);
    return n > 1 ? `${k}_${n}` : k;
  });
  const out = dados.map((l) => Object.fromEntries(chaves.map((k, i) => [k, (l[i] ?? '').trim()])));
  Object.defineProperty(out, 'cabecalhos', { value: Object.fromEntries(chaves.map((k, i) => [k, cab[i].trim()])), enumerable: false });
  return out;
}

/** Datas como aparecem nas planilhas brasileiras → "AAAA-MM-DD" (o resto vai para a validação, que explica o erro). */
export function dataFlexivel(v) {
  const s = String(v ?? '').trim();
  if (!s) return s;
  if (/^\d{5}(\.\d+)?$/.test(s)) { // número de série do Excel
    const n = Math.floor(Number(s));
    if (n > 20000 && n < 80000) return new Date(Date.UTC(1899, 11, 30) + n * 864e5).toISOString().slice(0, 10);
  }
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T].*)?$/.exec(s);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})(?:\s.*)?$/.exec(s);
  if (m) {
    const ano = m[3].length === 2 ? (Number(m[3]) < 70 ? `20${m[3]}` : `19${m[3]}`) : m[3];
    return `${ano}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return s;
}

/** CPF/CNPJ como vem da planilha: recupera os zeros à esquerda que o Excel corta. */
export function documentoFlexivel(v, tipo) {
  const d = somenteDigitos(v);
  if (!d) return '';
  if (tipo !== 'PJ' && d.length >= 9 && d.length <= 11) { const c = d.padStart(11, '0'); if (cpfValido(c)) return c; }
  if (tipo !== 'PF' && d.length >= 12 && d.length <= 14) { const c = d.padStart(14, '0'); if (cnpjValido(c)) return c; }
  return d;
}

const PF = /^(pf|f|fisica|pessoa_fisica|cpf|fis)$/;
const PJ = /^(pj|j|juridica|pessoa_juridica|cnpj|empresa|jur)$/;
export function tipoPessoaFlexivel(v, doc) {
  const t = chaveCabecalho(v);
  if (PF.test(t)) return 'PF';
  if (PJ.test(t)) return 'PJ';
  return doc.length === 14 ? 'PJ' : 'PF';
}

// Nomes de coluna que cada sistema usa para o mesmo dado (em ordem de preferência).
const ALIASES = {
  nome: ['nome', 'nome_completo', 'razao_social', 'responsavel_financeiro', 'responsavel_pelo_pagamento', 'nome_do_responsavel', 'responsavel', 'nome_do_cliente', 'cliente', 'devedor', 'nome_do_devedor', 'sacado', 'pagador', 'proprietario', 'condomino', 'inquilino', 'locatario', 'paciente', 'aluno', 'name', 'customer', 'full_name'],
  cpf_cnpj: ['cpf_cnpj', 'cpf_ou_cnpj', 'cnpj_cpf', 'cpf', 'cnpj', 'cpf_do_responsavel', 'cpf_responsavel', 'cpf_do_cliente', 'cnpj_do_cliente', 'documento', 'doc', 'document', 'tax_id'],
  tipo_pessoa: ['tipo_pessoa', 'tipo_de_pessoa', 'pessoa', 'natureza', 'tipo'],
  telefone: ['telefone', 'fone', 'tel', 'telefone_fixo', 'telefone_residencial', 'phone', 'contato_telefone', 'celular', 'whatsapp'],
  whatsapp: ['whatsapp', 'whats', 'zap', 'celular', 'cel', 'telefone_celular', 'celular_whatsapp', 'mobile'],
  email: ['email', 'e_mail', 'mail', 'correio_eletronico', 'email_do_responsavel', 'email_do_cliente'],
  endereco: ['endereco', 'endereco_completo', 'logradouro', 'address'],
  valor_original: ['valor_original', 'valor', 'valor_total', 'valor_da_mensalidade', 'valor_mensalidade', 'mensalidade', 'valor_da_parcela', 'valor_parcela', 'valor_em_aberto', 'valor_aberto', 'saldo', 'saldo_devedor', 'valor_devido', 'debito', 'valor_do_titulo', 'valor_titulo', 'valor_nominal', 'taxa_condominial', 'valor_da_taxa', 'valor_condominio', 'aluguel', 'valor_aluguel', 'valor_da_fatura', 'amount', 'value', 'total'],
  data_vencimento: ['data_vencimento', 'vencimento', 'data_de_vencimento', 'dt_vencimento', 'data_venc', 'vencto', 'venc', 'vence_em', 'vencimento_original', 'due_date', 'due'],
  documento_referencia: ['documento_referencia', 'numero_documento', 'nota_fiscal', 'nf', 'numero_nf', 'duplicata', 'titulo', 'numero_do_titulo', 'contrato', 'numero_contrato', 'numero_do_contrato', 'fatura', 'carne', 'boleto', 'nosso_numero', 'invoice'],
  descricao: ['descricao', 'historico', 'description'],
  origem: ['origem'],
};
// Colunas somadas como encargos (multa, juros, correção)
const ENCARGOS = ['encargos', 'multa', 'juros', 'juros_de_mora', 'mora', 'correcao', 'correcao_monetaria', 'multa_e_juros', 'juros_e_multa', 'acrescimos', 'fine', 'interest'];
// Colunas que ajudam a entender a dívida e vão para a descrição quando não há "descrição"
const DETALHES = ['aluno', 'matricula', 'mes_de_referencia', 'mes_referencia', 'referencia', 'competencia', 'referente', 'plano', 'tratamento', 'procedimento', 'curso', 'turma', 'unidade', 'bloco', 'apartamento', 'imovel', 'produto', 'servico', 'parcela', 'contato'];

/** Escolhe a coluna de cada campo pelo cabeçalho. O CPF/CNPJ é a coluna com mais documentos válidos. */
export function mapearColunas(linhas) {
  const cab = linhas.length ? Object.keys(linhas[0]) : [];
  const usadas = new Set();
  const pega = (lista) => { const k = lista.find((a) => cab.includes(a) && !usadas.has(a)); if (k) usadas.add(k); return k || null; };
  const col = {};
  // documento primeiro: entre os candidatos, a coluna com mais CPF/CNPJ válidos
  const candDoc = cab.filter((h) => ALIASES.cpf_cnpj.includes(h) || /^(cpf|cnpj)/.test(h));
  const amostra = linhas.slice(0, 50);
  col.cpf_cnpj = candDoc.map((h) => [h, amostra.filter((l) => documentoValido(documentoFlexivel(l[h]))).length]).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  if (col.cpf_cnpj) usadas.add(col.cpf_cnpj);
  for (const campo of ['nome', 'tipo_pessoa', 'email', 'endereco', 'valor_original', 'data_vencimento', 'documento_referencia', 'descricao', 'origem']) col[campo] = pega(ALIASES[campo]);
  col.whatsapp = pega(ALIASES.whatsapp);
  col.telefone = pega(ALIASES.telefone.filter((a) => a !== col.whatsapp));
  col.encargos = cab.filter((h) => ENCARGOS.includes(h) && !usadas.has(h));
  col.detalhes = cab.filter((h) => DETALHES.some((d) => h === d || h.startsWith(`${d}_`)) && !usadas.has(h) && !col.encargos.includes(h));
  return col;
}

export const LIMITE_LINHAS_IMPORTACAO = 5000;

/**
 * Converte linhas da planilha em {devedor, divida} normalizados, com erros por linha.
 * Aceita os nomes de coluna de sistemas escolares, clínicas, condomínios, crediário etc. (ver ALIASES).
 */
export function normalizarLinhasImportacao(linhas) {
  if (linhas.length > LIMITE_LINHAS_IMPORTACAO) throw new ValidationError(`Máximo de ${LIMITE_LINHAS_IMPORTACAO} linhas por importação`);
  const col = mapearColunas(linhas);
  const rotulos = linhas.cabecalhos || {};
  const v = (l, k) => (k ? String(l[k] ?? '').trim() : '');
  const out = linhas.map((l, idx) => {
    const erros = [];
    const docBruto = v(l, col.cpf_cnpj);
    const tipoInformado = v(l, col.tipo_pessoa);
    const tipoPre = tipoInformado ? tipoPessoaFlexivel(tipoInformado, somenteDigitos(docBruto)) : null;
    const doc = documentoFlexivel(docBruto, tipoPre);
    const tipo = tipoPre || tipoPessoaFlexivel('', doc);
    const nome = v(l, col.nome) || v(l, 'aluno');
    if (!nome) erros.push(`nome obrigatório${col.nome ? '' : ' (não achei a coluna do nome: use "nome", "cliente", "responsável"...)'}`);
    if (doc && !documentoValido(doc, tipo)) erros.push(`${tipo === 'PJ' ? 'CNPJ' : 'CPF'} inválido (${docBruto})`);
    let valor = null, encargos = 0, venc = null;
    if (!col.valor_original) erros.push('não achei a coluna do valor (use "valor", "valor da parcela", "mensalidade"...)');
    else { try { valor = parseReais(v(l, col.valor_original)); if (valor <= 0) erros.push('valor deve ser positivo'); } catch { erros.push(`valor inválido (${v(l, col.valor_original) || 'vazio'})`); } }
    for (const k of col.encargos) {
      if (!v(l, k)) continue;
      try { const e = parseReais(v(l, k)); if (e < 0) erros.push(`${rotulos[k] || k} negativo`); else encargos += e; } catch { erros.push(`${rotulos[k] || k} inválido (${v(l, k)})`); }
    }
    if (!col.data_vencimento) erros.push('não achei a coluna do vencimento (use "vencimento" ou "data de vencimento")');
    else { try { venc = parseDataISO(dataFlexivel(v(l, col.data_vencimento)), 'vencimento'); } catch { erros.push(`vencimento inválido (${v(l, col.data_vencimento) || 'vazio'}); use DD/MM/AAAA`); } }
    const detalhes = col.detalhes.filter((k) => v(l, k)).map((k) => `${rotulos[k] || k}: ${v(l, k)}`).join(' · ');
    const tel = v(l, col.telefone), whats = v(l, col.whatsapp);
    return {
      linha: idx + 2,
      erros,
      devedor: { nome, tipo_pessoa: tipo, cpf_cnpj: doc, telefone: tel || whats, whatsapp: whats, email: v(l, col.email).toLowerCase(), endereco: v(l, col.endereco) },
      divida: {
        origem: v(l, col.origem) || 'IMPORTACAO', descricao: (v(l, col.descricao) || detalhes).slice(0, 500), documento_referencia: v(l, col.documento_referencia).slice(0, 120),
        valor_original_centavos: valor, encargos_centavos: encargos, data_vencimento: venc,
      },
    };
  });
  // Quais colunas da planilha foram usadas (para a prévia mostrar ao cliente)
  const r = (k) => (k ? rotulos[k] || k : null);
  Object.defineProperty(out, 'colunas', { enumerable: false, value: {
    nome: r(col.nome), cpf_cnpj: r(col.cpf_cnpj), valor_original: r(col.valor_original), data_vencimento: r(col.data_vencimento),
    whatsapp: r(col.whatsapp), telefone: r(col.telefone), email: r(col.email), documento_referencia: r(col.documento_referencia),
    encargos: col.encargos.map(r).join(' + ') || null,
  } });
  return out;
}

/** Chave para reconhecer o mesmo devedor: CPF/CNPJ; sem documento, nome + telefone/e-mail. */
export function chaveDevedor(d) {
  const doc = somenteDigitos(d.cpf_cnpj);
  if (doc) return `doc:${doc}`;
  const nome = chaveCabecalho(d.nome);
  const contato = somenteDigitos(d.whatsapp || d.telefone).slice(-8) || String(d.email || '').toLowerCase();
  return `nome:${nome}|${contato}`;
}
