// HTML que o servidor entrega pronto nas páginas públicas: título, descrição e o texto principal dentro de #root.
// O site é React (o index.html chega com #root vazio); assim o Google e as prévias de link leem o conteúdo
// sem executar JavaScript. Quando o React carrega, ele substitui esse conteúdo pela página completa.
import { SEGMENTOS_SITE, PASSOS_PILOTO, segmentoPorSlug } from '../core/segmentos.js';

const BASE = 'https://acorly.com.br';
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const links = () => `<nav><ul>${SEGMENTOS_SITE.map((s) => `<li><a href="/${s.slug}">${esc(s.nome)}</a></li>`).join('')}</ul></nav>`;
const piloto = () => `<h2>Piloto Sem Risco</h2><ol>${PASSOS_PILOTO.map(([t, d]) => `<li><strong>${esc(t)}</strong>: ${esc(d)}</li>`).join('')}</ol>`;

const PAGINAS = {
  '/': {
    titulo: 'Acorly | Recuperação de crédito',
    descricao: 'Recupere o que é seu sem perder o cliente: cobrança cordial, no nome da sua empresa, e o dinheiro direto na sua conta. Diagnóstico grátis e piloto de 30 dias.',
    corpo: () => `<main><h1>Recupere o que é seu sem perder o cliente.</h1><p>Cobrança cordial, no nome da sua empresa, com o dinheiro direto na sua conta. Use a plataforma com a sua equipe ou deixe a cobrança com a equipe Acorly e pague só sobre o que entrar.</p>${piloto()}<h2>Para quem</h2>${links()}<p><a href="/diagnostico">Quero o diagnóstico gratuito</a></p></main>`,
  },
  '/diagnostico': {
    titulo: 'Diagnóstico gratuito da carteira | Acorly',
    descricao: 'Descubra quanto da sua inadimplência dá para recuperar. Envie só valor e vencimento de cada atraso, sem nome nem CPF.',
    corpo: () => '<main><h1>Diagnóstico gratuito da sua carteira</h1><p>Envie só o valor e o vencimento de cada atraso, sem nome nem CPF, e descubra quanto pode ser recuperado, em quanto tempo e quanto custaria.</p></main>',
  },
  '/mensagens': {
    titulo: 'Exemplos de mensagens de cobrança | Acorly',
    descricao: 'Veja as mensagens que a Acorly envia aos devedores: com o nome da sua empresa, sem ameaças e sem expor ninguém.',
    corpo: () => '<main><h1>As mensagens que a Acorly envia</h1><p>Com o nome da sua empresa, em tom cordial, sem ameaça e sem expor ninguém.</p></main>',
  },
};

/** Dados de SEO de um caminho público, ou null quando o caminho não tem conteúdo próprio. */
export function paginaPublica(caminho) {
  const c = String(caminho || '/').replace(/\/+$/, '') || '/';
  if (PAGINAS[c]) return { caminho: c, ...PAGINAS[c] };
  const s = segmentoPorSlug(c.slice(1));
  if (!s) return null;
  return {
    caminho: c, titulo: s.titulo, descricao: s.descricao,
    corpo: () => `<main><p>${esc(s.selo)}</p><h1>${esc(s.h1)}</h1><p>${esc(s.sub)}</p><h2>Por que agora</h2><p>${esc(s.momento)}</p>`
      + `${s.dores.map(([t, d]) => `<h3>${esc(t)}</h3><p>${esc(d)}</p>`).join('')}${piloto()}`
      + `<h2>Dúvidas</h2>${s.duvidas.map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join('')}`
      + `<p><a href="/diagnostico?segmento=${esc(s.segmento)}">Quero o diagnóstico gratuito</a></p></main>`,
  };
}

/** Aplica título, descrição, canonical e texto da página ao index.html compilado. Sem página conhecida, devolve igual. */
export function aplicarSeo(html, caminho) {
  const p = paginaPublica(caminho);
  if (!p) return html;
  const url = `${BASE}${p.caminho === '/' ? '/' : p.caminho}`;
  // replace com função: "$" no texto nunca vira padrão de substituição
  const meta = (attr, nome, valor) => [new RegExp(`(<meta ${attr}="${nome}" content=")[^"]*(")`), (_, a, b) => a + esc(valor) + b];
  const trocas = [
    [/<title>[^<]*<\/title>/, () => `<title>${esc(p.titulo)}</title>`],
    meta('name', 'description', p.descricao),
    meta('property', 'og:title', p.titulo),
    meta('property', 'og:description', p.descricao),
    meta('property', 'og:url', url),
    [/(<link rel="canonical" href=")[^"]*(")/, (_, a, b) => a + esc(url) + b],
    [/<div id="root"><\/div>/, () => `<div id="root">${p.corpo()}</div>`],
  ];
  return trocas.reduce((h, [de, para]) => h.replace(de, para), html);
}
