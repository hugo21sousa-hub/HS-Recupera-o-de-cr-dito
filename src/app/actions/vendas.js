// Sala de vendas (prospecção ativa do superadmin/equipe comercial): fila de ligações do dia, registro do
// resultado de cada contato, metas diárias e funil. Foco dos primeiros meses: escolas e condomínios.
import { nomePessoa } from '../marca.js';
import { emailValido, somenteDigitos } from '../../core/documento.js';
import { AccessError, getById, find, criar, alterar, exigir } from '../context.js';
import { marcarAbordado, chaves } from './prospects.js';
import { tokenAgendamento } from '../agendamento.js';

const PERM = 'lead.gerenciar';
export const SEGMENTOS_VENDAS = ['ESCOLA_CURSO', 'ACADEMIA', 'SAUDE', 'CONTABILIDADE', 'CONDOMINIO', 'COOPERATIVA_CREDITO'];
const SEGMENTOS_ANTIGOS = ['ESCOLA_CURSO', 'CONDOMINIO', 'COOPERATIVA_CREDITO'];
export const METAS_PADRAO = { ligacoes: 60, decisores: 15, reunioes: 3, pilotos: 1 };
const RESULTADOS = ['NAO_ATENDEU', 'NUMERO_ERRADO', 'FALOU_RECEPCAO', 'MENSAGEM_ENVIADA', 'DECISOR_RETORNAR', 'DECISOR_SEM_INTERESSE', 'REUNIAO_MARCADA', 'REUNIAO_FEITA', 'PILOTO_FECHADO', 'PERDIDO'];
const CANAIS = ['LIGACAO', 'WHATSAPP', 'VISITA', 'EMAIL', 'REUNIAO'];
const COM_DECISOR = new Set(['DECISOR_RETORNAR', 'DECISOR_SEM_INTERESSE', 'REUNIAO_MARCADA', 'REUNIAO_FEITA', 'PILOTO_FECHADO']);
const FECHADAS = new Set(['PILOTO', 'PERDIDO']);
const MAX_TENTATIVAS = 6;
const MAX_FILA = 120;

const diaBR = (ms) => new Date(ms - 3 * 3600e3).toISOString().slice(0, 10);
/** Soma dias úteis (pula sábado e domingo). */
export function diaUtil(dia, n = 1) {
  const d = new Date(`${dia}T12:00:00Z`);
  let falta = n;
  while (falta > 0) { d.setUTCDate(d.getUTCDate() + 1); if (![0, 6].includes(d.getUTCDay())) falta--; }
  return d.toISOString().slice(0, 10);
}
const fone = (v) => { const d = somenteDigitos(v); return d.length >= 10 && d.length <= 13 ? d : ''; };
const t = (v, max) => String(v ?? '').trim().slice(0, max);

async function config(ctx) {
  return (await find(ctx, 'ConfiguracaoHS', {}))[0] || ctx.db.ConfiguracaoHS.create({});
}
export async function foco(ctx) {
  const c = await config(ctx);
  let segs = (c.vendas_segmentos || []).filter((x) => SEGMENTOS_VENDAS.includes(x));
  // quem tinha marcado todos os públicos antigos passa a ver também os novos
  if (segs.length === SEGMENTOS_ANTIGOS.length && SEGMENTOS_ANTIGOS.every((x) => segs.includes(x))) segs = SEGMENTOS_VENDAS;
  return { cfg: c, segmentos: segs.length ? segs : SEGMENTOS_VENDAS, metas: { ...METAS_PADRAO, ...(c.vendas_metas || {}) } };
}

/** Item da fila, no mesmo formato para contatos da busca (Prospect) e pedidos do site (Lead). */
function item(tipo, x) {
  const p = tipo === 'PROSPECT';
  return {
    tipo, id: x.id, empresa: x.empresa, segmento: x.segmento, cidade: [x.bairro, x.cidade].filter(Boolean).join(' · ') || x.cidade || '',
    telefone: p ? x.telefone || '' : '', whatsapp: x.whatsapp || '', email: x.email || '', site: x.site || '',
    decisor_nome: p ? x.contato_nome || '' : x.decisor_nome || x.nome || '', decisor_cargo: p ? x.contato_cargo || '' : x.decisor_cargo || '',
    decisor_telefone: x.decisor_telefone || (p ? '' : fone(x.decisor_contato)) || '', melhor_horario: x.melhor_horario || '',
    etapa: x.venda_etapa || 'NOVO', tentativas: x.venda_tentativas || 0, proximo: x.venda_proximo || null, ultimo_resultado: x.venda_ultimo_resultado || null,
    ultimo_em: x.venda_ultimo_em || null, reuniao_em: x.venda_reuniao_em || null, observacao: p ? x.observacao || '' : x.mensagem || '',
    origem: p ? (x.origem === 'BUSCA_DIARIA' ? 'Busca diária' : 'Cadastro manual') : 'Pediu diagnóstico no site',
    valor_aberto_centavos: p ? null : x.valor_aberto_centavos || null, lead_id: p ? x.lead_id || null : x.id, agendar_token: x.agendar_token || null,
  };
}

export async function candidatos(ctx, segmentos) {
  const prospects = (await find(ctx, 'Prospect', {})).filter((x) => segmentos.includes(x.segmento) && x.status !== 'DESCARTADO');
  const leads = (await find(ctx, 'Lead', {})).filter((x) => segmentos.includes(x.segmento) && x.origem !== 'PROSPECCAO' && ['NOVO', 'EM_CONTATO', 'DIAGNOSTICO_ENVIADO'].includes(x.status));
  return [...prospects.map((x) => item('PROSPECT', x)), ...leads.map((x) => item('LEAD', x))].filter((i) => i.telefone || i.whatsapp || i.decisor_telefone || i.email);
}

/** Ordem da fila: retornos combinados com quem decide, pedidos do site, quem já atendeu, tentativas, novos. */
export function prioridade(i, hoje) {
  const atrasado = i.proximo && i.proximo < hoje ? 0 : 1;
  if (i.etapa === 'DECISOR' || i.etapa === 'REUNIAO') return [0, atrasado];
  if (i.tipo === 'LEAD' && i.etapa === 'NOVO') return [1, 0];
  if (i.etapa === 'RECEPCAO') return [2, atrasado];
  if (i.etapa === 'TENTANDO') return [3, i.tentativas];
  return [4, 0];
}

async function registro(ctx, tipo, id) {
  exigir(['PROSPECT', 'LEAD'].includes(tipo), 'Contato inválido');
  const x = await getById(ctx, tipo === 'PROSPECT' ? 'Prospect' : 'Lead', id);
  if (!x) throw new AccessError('Contato não encontrado', 404);
  return x;
}

/**
 * Robô da secretária: recado pronto para a recepção repassar a quem decide (WhatsApp).
 * A secretária não decide, mas repassa: o link do diagnóstico e o da agenda chegam ao dono sem depender de outra ligação.
 */
export function recadoSecretaria(it, { vendedor, link_agendar = 'https://acorly.com.br/agendar' } = {}) {
  const quem = it.decisor_nome ? `${it.decisor_nome}${it.decisor_cargo ? ` (${it.decisor_cargo})` : ''}` : it.segmento === 'CONDOMINIO' ? 'o síndico ou a administração' : it.segmento === 'COOPERATIVA_CREDITO' ? 'a diretoria (financeira ou executiva)' : it.segmento === 'ACADEMIA' ? 'o(a) dono(a) da academia' : it.segmento === 'SAUDE' ? 'o(a) responsável pela clínica ou pelo administrativo' : it.segmento === 'CONTABILIDADE' ? 'o(a) sócio(a) do escritório' : 'a direção';
  const oque = it.segmento === 'COOPERATIVA_CREDITO'
    ? 'Ajudamos cooperativas de crédito a recuperar parcelas de empréstimos e financiamentos em atraso, com mensagens cordiais em nome da cooperativa, preservando o relacionamento com o cooperado. O pagamento cai direto na conta da cooperativa.'
    : it.segmento === 'ACADEMIA'
    ? 'Ajudamos academias e estúdios a receber as mensalidades em dia: cada aluno recebe um lembrete com Pix no WhatsApp da academia antes de vencer, sem o dono precisar cobrar aluno por aluno. O pagamento cai direto na conta da academia.'
    : it.segmento === 'SAUDE'
    ? 'Ajudamos clínicas a receber as parcelas dos tratamentos em dia: cada paciente recebe um lembrete com Pix no WhatsApp da clínica antes de vencer (só parcela e vencimento, nunca o tratamento). O pagamento cai direto na conta da clínica.'
    : it.segmento === 'CONTABILIDADE'
    ? 'Ajudamos escritórios de contabilidade a receber os honorários em dia: cada cliente do escritório recebe um lembrete com Pix no WhatsApp do escritório antes de vencer, sem ninguém precisar cobrar cliente por cliente. O pagamento cai direto na conta do escritório.'
    : it.segmento === 'CONDOMINIO'
    ? 'Ajudamos condomínios a recuperar taxas condominiais em atraso, com mensagens cordiais em nome do condomínio, sem o síndico precisar cobrar vizinho. O pagamento cai direto na conta do condomínio.'
    : 'Ajudamos escolas e cursos a recuperar mensalidades em atraso, principalmente de famílias que já saíram, com mensagens cordiais em nome da escola. O pagamento cai direto na conta da escola.';
  return [
    `Olá! Aqui é ${nomePessoa(vendedor)}, da Acorly Recuperação de Crédito. Obrigado pela atenção agora há pouco!`,
    '',
    `Como combinamos, segue o recado para ${quem}:`,
    '',
    `${oque} A Acorly também lembra cada cliente no WhatsApp antes do vencimento, e quem atrasar a nossa equipe cobra, com comissão só sobre o que for recuperado. Dá para testar grátis por 7 dias.`,
    '',
    '👉 Diagnóstico grátis e anônimo (só valor e vencimento, sem nomes): https://acorly.com.br/diagnostico',
    `👉 Ou escolha 15 minutos para conversarmos: ${link_agendar}`,
    '',
    'Pode repassar, por favor? Muito obrigado!',
  ].join('\n');
}

export const actions = {
  /** Tudo da sala de vendas: metas do dia, fila de ligações, reuniões marcadas, semana e funil. */
  salaDeVendas: {
    perm: PERM,
    async run(ctx, { segmento = null } = {}) {
      const { segmentos, metas } = await foco(ctx);
      const segs = segmento && segmentos.includes(segmento) ? [segmento] : segmentos;
      const agoraMs = ctx.now().getTime();
      const hoje = diaBR(agoraMs);
      const todos = await candidatos(ctx, segs);
      const abertos = todos.filter((i) => !FECHADAS.has(i.etapa));
      const fila = abertos.filter((i) => !i.proximo || i.proximo <= hoje)
        .sort((a, b) => { const pa = prioridade(a, hoje), pb = prioridade(b, hoje); return pa[0] - pb[0] || pa[1] - pb[1] || String(a.empresa).localeCompare(String(b.empresa)); });
      const reunioes = todos.filter((i) => i.etapa === 'REUNIAO' && i.reuniao_em && Date.parse(i.reuniao_em) > agoraMs - 12 * 3600e3)
        .sort((a, b) => (a.reuniao_em < b.reuniao_em ? -1 : 1));

      const semanaIni = diaBR(agoraMs - 6 * 864e5);
      const ativ = (await find(ctx, 'AtividadeVenda', {})).filter((a) => a.dia >= semanaIni);
      const contar = (lista) => ({
        ligacoes: lista.filter((a) => a.canal === 'LIGACAO').length,
        whatsapps: lista.filter((a) => a.canal === 'WHATSAPP').length,
        decisores: lista.filter((a) => COM_DECISOR.has(a.resultado)).length,
        reunioes: lista.filter((a) => a.resultado === 'REUNIAO_MARCADA').length,
        pilotos: lista.filter((a) => a.resultado === 'PILOTO_FECHADO').length,
      });
      const deHoje = ativ.filter((a) => a.dia === hoje);
      const semana = [];
      for (let k = 6; k >= 0; k--) { const dia = diaBR(agoraMs - k * 864e5); semana.push({ dia, ...contar(ativ.filter((a) => a.dia === dia)) }); }

      const funil = Object.fromEntries(['NOVO', 'TENTANDO', 'RECEPCAO', 'DECISOR', 'REUNIAO', 'PILOTO', 'PERDIDO'].map((e) => [e, todos.filter((i) => i.etapa === e).length]));
      const porSegmento = Object.fromEntries(segmentos.map((s) => [s, abertos.filter((i) => i.segmento === s).length]));
      const filaHoje = fila.slice(0, MAX_FILA);
      const base = ctx.urlBase || 'https://acorly.com.br';
      for (const i of [...filaHoje, ...reunioes]) {
        if (!i.agendar_token) i.agendar_token = await tokenAgendamento(ctx, i.tipo, { id: i.id });
        i.agendar_link = `${base}/agendar/${i.agendar_token}`;
      }
      return {
        hoje, segmentos, metas, feito_hoje: contar(deHoje), feito_meu: contar(deHoje.filter((a) => a.usuario_id === ctx.user.id)),
        fila: filaHoje, fila_total: fila.length, agendados_depois: abertos.length - fila.length,
        reunioes, semana, funil, por_segmento: porSegmento,
        sem_contatos: abertos.length === 0,
      };
    },
  },

  /** Registra o resultado de um contato e calcula o próximo passo (data de retorno e etapa). */
  registrarAtividadeVenda: {
    perm: PERM,
    async run(ctx, input) {
      const { tipo, id } = input;
      const canal = input.canal || 'LIGACAO';
      const resultado = input.resultado;
      exigir(CANAIS.includes(canal), 'Canal inválido');
      exigir(RESULTADOS.includes(resultado), 'Escolha o resultado do contato');
      let x = await registro(ctx, tipo, id);
      const agora = ctx.now();
      const hoje = diaBR(agora.getTime());
      const retorno = input.retorno_em ? String(input.retorno_em).slice(0, 10) : null;
      if (retorno) exigir(/^\d{4}-\d{2}-\d{2}$/.test(retorno) && retorno >= hoje, 'Data de retorno inválida');
      let reuniao = null;
      if (resultado === 'REUNIAO_MARCADA') {
        exigir(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input.reuniao_em || ''), 'Informe o dia e o horário da reunião');
        const ms = Date.parse(`${input.reuniao_em}:00-03:00`);
        exigir(Number.isFinite(ms) && ms > agora.getTime() - 3600e3, 'A reunião precisa ser de agora em diante');
        reuniao = new Date(ms).toISOString();
      }
      if (resultado === 'DECISOR_RETORNAR') exigir(retorno, 'Quando ligar de novo? Informe a data de retorno');
      const observacao = t(input.observacao, 1000);
      const tentativas = (x.venda_tentativas || 0) + (['NAO_ATENDEU', 'MENSAGEM_ENVIADA'].includes(resultado) ? 1 : 0);

      // Próxima etapa e data
      let etapa = x.venda_etapa || 'NOVO';
      let proximo = retorno;
      let motivo = null;
      switch (resultado) {
        case 'NAO_ATENDEU':
          etapa = ['NOVO', 'TENTANDO'].includes(etapa) ? 'TENTANDO' : etapa;
          if (etapa === 'TENTANDO' && tentativas >= MAX_TENTATIVAS) { etapa = 'PERDIDO'; motivo = `Sem resposta depois de ${tentativas} tentativas`; }
          proximo ||= diaUtil(hoje, 1);
          break;
        case 'MENSAGEM_ENVIADA': etapa = ['NOVO'].includes(etapa) ? 'TENTANDO' : etapa; proximo ||= diaUtil(hoje, 2); break;
        case 'NUMERO_ERRADO': etapa = 'PERDIDO'; motivo = 'Telefone errado'; break;
        case 'FALOU_RECEPCAO': etapa = ['NOVO', 'TENTANDO'].includes(etapa) ? 'RECEPCAO' : etapa; proximo ||= diaUtil(hoje, 1); break;
        case 'DECISOR_RETORNAR': etapa = 'DECISOR'; break;
        case 'DECISOR_SEM_INTERESSE': etapa = 'PERDIDO'; motivo = observacao || 'Sem interesse agora'; proximo = null; break;
        case 'REUNIAO_MARCADA': etapa = 'REUNIAO'; proximo = diaBR(Date.parse(reuniao)); break;
        case 'REUNIAO_FEITA': etapa = 'DECISOR'; proximo ||= diaUtil(hoje, 1); break;
        case 'PILOTO_FECHADO': etapa = 'PILOTO'; proximo = null; break;
        case 'PERDIDO': etapa = 'PERDIDO'; motivo = observacao || 'Não seguiu'; proximo = null; break;
        default: break;
      }

      const patch = {
        venda_etapa: etapa, venda_tentativas: COM_DECISOR.has(resultado) || resultado === 'FALOU_RECEPCAO' ? 0 : tentativas, venda_proximo: FECHADAS.has(etapa) ? null : proximo,
        venda_ultimo_resultado: resultado, venda_ultimo_em: agora.toISOString(), venda_motivo_perda: motivo,
      };
      if (reuniao) patch.venda_reuniao_em = reuniao;
      if (input.melhor_horario !== undefined) patch.melhor_horario = t(input.melhor_horario, 80);
      if (input.decisor_telefone !== undefined) { const f = fone(input.decisor_telefone); exigir(!input.decisor_telefone || f, 'Telefone de quem decide inválido'); patch.decisor_telefone = f; }
      if (tipo === 'PROSPECT') {
        if (input.decisor_nome !== undefined) patch.contato_nome = t(input.decisor_nome, 120);
        if (input.decisor_cargo !== undefined) patch.contato_cargo = t(input.decisor_cargo, 80);
        if (input.email !== undefined && t(input.email, 160)) { exigir(emailValido(t(input.email, 160).toLowerCase()), 'E-mail inválido'); patch.email = t(input.email, 160).toLowerCase(); }
      } else {
        if (input.decisor_nome !== undefined) patch.decisor_nome = t(input.decisor_nome, 120);
        if (input.decisor_cargo !== undefined) patch.decisor_cargo = t(input.decisor_cargo, 80);
        if (patch.decisor_telefone) patch.decisor_contato = patch.decisor_telefone;
      }
      x = await alterar(ctx, tipo === 'PROSPECT' ? 'Prospect' : 'Lead', x, patch, 'ATIVIDADE_VENDA');

      // Primeira conversa (ou WhatsApp) com um contato da busca: vira lead, como na Lista do dia
      let leadId = tipo === 'LEAD' ? x.id : x.lead_id || null;
      if (tipo === 'PROSPECT' && x.status === 'A_ABORDAR' && !['NAO_ATENDEU', 'NUMERO_ERRADO'].includes(resultado)) {
        const lead = await marcarAbordado(ctx, x, { canal: canal === 'WHATSAPP' ? 'WHATSAPP' : canal === 'EMAIL' ? 'EMAIL' : 'TELEFONE', observacao: observacao || rotuloResultado(resultado) });
        leadId = lead.id;
      }
      if (leadId) {
        const lead = await getById(ctx, 'Lead', leadId);
        const novo = resultado === 'PILOTO_FECHADO' ? 'CONVERTIDO' : FECHADAS.has(etapa) ? 'PERDIDO' : lead?.status === 'NOVO' && resultado !== 'NAO_ATENDEU' ? 'EM_CONTATO' : null;
        const nota = `${hoje}: ${rotuloResultado(resultado)}${observacao ? ` — ${observacao}` : ''}`;
        if (lead) await alterar(ctx, 'Lead', lead, { ...(novo && novo !== lead.status ? { status: novo } : {}), observacoes: `${lead.observacoes ? `${lead.observacoes}\n` : ''}${nota}` }, 'ATUALIZAR_LEAD');
      }

      await criar(ctx, 'AtividadeVenda', {
        usuario_id: ctx.user.id, prospect_id: tipo === 'PROSPECT' ? x.id : null, lead_id: leadId, empresa: x.empresa, segmento: x.segmento,
        canal, resultado, observacao, retorno_em: patch.venda_proximo, reuniao_em: reuniao, em: agora.toISOString(), dia: hoje,
      }, 'REGISTRAR_ATIVIDADE_VENDA');
      const it = item(tipo, x);
      let recado = null;
      if (resultado === 'FALOU_RECEPCAO') {
        const destino = it.whatsapp || it.telefone || '';
        const tk = x.agendar_token || await tokenAgendamento(ctx, tipo, { id: x.id });
        recado = { destino, texto: recadoSecretaria(it, { vendedor: ctx.user.nome, link_agendar: `${ctx.urlBase || 'https://acorly.com.br'}/agendar/${tk}` }) };
      }
      return { item: it, etapa, proximo: patch.venda_proximo, recado };
    },
  },

  /** Histórico de contatos de uma empresa na sala de vendas. */
  historicoVenda: {
    perm: PERM,
    async run(ctx, { tipo, id }) {
      const x = await registro(ctx, tipo, id);
      const leadId = tipo === 'LEAD' ? x.id : x.lead_id;
      const todas = await find(ctx, 'AtividadeVenda', {});
      const usuarios = new Map((await find(ctx, 'UsuarioPlataforma', {})).map((u) => [u.id, u.nome]));
      return todas.filter((a) => (tipo === 'PROSPECT' && a.prospect_id === x.id) || (leadId && a.lead_id === leadId))
        .sort((a, b) => (a.em < b.em ? 1 : -1)).map((a) => ({ ...a, usuario: usuarios.get(a.usuario_id) || '—' }));
    },
  },

  /** Cadastro rápido de uma escola ou condomínio para ligar (lista própria, indicação, visita). */
  adicionarContatoVenda: {
    perm: PERM,
    async run(ctx, input) {
      const { segmentos } = await foco(ctx);
      const p = {
        empresa: t(input.empresa, 160), segmento: segmentos.includes(input.segmento) ? input.segmento : segmentos[0], cidade: t(input.cidade, 80), bairro: t(input.bairro, 80),
        telefone: fone(input.telefone), whatsapp: fone(input.whatsapp), email: t(input.email, 160).toLowerCase(), contato_nome: t(input.contato_nome, 120), contato_cargo: t(input.contato_cargo, 80),
        observacao: t(input.observacao, 500), site: /^https:\/\//.test(t(input.site, 300)) ? t(input.site, 300) : '',
      };
      exigir(p.empresa.length >= 2, 'Informe o nome da escola ou do condomínio');
      exigir(p.telefone || p.whatsapp, 'Informe um telefone ou WhatsApp');
      if (p.email) exigir(emailValido(p.email), 'E-mail inválido');
      const conhecidos = new Set();
      for (const x of [...await find(ctx, 'Prospect', {}), ...await find(ctx, 'Lead', {})]) for (const k of chaves(x)) conhecidos.add(k);
      exigir(!chaves(p).some((k) => conhecidos.has(k)), 'Este contato já está cadastrado (mesmo telefone, e-mail ou site)');
      const novo = await criar(ctx, 'Prospect', {
        ...p, status: 'A_ABORDAR', origem: 'MANUAL', fonte_url: 'cadastro manual na sala de vendas', lote: diaBR(ctx.now().getTime()), encontrado_em: ctx.now().toISOString(), venda_etapa: 'NOVO', venda_tentativas: 0,
      }, 'ADICIONAR_CONTATO_VENDA');
      return item('PROSPECT', novo);
    },
  },

  /** Metas do dia e segmentos em foco (superadmin). */
  salvarMetasVendas: {
    perm: 'config.sistema',
    async run(ctx, { metas = {}, segmentos }) {
      const { cfg, metas: atuais } = await foco(ctx);
      const novas = { ...atuais };
      for (const k of Object.keys(METAS_PADRAO)) {
        if (metas[k] === undefined) continue;
        const v = Number(metas[k]);
        exigir(Number.isInteger(v) && v >= 0 && v <= 1000, 'Metas precisam ser números inteiros de 0 a 1000');
        novas[k] = v;
      }
      const patch = { vendas_metas: novas };
      if (segmentos !== undefined) {
        const segs = (segmentos || []).filter((s) => SEGMENTOS_VENDAS.includes(s));
        exigir(segs.length, 'Escolha ao menos um público');
        patch.vendas_segmentos = segs;
      }
      await alterar(ctx, 'ConfiguracaoHS', cfg, patch, 'SALVAR_METAS_VENDAS');
      return { metas: novas, segmentos: patch.vendas_segmentos || cfg.vendas_segmentos || SEGMENTOS_VENDAS };
    },
  },
};

export function rotuloResultado(r) {
  return {
    NAO_ATENDEU: 'Ligação: não atendeu', NUMERO_ERRADO: 'Telefone errado', FALOU_RECEPCAO: 'Falou com a recepção/secretaria', MENSAGEM_ENVIADA: 'WhatsApp enviado',
    DECISOR_RETORNAR: 'Falou com quem decide: retornar', DECISOR_SEM_INTERESSE: 'Quem decide não teve interesse', REUNIAO_MARCADA: 'Reunião marcada',
    REUNIAO_FEITA: 'Reunião feita', PILOTO_FECHADO: 'Cliente fechado', PERDIDO: 'Não seguiu',
  }[r] || r;
}
