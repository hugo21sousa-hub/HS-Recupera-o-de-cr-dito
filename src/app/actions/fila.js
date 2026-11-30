// "Cobrar hoje": a fila do dia de quem cobra. Junta num lugar só o que precisa de ação hoje:
// promessas de pagamento que venceram, retornos agendados, devedores que responderam e ninguém atendeu,
// parcelas de acordo vencendo/atrasadas, cobranças ainda sem contato e as que ficaram sem retorno.
import { isHS, podeAcessarCasoHS } from '../../core/permissions.js';
import { TERMINAIS } from '../../core/caseStatus.js';
import { diasEntre } from '../../core/dates.js';
import { formatBRL } from '../../core/money.js';
import { telefoneBR } from '../../core/documento.js';
import { LIMITE_CONTATOS_DIA } from '../../core/compliance.js';
import { getById, find, alterar, carregarCaso, exigir } from '../context.js';

export const ORDEM_FILA = ['PROMESSA', 'RESPONDEU', 'PARCELA', 'RETORNO', 'SEM_CONTATO', 'SEM_RETORNO'];
const SEM_CONTATO = new Set(['PRONTO_PARA_COBRANCA', 'ATRIBUIDO', 'PRIMEIRO_CONTATO_PENDENTE']);
const DIAS_SEM_RETORNO = 3;
const MAX_POR_GRUPO = 100;
const entrada = (t) => ['RESPOSTA_DEVEDOR'].includes(t.tipo_interacao);

async function casosDaFila(ctx) {
  const u = ctx.user;
  let casos;
  if (!isHS(u)) casos = await find(ctx, 'CasoCobranca', { empresa_id: u.empresa_id, modalidade_cobranca: 'AUTOCONTRATADA' });
  else if (u.perfil === 'OPERADOR_HS') casos = (await find(ctx, 'CasoCobranca', { operador_id: u.id })).filter((c) => podeAcessarCasoHS(u, c));
  else casos = (await find(ctx, 'CasoCobranca', { modalidade_cobranca: 'HS_GERENCIADA' })).filter((c) => c.operador_id && podeAcessarCasoHS(u, c));
  return casos.filter((c) => !TERMINAIS.has(c.status_operacional) && !['SUSPENSO', 'CONTESTACAO', 'AGUARDANDO_VALIDACAO', 'AGUARDANDO_AUTORIZACAO'].includes(c.status_operacional));
}

export async function montarFila(ctx) {
  const hoje = ctx.now().toISOString().slice(0, 10);
  const casos = await casosDaFila(ctx);
  const itens = [];
  const cache = new Map();
  const get = async (ent, id) => { if (!id) return null; const k = ent + id; if (!cache.has(k)) cache.set(k, await getById(ctx, ent, id)); return cache.get(k); };
  for (const c of casos) {
    const [tarefas, inter, pags] = await Promise.all([
      find(ctx, 'Tarefa', { caso_id: c.id, status: 'PENDENTE' }), find(ctx, 'Interacao', { caso_id: c.id }), find(ctx, 'Pagamento', { caso_id: c.id }),
    ]);
    const [dev, div, emp] = await Promise.all([get('Devedor', c.devedor_id), get('Divida', c.divida_id), isHS(ctx.user) ? get('Empresa', c.empresa_id) : null]);
    const contatos_hoje = inter.filter((i) => !entrada(i) && i.tipo_interacao !== 'NOTA_INTERNA' && !i.cancelada && String(i.data_hora).slice(0, 10) === hoje).length;
    const base = {
      caso_id: c.id, devedor_nome: dev?.nome || '—', telefone: dev?.whatsapp || dev?.telefone || '', nao_contatar: !!dev?.nao_contatar, contatos_hoje,
      tem_whatsapp: !dev?.nao_contatar && !!(telefoneBR(dev?.whatsapp) || telefoneBR(dev?.telefone)), tem_email: !dev?.nao_contatar && !dev?.nao_contatar_email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(dev?.email || '')),
      saldo_centavos: div?.saldo_atual_centavos ?? null, status_operacional: c.status_operacional, credor: emp ? emp.nome_fantasia || emp.razao_social : undefined,
    };
    const add = (x) => itens.push({ ...base, ...x, chave: `${x.tipo}:${x.tarefa_id || x.parcela_id || c.id}` });
    // tarefas vencidas ou de hoje (promessas e retornos)
    for (const t of tarefas.filter((t) => String(t.data_prazo).slice(0, 10) <= hoje)) {
      const prazo = String(t.data_prazo).slice(0, 10);
      if (t.tipo === 'PROMESSA') {
        const pago = pags.some((p) => p.created_date >= t.created_date && p.status_confirmacao !== 'REJEITADO');
        add({ tipo: 'PROMESSA', tarefa_id: t.id, data: prazo, atraso_dias: diasEntre(prazo, hoje), texto: t.descricao, pagamento_informado: pago });
      } else add({ tipo: 'RETORNO', tarefa_id: t.id, data: prazo, atraso_dias: diasEntre(prazo, hoje), texto: t.descricao });
    }
    const ordenadas = [...inter].filter((i) => !i.cancelada).sort((a, b) => (a.data_hora < b.data_hora ? -1 : 1));
    const ultima = ordenadas[ordenadas.length - 1];
    const temAgendado = tarefas.length > 0;
    // respondeu e ninguém respondeu de volta
    if (ultima && entrada(ultima) && !temAgendado) {
      add({ tipo: 'RESPONDEU', data: ultima.data_hora.slice(0, 10), atraso_dias: diasEntre(ultima.data_hora.slice(0, 10), hoje), texto: (ultima.resposta || '').slice(0, 160) });
    }
    // parcelas de acordo vencendo hoje ou atrasadas (até 30 dias), sem pagamento informado
    for (const a of (await find(ctx, 'Acordo', { caso_id: c.id })).filter((x) => x.status === 'ATIVO')) {
      for (const p of await find(ctx, 'Parcela', { acordo_id: a.id })) {
        if (!['EM_ABERTO', 'PARCIALMENTE_PAGA'].includes(p.status) || diasEntre(hoje, p.vencimento) > 2) continue; // vence em até 2 dias ou já venceu
        const atraso = diasEntre(p.vencimento, hoje);
        if (atraso > 30 || pags.some((x) => x.parcela_id === p.id && ['INFORMADO', 'EM_CONFIRMACAO'].includes(x.status_confirmacao))) continue;
        add({ tipo: 'PARCELA', parcela_id: p.id, data: p.vencimento, atraso_dias: atraso, texto: `${p.numero === 0 ? 'Entrada' : `Parcela ${p.numero}`} do acordo: ${formatBRL(p.saldo_centavos ?? p.valor_original_centavos)}` });
      }
    }
    const saidas = ordenadas.filter((i) => !entrada(i));
    if (SEM_CONTATO.has(c.status_operacional) && !saidas.length && !temAgendado) {
      add({ tipo: 'SEM_CONTATO', data: String(c.data_inicio || c.data_recebimento || '').slice(0, 10), atraso_dias: c.data_inicio ? diasEntre(c.data_inicio.slice(0, 10), hoje) : 0, texto: 'Ainda não recebeu nenhum contato' });
    } else if (c.status_operacional === 'EM_CONTATO' && !temAgendado && ultima && !entrada(ultima)) {
      const dias = diasEntre(ultima.data_hora.slice(0, 10), hoje);
      if (dias >= DIAS_SEM_RETORNO) add({ tipo: 'SEM_RETORNO', data: ultima.data_hora.slice(0, 10), atraso_dias: dias, texto: `Último contato há ${dias} dias, sem resposta e sem retorno agendado` });
    }
  }
  const grupos = Object.fromEntries(ORDEM_FILA.map((g) => [g, itens.filter((i) => i.tipo === g).sort((a, b) => b.atraso_dias - a.atraso_dias || (b.saldo_centavos || 0) - (a.saldo_centavos || 0)).slice(0, MAX_POR_GRUPO)]));
  return { hoje, total: itens.length, grupos };
}

export const actions = {
  cobrarHoje: {
    perm: 'interacao.registrar',
    async run(ctx, { resumo = false } = {}) {
      const f = await montarFila(ctx);
      const r = { hoje: f.hoje, total: f.total, limite_diario: LIMITE_CONTATOS_DIA, email_cobranca: !!ctx.email?.cobrancaDisponivel, whatsapp_api: !!ctx.whatsapp?.disponivel && isHS(ctx.user), por_tipo: Object.fromEntries(ORDEM_FILA.map((g) => [g, f.grupos[g].length])) };
      if (resumo) return r;
      r.grupos = f.grupos;
      if (!isHS(ctx.user)) {
        // dívidas vencidas que ainda nem entraram em cobrança
        const casos = new Set((await find(ctx, 'CasoCobranca', { empresa_id: ctx.user.empresa_id })).map((c) => c.divida_id));
        const venc = (await find(ctx, 'Divida', { empresa_id: ctx.user.empresa_id })).filter((d) => !casos.has(d.id) && !d.juntada_em && d.data_vencimento < f.hoje && (d.saldo_atual_centavos || 0) > 0 && !['QUITADA', 'CANCELADA'].includes(d.status_financeiro));
        r.vencidas_sem_cobranca = { quantidade: venc.length, valor_centavos: venc.reduce((s, d) => s + (d.saldo_atual_centavos || 0), 0) };
      }
      return r;
    },
  },

  /** Muda a data de uma tarefa da fila (retorno ou promessa) sem precisar abrir o caso. */
  adiarTarefa: {
    perm: 'tarefa.gerenciar',
    async run(ctx, { tarefa_id, data_prazo }) {
      const t = await getById(ctx, 'Tarefa', tarefa_id);
      exigir(t && t.status === 'PENDENTE', 'Tarefa não encontrada');
      await carregarCaso(ctx, t.caso_id);
      exigir(/^\d{4}-\d{2}-\d{2}$/.test(data_prazo || '') && data_prazo >= ctx.now().toISOString().slice(0, 10), 'Escolha uma data a partir de hoje');
      await ctx.db.CasoCobranca.update(t.caso_id, { proxima_atividade: data_prazo });
      return alterar(ctx, 'Tarefa', t, { data_prazo }, 'ADIAR_TAREFA');
    },
  },
};

