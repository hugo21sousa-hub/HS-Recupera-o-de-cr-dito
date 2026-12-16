// WhatsApp Business Platform (Cloud API oficial da Meta).
// Ativa somente com WHATSAPP_TOKEN + WHATSAPP_PHONE_NUMBER_ID; sem isso, o envio segue manual.
import { createHmac, timingSafeEqual } from 'node:crypto';

export function configWhatsApp(env = process.env) {
  if (!env.WHATSAPP_TOKEN || !env.WHATSAPP_PHONE_NUMBER_ID) return null;
  return {
    token: env.WHATSAPP_TOKEN, phoneId: env.WHATSAPP_PHONE_NUMBER_ID, versao: env.WHATSAPP_API_VERSION || 'v21.0',
    base: env.WHATSAPP_GRAPH_URL || 'https://graph.facebook.com',
    verifyToken: env.WHATSAPP_VERIFY_TOKEN || '', appSecret: env.WHATSAPP_APP_SECRET || '',
  };
}

export function criarWhatsApp({ config, fetchImpl = fetch } = {}) {
  async function postar(corpo) {
    let r;
    try {
      r = await fetchImpl(`${config.base || 'https://graph.facebook.com'}/${config.versao}/${config.phoneId}/messages`, {
        method: 'POST', signal: AbortSignal.timeout(10000), headers: { Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(corpo),
      });
    } catch (err) {
      console.error('[whatsapp]', err.message);
      throw Object.assign(new Error('Não foi possível conectar ao WhatsApp Business agora. Nada foi registrado; tente de novo ou use o envio manual.'), { status: 502 });
    }
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.messages?.[0]?.id) {
      const e = new Error(`WhatsApp recusou o envio: ${j.error?.message || r.status}`);
      e.status = 502;
      throw e;
    }
    return j.messages[0].id;
  }
  /** Chamada genérica à Graph API (registro do número, assinatura do app, status). */
  async function graph(metodo, caminho, corpo) {
    let r;
    try {
      r = await fetchImpl(`${config.base || 'https://graph.facebook.com'}/${config.versao}/${caminho}`, {
        method: metodo, signal: AbortSignal.timeout(15000), headers: { Authorization: `Bearer ${config.token}`, ...(corpo ? { 'Content-Type': 'application/json' } : {}) }, ...(corpo ? { body: JSON.stringify(corpo) } : {}),
      });
    } catch (err) {
      throw Object.assign(new Error('Não foi possível conectar à Meta agora. Tente de novo em instantes.'), { status: 502 });
    }
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw Object.assign(new Error(`A Meta recusou: ${j.error?.error_user_msg || j.error?.message || r.status}`), { status: 502 });
    return j;
  }
  return {
    disponivel: !!config,
    /**
     * Envia um arquivo: sobe para a Meta (mídia) e manda como documento (PDF, planilha, texto) ou imagem (PNG/JPG).
     * Devolve o id da mensagem.
     */
    async enviarArquivo(para, { buffer, mime, nome, legenda = '' }) {
      const form = new FormData();
      form.append('messaging_product', 'whatsapp');
      form.append('type', mime);
      form.append('file', new Blob([buffer], { type: mime }), nome);
      let r;
      try {
        r = await fetchImpl(`${config.base || 'https://graph.facebook.com'}/${config.versao}/${config.phoneId}/media`, { method: 'POST', signal: AbortSignal.timeout(30000), headers: { Authorization: `Bearer ${config.token}` }, body: form });
      } catch {
        throw Object.assign(new Error('Não foi possível enviar o arquivo à Meta agora. Tente de novo.'), { status: 502 });
      }
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.id) throw Object.assign(new Error(`A Meta recusou o arquivo: ${j.error?.error_user_msg || j.error?.message || r.status}`), { status: 502 });
      const imagem = /^image\/(png|jpeg)$/.test(mime);
      const cap = String(legenda || '').slice(0, 1000);
      return postar(imagem
        ? { messaging_product: 'whatsapp', recipient_type: 'individual', to: para, type: 'image', image: { id: j.id, ...(cap ? { caption: cap } : {}) } }
        : { messaging_product: 'whatsapp', recipient_type: 'individual', to: para, type: 'document', document: { id: j.id, filename: nome, ...(cap ? { caption: cap } : {}) } });
    },
    /** Baixa uma mídia recebida (foto, documento, áudio): pega o endereço temporário e o conteúdo, com o token. */
    async baixarMidia(id, { maxBytes = 25 * 1024 * 1024 } = {}) {
      const info = await graph('GET', String(id));
      if (info.file_size && Number(info.file_size) > maxBytes) return { grande: true, mime: info.mime_type, tamanho: Number(info.file_size) };
      let r;
      try { r = await fetchImpl(info.url, { signal: AbortSignal.timeout(60000), headers: { Authorization: `Bearer ${config.token}` } }); } catch {
        throw Object.assign(new Error('Não foi possível baixar a mídia agora'), { status: 502 });
      }
      if (!r.ok) throw Object.assign(new Error(`A Meta recusou o download (${r.status})`), { status: 502 });
      const buffer = Buffer.from(await r.arrayBuffer());
      if (buffer.length > maxBytes) return { grande: true, mime: info.mime_type, tamanho: buffer.length };
      return { buffer, mime: String(info.mime_type || 'application/octet-stream').split(';')[0].trim() };
    },
    /** Situação do número na Meta (conectado, nome aprovado, qualidade). */
    statusNumero: () => graph('GET', `${config.phoneId}?fields=display_phone_number,verified_name,name_status,new_display_name,new_name_status,status,code_verification_status,quality_rating,platform_type`),
    /** Ativa o número na Cloud API com o PIN de 6 dígitos (verificação em duas etapas). */
    registrar: (pin) => graph('POST', `${config.phoneId}/register`, { messaging_product: 'whatsapp', pin: String(pin) }),
    /** Liga a conta do WhatsApp (WABA) ao app, para o webhook receber as mensagens. */
    assinarApp: (wabaId) => graph('POST', `${wabaId}/subscribed_apps`),
    /** Modelos de mensagem da conta (WABA): criar e consultar a aprovação. */
    criarModelo: (wabaId, def) => graph('POST', `${wabaId}/message_templates`, def),
    modelo: (wabaId, nome) => graph('GET', `${wabaId}/message_templates?name=${encodeURIComponent(nome)}&fields=name,status,category,language`),
    enviarTexto: (para, texto) => postar({ messaging_product: 'whatsapp', recipient_type: 'individual', to: para, type: 'text', text: { preview_url: false, body: texto } }),
    enviarModelo: (para, nome, idioma, parametros) => postar({
      messaging_product: 'whatsapp', to: para, type: 'template',
      template: { name: nome, language: { code: idioma || 'pt_BR' }, components: parametros.length ? [{ type: 'body', parameters: parametros.map((t) => ({ type: 'text', text: String(t) })) }] : [] },
    }),
    /** Verificação do webhook (GET hub.challenge). */
    desafio(params) {
      if (!config || params.get('hub.mode') !== 'subscribe' || !config.verifyToken) return null;
      return params.get('hub.verify_token') === config.verifyToken ? params.get('hub.challenge') : null;
    },
    /** Assinatura X-Hub-Signature-256 do corpo bruto com o App Secret. */
    assinaturaValida(corpoBruto, cabecalho) {
      if (!config?.appSecret || !cabecalho?.startsWith('sha256=')) return false;
      const esperado = Buffer.from('sha256=' + createHmac('sha256', config.appSecret).update(corpoBruto).digest('hex'));
      const recebido = Buffer.from(cabecalho);
      return esperado.length === recebido.length && timingSafeEqual(esperado, recebido);
    },
  };
}
