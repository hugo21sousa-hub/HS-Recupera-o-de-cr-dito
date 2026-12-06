// Google Agenda + Meet: o superadmin conecta a conta Google uma vez (OAuth) e cada reunião agendada no
// sistema vira um evento na agenda dele, com link do Google Meet e convite por e-mail ao convidado.
// Configuração no servidor: GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET (cliente OAuth "Aplicativo da Web"
// no Google Cloud, com a Google Calendar API ativada e o redirecionamento <URL do site>/api/integracao/google/callback).
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { cifrador } from './totp.js';

const ESCOPOS = ['openid', 'email', 'https://www.googleapis.com/auth/calendar.events'];
const FUSO = 'America/Sao_Paulo';

export function criarGoogleAgenda({ clientId, clientSecret, urlBase = '', segredo = '', fetchImpl = globalThis.fetch } = {}) {
  const redirectUri = `${urlBase}/api/integracao/google/callback`;
  const disponivel = !!(clientId && clientSecret && urlBase);
  const cripto = cifrador(`${segredo}:google`);
  const assinar = (txt) => createHmac('sha256', `${segredo}:google-state`).update(txt).digest('base64url');

  async function chamar(url, opcoes, rotulo) {
    let r;
    try { r = await fetchImpl(url, { ...opcoes, signal: AbortSignal.timeout(15000) }); } catch {
      throw Object.assign(new Error(`Não foi possível falar com o Google (${rotulo}). Tente de novo.`), { status: 502 });
    }
    const corpo = r.status === 204 ? {} : await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = corpo.error_description || corpo.error?.message || (typeof corpo.error === 'string' ? corpo.error : '') || `HTTP ${r.status}`;
      const expirou = r.status === 400 && corpo.error === 'invalid_grant';
      throw Object.assign(new Error(expirou ? 'A conexão com o Google expirou ou foi removida. Conecte a Google Agenda de novo.' : `Google recusou (${rotulo}): ${msg}`), { status: expirou ? 409 : 502, google_desconectado: expirou, http: r.status });
    }
    return corpo;
  }

  async function tokenAcesso(refreshCifrado) {
    const body = new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: cripto.decifrar(refreshCifrado), grant_type: 'refresh_token' });
    const t = await chamar('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body }, 'token');
    return t.access_token;
  }

  return {
    disponivel,
    redirectUri,

    /** "state" assinado com o usuário e validade de 10 minutos (o callback não recebe o cookie da sessão). */
    estado(usuario_id, agoraMs = Date.now()) {
      const base = `${usuario_id}.${agoraMs + 10 * 60e3}.${randomBytes(6).toString('hex')}`;
      return `${base}.${assinar(base)}`;
    },
    validarEstado(state, agoraMs = Date.now()) {
      const partes = String(state || '').split('.');
      if (partes.length !== 4) return null;
      const base = partes.slice(0, 3).join('.');
      const esperado = Buffer.from(assinar(base)), recebido = Buffer.from(partes[3]);
      if (esperado.length !== recebido.length || !timingSafeEqual(esperado, recebido)) return null;
      if (Number(partes[1]) < agoraMs) return null;
      return partes[0];
    },

    urlAutorizacao(state) {
      const q = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, response_type: 'code', scope: ESCOPOS.join(' '), access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state });
      return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
    },

    /** Troca o código do callback pelo token de atualização (guardado cifrado) e o e-mail da conta. */
    async trocarCodigo(code) {
      const body = new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: 'authorization_code' });
      const t = await chamar('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body }, 'autorização');
      if (!t.refresh_token) throw Object.assign(new Error('O Google não devolveu a permissão permanente. Remova o acesso da Acorly em myaccount.google.com/permissions e conecte de novo.'), { status: 422 });
      let email = '';
      try { email = JSON.parse(Buffer.from(String(t.id_token).split('.')[1], 'base64url').toString('utf8')).email || ''; } catch { /* sem e-mail */ }
      return { refresh_cifrado: cripto.cifrar(t.refresh_token), email };
    },

    /** Cria o evento na agenda principal com o Google Meet e convida (por e-mail) quem foi informado. */
    async criarEvento(refreshCifrado, { titulo, descricao, inicioLocal, fimLocal, convidados = [], requestId }) {
      const access = await tokenAcesso(refreshCifrado);
      const corpo = {
        summary: titulo, description: descricao || '',
        start: { dateTime: inicioLocal, timeZone: FUSO }, end: { dateTime: fimLocal, timeZone: FUSO },
        attendees: convidados.filter(Boolean).map((email) => ({ email })),
        conferenceData: { createRequest: { requestId, conferenceSolutionKey: { type: 'hangoutsMeet' } } },
        reminders: { useDefault: true },
      };
      const ev = await chamar(`https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1&sendUpdates=${convidados.length ? 'all' : 'none'}`,
        { method: 'POST', headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) }, 'criar evento');
      const meet = ev.hangoutLink || ev.conferenceData?.entryPoints?.find((e) => e.entryPointType === 'video')?.uri || null;
      return { id: ev.id, link_meet: meet, link_evento: ev.htmlLink || null };
    },

    /** Horários ocupados na agenda principal entre dois instantes (ISO). Eventos marcados como "livre" e recusados não contam. */
    async ocupados(refreshCifrado, deISO, ateISO) {
      const access = await tokenAcesso(refreshCifrado);
      const q = new URLSearchParams({ timeMin: deISO, timeMax: ateISO, singleEvents: 'true', orderBy: 'startTime', maxResults: '250' });
      const r = await chamar(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${q}`, { headers: { Authorization: `Bearer ${access}` } }, 'ler agenda');
      return (r.items || [])
        .filter((ev) => ev.status !== 'cancelled' && ev.transparency !== 'transparent' && !(ev.attendees || []).some((a) => a.self && a.responseStatus === 'declined'))
        .map((ev) => ({
          inicio: ev.start?.dateTime ? Date.parse(ev.start.dateTime) : Date.parse(`${ev.start?.date}T00:00:00-03:00`),
          fim: ev.end?.dateTime ? Date.parse(ev.end.dateTime) : Date.parse(`${ev.end?.date}T00:00:00-03:00`),
        }))
        .filter((x) => Number.isFinite(x.inicio) && Number.isFinite(x.fim));
    },

    async cancelarEvento(refreshCifrado, eventoId, avisar = true) {
      const access = await tokenAcesso(refreshCifrado);
      try {
        await chamar(`https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventoId)}?sendUpdates=${avisar ? 'all' : 'none'}`, { method: 'DELETE', headers: { Authorization: `Bearer ${access}` } }, 'cancelar evento');
      } catch (e) { if (![404, 410].includes(e.http)) throw e; } // já apagado na agenda
    },
  };
}
