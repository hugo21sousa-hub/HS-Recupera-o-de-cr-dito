// Tag do Google Ads, só no site público (nunca no sistema logado, na página Pix do devedor nem em convites).
// Modo de consentimento com tudo negado: o Google não grava cookies; conta cliques e conversões sem identificar o visitante.
import { DEMO } from './api.js';
import { aparelhoIgnorado } from './visitas.js';

// Tag do Google Ads da Acorly (instalada direto, sem o Gerenciador de Tags) e as ações de conversão.
export const ID_GOOGLE_ADS = 'AW-18599699879';
// Tag do Google gerada pelo Google Ads (contêiner gerenciado no próprio Google Ads): o Ads reconhece a instalação por ela.
export const TAG_GOOGLE = 'GTM-MRKPSBGQ';
// Rótulos das ações de conversão criadas no Google Ads (Metas → Conversões). Sem rótulo, a conversão não é enviada:
// crie no Google Ads as ações "Reunião agendada", "Cadastro" e "WhatsApp" e cole aqui o rótulo de cada uma.
const ROTULOS = { DIAGNOSTICO: 'PbcxCILThsMdEKfLg6VF' };
const CONVERSOES = { DIAGNOSTICO: 'diagnostico', AGENDAMENTO: 'agendamento', CADASTRO: 'cadastro', WHATSAPP: 'whatsapp' };

let carregado = false;
const desligado = () => DEMO || typeof window === 'undefined' || navigator.doNotTrack === '1' || navigator.webdriver || aparelhoIgnorado();

function gtag() { window.dataLayer.push(arguments); } // eslint-disable-line prefer-rest-params

function carregar() {
  if (carregado) return true;
  if (desligado()) return false;
  window.dataLayer = window.dataLayer || [];
  window.gtag = gtag;
  gtag('consent', 'default', { ad_storage: 'denied', analytics_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
  gtag('set', 'url_passthrough', true);
  gtag('js', new Date());
  gtag('set', 'allow_ad_personalization_signals', false);
  const s = document.createElement('script');
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${ID_GOOGLE_ADS}`;
  document.head.appendChild(s);
  const t = document.createElement('script');
  t.async = true;
  t.src = `https://www.googletagmanager.com/gtm.js?id=${TAG_GOOGLE}`;
  document.head.appendChild(t);
  gtag('config', ID_GOOGLE_ADS, { send_page_view: false });
  carregado = true;
  return true;
}

/** Página vista no site público. */
export function anuncioPaginaVista(pagina) {
  if (!carregar()) return;
  gtag('event', 'page_view', { page_path: pagina, send_to: ID_GOOGLE_ADS });
}

/** Conversão (DIAGNOSTICO, CADASTRO, WHATSAPP): só se a tag já foi carregada pelo site público. */
export function anuncioConversao(evento) {
  if (!carregado || !CONVERSOES[evento] || desligado()) return;
  if (ROTULOS[evento]) gtag('event', 'conversion', { send_to: `${ID_GOOGLE_ADS}/${ROTULOS[evento]}`, value: 1.0, currency: 'BRL' });
}
