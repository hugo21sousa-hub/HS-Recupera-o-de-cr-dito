// Validação de CPF/CNPJ com dígitos verificadores.
export const somenteDigitos = (s) => String(s ?? '').replace(/\D/g, '');

export function cpfValido(v) {
  const c = somenteDigitos(v);
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
  const dv = (len) => {
    let s = 0;
    for (let i = 0; i < len; i++) s += Number(c[i]) * (len + 1 - i);
    const r = (s * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(c[9]) && dv(10) === Number(c[10]);
}

export function cnpjValido(v) {
  const c = somenteDigitos(v);
  if (c.length !== 14 || /^(\d)\1{13}$/.test(c)) return false;
  const calc = (len) => {
    const pesos = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const s = pesos.reduce((acc, p, i) => acc + Number(c[i]) * p, 0);
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return calc(12) === Number(c[12]) && calc(13) === Number(c[13]);
}

export function documentoValido(v, tipoPessoa) {
  if (tipoPessoa === 'PF') return cpfValido(v);
  if (tipoPessoa === 'PJ') return cnpjValido(v);
  return cpfValido(v) || cnpjValido(v);
}

export function telefoneBR(v) {
  const d = somenteDigitos(v);
  const local = d.startsWith('55') && d.length >= 12 ? d.slice(2) : d;
  if (local.length !== 10 && local.length !== 11) return null;
  return '55' + local;
}

/**
 * Formas do mesmo celular brasileiro: o WhatsApp muitas vezes informa o número SEM o 9 da frente
 * (55 71 8888-7777 em vez de 55 71 98888-7777). Devolve as duas formas, com 55.
 */
export function variantesCelularBR(v) {
  const d = telefoneBR(v) || (() => { const x = somenteDigitos(v); return x.startsWith('55') && (x.length === 12 || x.length === 13) ? x : null; })();
  if (!d) return [];
  const out = new Set([d]);
  if (d.length === 13 && d[4] === '9') out.add(d.slice(0, 4) + d.slice(5));
  if (d.length === 12 && /[6-9]/.test(d[4])) out.add(`${d.slice(0, 4)}9${d.slice(4)}`);
  return [...out];
}

export function emailValido(v) {
  return typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());
}

/** CPF/CNPJ formatado para exibir. */
export function formatarDocumento(v) {
  const d = somenteDigitos(v);
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
  if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
  return d;
}

/**
 * Como o credor aparece nas mensagens ao devedor: empresa com CNPJ mostra " (CNPJ ...)";
 * profissional autônomo com CPF não tem o CPF exposto (dado pessoal) e aparece só pelo nome.
 */
export function identificacaoCredor(empresa) {
  const d = somenteDigitos(empresa?.cnpj);
  return d.length === 14 ? ` (CNPJ ${formatarDocumento(d)})` : '';
}
