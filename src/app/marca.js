// Como a empresa se apresenta para quem ainda não é cliente: a marca é a Acorly;
// a HS Recuperação de Crédito aparece como a empresa por trás da plataforma.
export const MARCA = 'Acorly Recuperação de Crédito';
export const MARCA_COMPLETA = `${MARCA}, uma plataforma da HS Recuperação de Crédito`;

/** Nome de pessoa para assinar ("Hugo Sousa"); vazio quando o usuário tem nome de empresa ("HS RECUPERA"). */
export function nomePessoa(nome) {
  const s = String(nome || '').trim();
  return !s || /recupera|acorly|^hs\b|equipe|sistema|cr[eé]dito/i.test(s) ? '' : s;
}

/** "Sou Hugo, da Acorly…" ou "Somos a Acorly…" quando não há nome de pessoa. */
export function apresentacao(nome) {
  const p = nomePessoa(nome).split(/\s+/)[0];
  return p ? `Sou ${p}, da ${MARCA_COMPLETA}.` : `Somos a ${MARCA_COMPLETA}.`;
}

// Textos antigos (modelos editados, e-mails já sugeridos pela busca) trocados na hora de enviar.
const ANTIGOS = [
  [/Sou \{\{remetente\}\}, da HS Recuperação de Crédito(?:, de Salvador)?\. /g, '{{apresentacao}} '],
  [/Sou \{\{remetente\}\}, da HS Recuperação de Crédito, e gostaria/g, '{{apresentacao}} Gostaria'],
  [/^HS Recuperação de Crédito · Acorly$/gm, MARCA_COMPLETA],
];
export const atualizarMarca = (t) => ANTIGOS.reduce((s, [de, para]) => s.replace(de, para), String(t ?? ''));
