import { createHmac } from 'node:crypto';
// Servidor HTTP (sem framework): API, autenticação, arquivos e frontend estático.
import { createServer } from 'node:http';
import { DIAS_TESTE } from '../app/acesso.js';
import { confirmarPorDecursoDePrazo } from '../app/actions/pagamentos.js';
import { garantirModelosPadrao } from '../app/actions/mensagens.js';
import { rodarLembretes } from '../app/lembretes.js';
import { registrarLead } from '../app/actions/leads.js';
import { garantirAgenda, redesSociaisPublicas } from '../app/actions/conteudo.js';
import { sairDaListaComercial } from '../app/actions/prospeccao.js';
import { importarProspects } from '../app/actions/prospects.js';
import { timingSafeEqual, createHash } from 'node:crypto';
import { registrarEvento, classificarOrigem, ehRobo, dispositivo, compactarVisitas } from '../app/visitas.js';
import { readFileSync, existsSync, statSync, writeFileSync, mkdirSync, createReadStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, extname, resolve, sep } from 'node:path';
import { randomBytes } from 'node:crypto';
import { abrirBanco } from './db.js';
import { abrirBancoPg } from './db-pg.js';
import { armazenamentoSupabase, configSupabase } from './armazenamento.js';
import { gzipSync } from 'node:zlib';
import { criarAuth } from './auth.js';
import { criarArquivos } from './files.js';
import { handle } from '../app/router.js';
import { criarEmail, configSMTP } from './email.js';
import { criarCaixaEntrada, configImap } from './caixaEntrada.js';
import { criarIA } from './ia.js';
import { processarAtendimentos, baixarMidiasPendentes } from '../app/atendimento.js';
import { sincronizarCaixa, respostasPendentes, registrarEventoEmail, classificarRespostas } from '../app/sdr.js';
import { criarWhatsApp, configWhatsApp } from './whatsapp.js';
import { criarAsaas, configAsaas, configAsaasEscola } from './asaas.js';
import { cifrador } from './totp.js';
import { processarWebhookAsaasEmpresa, mensalidadePublica } from '../app/mensalidades.js';
import { processarAgenteCobranca } from '../app/agenteCobranca.js';
import { criarDescadastro, paginaDescadastro } from './descadastro.js';
import { getById, alterar, notificar } from '../app/context.js';
import { processarWebhookWhatsApp } from '../app/actions/whatsapp.js';
import { processarWebhookAsaas } from '../app/actions/comercial.js';
import { executarRetencao } from '../app/retencao.js';
import { PERFIS_HS, can } from '../core/permissions.js';
import { criarGoogleAgenda } from './googleAgenda.js';
import { TABELA_PADRAO, TABELA_DUAS_FAIXAS, rotuloFaixa } from '../core/comissao.js';
import { TEMPO_MINIMO_MS } from '../core/diagnostico.js';
import { pagamentoPublico } from '../app/actions/boletos.js';
import { termoPublico, aceitarTermo } from '../app/actions/termo.js';
import { inicioPortal, conferirCodigo, dadosPortal, aceitarOferta, buscarPorDocumento } from '../app/portal.js';
import { enviarPlanoDoDia } from '../app/planoDia.js';
import { horariosLivres, contatoDoToken, marcarHorario, lembretesReunioes } from '../app/agendamento.js';
import { exemplosPublicos, MODELOS_PADRAO } from '../app/actions/mensagens.js';

// WhatsApp oficial da Acorly (botão flutuante do site e assinatura dos e-mails); CONTATO_WHATSAPP no Render substitui.
const WHATSAPP_ACORLY = '71920054062';

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.webp': 'image/webp', '.mp4': 'video/mp4', '.webm': 'video/webm', '.jpg': 'image/jpeg', '.pdf': 'application/pdf', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
const COOKIE = 'hs_sessao';

const SISTEMA = { id: 'sistema', nome: 'Sistema', email: 'sistema', perfil: 'SISTEMA', status: 'ATIVO' };
// Ações liberadas para quem ainda precisa ativar o 2FA obrigatório
const LIBERADAS_SEM_2FA = new Set(['meuPerfil', 'listarNotificacoes', 'marcarNotificacaoLida']);

export function criarApp({ dataDir = './data', urlBase = '', producao = false, webDir = './web/dist', arquivoBanco, env = process.env, transporteEmail, fetchImpl, caixaEntrada: caixaInjetada, ia: iaInjetada, exigir2faHS = env.EXIGIR_2FA_HS !== 'false', confiarProxy = false } = {}) {
  mkdirSync(dataDir, { recursive: true });
  const segredoPath = join(dataDir, 'segredo');
  const segredo = env.SEGREDO || (existsSync(segredoPath) ? readFileSync(segredoPath, 'utf8') : (() => { const s = randomBytes(32).toString('hex'); writeFileSync(segredoPath, s, { mode: 0o600 }); return s; })());
  const databaseUrl = env.DATABASE_URL;
  const esquema = env.DATABASE_SCHEMA === 'auto' ? `t_${randomBytes(6).toString('hex')}` : env.DATABASE_SCHEMA || null;
  const banco = databaseUrl ? abrirBancoPg(databaseUrl, { schema: esquema, env }) : abrirBanco(arquivoBanco || join(dataDir, 'hs.sqlite'));
  const supa = configSupabase(env);
  const armazenamento = supa ? armazenamentoSupabase(supa, fetchImpl || fetch) : undefined;
  if (databaseUrl && !supa) console.warn('[hs] DATABASE_URL sem SUPABASE_URL/SUPABASE_SERVICE_KEY: anexos ficarão no disco local (podem se perder em hospedagens sem disco permanente).');
  if (databaseUrl && !env.SEGREDO) console.warn('[hs] Defina SEGREDO no ambiente: sem ele, links de arquivos e 2FA deixam de valer a cada reinício.');
  const { db, exclusivo } = banco;
  const email = criarEmail({ config: configSMTP(env), transporte: transporteEmail, urlBase, env, fetchImpl });
  const caixaEntrada = caixaInjetada !== undefined ? caixaInjetada : criarCaixaEntrada(configImap(env));
  const ia = iaInjetada !== undefined ? iaInjetada : criarIA(env);
  // Verificação do login: código por e-mail (padrão quando há envio de e-mail) ou aplicativo autenticador
  let metodoVerificacao = env.VERIFICACAO_LOGIN || (email.disponivel ? 'email' : 'app');
  if (metodoVerificacao === 'email' && !email.disponivel) { console.warn('[hs] VERIFICACAO_LOGIN=email sem envio de e-mail configurado (BREVO_API_KEY ou SMTP): usando o aplicativo autenticador.'); metodoVerificacao = 'app'; }
  const auth = criarAuth({ db, urlBase, segredo, codigoPorEmail: metodoVerificacao === 'email' ? (para, codigo) => email.codigoAcesso(para, codigo) : null });
  const arquivos = criarArquivos({ db, dir: join(dataDir, 'arquivos'), segredo, armazenamento });
  const whatsCfg = configWhatsApp(env);
  const whatsapp = criarWhatsApp({ config: whatsCfg, fetchImpl: fetchImpl || fetch });
  const googleAgenda = criarGoogleAgenda({ clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET, urlBase, segredo, fetchImpl: fetchImpl || fetch });
  const asaas = criarAsaas({ config: configAsaas(env), fetchImpl: fetchImpl || fetch });
  const descadastro = criarDescadastro({ segredo, urlBase });
  const enviosDiagnostico = new Map();
  const eventosVisita = new Map();
  // Visitante anônimo: muda todo dia; não guarda IP nem usa cookie.
  const visitanteAnonimo = (ip, ua) => createHash('sha256').update(`${segredo}|${new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10)}|${ip}|${ua}`).digest('hex').slice(0, 20);
  const contarVisita = async (ip, ua, dados) => {
    if (ehRobo(ua)) return;
    const agoraMs = Date.now();
    const lista = (eventosVisita.get(ip) || []).filter((t) => agoraMs - t < 3600e3);
    if (lista.length >= 120) return;
    eventosVisita.set(ip, [...lista, agoraMs]);
    if (eventosVisita.size > 5000) eventosVisita.clear();
    await transacao((pos) => registrarEvento(ctxSistema(pos), { visitante: visitanteAnonimo(ip, ua), dispositivo: dispositivo(ua), ...dados }));
  };
  // Manual do cliente (PDF em web/public): anexado ao e-mail de boas-vindas da assinatura
  const manualCliente = async () => { try { return await readFile(join(webDir, 'manual-acorly.pdf')); } catch { return null; } };
  // Materiais comerciais que a equipe envia pelo WhatsApp (arquivos públicos do site)
  const MATERIAIS = { CARTA: ['carta-apresentacao-acorly.pdf', 'Carta de apresentação - Acorly.pdf'], MANUAL: ['manual-acorly.pdf', 'Manual do Cliente - Acorly.pdf'] };
  const materialComercial = async (id) => { const m = MATERIAIS[id]; if (!m) return null; try { return { buffer: await readFile(join(webDir, m[0])), mime: 'application/pdf', nome: m[1] }; } catch { return null; } };
  // Cofre: chaves das empresas (Asaas, WhatsApp próprio) guardadas cifradas no banco
  const cofre = { ...cifrador(`${segredo}:cofre`), hash: (t) => createHash('sha256').update(String(t)).digest('hex'), token: () => randomBytes(24).toString('hex') };
  const asaasDe = (chave, ambiente) => criarAsaas({ config: configAsaasEscola({ chave, ambiente }), fetchImpl: fetchImpl || fetch });
  const whatsappDe = ({ token, phoneId }) => criarWhatsApp({ config: { token, phoneId, versao: whatsCfg?.versao || env.WHATSAPP_API_VERSION || 'v21.0', base: whatsCfg?.base || 'https://graph.facebook.com' }, fetchImpl: fetchImpl || fetch });
  // Diagnóstico: últimas notificações recebidas da Meta (memória; sem o número de quem escreveu, só o final)
  const webhooksWhatsApp = [];
  const anotarWebhook = (x) => { webhooksWhatsApp.unshift({ em: new Date().toISOString(), ...x }); webhooksWhatsApp.length = Math.min(webhooksWhatsApp.length, 30); };
  const diagWhatsApp = () => ({ itens: webhooksWhatsApp.slice(), numero_acorly: whatsCfg?.phoneId || null, app_secret: !!whatsCfg?.appSecret });
  const integracoes = { diagWhatsApp, cofre, asaasDe, whatsappDe, modeloLembrete: env.WHATSAPP_MODELO_LEMBRETE || 'lembrete_mensalidade', wabaAcorly: env.WHATSAPP_WABA_ID || null, email, descadastro, urlBase, manualCliente, materialComercial, contato: { email: env.CONTATO_EMAIL || 'contato@acorly.com.br', whatsapp: env.CONTATO_WHATSAPP || WHATSAPP_ACORLY }, whatsapp: whatsapp.disponivel ? whatsapp : null, asaas: asaas.disponivel ? asaas : null, caixaEntrada, ia, googleAgenda };

  /** Executa em transação; efeitos externos (e-mails) só depois do COMMIT. */
  async function transacao(fn) {
    const posteriores = [];
    const r = await exclusivo(() => fn(posteriores));
    if (!(r && r.__rollback)) for (const f of posteriores) await Promise.resolve().then(f).catch((e) => console.error('[pos-commit]', e.message));
    return r;
  }

  // Atendimento WhatsApp com IA: responde alguns segundos depois da última mensagem (junta mensagens seguidas)
  let timerAtendimento = null;
  const rodarAtendimento = () => processarAtendimentos({ transacao, ctxDe: ctxSistema, ia, whatsapp: whatsapp.disponivel ? whatsapp : null, limiteDiario: Number(env.IA_LIMITE_DIARIO) || undefined })
    .then((r) => { if (r.respondidas || r.passadas || r.erros) console.log('[atendimento]', r); }).catch((e) => console.error('[atendimento]', e.message));
  const baixarMidias = () => baixarMidiasPendentes({ transacao, ctxDe: ctxSistema, whatsapp: whatsapp.disponivel ? whatsapp : null, arquivos })
    .then((r) => { if (r.baixadas || r.erros) console.log('[whatsapp] mídias', r); }).catch((e) => console.error('[whatsapp] mídias', e.message));
  // Agente de IA de cobrança (WhatsApp oficial de cada cliente): responde poucos segundos depois da última mensagem
  let timerAgente = null;
  const rodarAgente = () => processarAgenteCobranca({ transacao, ctxDe: ctxSistema, ia })
    .then((r) => { if (r.respondidas || r.passadas || r.erros) console.log('[agente cobrança]', r); }).catch((e) => console.error('[agente cobrança]', e.message));
  const agendarAgente = (ms = Number(env.IA_ESPERA_MS ?? 6000)) => {
    if (timerAgente) clearTimeout(timerAgente);
    timerAgente = setTimeout(() => { timerAgente = null; rodarAgente(); }, ms);
    timerAgente.unref?.();
  };
  const agendarAtendimento = (ms = Number(env.IA_ESPERA_MS ?? 6000)) => {
    if (timerAtendimento) clearTimeout(timerAtendimento);
    timerAtendimento = setTimeout(() => { timerAtendimento = null; rodarAtendimento(); }, ms);
    timerAtendimento.unref?.();
  };
  const ctxSistema = (posteriores = []) => ({ db, user: SISTEMA, authEmail: 'sistema', now: () => new Date(), files: arquivos, ...integracoes, aposConfirmar: posteriores });

  /** Banco PostgreSQL + Supabase Storage: backup diário (JSON compactado) no bucket, guardando 14 dias. */
  async function backupNaNuvem() {
    if (banco.tipo !== 'postgres' || !armazenamento?.listar) return null;
    const dados = await exclusivo(() => banco.exportar());
    const nome = `backups/hs-${new Date().toISOString().slice(0, 10)}.json.gz`;
    await armazenamento.put(nome, gzipSync(JSON.stringify({ gerado_em: new Date().toISOString(), tabelas: dados })), 'application/gzip');
    const todos = (await armazenamento.listar('backups/')).filter((n) => /hs-\d{4}-\d{2}-\d{2}\.json\.gz$/.test(n)).sort();
    for (const velho of todos.slice(0, Math.max(0, todos.length - 14))) await armazenamento.del(velho);
    return nome;
  }

  async function rodarRetencao() {
    await backupNaNuvem().catch((e) => console.error('[backup]', e.message));
    return transacao(async (pos) => {
      const r = await executarRetencao(ctxSistema(pos));
      r.pagamentos_confirmados_por_decurso = (await confirmarPorDecursoDePrazo(ctxSistema(pos))).confirmados;
      r.posts_sugeridos = (await garantirAgenda(ctxSistema(pos))).criados;
      // Pedidos de diagnóstico que não viraram clientes: apagados (com a planilha) após 12 meses
      const limiteLeads = new Date(Date.now() - 365 * 864e5).toISOString();
      for (const l of await db.Lead.filter({})) {
        if (l.status === 'CONVERTIDO' || !l.recebido_em || l.recebido_em >= limiteLeads) continue;
        if (l.arquivo_uri) await arquivos.remover(l.arquivo_uri).catch(() => {});
        await db.Lead.delete(l.id);
        r.leads_apagados = (r.leads_apagados || 0) + 1;
      }
      // Lista do dia: contatos abordados (já registrados como lead) ou descartados saem de vez após 12 meses
      for (const p of await db.Prospect.filter({})) {
        if (p.status === 'A_ABORDAR') continue;
        if ((p.abordado_em || p.descartado_em || p.encontrado_em || '') < limiteLeads) await db.Prospect.delete(p.id);
      }
      // Visitas do site: dias anteriores viram resumo diário (eventos anônimos apagados); resumos com mais de 13 meses saem
      r.visitas = await compactarVisitas({ db, now: () => new Date(), user: SISTEMA });
      const agoraISO = new Date().toISOString();
      for (const ent of ['Sessao', 'Convite', 'Desafio2FA']) for (const x of await db[ent].filter({})) if (x.expira_em < agoraISO) await db[ent].delete(x.id);
      return r;
    });
  }
  const tentativas = new Map(); // limite simples por IP para login/cadastro

  function limitar(ip, chave, max = 20, janelaMs = 15 * 60e3) {
    const k = `${chave}:${ip}`, agora = Date.now();
    const t = (tentativas.get(k) || []).filter((x) => agora - x < janelaMs);
    t.push(agora);
    tentativas.set(k, t);
    return t.length > max;
  }

  // Google Ads: só as origens da tag (carregada apenas no site público, ver web/src/anuncios.js).
  const GOOGLE_ADS = 'https://www.googletagmanager.com https://www.google.com https://www.google.com.br https://googleads.g.doubleclick.net https://www.googleadservices.com https://pagead2.googlesyndication.com';
  const CSP = `default-src 'self'; img-src 'self' data: blob: ${GOOGLE_ADS}; style-src 'self' 'unsafe-inline'; script-src 'self' ${GOOGLE_ADS}; connect-src 'self' ${GOOGLE_ADS}; frame-src https://td.doubleclick.net https://www.googletagmanager.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`;
  const headersSeguranca = (res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()');
    res.setHeader('Content-Security-Policy', CSP);
    if (producao) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  };

  const json = (res, status, body, extraHeaders = {}) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extraHeaders });
    res.end(JSON.stringify(body));
  };

  const cookieSessao = (token, expira) => `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict${producao ? '; Secure' : ''}; Expires=${new Date(expira).toUTCString()}`;
  const cookieLimpo = `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict${producao ? '; Secure' : ''}; Max-Age=0`;

  function lerCookie(req) {
    const m = String(req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
    return m ? m[1] : null;
  }

  function lerCorpo(req, limite) {
    return new Promise((ok, falha) => {
      const partes = [];
      let total = 0;
      req.on('data', (c) => { total += c.length; if (total > limite) { falha(Object.assign(new Error('Conteúdo muito grande'), { status: 413 })); req.destroy(); } else partes.push(c); });
      req.on('end', () => ok(Buffer.concat(partes)));
      req.on('error', falha);
    });
  }

  async function lerJSON(req) {
    if (!String(req.headers['content-type'] || '').startsWith('application/json')) throw Object.assign(new Error('Use application/json'), { status: 415 });
    const b = await lerCorpo(req, 8 * 1024 * 1024);
    try { return b.length ? JSON.parse(b.toString('utf8')) : {}; } catch { throw Object.assign(new Error('JSON inválido'), { status: 400 }); }
  }

  async function contexto(req, posteriores = []) {
    const s = await auth.sessao(lerCookie(req));
    if (!s) return null;
    const perfis = await db.UsuarioPlataforma.filter({ email: s.email });
    const user = perfis[0] || null;
    const dois = await auth.status2fa(s.email);
    return {
      db, user, authEmail: s.email, authName: s.nome, now: () => new Date(), files: arquivos, ...integracoes, aposConfirmar: posteriores,
      seguranca: { metodo: metodoVerificacao, dois_fatores_ativo: dois.ativo, codigos_recuperacao_restantes: dois.codigos_recuperacao_restantes, exige_2fa: !!(exigir2faHS && metodoVerificacao === 'app' && user && PERFIS_HS.includes(user.perfil)) },
      invite: async (para) => {
        const c = await auth.gerarConvite(para);
        if (email.disponivel) posteriores.push(() => email.convite(para, c.link));
        return { ...c, enviado_por_email: email.disponivel };
      },
    };
  }

  function servirEstatico(req, res, caminho) {
    const raiz = resolve(webDir);
    let p = resolve(raiz, '.' + decodeURIComponent(caminho));
    if (!p.startsWith(raiz + sep) && p !== raiz) { res.writeHead(403); return res.end(); }
    if (!existsSync(p) || statSync(p).isDirectory()) p = join(raiz, 'index.html');
    if (!existsSync(p)) { res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Frontend não compilado. Rode: npm run build'); }
    const ext = extname(p);
    const tipo = MIME[ext] || 'application/octet-stream';
    // Vídeos: suporte a Range (o Safari exige para tocar e para avançar o vídeo)
    if (ext === '.mp4' || ext === '.webm') {
      const tamanho = statSync(p).size;
      const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ''));
      const cache = 'public, max-age=86400';
      if (m) {
        let ini = m[1] === '' ? Math.max(0, tamanho - Number(m[2])) : Number(m[1]);
        let fim = m[1] !== '' && m[2] !== '' ? Math.min(Number(m[2]), tamanho - 1) : tamanho - 1;
        if (ini > fim || ini >= tamanho) { res.writeHead(416, { 'Content-Range': `bytes */${tamanho}` }); return res.end(); }
        res.writeHead(206, { 'Content-Type': tipo, 'Content-Range': `bytes ${ini}-${fim}/${tamanho}`, 'Accept-Ranges': 'bytes', 'Content-Length': fim - ini + 1, 'Cache-Control': cache });
        return req.method === 'HEAD' ? res.end() : createReadStream(p, { start: ini, end: fim }).pipe(res);
      }
      res.writeHead(200, { 'Content-Type': tipo, 'Accept-Ranges': 'bytes', 'Content-Length': tamanho, 'Cache-Control': cache });
      return req.method === 'HEAD' ? res.end() : createReadStream(p).pipe(res);
    }
    res.writeHead(200, { 'Content-Type': tipo, 'Cache-Control': p.includes(`${sep}assets${sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache' });
    res.end(readFileSync(p));
  }

  // Endereço oficial (ex.: https://acorly.com.br): páginas abertas pelo www ou pelo endereço do Render
  // são redirecionadas para ele. API, webhooks, arquivos e descadastro continuam respondendo em qualquer endereço.
  const hostOficial = (() => { try { const u = new URL(urlBase); return /\.onrender\.com$|^localhost$|^127\./.test(u.hostname) ? null : u; } catch { return null; } })();
  const LIVRES = /^\/(api|webhooks|arquivos|descadastrar|sair)(\/|$)/;

  async function rotear(req, res) {
    headersSeguranca(res);
    const url = new URL(req.url, 'http://local');
    const hostPedido = String(req.headers.host || '').toLowerCase().replace(/:\d+$/, '');
    if (hostOficial && (req.method === 'GET' || req.method === 'HEAD') && !LIVRES.test(url.pathname)
      && (hostPedido === `www.${hostOficial.hostname}` || hostPedido.endsWith('.onrender.com'))) {
      res.writeHead(301, { Location: `${hostOficial.origin}${url.pathname}${url.search}` });
      return res.end();
    }
    // Atrás do proxy (Caddy), o IP real é o último item de X-Forwarded-For, acrescentado pelo próprio proxy
    const xff = confiarProxy ? String(req.headers['x-forwarded-for'] || '').split(',').map((x) => x.trim()).filter(Boolean) : [];
    const ip = xff.length ? xff[xff.length - 1] : req.socket.remoteAddress || '?';
    const rota = `${req.method} ${url.pathname}`;

    if (url.pathname.startsWith('/api/')) {
      // Proteção CSRF: cookie SameSite=Strict + cabeçalho customizado obrigatório
      if (req.method !== 'GET' && req.headers['x-hs'] !== '1' && !url.pathname.startsWith('/api/integracao/')) return json(res, 403, { ok: false, error: 'Requisição recusada' });
    }

    if (rota === 'GET /api/saude') {
      // Também mantém o banco "acordado" (o Supabase grátis pausa projetos sem uso)
      // Responde rápido mesmo com uma tarefa longa na fila; se o banco não responder em 4 s, avisa (503) em vez de travar
      const teste = banco.ping ? banco.ping() : exclusivo(() => db.Plano.filter({ id: '_' }));
      const ok = await Promise.race([Promise.resolve(teste).then(() => true, () => false), new Promise((r) => setTimeout(() => r(false), 4000).unref?.())]);
      return json(res, ok ? 200 : 503, { ok });
    }
    // Robô da busca diária (tarefa do Claude): autenticado por token próprio (LEADS_API_TOKEN), sem sessão
    const tokenIntegracaoOk = () => {
      const token = String(env.LEADS_API_TOKEN || '');
      const recebido = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
      return token.length >= 24 && recebido.length === token.length && timingSafeEqual(Buffer.from(recebido), Buffer.from(token));
    };
    if (rota === 'GET /api/integracao/respostas' || rota === 'POST /api/integracao/respostas') {
      // SDR automático: o robô lê as respostas ainda não classificadas e devolve a classificação
      if (!tokenIntegracaoOk()) return json(res, 401, { ok: false, error: 'Token inválido' });
      let d = {};
      if (req.method === 'POST') {
        const corpo = await lerCorpo(req, 512 * 1024).catch(() => null);
        try { d = JSON.parse(corpo?.toString('utf8') || '{}'); } catch { return json(res, 400, { ok: false, error: 'JSON inválido' }); }
      }
      const r = await transacao(async (pos) => {
        try { return { status: 200, body: { ok: true, data: req.method === 'GET' ? { respostas: await respostasPendentes(ctxSistema(pos)) } : await classificarRespostas(ctxSistema(pos), d.respostas) } }; } catch (e) {
          if (e.status && e.status < 500) return { status: e.status, body: { ok: false, error: e.message }, __rollback: true };
          throw e;
        }
      });
      return json(res, r.status, r.body);
    }
    if (rota === 'POST /api/integracao/brevo') {
      // Webhook do Brevo (entregue, aberto, clicou, devolvido...). Só atualiza envios cujo ID de mensagem o sistema conhece.
      const corpo = await lerCorpo(req, 256 * 1024).catch(() => null);
      let d;
      try { d = JSON.parse(corpo?.toString('utf8') || '{}'); } catch { return json(res, 400, { ok: false, error: 'JSON inválido' }); }
      const eventos = (Array.isArray(d) ? d : [d]).slice(0, 100);
      const n = await transacao(async (pos) => { let k = 0; for (const ev of eventos) if (await registrarEventoEmail(ctxSistema(pos), ev)) k++; return k; });
      return json(res, 200, { ok: true, data: { registrados: n } });
    }
    if (rota === 'POST /api/integracao/prospects') {
      if (!tokenIntegracaoOk()) return json(res, 401, { ok: false, error: 'Token inválido' });
      const corpo = await lerCorpo(req, 1024 * 1024).catch(() => null);
      let d;
      try { d = JSON.parse(corpo?.toString('utf8') || '{}'); } catch { return json(res, 400, { ok: false, error: 'JSON inválido' }); }
      const r = await transacao(async (pos) => {
        try { return { status: 200, body: { ok: true, data: await importarProspects(ctxSistema(pos), d.contatos) } }; } catch (e) {
          if (e.status && e.status < 500) return { status: e.status, body: { ok: false, error: e.message }, __rollback: true };
          throw e;
        }
      });
      return json(res, r.status, r.body);
    }
    if (rota === 'POST /api/publico/visita') {
      // Estatística anônima de visitas (sem cookies): página vista ou conversão (clique no WhatsApp, conta criada)
      const corpo = await lerCorpo(req, 4096).catch(() => null);
      let d = {};
      try { d = JSON.parse(corpo?.toString('utf8') || '{}'); } catch { d = {}; }
      const ua = String(req.headers['user-agent'] || '');
      const evento = ['VISITA', 'WHATSAPP', 'CADASTRO', 'DEMONSTRACAO'].includes(d.evento) ? d.evento : 'VISITA';
      const origem = classificarOrigem({ utm_source: d.utm_source, referrer: d.referrer, ua, hostProprio: req.headers.host || '' });
      await contarVisita(ip, ua, { evento, pagina: String(d.pagina || '/').split('?')[0], origem, utm_source: d.utm_source, utm_medium: d.utm_medium, utm_campaign: d.utm_campaign }).catch((e) => console.error('[visitas]', e.message));
      res.writeHead(204, { 'Cache-Control': 'no-store' }); return res.end();
    }
    if (rota === 'POST /api/publico/diagnostico') {
      // Pedido de diagnóstico gratuito (formulário público do site), com planilha opcional em base64
      const agoraMs = Date.now();
      const envios = (enviosDiagnostico.get(ip) || []).filter((t) => agoraMs - t < 3600e3);
      if (envios.length >= 5) return json(res, 429, { ok: false, error: 'Muitos envios em pouco tempo. Tente de novo mais tarde ou escreva para contato@acorly.com.br.' });
      const corpo = await lerCorpo(req, 8 * 1024 * 1024).catch((e) => e);
      if (corpo instanceof Error) return json(res, corpo.status || 400, { ok: false, error: 'Arquivo muito grande: envie até 5 MB.' });
      let d;
      try { d = JSON.parse(corpo.toString('utf8') || '{}'); } catch { return json(res, 400, { ok: false, error: 'Envio inválido' }); }
      // Anti-robô: campo invisível preenchido ou envio rápido demais
      if (d.site || Number(d.tempo_ms) < TEMPO_MINIMO_MS) return json(res, 200, { ok: true, data: { recebido: true } });
      enviosDiagnostico.set(ip, [...envios, agoraMs]);
      const TIPOS = { csv: 'text/csv', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pdf: 'application/pdf' };
      const r = await transacao(async (pos) => {
        let planilha = null;
        if (d.arquivo?.conteudo) {
          const ext = String(d.arquivo.nome || '').toLowerCase().split('.').pop();
          if (!TIPOS[ext]) return { status: 422, body: { ok: false, error: 'Envie a planilha em CSV, XLSX ou PDF.' }, __rollback: true };
          const buffer = Buffer.from(String(d.arquivo.conteudo), 'base64');
          if (buffer.length > 5 * 1024 * 1024) return { status: 413, body: { ok: false, error: 'Arquivo muito grande: envie até 5 MB.' }, __rollback: true };
          const salvo = await arquivos.salvar({ buffer, mime: TIPOS[ext], nome: d.arquivo.nome, email: 'diagnostico@site' });
          if (salvo.erro) return { status: 422, body: { ok: false, error: salvo.erro }, __rollback: true };
          await arquivos.reivindicar(salvo.file_uri, 'diagnostico@site');
          planilha = { file_uri: salvo.file_uri, nome: String(d.arquivo.nome).slice(0, 150), texto: ext === 'csv' ? buffer.toString('utf8') : null };
        }
        try {
          const out = await registrarLead({ ...ctxSistema(pos), urlBase }, { ...d, __ip: ip }, planilha);
          pos.push(() => contarVisita(ip, String(req.headers['user-agent'] || ''), { evento: 'DIAGNOSTICO', pagina: '/diagnostico', origem: 'interno' }).catch(() => {}));
          return { status: 200, body: { ok: true, data: { recebido: true, id: out.id } } };
        } catch (e) {
          if (e.status && e.status < 500) return { status: e.status, body: { ok: false, error: e.message }, __rollback: true };
          throw e;
        }
      });
      return json(res, r.status, r.body);
    }
    if (req.method === 'GET' && url.pathname === '/api/integracao/google/conectar') {
      // Superadmin conecta a Google Agenda: vai para o consentimento do Google com um "state" assinado
      const ctx = await exclusivo(() => contexto(req));
      if (!ctx?.user || !can(ctx.user, 'config.sistema')) { res.writeHead(302, { Location: '/entrar' }); return res.end(); }
      if (!googleAgenda.disponivel) { res.writeHead(302, { Location: '/hs?google=nao_configurado' }); return res.end(); }
      res.writeHead(302, { Location: googleAgenda.urlAutorizacao(googleAgenda.estado(ctx.user.id)), 'Cache-Control': 'no-store' });
      return res.end();
    }
    if (req.method === 'GET' && url.pathname === '/api/integracao/google/callback') {
      const volta = (r) => { res.writeHead(302, { Location: `/hs?google=${r}`, 'Cache-Control': 'no-store' }); res.end(); };
      const usuario_id = googleAgenda.validarEstado(url.searchParams.get('state'));
      if (!usuario_id || !url.searchParams.get('code')) return volta(url.searchParams.get('error') === 'access_denied' ? 'recusado' : 'erro');
      try {
        const t = await googleAgenda.trocarCodigo(url.searchParams.get('code'));
        await transacao(async () => {
          for (const c of await db.GoogleConexao.filter({ usuario_id })) await db.GoogleConexao.delete(c.id);
          await db.GoogleConexao.create({ usuario_id, email_google: t.email, refresh_cifrado: t.refresh_cifrado, conectado_em: new Date().toISOString() });
        });
        return volta('conectado');
      } catch (e) { console.error('[google] conectar', e.message); return volta('erro'); }
    }
    if (url.pathname === '/api/publico/agendar') {
      // Agendamento online da conversa comercial: horários livres da Google Agenda e marcação com link do Meet
      const zapAcorly = integracoes.contato.whatsapp;
      if (req.method === 'GET') {
        const r = await transacao(async (pos) => {
          const ctx = ctxSistema(pos);
          const t = url.searchParams.get('t');
          const c = t ? await contatoDoToken(ctx, t) : null;
          const livres = await horariosLivres(ctx);
          return { status: 200, body: { ok: true, data: { ...livres, motivo: undefined, whatsapp: zapAcorly, contato: c ? { nome: c.nome, empresa: c.empresa, email: c.email, whatsapp: c.whatsapp, segmento: c.segmento } : null } } };
        });
        return json(res, 200, r.body, { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
      }
      if (req.method === 'POST') {
        const agoraMs = Date.now();
        const tentativas = (enviosDiagnostico.get(`agendar:${ip}`) || []).filter((x) => agoraMs - x < 3600e3);
        if (tentativas.length >= 6) return json(res, 429, { ok: false, error: 'Muitas tentativas. Tente de novo mais tarde ou fale com a gente pelo WhatsApp.' });
        enviosDiagnostico.set(`agendar:${ip}`, [...tentativas, agoraMs]);
        let d;
        try { d = JSON.parse(((await lerCorpo(req, 4096)).toString('utf8')) || '{}'); } catch { return json(res, 400, { ok: false, error: 'Envio inválido' }); }
        const r = await transacao(async (pos) => {
          try {
            const x = await marcarHorario(ctxSistema(pos), { inicio: d.inicio, nome: d.nome, empresa: d.empresa, email: d.email, whatsapp: d.whatsapp, segmento: d.segmento, observacao: d.observacao, token: d.t, origem: 'LINK', exigir_completo: true });
            return { status: 200, body: { ok: true, data: { quando: x.quando, duracao: x.duracao, link_meet: x.link_meet } } };
          } catch (e) {
            if (e.status && e.status < 500) return { status: e.status, body: { ok: false, error: e.message }, __rollback: true };
            if (e.google_desconectado || e.http) return { status: 502, body: { ok: false, error: 'Não conseguimos criar a reunião agora. Tente de novo em instantes ou fale com a gente pelo WhatsApp.' }, __rollback: true };
            throw e;
          }
        });
        return json(res, r.status, r.body, { 'Cache-Control': 'no-store' });
      }
    }
    if (req.method === 'POST' && url.pathname === '/api/publico/negociar') {
      // Devedor que chega pelo site: CPF/CNPJ + 4 últimos do celular; limite de tentativas por IP
      const agoraMs = Date.now();
      const tentativas = (enviosDiagnostico.get(`negociar:${ip}`) || []).filter((t) => agoraMs - t < 3600e3);
      if (tentativas.length >= 10) return json(res, 429, { ok: false, error: 'Muitas tentativas. Tente de novo em uma hora ou fale com quem fez a cobrança.' });
      enviosDiagnostico.set(`negociar:${ip}`, [...tentativas, agoraMs]);
      let d;
      try { d = JSON.parse(((await lerCorpo(req, 4096)).toString('utf8')) || '{}'); } catch { return json(res, 400, { ok: false, error: 'Envio inválido' }); }
      const r = await transacao(async (pos) => {
        try { return { status: 200, body: { ok: true, data: await buscarPorDocumento(ctxSistema(pos), d) } }; } catch (e) {
          if (e.status && e.status < 500) return { status: e.status, body: { ok: false, error: e.message }, __rollback: true };
          throw e;
        }
      });
      if (r.status !== 200) return json(res, r.status, r.body);
      if (!r.body.data.length) return json(res, 404, { ok: false, error: 'Não encontramos débito em aberto com esses dados. Confira o CPF/CNPJ e o celular ou fale com quem fez a cobrança.' }, { 'Cache-Control': 'no-store' });
      // Já confirmou a identidade (documento completo + celular): entra direto no portal de cada credor
      const exp = Date.now() + 2 * 3600e3;
      const assinar = (t) => createHmac('sha256', `${segredo}:portal`).update(`${t}.${exp}`).digest('base64url');
      return json(res, 200, { ok: true, data: r.body.data.map((x) => ({ ...x, sessao: `${exp}.${assinar(x.token)}` })) }, { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
    }
    if (url.pathname.startsWith('/api/publico/portal/')) {
      // Portal do devedor: o token do link identifica o devedor; depois de confirmar a identidade, uma sessão
      // assinada (2 h) libera os dados e o aceite
      const partes = url.pathname.split('/');
      const token = partes[4], acao = partes[5] || '';
      const extra = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
      const assinarPortal = (t, exp) => createHmac('sha256', `${segredo}:portal`).update(`${t}.${exp}`).digest('base64url');
      const sessaoValida = () => {
        const [exp, sig] = String(req.headers['x-portal-sessao'] || '').split('.');
        return Number(exp) > Date.now() && sig === assinarPortal(token, exp);
      };
      const corpoJSON = async () => { try { return JSON.parse(((await lerCorpo(req, 16 * 1024)).toString('utf8')) || '{}'); } catch { return null; } };
      const rodar = async (fn) => transacao(async (pos) => {
        try { const data = await fn(ctxSistema(pos)); return data ? { status: 200, body: { ok: true, data } } : { status: 404, body: { ok: false, error: 'Link inválido ou vencido. Peça um novo a quem enviou.' } }; } catch (e) {
          if (e.status && e.status < 500) return { status: e.status, body: { ok: false, error: e.message }, __rollback: true };
          throw e;
        }
      });
      let r;
      if (req.method === 'GET' && !acao) r = await rodar((ctx) => inicioPortal(ctx, token));
      else if (req.method === 'POST' && acao === 'entrar') {
        const d = await corpoJSON();
        if (!d) return json(res, 400, { ok: false, error: 'Envio inválido' });
        r = await rodar(async (ctx) => { await conferirCodigo(ctx, token, d.codigo); const exp = Date.now() + 2 * 3600e3; return { sessao: `${exp}.${assinarPortal(token, exp)}` }; });
      } else if (req.method === 'GET' && acao === 'dados') {
        if (!sessaoValida()) return json(res, 401, { ok: false, error: 'Confirme sua identidade de novo.' }, extra);
        r = await rodar((ctx) => dadosPortal(ctx, token));
      } else if (req.method === 'POST' && acao === 'aceitar') {
        if (!sessaoValida()) return json(res, 401, { ok: false, error: 'Confirme sua identidade de novo.' }, extra);
        const d = await corpoJSON();
        if (!d) return json(res, 400, { ok: false, error: 'Envio inválido' });
        r = await rodar((ctx) => aceitarOferta(ctx, token, { caso_id: d.caso_id, oferta_id: d.oferta_id, nome: d.nome, ip, aparelho: req.headers['user-agent'] || '' }));
      } else return json(res, 404, { ok: false, error: 'Não encontrado' });
      return json(res, r.status, r.body, extra);
    }
    if (url.pathname.startsWith('/api/publico/acordo/')) {
      // Termo de acordo para o devedor ler e aceitar (sem login; o token do link é a chave)
      const partes = url.pathname.split('/');
      const token = partes[4];
      const extra = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
      if (req.method === 'GET' && partes.length === 5) {
        const r = await transacao(async (pos) => termoPublico(ctxSistema(pos), token));
        return r ? json(res, 200, { ok: true, data: r }, extra) : json(res, 404, { ok: false, error: 'Link do termo inválido.' });
      }
      if (req.method === 'POST' && partes[5] === 'aceitar') {
        const agoraMs = Date.now();
        const envios = (enviosDiagnostico.get(`termo:${ip}`) || []).filter((t) => agoraMs - t < 3600e3);
        if (envios.length >= 20) return json(res, 429, { ok: false, error: 'Muitas tentativas. Tente de novo mais tarde.' });
        enviosDiagnostico.set(`termo:${ip}`, [...envios, agoraMs]);
        let d = {};
        try { d = JSON.parse(((await lerCorpo(req, 16 * 1024)).toString('utf8')) || '{}'); } catch { return json(res, 400, { ok: false, error: 'Envio inválido' }); }
        const r = await transacao(async (pos) => {
          try { return { status: 200, body: { ok: true, data: await aceitarTermo(ctxSistema(pos), token, { nome: d.nome, ip, aparelho: req.headers['user-agent'] || '' }) } }; } catch (e) {
            if (e.status && e.status < 500) return { status: e.status, body: { ok: false, error: e.message }, __rollback: true };
            throw e;
          }
        });
        return json(res, r.status, r.body, extra);
      }
      return json(res, 404, { ok: false, error: 'Não encontrado' });
    }
    if (req.method === 'GET' && url.pathname.startsWith('/api/publico/pagar/')) {
      // Página pública de pagamento de uma parcela (Pix gerado com a chave do credor); sem dados do devedor
      const token = url.pathname.split('/').pop();
      const r = await transacao(async (pos) => ({ status: 200, body: { ok: true, data: (await pagamentoPublico(ctxSistema(pos), token)) || (await mensalidadePublica(ctxSistema(pos), token)) } }));
      if (!r.body.data) return json(res, 404, { ok: false, error: 'Link de pagamento inválido.' });
      return json(res, 200, r.body, { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
    }
    if (rota === 'GET /api/publico') {
      // Dados do site de apresentação (sem login): planos ativos e contato configurado
      const planos = await exclusivo(() => db.Plano.filter({ status: 'ATIVO' }));
      return json(res, 200, { ok: true, data: {
        planos: planos.sort((a, b) => (a.ordem || 0) - (b.ordem || 0)).map((p) => ({ nome: p.nome, preco_mensal_centavos: p.preco_mensal_centavos, limite_devedores: p.limite_devedores, limite_usuarios: p.limite_usuarios, funcionalidades: p.funcionalidades || [] })),
        contato: { email: env.CONTATO_EMAIL || 'contato@acorly.com.br', whatsapp: env.CONTATO_WHATSAPP || WHATSAPP_ACORLY },
        dpo: env.DPO_NOME || null,
        redes: await exclusivo(() => redesSociaisPublicas({ db })),
        dias_teste: DIAS_TESTE,
        mensagens_exemplo: await exclusivo(async () => { const g = await db.ModeloMensagem.filter({}); const ex = exemplosPublicos(g); return ex.length ? ex : exemplosPublicos(MODELOS_PADRAO); }),
        comissao: await exclusivo(async () => { const cfg = (await db.ConfiguracaoHS.filter({}))[0]; const f = cfg?.comissao_faixas?.length ? cfg.comissao_faixas : TABELA_PADRAO; return f.map((x, i) => ({ ...x, faixa: rotuloFaixa(f, i) })); }),
      } });
    }
    if (rota === 'GET /api/auth/sessao') {
      const s = await exclusivo(() => auth.sessao(lerCookie(req)));
      return json(res, 200, { ok: true, data: { logado: !!s, email_disponivel: email.disponivel } });
    }

    // ---- Webhooks (sem cookie; autenticados por assinatura/token do provedor) ----
    // Webhook do app da Meta de CADA cliente (número oficial dele): verificação e assinatura com os dados do app dele
    const mWebhookEmpresa = /^\/webhooks\/whatsapp\/empresa\/([A-Za-z0-9_-]{3,60})$/.exec(url.pathname);
    if (mWebhookEmpresa) {
      const empresa_id = mWebhookEmpresa[1];
      const cfg = await exclusivo(async () => (await db.ConfiguracaoEmpresa.filter({ empresa_id }))[0] || null);
      const segredo = (campo) => { try { return cfg?.[campo] ? cofre.decifrar(cfg[campo]) : null; } catch { return null; } };
      const igual = (a, b) => { const x = Buffer.from(String(a)); const y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
      if (req.method === 'GET') {
        const verify = segredo('zap_verify_cifrado');
        const ok = verify && url.searchParams.get('hub.mode') === 'subscribe' && igual(url.searchParams.get('hub.verify_token') || '', verify);
        res.writeHead(ok ? 200 : 403, { 'Content-Type': 'text/plain' });
        return res.end(ok ? url.searchParams.get('hub.challenge') || '' : 'forbidden');
      }
      if (req.method !== 'POST') { res.writeHead(405); return res.end(); }
      const bruto = await lerCorpo(req, 2 * 1024 * 1024);
      const secret = segredo('zap_app_secret_cifrado');
      const cab = String(req.headers['x-hub-signature-256'] || '');
      const assinaturaOk = !!secret && cab.startsWith('sha256=') && igual(cab, 'sha256=' + createHmac('sha256', secret).update(bruto).digest('hex'));
      let payload = null; try { payload = JSON.parse(bruto.toString('utf8')); } catch { /* corpo inválido */ }
      const v0 = payload?.entry?.[0]?.changes?.[0]?.value || {};
      const resumoCli = { numero: v0.metadata?.phone_number_id || null, mensagens: (v0.messages || []).length, de_final: v0.messages?.[0]?.from ? String(v0.messages[0].from).slice(-4) : null, status_entrega: (v0.statuses || []).length, via: 'app do cliente' };
      if (!assinaturaOk) { console.warn(`[whatsapp] webhook do cliente ${empresa_id} recusado: assinatura inválida`); anotarWebhook({ status: 'ASSINATURA_INVALIDA_CLIENTE', ...resumoCli }); return json(res, 401, { ok: false }); }
      if (!payload) return json(res, 400, { ok: false });
      // só aceita o número que está ligado a esta empresa
      for (const e of payload.entry || []) e.changes = (e.changes || []).filter((ch) => String(ch.value?.metadata?.phone_number_id || '') === String(cfg.zap_phone_id || ''));
      const r = await transacao(async (pos) => {
        const ctx = ctxSistema(pos);
        await db.ConfiguracaoEmpresa.update(cfg.id, { zap_webhook_em: new Date().toISOString() });
        return processarWebhookWhatsApp(ctx, payload);
      });
      anotarWebhook({ status: 'OK', ...resumoCli, resultado: r });
      if (r.agente) agendarAgente();
      return json(res, 200, { ok: true });
    }
    if (rota === 'GET /webhooks/whatsapp') {
      const ch = whatsapp.desafio(url.searchParams);
      res.writeHead(ch ? 200 : 403, { 'Content-Type': 'text/plain' });
      return res.end(ch || 'forbidden');
    }
    if (rota === 'POST /webhooks/whatsapp') {
      if (!whatsapp.disponivel) { anotarWebhook({ status: 'WHATSAPP_NAO_CONFIGURADO' }); return json(res, 404, { ok: false }); }
      const bruto = await lerCorpo(req, 2 * 1024 * 1024);
      const resumo = () => { try { const v = JSON.parse(bruto.toString('utf8'))?.entry?.[0]?.changes?.[0]?.value || {}; return { numero: v.metadata?.phone_number_id || null, mensagens: (v.messages || []).length, de_final: v.messages?.[0]?.from ? String(v.messages[0].from).slice(-4) : null, status_entrega: (v.statuses || []).length }; } catch { return {}; } };
      if (!whatsapp.assinaturaValida(bruto, req.headers['x-hub-signature-256'])) {
        console.warn('[whatsapp] webhook recusado: assinatura inválida (confira WHATSAPP_APP_SECRET no Render)');
        anotarWebhook({ status: 'ASSINATURA_INVALIDA', ...resumo() });
        return json(res, 401, { ok: false });
      }
      let payload; try { payload = JSON.parse(bruto.toString('utf8')); } catch { return json(res, 400, { ok: false }); }
      const r = await transacao((pos) => processarWebhookWhatsApp(ctxSistema(pos), payload));
      anotarWebhook({ status: 'OK', ...resumo(), resultado: r });
      if (r.atendimento) agendarAtendimento();
      if (r.agente) agendarAgente();
      if (r.midias) baixarMidias();
      return json(res, 200, { ok: true, ...r });
    }
    if (req.method === 'POST' && /^\/webhooks\/asaas-empresa\/[A-Za-z0-9_-]{3,60}$/.test(url.pathname)) {
      // Asaas da empresa cliente: pagamento de mensalidade recebido = baixa automática
      const empresa_id = url.pathname.split('/').pop();
      const token = String(req.headers['asaas-access-token'] || '');
      const bruto = await lerCorpo(req, 1024 * 1024);
      let ev; try { ev = JSON.parse(bruto.toString('utf8')); } catch { return json(res, 400, { ok: false }); }
      const r = await transacao(async (pos) => {
        const ctx = ctxSistema(pos);
        const cfg = (await db.ConfiguracaoEmpresa.filter({ empresa_id }))[0];
        if (!token || !cfg?.asaas_webhook_hash) return { status: 401 };
        const a = Buffer.from(cofre.hash(token)); const b = Buffer.from(cfg.asaas_webhook_hash);
        if (a.length !== b.length || !timingSafeEqual(a, b)) return { status: 401 };
        return { status: 200, data: await processarWebhookAsaasEmpresa(ctx, empresa_id, ev) };
      });
      return json(res, r.status, { ok: r.status === 200, ...(r.data || {}) });
    }
    if (rota === 'POST /webhooks/asaas') {
      if (!asaas.disponivel || !asaas.webhookValido(req.headers['asaas-access-token'])) return json(res, 401, { ok: false });
      const bruto = await lerCorpo(req, 1024 * 1024);
      let ev; try { ev = JSON.parse(bruto.toString('utf8')); } catch { return json(res, 400, { ok: false }); }
      const r = await transacao((pos) => processarWebhookAsaas(ctxSistema(pos), ev));
      return json(res, 200, { ok: true, ...r });
    }

    if (rota === 'POST /api/auth/login' || rota === 'POST /api/auth/cadastro') {
      if (limitar(ip, rota)) return json(res, 429, { ok: false, error: 'Muitas tentativas. Aguarde alguns minutos.' });
      const b = await lerJSON(req);
      const r = await exclusivo(() => (rota.endsWith('login') ? auth.login(b.email, b.senha) : auth.cadastrar(b)));
      if (r.erro) return json(res, rota.endsWith('login') ? 401 : 422, { ok: false, error: r.erro });
      if (r.precisa_2fa) return json(res, 200, { ok: true, data: { precisa_2fa: true, desafio: r.desafio, metodo: r.metodo, destino: r.destino, aviso: r.aviso } });
      return json(res, 200, { ok: true }, { 'Set-Cookie': cookieSessao(r.token, r.expira) });
    }

    if (rota === 'POST /api/auth/2fa/verificar') {
      if (limitar(ip, rota, 30)) return json(res, 429, { ok: false, error: 'Muitas tentativas. Aguarde alguns minutos.' });
      const b = await lerJSON(req);
      const r = await exclusivo(() => auth.verificar2fa(b.desafio, b.codigo));
      if (r.erro) return json(res, 401, { ok: false, error: r.erro });
      return json(res, 200, { ok: true }, { 'Set-Cookie': cookieSessao(r.token, r.expira) });
    }

    if (rota === 'POST /api/auth/2fa/reenviar') {
      if (limitar(ip, rota, 10)) return json(res, 429, { ok: false, error: 'Muitas solicitações. Aguarde alguns minutos.' });
      const b = await lerJSON(req);
      const r = await exclusivo(() => auth.reenviarCodigo(b.desafio));
      if (r.erro) return json(res, 422, { ok: false, error: r.erro });
      return json(res, 200, { ok: true, data: r });
    }

    if (['POST /api/auth/2fa/iniciar', 'POST /api/auth/2fa/ativar', 'POST /api/auth/2fa/desativar'].includes(rota)) {
      const b = await lerJSON(req);
      const s = await exclusivo(() => auth.sessao(lerCookie(req)));
      if (!s) return json(res, 401, { ok: false, error: 'Não autenticado' });
      if (rota.endsWith('desativar')) {
        const perfil = (await exclusivo(() => db.UsuarioPlataforma.filter({ email: s.email })))[0];
        if (exigir2faHS && perfil && PERFIS_HS.includes(perfil.perfil)) return json(res, 403, { ok: false, error: 'A verificação em duas etapas é obrigatória para a equipe Acorly' });
      }
      const r = await exclusivo(() => (rota.endsWith('iniciar') ? auth.iniciar2fa(s.email) : rota.endsWith('ativar') && !rota.endsWith('desativar') ? auth.ativar2fa(s.email, b.codigo) : auth.desativar2fa(s.email, b.senha, b.codigo)));
      if (r.erro) return json(res, 422, { ok: false, error: r.erro });
      return json(res, 200, { ok: true, data: r });
    }

    if (rota === 'POST /api/auth/esqueci') {
      if (limitar(ip, rota, 5)) return json(res, 429, { ok: false, error: 'Muitas solicitações. Aguarde alguns minutos.' });
      const b = await lerJSON(req);
      if (!email.disponivel) return json(res, 200, { ok: true, data: { email_disponivel: false } });
      const e = String(b.email || '').trim().toLowerCase();
      await transacao(async (pos) => {
        const conta = (await db.Conta.filter({ email: e }))[0];
        const perfil = (await db.UsuarioPlataforma.filter({ email: e }))[0];
        if (conta && conta.status !== 'DESATIVADA' && (!perfil || perfil.status === 'ATIVO')) {
          const c = await auth.gerarConvite(e);
          pos.push(() => email.convite(e, c.link, true));
        }
      });
      // Resposta idêntica exista ou não a conta (não revela e-mails cadastrados)
      return json(res, 200, { ok: true, data: { email_disponivel: true } });
    }

    if (rota === 'POST /api/auth/logout') {
      await exclusivo(() => auth.logout(lerCookie(req)));
      return json(res, 200, { ok: true }, { 'Set-Cookie': cookieLimpo });
    }

    if (req.method === 'GET' && url.pathname.startsWith('/api/auth/convite/')) {
      const c = await exclusivo(() => auth.lerConvite(url.pathname.split('/').pop()));
      if (!c) return json(res, 404, { ok: false, error: 'Convite inválido ou expirado' });
      return json(res, 200, { ok: true, data: { email: c.email } });
    }

    if (rota === 'POST /api/auth/convite') {
      if (limitar(ip, rota)) return json(res, 429, { ok: false, error: 'Muitas tentativas.' });
      const b = await lerJSON(req);
      const r = await exclusivo(() => auth.aceitarConvite(b.token, b.senha, b.nome));
      if (r.erro) return json(res, 422, { ok: false, error: r.erro });
      return json(res, 200, { ok: true }, { 'Set-Cookie': cookieSessao(r.token, r.expira) });
    }

    if (rota === 'POST /api/auth/senha') {
      const b = await lerJSON(req);
      const s = await exclusivo(() => auth.sessao(lerCookie(req)));
      if (!s) return json(res, 401, { ok: false, error: 'Não autenticado' });
      const r = await exclusivo(() => auth.trocarSenha(s.email, b.atual, b.nova));
      if (r.erro) return json(res, 422, { ok: false, error: r.erro });
      return json(res, 200, { ok: true }, { 'Set-Cookie': cookieSessao(r.token, r.expira) });
    }

    if (url.pathname.startsWith('/descadastrar/') && (req.method === 'GET' || req.method === 'POST')) {
      const id = descadastro.validar(decodeURIComponent(url.pathname.slice('/descadastrar/'.length)));
      const html = (status, p) => { res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(paginaDescadastro(p)); };
      if (!id) return html(404, { titulo: 'Link inválido', texto: 'Este link não é válido. Se quiser parar de receber e-mails, responda a mensagem pedindo o descadastro.' });
      // GET só mostra a confirmação (leitores de e-mail abrem links sozinhos); o descadastro é feito no POST
      if (req.method === 'GET') return html(200, { titulo: 'Parar de receber e-mails', texto: 'Confirme abaixo para não receber mais e-mails sobre esta cobrança. Os outros meios de contato combinados podem continuar.', botao: 'Não quero mais receber e-mails' });
      await lerCorpo(req, 4096).catch(() => null);
      await transacao(async (pos) => {
        const ctx = ctxSistema(pos);
        const d = await getById(ctx, 'Devedor', id);
        if (d && !d.nao_contatar_email) {
          await alterar(ctx, 'Devedor', d, { nao_contatar_email: true, email_descadastrado_em: new Date().toISOString() }, 'DESCADASTRO_EMAIL');
          await notificar(ctx, d.empresa_id, { perfis: ['ADMIN_EMPRESA'], tipo: 'DESCADASTRO_EMAIL', titulo: 'Devedor pediu para não receber e-mails', mensagem: d.nome, link: `/devedores/${d.id}` });
        }
      });
      return html(200, { titulo: 'Pronto', texto: 'Você não receberá mais e-mails sobre esta cobrança.' });
    }
    if (url.pathname.startsWith('/sair/') && (req.method === 'GET' || req.method === 'POST')) {
      const id = descadastro.validarComercial(decodeURIComponent(url.pathname.slice('/sair/'.length)));
      const html = (status, p) => { res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(paginaDescadastro(p)); };
      if (!id) return html(404, { titulo: 'Link inválido', texto: 'Este link não é válido. Para sair da lista, responda o e-mail pedindo o descadastro.' });
      if (req.method === 'GET') return html(200, { titulo: 'Sair da lista', texto: 'Confirme abaixo para não receber mais e-mails comerciais da Acorly (HS Recuperação de Crédito).', botao: 'Não quero mais receber' });
      await lerCorpo(req, 4096).catch(() => null);
      await transacao((pos) => sairDaListaComercial(ctxSistema(pos), id));
      return html(200, { titulo: 'Pronto', texto: 'Você não receberá mais e-mails comerciais da Acorly.' });
    }
    // Demonstração pública (página única com dados fictícios e regras rodando no navegador)
    if ((req.method === 'GET' || req.method === 'HEAD') && /^\/demonstracao\/?$/.test(url.pathname)) {
      if (req.method === 'GET') {
        const ua = String(req.headers['user-agent'] || '');
        contarVisita(ip, ua, { evento: 'DEMONSTRACAO', pagina: '/demonstracao', origem: classificarOrigem({ utm_source: url.searchParams.get('utm_source'), referrer: req.headers.referer, ua, hostProprio: req.headers.host || '' }), utm_source: url.searchParams.get('utm_source'), utm_campaign: url.searchParams.get('utm_campaign') }).catch(() => {});
      }
      const arq = join(resolve(webDir), 'demonstracao.html');
      if (!existsSync(arq)) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Demonstração indisponível'); }
      res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
      return res.end(req.method === 'HEAD' ? undefined : readFileSync(arq));
    }
    if (rota === 'POST /api/rpc') {
      const b = await lerJSON(req);
      const r = await transacao(async (pos) => {
        const ctx = await contexto(req, pos);
        if (!ctx) return { status: 401, body: { ok: false, error: 'Sessão expirada. Entre novamente.' }, __rollback: true };
        ctx.ip = ip;
        if (ctx.seguranca.exige_2fa && !ctx.seguranca.dois_fatores_ativo && !LIBERADAS_SEM_2FA.has(b.action)) {
          return { status: 403, body: { ok: false, error: 'Ative a verificação em duas etapas para continuar.', details: { codigo: 'EXIGE_2FA' } }, __rollback: true };
        }
        const out = await handle(ctx, b.action, b.payload ?? {});
        if (out.status !== 200) out.__rollback = true;
        else if (b.action === 'meuPerfil') out.body.data.seguranca = { ...ctx.seguranca, email_disponivel: email.disponivel };
        return out;
      });
      return json(res, r.status, r.body);
    }

    if (rota === 'POST /api/upload') {
      const ctxOk = await exclusivo(() => contexto(req));
      if (!ctxOk?.user || ctxOk.user.status !== 'ATIVO') return json(res, 401, { ok: false, error: 'Não autenticado' });
      const buffer = await lerCorpo(req, 10 * 1024 * 1024 + 1);
      const mime = String(req.headers['content-type'] || '').split(';')[0].trim();
      const nome = decodeURIComponent(String(req.headers['x-filename'] || 'arquivo'));
      const r = await exclusivo(() => arquivos.salvar({ buffer, mime, nome, email: ctxOk.authEmail }));
      if (r.erro) return json(res, 422, { ok: false, error: r.erro });
      return json(res, 200, { ok: true, data: r });
    }

    if (req.method === 'GET' && url.pathname.startsWith('/arquivos/')) {
      const f = await exclusivo(() => arquivos.ler(url.pathname.split('/').pop(), url.searchParams.get('exp'), url.searchParams.get('sig')));
      if (!f) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Link inválido ou expirado'); }
      res.writeHead(200, {
        'Content-Type': f.mime, 'Cache-Control': 'private, no-store', 'Content-Security-Policy': "default-src 'none'; sandbox",
        'Content-Disposition': `${['application/pdf', 'image/png', 'image/jpeg', 'image/webp'].includes(f.mime) ? 'inline' : 'attachment'}; filename="${encodeURIComponent(f.nome)}"`,
      });
      return res.end(f.buffer);
    }

    if (url.pathname.startsWith('/api/')) return json(res, 404, { ok: false, error: 'Rota não encontrada' });
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    return servirEstatico(req, res, url.pathname);
  }

  const server = createServer((req, res) => {
    rotear(req, res).catch((e) => {
      if (!e.status && !(e.code && /^(28P01|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|ENETUNREACH|3D000)$/.test(e.code))) console.error('[http]', e);
      if (!res.headersSent) json(res, e.status || 500, { ok: false, error: e.status ? e.message : 'Erro interno' });
      else res.end();
    });
  });

  // Retenção LGPD e limpeza: ao iniciar e a cada 24 h
  let timer = null;
  let timerLembretes = null;
  const agendarRetencao = () => {
    const rodar = () => rodarRetencao().then((r) => { if (r.titulares_anonimizados || r.pagamentos_confirmados_por_decurso) console.log('[retencao]', r); }).catch((e) => console.error('[retencao]', e.code ? `${e.code} (ver mensagem do banco acima)` : e));
    rodar();
    timer = setInterval(rodar, 24 * 3600e3);
    timer.unref();
    // Lembretes (mensalidade, fim do teste, parcelas de acordo): de hora em hora, só em horário comercial
    const lembrar = () => transacao((pos) => rodarLembretes(ctxSistema(pos))).then((r) => { if (r && (r.mensalidade || r.teste || r.parcelas || r.prestacoes || r.campanhas?.enviados || r.sdr?.enviados)) console.log('[lembretes]', r); }).catch((e) => console.error('[lembretes]', e.message));
    // SDR automático: lê a caixa de entrada (respostas aos e-mails comerciais) de hora em hora, a qualquer hora
    const lerCaixa = () => sincronizarCaixa({ caixa: caixaEntrada, transacao, ctxDe: ctxSistema }).then((r) => { if (r && (r.respostas || r.devolvidas || r.nao_quer)) console.log('[sdr] caixa', r); }).catch((e) => console.error('[sdr] caixa', e.message));
    if (caixaEntrada) { setTimeout(lerCaixa, 90e3).unref(); setInterval(lerCaixa, 3600e3).unref(); }
    if (ia && whatsapp.disponivel) setInterval(rodarAtendimento, 5 * 60e3).unref(); // repescagem (falhas de rede)
    if (ia) setInterval(rodarAgente, 5 * 60e3).unref(); // agente de cobrança: repescagem e mensagens que chegaram fora do horário
    if (whatsapp.disponivel) setInterval(baixarMidias, 10 * 60e3).unref(); // mídias que falharam no download
    // Lembretes das reuniões (véspera e 1 hora antes): a cada 10 minutos, a qualquer hora
    const lembrarReunioes = () => transacao((pos) => lembretesReunioes(ctxSistema(pos))).then((r) => { if (r && (r.vespera || r.uma_hora)) console.log('[reunioes]', r); }).catch((e) => console.error('[reunioes]', e.message));
    setInterval(lembrarReunioes, 10 * 60e3).unref();
    // Robô do seu dia: às 7h dos dias úteis, o plano de ligações por e-mail (confere a cada 10 minutos, manda uma vez)
    const planoDia = () => transacao((pos) => enviarPlanoDoDia(ctxSistema(pos))).then((r) => { if (r) console.log('[plano do dia]', r); }).catch((e) => console.error('[plano do dia]', e.message));
    setInterval(planoDia, 10 * 60e3).unref();
    setTimeout(lembrar, 60e3).unref();
    timerLembretes = setInterval(lembrar, 3600e3);
    timerLembretes.unref();
  };
  server.on('close', () => { if (timer) clearInterval(timer); if (timerLembretes) clearInterval(timerLembretes); if (timerAtendimento) clearTimeout(timerAtendimento); if (timerAgente) clearTimeout(timerAgente); });

  /**
   * Primeiro acesso sem terminal (ex.: Render grátis): com SUPERADMIN_EMAIL definido, cria o superadmin,
   * os planos padrão e mostra nos registros (logs) o link para definir a senha. Enquanto a pessoa não
   * criar a senha, um novo link é mostrado a cada inicialização.
   */
  async function primeiroAcesso() {
    const emailAdm = String(env.SUPERADMIN_EMAIL || '').trim().toLowerCase();
    if (!emailAdm) return null;
    const { PLANOS_PADRAO, PLANOS_PADRAO_ANTERIORES, PLANOS_NOMES_ANTERIORES } = await import('../app/actions/comercial.js');
    return exclusivo(async () => {
      let u = (await db.UsuarioPlataforma.filter({ email: emailAdm }))[0];
      if (u && u.perfil !== 'SUPERADMIN_HS') return null;
      if (!u) u = await db.UsuarioPlataforma.create({ nome: env.SUPERADMIN_NOME || 'Administrador Acorly', email: emailAdm, perfil: 'SUPERADMIN_HS', empresa_id: null, status: 'ATIVO', data_criacao: new Date().toISOString() });
      await garantirModelosPadrao(db);
      // Tabela de comissão: quem ficou com a tabela de 2 faixas (10%/15%) volta para a padrão (10/15/20/25% por atraso)
      for (const cfg of await db.ConfiguracaoHS.filter({})) {
        if (JSON.stringify(cfg.comissao_faixas || null) === JSON.stringify(TABELA_DUAS_FAIXAS)) await db.ConfiguracaoHS.update(cfg.id, { comissao_faixas: TABELA_PADRAO });
      }
      const planos = await db.Plano.filter({});
      for (const pl of planos) {
        const novo = PLANOS_NOMES_ANTERIORES[pl.nome];
        if (novo && !planos.some((x) => x.nome === novo)) { await db.Plano.update(pl.id, { nome: novo }); pl.nome = novo; }
        // "API (futura)" deixou de ser anunciado nos planos
        if ((pl.funcionalidades || []).includes('api_futura')) { pl.funcionalidades = pl.funcionalidades.filter((f) => f !== 'api_futura'); await db.Plano.update(pl.id, { funcionalidades: pl.funcionalidades }); }
      }
      for (const p of PLANOS_PADRAO) {
        const atual = planos.find((x) => x.nome === p.nome);
        if (!atual) { await db.Plano.create(p); continue; }
        const naoEditado = (PLANOS_PADRAO_ANTERIORES[p.nome] || []).some((v) => atual.preco_mensal_centavos === v.preco_mensal_centavos && (atual.limite_devedores ?? null) === v.limite_devedores);
        if (naoEditado) await db.Plano.update(atual.id, { preco_mensal_centavos: p.preco_mensal_centavos, limite_devedores: p.limite_devedores, limite_usuarios: p.limite_usuarios, funcionalidades: p.funcionalidades, ordem: p.ordem });
      }
      if ((await db.Conta.filter({ email: emailAdm })).length) return null; // já tem senha
      // Código escolhido pelo dono no ambiente (PRIMEIRO_ACESSO_CODIGO): link previsível, sem precisar dos logs
      const codigo = String(env.PRIMEIRO_ACESSO_CODIGO || '').trim();
      if (codigo && !/^[A-Za-z0-9_-]{16,100}$/.test(codigo)) console.error('[hs] PRIMEIRO_ACESSO_CODIGO ignorado: use de 16 a 100 letras e números, sem espaços.');
      const tokenFixo = /^[A-Za-z0-9_-]{16,100}$/.test(codigo) ? codigo : null;
      // Não cancela links anteriores: o servidor reinicia com frequência (deploys, plano grátis "dormindo")
      const c = await auth.gerarConvite(emailAdm, { invalidarAnteriores: false, tokenFixo });
      console.log(`\n[hs] PRIMEIRO ACESSO do superadmin ${emailAdm}: abra este link para criar a senha (vale 7 dias):\n[hs] ${c.link}\n`);
      return c.link;
    });
  }

  return { server, db, banco, auth, cofre, exclusivo, email, rodarRetencao, agendarRetencao, backupNaNuvem, primeiroAcesso, rodarAtendimento };
}
