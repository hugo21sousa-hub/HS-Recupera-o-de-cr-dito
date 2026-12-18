// Robô do seu dia: todo dia útil às 7h (Brasília) monta a lista de quem ligar primeiro e manda por e-mail
// para o administrador. A mesma lista aparece no topo da Sala de vendas.
// Ordem: reuniões de hoje, quem respondeu com interesse, quem clicou ou abriu o e-mail, conversas do WhatsApp
// esperando você, retornos combinados com quem decide, recepção (no melhor horário) e novos com telefone do decisor.
import { find, notificar } from './context.js';
import { candidatos, foco, prioridade } from './actions/vendas.js';
import { rastreioEmails } from './sdr.js';
import { implantacoesPendentes, dataBR } from './implantacao.js';

const MAX_LIGACOES = 12;
const brasilia = (ms) => new Date(ms - 3 * 3600e3);
const diaBR = (ms) => brasilia(ms).toISOString().slice(0, 10);
const horaBR = (iso) => brasilia(Date.parse(iso)).toISOString().slice(11, 16);
const primeiro = (n) => String(n || '').trim().split(/\s+/)[0] || '';

// Pergunta de abertura por público (a primeira frase da ligação)
function perguntaAbertura(seg) {
  return ({
    CONDOMINIO: 'Vocês têm taxa condominial atrasada',
    COOPERATIVA_CREDITO: 'Vocês têm carteira de crédito em atraso que a equipe não dá conta de cobrar',
    ACADEMIA: 'Todo mês tem aluno atrasando a mensalidade aí',
    SAUDE: 'Vocês parcelam tratamento direto com a clínica',
    CONTABILIDADE: 'Vocês têm clientes que cobram mensalidade e reclamam de atraso',
  })[seg] || 'Todo mês tem família atrasando a mensalidade aí';
}

/** Lista do dia, em ordem de prioridade, com a frase para abrir cada ligação. */
export async function planoDoDia(ctx) {
  const agoraMs = ctx.now().getTime();
  const hoje = diaBR(agoraMs);
  const { segmentos } = await foco(ctx);
  const fila = (await candidatos(ctx, segmentos)).filter((i) => !['PILOTO', 'PERDIDO'].includes(i.etapa));
  const porLead = new Map(fila.filter((i) => i.lead_id).map((i) => [i.lead_id, i]));
  const leads = new Map((await find(ctx, 'Lead', {})).map((l) => [l.id, l]));
  const usados = new Set();
  const ligacoes = [];
  const add = (x) => {
    const k = x.lead_id || `${x.tipo}:${x.id}`;
    if (usados.has(k) || ligacoes.length >= MAX_LIGACOES) return;
    usados.add(k);
    ligacoes.push(x);
  };
  const daFila = (i, motivo, frase) => ({ tipo: i.tipo, id: i.id, lead_id: i.lead_id, empresa: i.empresa, contato: i.decisor_nome || '', telefone: i.decisor_telefone || i.whatsapp || i.telefone || '', melhor_horario: i.melhor_horario || '', motivo, frase });

  // 1. Reuniões de hoje
  const reunioes = (await find(ctx, 'Reuniao', {})).filter((r) => r.inicio && diaBR(Date.parse(r.inicio)) === hoje && r.status !== 'CANCELADA')
    .sort((a, b) => String(a.inicio).localeCompare(String(b.inicio)))
    .map((r) => ({ hora: horaBR(r.inicio), titulo: r.titulo, convidado: r.convidado_nome || '', link: r.link_meet || '' }));

  // 2. Responderam com interesse ou pergunta e ainda não foram tratados
  const respostas = (await find(ctx, 'RespostaComercial', {})).filter((x) => ['INTERESSADO', 'PERGUNTA'].includes(x.classificacao) && !x.tratada_em);
  for (const x of respostas) {
    const l = leads.get(x.lead_id);
    if (!l) continue;
    const i = porLead.get(l.id);
    add({ ...(i ? daFila(i) : { tipo: 'LEAD', id: l.id, lead_id: l.id, empresa: l.empresa, contato: l.decisor_nome || '', telefone: l.whatsapp || '' }),
      motivo: x.classificacao === 'INTERESSADO' ? `Respondeu com interesse: ${x.resumo || ''}`.trim() : `Fez uma pergunta: ${x.resumo || ''}`.trim(),
      frase: `"Oi${l.decisor_nome ? `, ${primeiro(l.decisor_nome)}` : ''}! Aqui é da Acorly, vi a sua resposta ao meu e-mail e preferi te ligar para explicar em 2 minutos."` });
  }

  // 3. Clicaram ou abriram o e-mail e não responderam
  const rastreio = await rastreioEmails(ctx);
  for (const q of rastreio.quentes) {
    const i = porLead.get(q.id);
    add({ ...(i ? daFila(i) : { tipo: 'LEAD', id: q.id, lead_id: q.id, empresa: q.empresa, contato: q.contato, telefone: q.whatsapp }),
      motivo: q.clicou ? 'Clicou no e-mail' : `Abriu o e-mail${q.aberturas > 1 ? ` ${q.aberturas} vezes` : ''}`,
      frase: `"Oi${q.contato ? `, ${primeiro(q.contato)}` : ''}! Te mandei um e-mail sobre ${i?.segmento === 'CONDOMINIO' ? 'as taxas condominiais em atraso' : i?.segmento === 'COOPERATIVA_CREDITO' ? 'as parcelas de crédito em atraso' : i?.segmento === 'SAUDE' ? 'as parcelas dos tratamentos' : i?.segmento === 'CONTABILIDADE' ? 'uma parceria para os clientes do escritório' : 'receber as mensalidades em dia'}. Conseguiu dar uma olhada?"` });
  }

  // 4. WhatsApp: conversas com a equipe em que o cliente escreveu por último
  const conversas = (await find(ctx, 'ConversaWhatsApp', {})).filter((c) => c.status === 'HUMANO' && c.ultima_cliente_em && agoraMs - Date.parse(c.ultima_cliente_em) < 3 * 864e5)
    .map((c) => ({ id: c.id, nome: c.nome_perfil || c.telefone, desde: c.ultima_cliente_em }));

  // 5. Retornos combinados com quem decide (vencidos até hoje)
  const ordenada = fila.filter((i) => !i.proximo || i.proximo <= hoje).sort((a, b) => { const pa = prioridade(a, hoje), pb = prioridade(b, hoje); return pa[0] - pb[0] || pa[1] - pb[1]; });
  for (const i of ordenada.filter((x) => x.etapa === 'DECISOR' || x.etapa === 'REUNIAO')) {
    add(daFila(i, 'Retorno combinado com quem decide', `"Oi${i.decisor_nome ? `, ${primeiro(i.decisor_nome)}` : ''}! Combinamos de conversar hoje. Conseguiu ver o diagnóstico?"`));
  }
  // 6. Recepção: ligar no melhor horário e pedir pela pessoa pelo nome
  for (const i of ordenada.filter((x) => x.etapa === 'RECEPCAO')) {
    add(daFila(i, `Falou com a secretaria${i.melhor_horario ? `: ligar ${i.melhor_horario}` : ''}`, i.decisor_nome ? `"Bom dia! Por favor, a ${primeiro(i.decisor_nome)} está? É o Hugo, da Acorly, ela está me aguardando."` : '"Bom dia! Qual o nome de quem cuida do financeiro e qual o melhor horário para falar com ele?"'));
  }
  // 7. Novos com telefone do decisor
  for (const i of ordenada.filter((x) => x.etapa === 'NOVO' && x.decisor_telefone)) {
    add(daFila(i, 'Novo, com telefone de quem decide', `"Oi${i.decisor_nome ? `, ${primeiro(i.decisor_nome)}` : ''}! ${perguntaAbertura(i.segmento)}?"`));
  }
  // 8. Completa com o resto da fila
  for (const i of ordenada) add(daFila(i, i.etapa === 'TENTANDO' ? `Nova tentativa (${i.tentativas}ª)` : 'Novo contato', `"Oi! ${perguntaAbertura(i.segmento)}?"`));

  return {
    dia: hoje, reunioes, conversas, ligacoes,
    resumo: { fila: ordenada.length, quentes: rastreio.quentes.length, respostas: respostas.length, emails_7d: { enviados: rastreio.enviados, abertos: rastreio.abertos, clicaram: rastreio.clicaram } },
  };
}

/** Às 7h dos dias úteis, uma vez por dia: manda o plano por e-mail para o administrador e deixa um aviso no sistema. */
export async function enviarPlanoDoDia(ctx, { forcar = false } = {}) {
  const agora = brasilia(ctx.now().getTime());
  const hoje = agora.toISOString().slice(0, 10);
  const util = agora.getUTCDay() >= 1 && agora.getUTCDay() <= 5;
  if (!forcar && (!util || agora.getUTCHours() < 7 || agora.getUTCHours() >= 12)) return null;
  const cfg = (await find(ctx, 'ConfiguracaoHS', {}))[0] || await ctx.db.ConfiguracaoHS.create({});
  if (!forcar && cfg.plano_dia_em === hoje) return null;
  await ctx.db.ConfiguracaoHS.update(cfg.id, { plano_dia_em: hoje });
  const p = await planoDoDia(ctx);
  const base = ctx.urlBase || 'https://acorly.com.br';
  const linhas = [];
  if (p.reunioes.length) linhas.push(`REUNIÕES DE HOJE: ${p.reunioes.map((r) => `${r.hora} ${r.convidado || r.titulo}`).join(' · ')}`);
  const impl = await implantacoesPendentes(ctx);
  if (impl.length) linhas.push(`IMPLANTAR WHATSAPP OFICIAL (prazo de 7 dias após a assinatura): ${impl.map((x) => `${x.empresa}: ${x.atrasada ? `ATRASADA desde ${dataBR(x.prazo)}` : `até ${dataBR(x.prazo)} (faltam ${x.faltam} dia${x.faltam === 1 ? '' : 's'})`}`).join(' · ')}`);
  if (p.conversas.length) linhas.push(`WHATSAPP ESPERANDO VOCÊ: ${p.conversas.map((c) => c.nome).join(', ')}`);
  linhas.push(`E-mails dos últimos 7 dias: ${p.resumo.emails_7d.enviados} enviados, ${p.resumo.emails_7d.abertos} abertos, ${p.resumo.emails_7d.clicaram} clicaram.`);
  linhas.push(p.ligacoes.length ? `SUAS ${p.ligacoes.length} LIGAÇÕES DE HOJE, NESTA ORDEM:` : 'Nenhuma ligação na fila hoje: aproveite para visitar escolas ou ligar para contadores.');
  p.ligacoes.forEach((l, k) => linhas.push(`${k + 1}. ${l.empresa}${l.contato ? ` (${l.contato})` : ''}${l.telefone ? ` · ${l.telefone}` : ''}\n   Por quê: ${l.motivo}\n   Abra com: ${l.frase}`));
  linhas.push('Meta do dia: 40 ligações. Uma pergunta só: "vocês têm atraso de quem já saiu?". Se sim, ofereça o diagnóstico ou 15 minutos.');
  const admins = (await find(ctx, 'UsuarioPlataforma', { perfil: 'SUPERADMIN_HS' })).filter((u) => u.status === 'ATIVO' && u.email && !/@hs\.com$/.test(u.email));
  let enviados = 0;
  if (ctx.email?.enviar) {
    for (const u of admins) {
      const ok = await ctx.email.enviar({ para: u.email, assunto: `Seu dia na Acorly: ${p.ligacoes.length} ligações${p.resumo.quentes ? `, ${p.resumo.quentes} quentes` : ''}${p.reunioes.length ? `, ${p.reunioes.length} reunião(ões)` : ''}`, titulo: `Bom dia${u.nome ? `, ${primeiro(u.nome)}` : ''}! Este é o seu plano de hoje`, paragrafos: linhas, botao: { texto: 'Abrir a Sala de vendas', url: `${base}/hs/vendas` } });
      if (ok) enviados++;
    }
  }
  await notificar(ctx, null, { perfis: ['SUPERADMIN_HS'], tipo: 'LEAD', titulo: `Seu plano de hoje: ${p.ligacoes.length} ligações`, mensagem: p.ligacoes.slice(0, 3).map((l) => `${l.empresa} (${l.motivo})`).join(' · ') || 'Fila vazia', link: '/hs/vendas' });
  return { ligacoes: p.ligacoes.length, emails: enviados };
}

export const actions = {
  planoDoDia: { perm: 'lead.gerenciar', run: (ctx) => planoDoDia(ctx) },
};
