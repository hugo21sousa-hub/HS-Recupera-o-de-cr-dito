// Multa e juros por atraso (mensalidades): multa única sobre o valor e juros simples pro rata die
// (juros ao mês ÷ 30 por dia de atraso), ambos sobre o valor original. Ex.: condomínio pelo Código Civil
// (multa de 2% e juros de 1% ao mês), aluguel com multa contratual, cooperativas.
// Percentuais em pontos-base (bps): 200 = 2%, 100 = 1%.

export const MULTA_MAX_BPS = 1000; // 10% (aluguel costuma ter multa contratual de 10%; condomínio e consumo: 2%)
export const JUROS_MES_MAX_BPS = 100; // 1% ao mês (limite dos juros convencionais fora do sistema financeiro)

const diaUTC = (iso) => Date.parse(`${String(iso).slice(0, 10)}T12:00:00Z`);

/** Dias corridos de atraso entre o vencimento e a data do pagamento (pagar no dia do vencimento não é atraso). */
export function diasAtraso(vencimento, data) {
  if (!vencimento || !data) return 0;
  return Math.max(0, Math.round((diaUTC(data) - diaUTC(vencimento)) / 864e5));
}

/** Regras de uma empresa: { multa_bps, juros_mes_bps }, ou null se não cobra nada. */
export function regrasEncargos({ multa_bps, juros_mes_bps } = {}) {
  const multa = Number.isInteger(multa_bps) && multa_bps > 0 ? multa_bps : 0;
  const juros = Number.isInteger(juros_mes_bps) && juros_mes_bps > 0 ? juros_mes_bps : 0;
  return multa || juros ? { multa_bps: multa, juros_mes_bps: juros } : null;
}

/**
 * Valor atualizado de uma cobrança paga em `data` (AAAA-MM-DD).
 * Devolve { valor_centavos, original_centavos, multa_centavos, juros_centavos, encargos_centavos, dias_atraso }.
 */
export function valorComEncargos(valorCentavos, vencimento, data, regras) {
  const dias = diasAtraso(vencimento, data);
  const r = regrasEncargos(regras || {});
  const multa = r && dias > 0 ? Math.round((valorCentavos * r.multa_bps) / 10000) : 0;
  const juros = r && dias > 0 ? Math.round((valorCentavos * r.juros_mes_bps * dias) / (10000 * 30)) : 0;
  return { valor_centavos: valorCentavos + multa + juros, original_centavos: valorCentavos, multa_centavos: multa, juros_centavos: juros, encargos_centavos: multa + juros, dias_atraso: dias };
}
