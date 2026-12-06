// Agenda do administrador: reuniões com evento na Google Agenda e link do Google Meet gerado na hora,
// e a imagem de capa do painel do superadmin (trocada a qualquer momento).
// A conexão com o Google (ctx.googleAgenda) só existe no servidor; sem ela, a agenda mostra como conectar.
import { getById, find, criar, alterar, exigir } from '../context.js';
import { emailValido, telefoneBR } from '../../core/documento.js';
import { configAgendamento, validarAgendamento, horariosLivres, AGENDAMENTO_PADRAO } from '../agendamento.js';

const PERM = 'config.sistema';
const DURACOES = [15, 30, 45, 60, 90, 120];
const OFFSET = '-03:00'; // Brasília (sem horário de verão)

const conexaoDe = async (ctx) => (await find(ctx, 'GoogleConexao', { usuario_id: ctx.user.id }))[0] || null;
const novoId = () => { const b = new Uint8Array(12); globalThis.crypto.getRandomValues(b); return [...b].map((x) => x.toString(16).padStart(2, '0')).join(''); };
const pad = (n) => String(n).padStart(2, '0');
/** "2026-12-10T14:00" (horário de Brasília) + minutos → mesmo formato. */
function somarMinutosLocal(local, min) {
  const d = new Date(Date.parse(`${local}:00${OFFSET}`) + min * 60e3 - 3 * 3600e3);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}
const dataHoraBR = (local) => { const [d, h] = local.split('T'); return `${d.split('-').reverse().join('/')} às ${h}`; };

export function mensagemReuniao({ nome, titulo, local, duracao, link }) {
  return [
    `Olá${nome ? `, ${String(nome).trim().split(' ')[0]}` : ''}! Nossa reunião está confirmada.`,
    '',
    `${titulo}`,
    `Data: ${dataHoraBR(local)} (horário de Brasília), ${duracao} min`,
    link ? `Link do Google Meet: ${link}` : '',
    '',
    'É só clicar no link no horário. Até lá!',
  ].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n');
}

export const actions = {
  /** Situação da agenda: Google configurado no servidor e conta conectada. */
  statusAgenda: {
    perm: PERM,
    async run(ctx) {
      const c = await conexaoDe(ctx);
      return { google_configurado: !!ctx.googleAgenda?.disponivel, conectado: !!c, email_google: c?.email_google || null, conectado_em: c?.conectado_em || null };
    },
  },

  listarReunioes: {
    perm: PERM,
    async run(ctx, { de, ate, incluir_canceladas = false } = {}) {
      const agora = ctx.now().getTime();
      const ini = de ? Date.parse(`${de}T00:00:00${OFFSET}`) : agora - 7 * 864e5;
      const fim = ate ? Date.parse(`${ate}T23:59:59${OFFSET}`) : agora + 60 * 864e5;
      return (await find(ctx, 'Reuniao', { usuario_id: ctx.user.id }))
        .filter((r) => (incluir_canceladas || r.status !== 'CANCELADA') && Date.parse(r.inicio) >= ini && Date.parse(r.inicio) <= fim)
        .sort((a, b) => (a.inicio < b.inicio ? -1 : 1));
    },
  },

  /** Agenda a reunião: cria o evento na Google Agenda com Meet (e convite por e-mail) e devolve a mensagem pronta. */
  agendarReuniao: {
    perm: PERM,
    async run(ctx, input) {
      const titulo = String(input.titulo || '').trim();
      exigir(titulo, 'Informe o título da reunião');
      exigir(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input.inicio || ''), 'Informe a data e o horário');
      const inicioMs = Date.parse(`${input.inicio}:00${OFFSET}`);
      exigir(Number.isFinite(inicioMs) && inicioMs > ctx.now().getTime() - 5 * 60e3, 'Escolha um horário a partir de agora');
      const duracao = Number(input.duracao_min) || 30;
      exigir(DURACOES.includes(duracao), 'Duração inválida');
      const email = String(input.convidado_email || '').trim().toLowerCase();
      if (email) exigir(emailValido(email), 'E-mail do convidado inválido');
      const zap = input.convidado_whatsapp ? telefoneBR(input.convidado_whatsapp) : null;
      if (input.convidado_whatsapp) exigir(zap, 'WhatsApp do convidado inválido');
      exigir(ctx.googleAgenda?.disponivel, 'A integração com o Google ainda não está configurada no servidor (GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET no Render).');
      const con = await conexaoDe(ctx);
      exigir(con, 'Conecte sua Google Agenda para gerar o link do Meet');
      const fimLocal = somarMinutosLocal(input.inicio, duracao);
      let ev;
      try {
        ev = await ctx.googleAgenda.criarEvento(con.refresh_cifrado, {
          titulo, descricao: [input.descricao, input.convidado_nome && `Convidado: ${input.convidado_nome}`, zap && `WhatsApp: +${zap}`].filter(Boolean).join('\n'),
          inicioLocal: `${input.inicio}:00`, fimLocal: `${fimLocal}:00`, convidados: email ? [email] : [], requestId: novoId(),
        });
      } catch (e) {
        if (e.google_desconectado) await ctx.db.GoogleConexao.delete(con.id);
        throw e;
      }
      const r = await criar(ctx, 'Reuniao', {
        usuario_id: ctx.user.id, titulo, descricao: input.descricao || '', inicio: new Date(inicioMs).toISOString(), duracao_min: duracao,
        convidado_nome: String(input.convidado_nome || '').trim(), convidado_email: email, convidado_whatsapp: zap || '', lead_id: input.lead_id || null,
        link_meet: ev.link_meet, link_evento: ev.link_evento, google_evento_id: ev.id, status: 'AGENDADA',
      }, 'AGENDAR_REUNIAO');
      return { reuniao: r, convite_por_email: !!email, mensagem: mensagemReuniao({ nome: r.convidado_nome, titulo, local: input.inicio, duracao, link: ev.link_meet }) };
    },
  },

  /** Mensagem pronta de uma reunião já agendada (para reenviar). */
  mensagemReuniao: {
    perm: PERM,
    async run(ctx, { id }) {
      const r = await getById(ctx, 'Reuniao', id);
      exigir(r && r.usuario_id === ctx.user.id, 'Reunião não encontrada');
      const local = new Date(Date.parse(r.inicio) - 3 * 3600e3).toISOString().slice(0, 16);
      return { mensagem: mensagemReuniao({ nome: r.convidado_nome, titulo: r.titulo, local, duracao: r.duracao_min, link: r.link_meet }) };
    },
  },

  cancelarReuniao: {
    perm: PERM,
    async run(ctx, { id }) {
      const r = await getById(ctx, 'Reuniao', id);
      exigir(r && r.usuario_id === ctx.user.id, 'Reunião não encontrada');
      exigir(r.status === 'AGENDADA', 'A reunião não está agendada');
      const con = await conexaoDe(ctx);
      if (r.google_evento_id && con && ctx.googleAgenda?.disponivel) await ctx.googleAgenda.cancelarEvento(con.refresh_cifrado, r.google_evento_id, true);
      return alterar(ctx, 'Reuniao', r, { status: 'CANCELADA', cancelada_em: ctx.now().toISOString() }, 'CANCELAR_REUNIAO');
    },
  },

  /** Agendamento online (página pública /agendar): configuração, link e prévia dos horários livres. */
  configuracaoAgendamento: {
    perm: PERM,
    async run(ctx) {
      const { ag } = await configAgendamento(ctx);
      const dono = ag.usuario_id ? await getById(ctx, 'UsuarioPlataforma', ag.usuario_id) : null;
      const livres = ag.ativo ? await horariosLivres(ctx, { limite: 8 }) : null;
      return { ...ag, dono: dono?.nome || null, sou_dono: ag.usuario_id === ctx.user.id, link: `${ctx.urlBase || 'https://acorly.com.br'}/agendar`, previa: livres };
    },
  },

  salvarAgendamento: {
    perm: PERM,
    async run(ctx, input) {
      const { cfg, ag } = await configAgendamento(ctx);
      const novo = { ...AGENDAMENTO_PADRAO, ...ag };
      for (const k of Object.keys(AGENDAMENTO_PADRAO)) if (input[k] !== undefined && k !== 'usuario_id') novo[k] = input[k];
      novo.dias = (novo.dias || []).map(Number);
      novo.duracao = Number(novo.duracao); novo.antecedencia_h = Number(novo.antecedencia_h); novo.dias_frente = Number(novo.dias_frente);
      novo.titulo = String(novo.titulo || '').trim().slice(0, 80); novo.modelo_whatsapp = String(novo.modelo_whatsapp || '').trim();
      novo.ativo = !!novo.ativo;
      validarAgendamento(novo);
      if (novo.ativo) {
        exigir(ctx.googleAgenda?.disponivel, 'A integração com o Google ainda não está configurada no servidor.');
        exigir(await conexaoDe(ctx), 'Conecte a sua Google Agenda antes de ligar o agendamento online');
        novo.usuario_id = ctx.user.id;
      }
      await alterar(ctx, 'ConfiguracaoHS', cfg, { agendamento: novo }, 'SALVAR_AGENDAMENTO');
      return actions.configuracaoAgendamento.run(ctx);
    },
  },

  desconectarGoogle: {
    perm: PERM,
    async run(ctx) {
      const c = await conexaoDe(ctx);
      if (c) await ctx.db.GoogleConexao.delete(c.id);
      return { desconectado: true };
    },
  },

  // ---------- Capa do painel ----------
  capaPainel: {
    perm: 'relatorio.hs',
    async run(ctx) {
      const cfg = (await find(ctx, 'ConfiguracaoHS', {}))[0];
      return { url: cfg?.capa_uri && ctx.files?.signedUrl ? await ctx.files.signedUrl(cfg.capa_uri, 6 * 3600) : null, personalizada: !!cfg?.capa_uri, atualizada_em: cfg?.capa_atualizada_em || null };
    },
  },

  /** Troca a imagem de capa (arquivo enviado antes por /api/upload) ou volta à imagem padrão (sem file_uri). */
  salvarCapaPainel: {
    perm: PERM,
    async run(ctx, { file_uri }) {
      const cfg = (await find(ctx, 'ConfiguracaoHS', {}))[0] || await ctx.db.ConfiguracaoHS.create({});
      if (file_uri) {
        if (ctx.files?.reivindicar) exigir(await ctx.files.reivindicar(file_uri, ctx.authEmail), 'Imagem inválida ou já usada. Envie de novo.');
        let meta = null;
        try { meta = (await ctx.db.Arquivo.filter({ file_uri }))[0] || null; } catch { meta = null; } // tabela de arquivos só existe no servidor
        exigir(!meta || /^image\/(png|jpeg|webp)$/.test(meta.mime), 'Use uma imagem PNG, JPG ou WEBP');
      }
      await alterar(ctx, 'ConfiguracaoHS', cfg, { capa_uri: file_uri || null, capa_atualizada_em: ctx.now().toISOString() }, 'TROCAR_CAPA_PAINEL');
      return actions.capaPainel.run(ctx);
    },
  },
};
