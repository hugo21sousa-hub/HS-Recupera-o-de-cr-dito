// Como a empresa se apresenta para quem ainda não é cliente: a marca é a Acorly;
// a HS Recuperação de Crédito aparece como a empresa por trás da plataforma.
export const MARCA = 'Acorly Recuperação de Crédito';
export const MARCA_COMPLETA = `${MARCA}, uma plataforma da HS Recuperação de Crédito`;

/** Quem assina quando o usuário tem nome de empresa ("HS RECUPERA") ou é o envio automático. */
export const REMETENTE_PADRAO = 'Hugo Sousa';

/** Nome de pessoa para assinar ("Maria Silva"); o remetente padrão quando o nome é de empresa ou do sistema. */
export function nomePessoa(nome) {
  const s = String(nome || '').trim();
  return !s || /recupera|acorly|^hs\b|equipe|sistema|cr[eé]dito/i.test(s) ? REMETENTE_PADRAO : s;
}

/** "Sou Hugo Sousa, da Acorly Recuperação de Crédito, uma plataforma da HS Recuperação de Crédito." */
export const apresentacao = (nome) => `Sou ${nomePessoa(nome)}, da ${MARCA_COMPLETA}.`;

// Textos antigos (modelos editados, e-mails já sugeridos pela busca) trocados na hora de enviar.
const ANTIGOS = [
  [/Sou \{\{remetente\}\}, da HS Recuperação de Crédito(?:, de Salvador)?\. /g, '{{apresentacao}} '],
  [/Sou \{\{remetente\}\}, da HS Recuperação de Crédito, e gostaria/g, '{{apresentacao}} Gostaria'],
  [/^HS Recuperação de Crédito · Acorly$/gm, MARCA_COMPLETA],
];
export const atualizarMarca = (t) => ANTIGOS.reduce((s, [de, para]) => s.replace(de, para), String(t ?? ''));
