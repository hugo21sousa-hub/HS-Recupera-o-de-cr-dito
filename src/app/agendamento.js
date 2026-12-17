// Agendamento online da conversa comercial (como um Calendly, dentro do sistema): a página pública /agendar
// mostra os horários livres da Google Agenda do dono da agenda; quem escolhe um horário ganha o evento com
// link do Google Meet. A IA do WhatsApp oferece os mesmos horários. Lembretes na véspera e 1 hora antes.
import { emailValido, telefoneBR } from '../core/documento.js';
import { find, criar, alterar, exigir } from './context.js';
import { chaves } from './actions/prospects.js';

export const AGENDAMENTO_PADRAO = {
  ativo: false, usuario_id: null, dias: [1, 2, 3, 4, 5], inicio: '09:00', fim: '18:00', pausa_inicio: '12:00', pausa_fim: '13:30',
  duracao: 30, antecedencia_h: 3, dias_frente: 10, titulo: 'Conversa com a Acorly', modelo_whatsapp: '',
};
const OFFSET = '-03:00';
const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const reHora = /^([01]\d|2[0-3]):[0-5]\d$/;
const min = (h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const hh = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const localParaMs = (local) => Date.parse(`${local}:00${OFFSET}`);
const msParaLocal = (ms) => new Date(ms - 3 * 3600e3).toISOString().slice(0, 16);

/** "terça, 08/12 às 10:00" a partir de "2026-12-08T10:00" (horário de Brasília). */
export function quandoTexto(local) {
  const d = new Date(`${local.slice(0, 10)}T12:00:00Z`);
  return `${DIAS[d.getUTCDay()]}, ${local.slice(8, 10)}/${local.slice(5, 7)} às ${local.slice(11, 16)}`;
}

export async function configAgendamento(ctx) {
  const cfg = (await find(ctx, 'ConfiguracaoHS', {}))[0] || await ctx.db.ConfiguracaoHS.create({});
  return { cfg, ag: { ...AGENDAMENTO_PADRAO, ...(cfg.agendamento || {}) } };
}

export function validarAgendamento(ag) {
  exigir(Array.isArray(ag.dias) && ag.dias.length && ag.dias.every((d) => Number.isInteger(d) && d >= 0 && d <= 6), 'Escolha os dias da semana');
  for (const k of ['inicio', 'fim']) exigir(reHora.test(ag[k]), 'Horário inválido (use 09:00)');
  exigir(min(ag.inicio) < min(ag.fim), 'O fim do expediente precisa ser depois do início');
  if (ag.pausa_inicio || ag.pausa_fim) {
    exigir(reHora.test(ag.pausa_inicio || '') && reHora.test(ag.pausa_fim || '') && min(ag.pausa_inicio) < min(ag.pausa_fim), 'Pausa inválida (ex.: 12:00 às 13:30)');
  }
  exigir([15, 20, 30, 45, 60].includes(Number(ag.duracao)), 'Duração inválida');
  exigir(Number(ag.antecedencia_h) >= 0 && Number(ag.antecedencia_h) <= 72, 'Antecedência de 0 a 72 horas');
  exigir(Number(ag.dias_frente) >= 1 && Number(ag.dias_frente) <= 30, 'Mostrar de 1 a 30 dias à frente');
  exigir(String(ag.titulo || '').trim().length >= 3, 'Informe o título da reunião');
  exigir(!ag.modelo_whatsapp || /^[a-z0-9_]{1,512}$/.test(ag.modelo_whatsapp), 'Nome do modelo de WhatsApp inválido (letras minúsculas, números e _)');
}

/**
 * Horários livres nos próximos dias. Sem agenda conectada (ou com o Google fora do ar), devolve ativo: false.
 * `limite` corta a lista (para a IA oferecer só os primeiros).
 */
export async function horariosLivres(ctx, { limite = null } = {}) {
  const { ag } = await configAgendamento(ctx);
  if (!ag.ativo || !ag.usuario_id) return { ativo: false, motivo: 'O agendamento online está desligado.' };
  if (!ctx.googleAgenda?.disponivel) return { ativo: false, motivo: 'A integração com o Google não está configurada no servidor.' };
  const con = (await find(ctx, 'GoogleConexao', { usuario_id: ag.usuario_id }))[0];
  if (!con) return { ativo: false, motivo: 'A Google Agenda do dono do agendamento não está conectada.' };
  const agora = ctx.now().getTime();
  const primeiro = agora + Number(ag.antecedencia_h) * 3600e3;
  const ultimoMs = agora + Number(ag.dias_frente) * 864e5;
  let ocupados;
  try { ocupados = await ctx.googleAgenda.ocupados(con.refresh_cifrado, new Date(agora).toISOString(), new Date(ultimoMs + 864e5).toISOString()); } catch (e) {
    return { ativo: false, motivo: `Não foi possível ler a Google Agenda: ${e.message}` };
  }
  for (const r of await find(ctx, 'Reuniao', { usuario_id: ag.usuario_id })) {
    if (r.status !== 'AGENDADA') continue;
    const ini = Date.parse(r.inicio);
    ocupados.push({ inicio: ini, fim: ini + (r.duracao_min || 30) * 60e3 });
  }
  const dur = Number(ag.duracao);
  const dias = [];
  let total = 0;
  for (let k = 0; k <= Number(ag.dias_frente); k++) {
    const dia = msParaLocal(agora + k * 864e5).slice(0, 10);
    const semana = new Date(`${dia}T12:00:00Z`).getUTCDay();
    if (!ag.dias.includes(semana)) continue;
    const horas = [];
    for (let m = min(ag.inicio); m + dur <= min(ag.fim); m += dur) {
      if (ag.pausa_inicio && m < min(ag.pausa_fim) && m + dur > min(ag.pausa_inicio)) continue;
      const ini = localParaMs(`${dia}T${hh(m)}`), fim = ini + dur * 60e3;
      if (ini < primeiro || ini > ultimoMs) continue;
      if (ocupados.some((o) => ini < o.fim && fim > o.inicio)) continue;
      horas.push(hh(m));
    }
    if (horas.length) { dias.push({ dia, semana: DIAS[semana], horas }); total += horas.length; }
    if (limite && total >= limite) break;
  }
  if (limite) {
    let resta = limite;
    for (const d of dias) { d.horas = d.horas.slice(0, Math.max(0, resta)); resta -= d.horas.length; }
    return { ativo: true, titulo: ag.titulo, duracao: dur, dias: dias.filter((d) => d.horas.length) };
  }
  return { ativo: true, titulo: ag.titulo, duracao: dur, dias };
}

export const listaHorarios = (livres) => (livres?.dias || []).flatMap((d) => d.horas.map((h) => `${d.dia}T${h}`));

const novoToken = () => { const b = new Uint8Array(12); globalThis.crypto.getRandomValues(b); return [...b].map((x) => x.toString(16).padStart(2, '0')).join(''); };

/** Link pessoal de agendamento de um contato da sala de vendas (cria o token na primeira vez). */
export async function tokenAgendamento(ctx, tipo, rec) {
  if (rec.agendar_token) return rec.agendar_token;
  const token = novoToken();
  await ctx.db[tipo === 'LEAD' ? 'Lead' : 'Prospect'].update(rec.id, { agendar_token: token });
  return token;
}

/** Dados do convidado para preencher a página quando o link é pessoal. */
export async function contatoDoToken(ctx, token) {
  if (!/^[a-f0-9]{24}$/.test(String(token || ''))) return null;
  const p = (await find(ctx, 'Prospect', { agendar_token: token }))[0];
  if (p) return { tipo: 'PROSPECT', rec: p, nome: p.contato_nome || '', empresa: p.empresa, email: p.email || '', whatsapp: p.decisor_telefone || p.whatsapp || p.telefone || '', segmento: p.segmento };
  const l = (await find(ctx, 'Lead', { agendar_token: token }))[0];
  if (l) return { tipo: 'LEAD', rec: l, nome: l.decisor_nome || l.nome || '', empresa: l.empresa, email: l.email || '', whatsapp: l.whatsapp || '', segmento: l.segmento };
  return null;
}

async function acharContato(ctx, dados) {
  const ks = new Set(chaves({ email: dados.email, telefone: dados.whatsapp, whatsapp: dados.whatsapp }));
  if (!ks.size) return null;
  const casa = (x) => chaves(x).some((k) => ks.has(k) && !k.startsWith('d:'));
  const l = (await find(ctx, 'Lead', {})).find(casa);
  if (l) return { tipo: 'LEAD', rec: l };
  const p = (await find(ctx, 'Prospect', {})).find(casa);
  return p ? { tipo: 'PROSPECT', rec: p } : null;
}

/**
 * Marca a conversa num horário livre: evento na Google Agenda (com Meet e convite por e-mail), registro da
 * reunião, contato na etapa "Reunião marcada" da sala de vendas e aviso para a equipe.
 */
export async function marcarHorario(ctx, input) {
  const local = String(input.inicio || '');
  exigir(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local), 'Escolha um horário');
  const nome = String(input.nome || '').trim().replace(/\s+/g, ' ').slice(0, 120);
  const empresa = String(input.empresa || '').trim().slice(0, 160);
  const email = String(input.email || '').trim().toLowerCase().slice(0, 160);
  const zap = input.whatsapp ? telefoneBR(input.whatsapp) : null;
  exigir(nome.length >= 2, 'Informe o seu nome');
  if (input.exigir_completo) {
    exigir(empresa.length >= 2, 'Informe o nome da escola, condomínio ou empresa');
    exigir(emailValido(email), 'Informe um e-mail válido para receber o convite');
    exigir(zap, 'Informe um WhatsApp válido, com DDD');
  } else if (email) exigir(emailValido(email), 'E-mail inválido');
  const livres = await horariosLivres(ctx);
  exigir(livres.ativo, 'O agendamento online está indisponível no momento. Fale com a gente pelo WhatsApp.');
  exigir(listaHorarios(livres).includes(local), 'Esse horário acabou de ser ocupado. Escolha outro, por favor.');
  const { ag } = await configAgendamento(ctx);
  const con = (await find(ctx, 'GoogleConexao', { usuario_id: ag.usuario_id }))[0];
  const dur = Number(ag.duracao);
  const fimLocal = msParaLocal(localParaMs(local) + dur * 60e3);

  let contato = input.token ? await contatoDoToken(ctx, input.token) : null;
  if (!contato) contato = await acharContato(ctx, { email, whatsapp: zap ? zap.replace(/^55/, '') : '' });
  const segmento = contato?.rec?.segmento || (['ESCOLA_CURSO', 'ACADEMIA', 'SAUDE', 'CONTABILIDADE', 'CONDOMINIO', 'COOPERATIVA_CREDITO'].includes(input.segmento) ? input.segmento : 'OUTRO');

  const origemTxt = input.origem === 'WHATSAPP_IA' ? 'Marcada pela IA no WhatsApp' : 'Agendada pelo próprio convidado no link';
  const ev = await ctx.googleAgenda.criarEvento(con.refresh_cifrado, {
    titulo: `${ag.titulo}${empresa ? ` · ${empresa}` : ''}`,
    descricao: [origemTxt, `Convidado: ${nome}`, empresa && `Empresa: ${empresa}`, zap && `WhatsApp: +${zap}`, input.observacao && `Observação: ${String(input.observacao).slice(0, 500)}`].filter(Boolean).join('\n'),
    inicioLocal: `${local}:00`, fimLocal: `${fimLocal}:00`, convidados: email ? [email] : [], requestId: novoToken(),
  });

  // Contato: lead existente, contato da sala de vendas ou um lead novo
  let lead_id = null, prospect_id = null;
  const agora = ctx.now().toISOString();
  const inicioISO = new Date(localParaMs(local)).toISOString();
  const venda = { venda_etapa: 'REUNIAO', venda_reuniao_em: inicioISO, venda_proximo: local.slice(0, 10), venda_ultimo_resultado: 'REUNIAO_MARCADA', venda_ultimo_em: agora, venda_tentativas: 0 };
  if (contato?.tipo === 'PROSPECT') {
    prospect_id = contato.rec.id; lead_id = contato.rec.lead_id || null;
    await alterar(ctx, 'Prospect', contato.rec, { ...venda, ...(nome && !contato.rec.contato_nome ? { contato_nome: nome } : {}), ...(email && !contato.rec.email ? { email } : {}) }, 'AGENDAMENTO_ONLINE');
  } else if (contato?.tipo === 'LEAD') {
    lead_id = contato.rec.id;
    await alterar(ctx, 'Lead', contato.rec, { ...venda, ...(contato.rec.status === 'NOVO' ? { status: 'EM_CONTATO' } : {}) }, 'AGENDAMENTO_ONLINE');
  } else {
    const l = await criar(ctx, 'Lead', {
      nome, empresa: empresa || '(a confirmar)', email, whatsapp: zap ? zap.replace(/^55/, '') : '', segmento, status: 'EM_CONTATO', origem: 'AGENDAMENTO',
      recebido_em: agora, observacoes: `${agora.slice(0, 10)}: ${origemTxt.toLowerCase()} para ${quandoTexto(local)}.`, ...venda,
    }, 'RECEBER_LEAD');
    lead_id = l.id;
  }
  const reuniao = await criar(ctx, 'Reuniao', {
    usuario_id: ag.usuario_id, titulo: `${ag.titulo}${empresa ? ` · ${empresa}` : ''}`, descricao: origemTxt, inicio: inicioISO, duracao_min: dur,
    convidado_nome: nome, convidado_email: email, convidado_whatsapp: zap || '', lead_id, prospect_id, empresa,
    link_meet: ev.link_meet, link_evento: ev.link_evento, google_evento_id: ev.id, status: 'AGENDADA', origem: input.origem === 'WHATSAPP_IA' ? 'WHATSAPP_IA' : 'LINK', marcada_em: agora,
  }, 'AGENDAR_REUNIAO');
  await ctx.db.AtividadeVenda.create({
    usuario_id: ag.usuario_id, prospect_id, lead_id, empresa: empresa || contato?.rec?.empresa || nome, segmento, canal: 'REUNIAO', resultado: 'REUNIAO_MARCADA',
    observacao: origemTxt, retorno_em: local.slice(0, 10), reuniao_em: inicioISO, em: agora, dia: msParaLocal(Date.parse(agora)).slice(0, 10),
  });
  await ctx.db.Notificacao.create({
    empresa_id: null, usuario_id: ag.usuario_id, tipo: 'REUNIAO', titulo: `Nova reunião: ${empresa || nome} · ${quandoTexto(local)}`,
    mensagem: `${origemTxt}. ${nome}${email ? ` · ${email}` : ''}${zap ? ` · +${zap}` : ''}`, link: '/hs/vendas', lida: false, data_criacao: agora,
  });
  return { reuniao, link_meet: ev.link_meet, quando: quandoTexto(local), duracao: dur };
}

// ---------- Lembretes ----------
const primeiro = (n) => String(n || '').trim().split(' ')[0];
export function textoLembrete(r, tipo) {
  const local = msParaLocal(Date.parse(r.inicio));
  const ola = primeiro(r.convidado_nome) ? `Olá, ${primeiro(r.convidado_nome)}!` : 'Olá!';
  return tipo === 'VESPERA'
    ? `${ola} Passando para lembrar da nossa conversa de ${r.duracao_min || 30} minutos: ${quandoTexto(local)} (horário de Brasília).${r.link_meet ? `\n\nLink do Google Meet: ${r.link_meet}` : ''}\n\nSe precisar remarcar, é só responder esta mensagem.`
    : `${ola} Nossa conversa começa em 1 hora (${local.slice(11, 16)}, horário de Brasília).${r.link_meet ? ` É só entrar por este link: ${r.link_meet}` : ''}\n\nAté já!`;
}

/** Roda a cada 10 minutos: lembrete na véspera (24 h antes) e 1 hora antes, por e-mail e WhatsApp. */
export async function lembretesReunioes(ctx) {
  const agora = ctx.now().getTime();
  const { ag } = await configAgendamento(ctx);
  const r = { vespera: 0, uma_hora: 0 };
  for (const x of await find(ctx, 'Reuniao', { status: 'AGENDADA' })) {
    const falta = Date.parse(x.inicio) - agora;
    if (falta <= 0) continue;
    let tipo = null;
    if (!x.lembrete_1h_em && falta <= 70 * 60e3) tipo = 'UMA_HORA';
    // Véspera: só para reuniões marcadas com folga (quem marcou para daqui a poucas horas acabou de receber a confirmação)
    else if (!x.lembrete_vespera_em && !x.lembrete_1h_em && falta <= 24 * 3600e3 && falta > 3 * 3600e3 && !(x.marcada_em && agora - Date.parse(x.marcada_em) < 6 * 3600e3)) tipo = 'VESPERA';
    if (!tipo) continue;
    await ctx.db.Reuniao.update(x.id, tipo === 'VESPERA' ? { lembrete_vespera_em: new Date(agora).toISOString() } : { lembrete_1h_em: new Date(agora).toISOString() });
    const texto = textoLembrete(x, tipo);
    const envios = [];
    if (x.convidado_email && ctx.email?.disponivel) {
      envios.push(() => ctx.email.enviar({
        para: x.convidado_email, assunto: tipo === 'VESPERA' ? `Lembrete: nossa conversa ${quandoTexto(msParaLocal(Date.parse(x.inicio)))}` : 'Nossa conversa começa em 1 hora',
        titulo: tipo === 'VESPERA' ? 'Lembrete da nossa conversa' : 'Começa em 1 hora', paragrafos: texto.split('\n\n').filter((p) => !p.startsWith('Link do Google Meet')),
        ...(x.link_meet ? { botao: { texto: 'Entrar no Google Meet', url: x.link_meet } } : {}),
      }));
    }
    if (x.convidado_whatsapp && ctx.whatsapp) {
      const conversa = (await find(ctx, 'ConversaWhatsApp', { telefone: x.convidado_whatsapp }))[0];
      const aberta = conversa?.ultima_cliente_em && agora - Date.parse(conversa.ultima_cliente_em) < 24 * 3600e3;
      if (aberta) envios.push(() => ctx.whatsapp.enviarTexto(x.convidado_whatsapp, texto));
      else if (ag.modelo_whatsapp) envios.push(() => ctx.whatsapp.enviarModelo(x.convidado_whatsapp, ag.modelo_whatsapp, 'pt_BR', [primeiro(x.convidado_nome) || 'tudo bem', quandoTexto(msParaLocal(Date.parse(x.inicio))), x.link_meet || 'link enviado por e-mail']));
    }
    if (tipo === 'UMA_HORA') {
      await ctx.db.Notificacao.create({ empresa_id: null, usuario_id: x.usuario_id, tipo: 'REUNIAO', titulo: `Reunião em 1 hora: ${x.empresa || x.convidado_nome}`, mensagem: x.link_meet || '', link: '/hs/vendas', lida: false, data_criacao: new Date(agora).toISOString() });
    }
    const rodar = () => Promise.all(envios.map((f) => Promise.resolve().then(f).catch((e) => console.error('[lembrete reuniao]', e.message))));
    if (ctx.aposConfirmar) ctx.aposConfirmar.push(rodar); else await rodar();
    r[tipo === 'VESPERA' ? 'vespera' : 'uma_hora']++;
  }
  return r;
}

