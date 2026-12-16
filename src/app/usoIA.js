// Contador de gasto com IA (Claude Haiku 5.5): cada chamada grava tokens e custo estimado.
import { find } from './context.js';

// Preço do Claude Haiku 5.5 em US$ por milhão de tokens (prompts até 100 mil tokens)
export const PRECO_IA_USD = { entrada: 0.10, saida: 0.50, cache_lido: 0.01, cache_criado: 0.125 };
export const LIMITE_COPILOTO_DIA = 400;

const diaBR = (d) => new Date(d.getTime() - 3 * 3600e3).toISOString().slice(0, 10);

/** Custo (US$) de uma chamada, a partir do `usage` devolvido pela API. */
// Agente de cobrança (Claude Opus 5.5), em US$ por milhão de tokens
export const PRECO_AGENTE_USD = { entrada: 4, saida: 20, cache_lido: 0.2, cache_criado: 5 };

export function custoIA(uso = {}, modelo = '') {
  const t = { entrada: uso.input_tokens || 0, saida: uso.output_tokens || 0, cache_lido: uso.cache_read_input_tokens || 0, cache_criado: uso.cache_creation_input_tokens || 0 };
  const preco = /opus/.test(String(modelo)) ? PRECO_AGENTE_USD : PRECO_IA_USD;
  const usd = Object.entries(t).reduce((soma, [k, v]) => soma + (v * preco[k]) / 1e6, 0);
  return { ...t, custo_usd: Math.round(usd * 1e7) / 1e7 };
}

export async function registrarUsoIA(ctx, recurso, uso, usuario_id = null, modelo = '') {
  const agora = ctx.now();
  const dia = diaBR(agora);
  return ctx.db.UsoIA.create({ usuario_id, recurso, ...custoIA(uso, modelo), em: agora.toISOString(), dia, mes: dia.slice(0, 7) });
}

/** Resumo do gasto do mês (e de hoje) por recurso. */
export async function resumoUsoIA(ctx) {
  const dia = diaBR(ctx.now());
  const doMes = await find(ctx, 'UsoIA', { mes: dia.slice(0, 7) });
  const soma = (l) => Math.round(l.reduce((t, x) => t + (x.custo_usd || 0), 0) * 1e6) / 1e6;
  const por_recurso = {};
  for (const x of doMes) { const r = (por_recurso[x.recurso] ||= { chamadas: 0, custo_usd: 0 }); r.chamadas++; r.custo_usd += x.custo_usd || 0; }
  for (const r of Object.values(por_recurso)) r.custo_usd = Math.round(r.custo_usd * 1e6) / 1e6;
  const hoje = doMes.filter((x) => x.dia === dia);
  return {
    mes: dia.slice(0, 7), custo_mes_usd: soma(doMes), chamadas_mes: doMes.length, custo_hoje_usd: soma(hoje), chamadas_hoje: hoje.length, por_recurso,
    copiloto_hoje: hoje.filter((x) => x.recurso.startsWith('COPILOTO')).length, limite_copiloto_dia: LIMITE_COPILOTO_DIA,
  };
}
