// Contador anônimo de visitas do site (sem cookies): avisa o servidor da página vista e das conversões.
import { DEMO } from './api.js';
import { anuncioConversao } from './anuncios.js';

function origemDaSessao() {
  try {
    const salvo = sessionStorage.getItem('acorly_origem');
    if (salvo) return JSON.parse(salvo);
    const q = new URLSearchParams(window.location.search);
    const o = { referrer: document.referrer || '', utm_source: q.get('utm_source') || '', utm_medium: q.get('utm_medium') || '', utm_campaign: q.get('utm_campaign') || '' };
    sessionStorage.setItem('acorly_origem', JSON.stringify(o));
    return o;
  } catch {
    return { referrer: document.referrer || '' };
  }
}

const CHAVE_NAO_CONTAR = 'acorly_nao_contar';

/** Este aparelho é da equipe Acorly? Então as visitas dele não entram na estatística (nem depois de sair da conta). */
export function aparelhoIgnorado() {
  try { return localStorage.getItem(CHAVE_NAO_CONTAR) === '1'; } catch { return false; }
}
export function ignorarEsteAparelho(sim = true) {
  try { if (sim) localStorage.setItem(CHAVE_NAO_CONTAR, '1'); else localStorage.removeItem(CHAVE_NAO_CONTAR); } catch { /* navegador sem armazenamento */ }
}

// Página vista só conta quando há uma pessoa de verdade: ficou 6 segundos com a aba visível ou mexeu na página
// (rolou, tocou, clicou, digitou). Robôs de segurança dos e-mails (que abrem cada link para checar vírus) saem antes.
let engajado = false;
const pendentes = [];
function quandoEngajar(fn) {
  if (engajado) return fn();
  pendentes.push(fn);
  if (pendentes.length > 1) return undefined;
  const liberar = () => {
    if (engajado) return;
    engajado = true;
    ['scroll', 'pointerdown', 'keydown', 'touchstart'].forEach((e) => window.removeEventListener(e, liberar, true));
    clearInterval(relogio);
    pendentes.splice(0).forEach((f) => f());
  };
  let visivel = 0;
  const relogio = setInterval(() => { if (document.visibilityState === 'visible' && (visivel += 1) >= 6) liberar(); }, 1000);
  ['scroll', 'pointerdown', 'keydown', 'touchstart'].forEach((e) => window.addEventListener(e, liberar, { capture: true, passive: true }));
  return undefined;
}

/** evento: VISITA (página vista), WHATSAPP, CADASTRO. Falhas são ignoradas: estatística nunca atrapalha o site. */
export function registrarVisita(evento = 'VISITA', pagina = window.location.pathname) {
  if (evento !== 'VISITA') anuncioConversao(evento);
  if (DEMO || navigator.doNotTrack === '1' || navigator.webdriver || aparelhoIgnorado()) return;
  if (evento === 'VISITA') { quandoEngajar(() => enviar(evento, pagina)); return; }
  enviar(evento, pagina);
}

function enviar(evento, pagina) {
  try {
    fetch('/api/publico/visita', {
      method: 'POST', keepalive: true, credentials: 'omit',
      headers: { 'Content-Type': 'application/json', 'X-HS': '1' },
      body: JSON.stringify({ evento, pagina, ...origemDaSessao() }),
    }).catch(() => {});
  } catch { /* sem rede */ }
}
