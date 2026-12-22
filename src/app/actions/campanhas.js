// Campanhas de e-mail a partir de planilha: conferência da lista, prévia e envio aos poucos
// (no máximo o limite diário de e-mails comerciais, em lotes de hora em hora no horário comercial).
import { emailValido, somenteDigitos } from '../../core/documento.js';
import { AccessError, ValidationError, getById, find, criar, alterar, exigir, notificar } from '../context.js';
import { enviarComercial, montar, garantirModelos, LIMITE_DIARIO_COMERCIAL } from './prospeccao.js';

export const MAX_DESTINATARIOS = 2000;
export const LOTE_POR_RODADA = 10;
const DIAS_SEM_REPETIR = 30;
const SEGMENTOS = ['ESCOLA_CURSO', 'SAUDE', 'ACADEMIA', 'CONDOMINIO', 'COOPERATIVA_CREDITO', 'VAREJO', 'DISTRIBUIDORA', 'SERVICOS', 'IMOBILIARIA', 'OUTRO'];
const GRATUITOS = /@(gmail|hotmail|outlook|yahoo|live|bol|uol|icloud|terra|ig)\./i;

/** "contato@colegio-sophia.com.br" → "Colegio Sophia" (só para e-mails de domínio próprio). */
export function empresaDoEmail(email) {
  const m = /@([^@\s]+)$/.exec(String(email || '').trim());
  if (!m || GRATUITOS.test(email)) return '';
  return m[1].toLowerCase().replace(/^www\./, '').split('.')[0].split(/[-_]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
}

const ROTULO_SEGMENTO = { escola: 'ESCOLA_CURSO', curso: 'ESCOLA_CURSO', colegio: 'ESCOLA_CURSO', faculdade: 'ESCOLA_CURSO', saude: 'SAUDE', clinica: 'SAUDE', odonto: 'SAUDE', academia: 'ACADEMIA', condominio: 'CONDOMINIO', cooperativa: 'COOPERATIVA_CREDITO', coop: 'COOPERATIVA_CREDITO', varejo: 'VAREJO', loja: 'VAREJO', distribuidora: 'DISTRIBUIDORA', servicos: 'SERVICOS', imobiliaria: 'IMOBILIARIA' };
function segmentoDe(v) {
  const t = String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  if (!t) return '';
  if (SEGMENTOS.includes(t.toUpperCase())) return t.toUpperCase();
  const k = Object.keys(ROTULO_SEGMENTO).find((x) => t.includes(x));
  return k ? ROTULO_SEGMENTO[k] : 'OUTRO';
}

/** Confere a lista: inválidos, repetidos, quem pediu para sair, quem recebeu há pouco e quem já está em outra fila. */
export async function conferirLista(ctx, contatos) {
  exigir(Array.isArray(contatos) && contatos.length, 'A planilha não tem contatos');
  exigir(contatos.length <= MAX_DESTINATARIOS, `Envie no máximo ${MAX_DESTINATARIOS} contatos por campanha`);
  const limite = new Date(ctx.now().getTime() - DIAS_SEM_REPETIR * 864e5).toISOString();
  const leads = await find(ctx, 'Lead', {});
  const bloqueados = new Set(leads.filter((l) => l.nao_receber_comercial).map((l) => String(l.email || '').toLowerCase()));
  const recentes = new Set((await find(ctx, 'EnvioComercial', {})).filter((e) => (e.enviado_em || '') >= limite).map((e) => e.email));
  const ativas = new Set((await find(ctx, 'CampanhaEmail', {})).filter((c) => EM_ABERTO.includes(c.status)).map((c) => c.id));
  const naFila = new Set((await find(ctx, 'CampanhaDestinatario', { status: 'PENDENTE' })).filter((d) => ativas.has(d.campanha_id)).map((d) => d.email));
  const vistos = new Set();
  const validos = [], invalidos = [], ignorados = [];
  contatos.forEach((c, i) => {
    const linha = Number(c?.linha) || i + 2;
    const email = String(c?.email || '').trim().toLowerCase();
    const empresa = String(c?.empresa || '').trim().slice(0, 160) || empresaDoEmail(email);
    if (!emailValido(email)) { invalidos.push({ linha, email: email || '(vazio)', motivo: 'E-mail inválido' }); return; }
    if (!empresa) { invalidos.push({ linha, email, motivo: 'Informe a empresa (e-mail de Gmail, Hotmail etc.)' }); return; }
    let motivo = null;
    if (vistos.has(email)) motivo = 'Repetido na planilha';
    else if (bloqueados.has(email)) motivo = 'Pediu para não receber e-mails da Acorly';
    else if (recentes.has(email)) motivo = `Recebeu e-mail nos últimos ${DIAS_SEM_REPETIR} dias`;
    else if (naFila.has(email)) motivo = 'Já está na fila de outra campanha';
    vistos.add(email);
    if (motivo) { ignorados.push({ linha, email, motivo }); return; }
    validos.push({ email, empresa, nome: String(c?.nome || '').trim().slice(0, 120), segmento: segmentoDe(c?.segmento), whatsapp: somenteDigitos(c?.whatsapp || c?.telefone).slice(0, 13) });
  });
  return { validos, invalidos, ignorados };
}

async function modeloEscolhido(ctx, { modelo_id, assunto, corpo }) {
  await garantirModelos(ctx);
  const m = modelo_id ? await getById(ctx, 'ModeloComercial', modelo_id) : null;
  if (modelo_id && !m) throw new AccessError('Modelo não encontrado', 404);
  const a = String(assunto || m?.assunto || '').trim(), b = String(corpo || m?.corpo || '').trim();
  exigir(a && b, 'Escolha um modelo de e-mail');
  return { modelo_id: m?.id || null, modelo_nome: m?.nome || 'Texto próprio', assunto: a.slice(0, 180), corpo: b.slice(0, 8000) };
}

const EM_ABERTO = ['AGUARDANDO', 'ATIVA', 'PAUSADA'];
// ordem da fila: quando entrou na fila (campanha reativada vai para o fim), senão quando foi criada
const chaveFila = (c) => c.fila_em || c.criada_em || '';
const porCriacao = (a, b) => (chaveFila(a) > chaveFila(b) ? 1 : -1);

/**
 * Fila de campanhas: só uma em andamento por vez (ATIVA ou PAUSADA), na ordem em que foram criadas.
 * As demais ficam AGUARDANDO e a próxima começa sozinha quando a atual termina ou é cancelada.
 */
export async function organizarFila(ctx) {
  const abertas = (await find(ctx, 'CampanhaEmail', {})).filter((c) => EM_ABERTO.includes(c.status)).sort(porCriacao);
  const andamento = abertas.filter((c) => c.status !== 'AGUARDANDO');
  for (const c of andamento.slice(1)) await ctx.db.CampanhaEmail.update(c.id, { status: 'AGUARDANDO' });
  if (andamento[0]) return andamento[0];
  const prox = abertas.find((c) => c.status === 'AGUARDANDO');
  if (!prox) return null;
  const atual = await ctx.db.CampanhaEmail.update(prox.id, { status: 'ATIVA', iniciada_em: ctx.now().toISOString() });
  const anteriores = (await find(ctx, 'CampanhaEmail', {})).filter((c) => ['CONCLUIDA', 'CANCELADA'].includes(c.status));
  if (anteriores.length) await notificar(ctx, null, { perfis: ['SUPERADMIN_HS'], tipo: 'LEAD', titulo: `Campanha começou: ${prox.nome}`, mensagem: 'A campanha anterior terminou e esta entrou em envio.', link: '/hs/leads' });
  return atual && atual.id ? atual : { ...prox, status: 'ATIVA' };
}

const ehLimite = (e) => /^Limite de \d+ e-mails/.test(e?.message || '');
const enviadosHoje = async (ctx) => { const hoje = ctx.now().toISOString().slice(0, 10); return (await find(ctx, 'EnvioComercial', {})).filter((e) => (e.enviado_em || '').slice(0, 10) === hoje).length; };

/** Envia o próximo lote da campanha em andamento (até `max` e-mails, respeitando o limite diário); ao terminar, passa para a próxima da fila. */
export async function processarCampanhas(ctx, { max = LOTE_POR_RODADA } = {}) {
  if (!ctx.email?.comercial) { await organizarFila(ctx); return { enviados: 0, motivo: 'e-mail não configurado' }; }
  let vagas = Math.min(max, LIMITE_DIARIO_COMERCIAL - await enviadosHoje(ctx));
  let enviados = 0, falhas = 0;
  for (let voltas = 0; voltas < 20; voltas++) {
    const c = await organizarFila(ctx);
    if (!c || c.status !== 'ATIVA' || vagas <= 0) break;
    const ctxC = { ...ctx, user: { id: c.criada_por || 'sistema', nome: c.remetente_nome || 'Equipe Acorly', perfil: 'SUPERADMIN_HS', email: 'campanha@acorly' } };
    const fila = (await find(ctx, 'CampanhaDestinatario', { campanha_id: c.id, status: 'PENDENTE' })).sort((a, b) => (a.ordem || 0) - (b.ordem || 0));
    let parar = false;
    for (const d of fila) {
      if (vagas <= 0) break;
      try {
        const r = await enviarComercial(ctxC, { para: d.email, nome: d.nome, empresa: d.empresa, segmento: d.segmento || undefined, whatsapp: d.whatsapp, modelo_id: c.modelo_id || undefined, assunto: c.assunto, corpo: c.corpo, campanha_id: c.id });
        await ctx.db.CampanhaDestinatario.update(d.id, { status: 'ENVIADO', enviado_em: ctx.now().toISOString(), lead_id: r.lead_id, motivo: null });
        enviados++; vagas--;
      } catch (e) {
        if (ehLimite(e)) { parar = true; break; }
        const tent = Number(d.tentativas || 0) + 1;
        const definitivo = e instanceof ValidationError && /não receber|e-mail válido/.test(e.message);
        await ctx.db.CampanhaDestinatario.update(d.id, definitivo ? { status: 'IGNORADO', motivo: e.message, tentativas: tent } : { status: tent >= 3 ? 'FALHA' : 'PENDENTE', motivo: String(e.message || 'Falha no envio').slice(0, 300), tentativas: tent });
        if (!definitivo) { falhas++; vagas--; }
      }
    }
    if (parar) break;
    if ((await find(ctx, 'CampanhaDestinatario', { campanha_id: c.id, status: 'PENDENTE' })).length) break; // ainda tem fila (falhas a tentar de novo ou vagas acabaram)
    await ctx.db.CampanhaEmail.update(c.id, { status: 'CONCLUIDA', concluida_em: ctx.now().toISOString() });
    const ds = await find(ctx, 'CampanhaDestinatario', { campanha_id: c.id });
    const proxima = (await find(ctx, 'CampanhaEmail', { status: 'AGUARDANDO' })).sort(porCriacao)[0];
    await notificar(ctx, null, { perfis: ['SUPERADMIN_HS'], tipo: 'LEAD', titulo: `Campanha concluída: ${c.nome}`, mensagem: `${ds.filter((d) => d.status === 'ENVIADO').length} e-mail(s) enviado(s)${ds.some((d) => d.status === 'FALHA') ? `, ${ds.filter((d) => d.status === 'FALHA').length} com falha` : ''}.${proxima ? ` Próxima da fila: ${proxima.nome}.` : ''}`, link: '/hs/leads' });
  }
  return { enviados, falhas };
}

async function resumo(ctx, c) {
  const ds = await find(ctx, 'CampanhaDestinatario', { campanha_id: c.id });
  const conta = (s) => ds.filter((d) => d.status === s).length;
  const leads = new Set(ds.map((d) => d.lead_id).filter(Boolean));
  const sairam = leads.size ? (await find(ctx, 'Lead', {})).filter((l) => leads.has(l.id) && l.nao_receber_comercial).length : 0;
  const pend = conta('PENDENTE');
  return { ...c, corpo: undefined, posicao_fila: null, enviados: conta('ENVIADO'), pendentes: pend, falhas: conta('FALHA'), ignorados: conta('IGNORADO'), sairam, dias_restantes: Math.ceil(pend / LIMITE_DIARIO_COMERCIAL) };
}


/** Cria a campanha com a lista já conferida e envia o primeiro lote (se não houver outra na frente). */
async function criarCampanhaInterna(ctx, input, lista) {
  const nome = String(input.nome || '').trim().slice(0, 120);
  exigir(nome.length >= 3, 'Dê um nome à campanha');
  exigir(lista.validos.length, 'Nenhum contato válido para enviar');
  const m = await modeloEscolhido(ctx, input);
  const naFrente = (await find(ctx, 'CampanhaEmail', {})).filter((x) => EM_ABERTO.includes(x.status)).length;
  const c = await criar(ctx, 'CampanhaEmail', {
    nome, ...m, remetente_nome: ctx.user.nome || 'Equipe Acorly', criada_por: ctx.user.id, criada_em: ctx.now().toISOString(),
    arquivo_nome: String(input.arquivo_nome || '').slice(0, 160), status: naFrente ? 'AGUARDANDO' : 'ATIVA', total: lista.validos.length, iniciada_em: naFrente ? null : ctx.now().toISOString(),
  }, 'CRIAR_CAMPANHA_EMAIL');
  let ordem = 0;
  for (const v of lista.validos) await ctx.db.CampanhaDestinatario.create({ campanha_id: c.id, ...v, ordem: ordem++, status: 'PENDENTE', tentativas: 0 });
  const lote = naFrente ? { enviados: 0 } : await processarCampanhas(ctx, { max: LOTE_POR_RODADA });
  return { id: c.id, na_fila: lista.validos.length, enviados_agora: lote.enviados, aguardando: !!naFrente, posicao: naFrente + 1, ignorados: lista.ignorados.length, invalidos: lista.invalidos.length };
}

export const actions = {
  /** Confere a planilha e mostra a prévia (nada é enviado). */
  previaCampanha: {
    perm: 'lead.gerenciar',
    async run(ctx, input) {
      const lista = await conferirLista(ctx, input.contatos);
      const m = await modeloEscolhido(ctx, input);
      const amostra = [];
      for (const v of lista.validos.slice(0, 3)) {
        const r = await montar(ctx, { ...v, assunto: m.assunto, corpo: m.corpo }, `${ctx.urlBase || ''}/sair/exemplo`);
        amostra.push({ email: v.email, empresa: v.empresa, assunto: r.assunto, html: r.html });
      }
      const livresHoje = Math.max(0, LIMITE_DIARIO_COMERCIAL - await enviadosHoje(ctx));
      return {
        validos: lista.validos.length, invalidos: lista.invalidos.slice(0, 200), total_invalidos: lista.invalidos.length,
        ignorados: lista.ignorados.slice(0, 200), total_ignorados: lista.ignorados.length, amostra,
        limite_diario: LIMITE_DIARIO_COMERCIAL, livres_hoje: livresHoje,
        dias_estimados: lista.validos.length <= livresHoje ? 1 : 1 + Math.ceil((lista.validos.length - livresHoje) / LIMITE_DIARIO_COMERCIAL),
      };
    },
  },

  /** Cria a campanha com os contatos válidos e envia o primeiro lote. */
  criarCampanha: {
    perm: 'lead.gerenciar',
    async run(ctx, input) {
      return criarCampanhaInterna(ctx, input, await conferirLista(ctx, input.contatos));
    },
  },

  /**
   * Recomeçar uma campanha concluída: cria uma campanha nova com a mesma lista (de preferência com outro modelo, como o de retorno).
   * Ficam de fora quem pediu para sair, quem já virou cliente, recebeu o diagnóstico ou foi descartado, e quem recebeu e-mail há menos de 30 dias.
   * Com previa: true, só mostra quantos vão receber.
   */
  recomecarCampanha: {
    perm: 'lead.gerenciar',
    async run(ctx, input) {
      const c = await getById(ctx, 'CampanhaEmail', input.id);
      if (!c) throw new AccessError('Campanha não encontrada', 404);
      exigir(['CONCLUIDA', 'CANCELADA'].includes(c.status), 'Só dá para recomeçar uma campanha concluída ou cancelada');
      const ds = (await find(ctx, 'CampanhaDestinatario', { campanha_id: c.id })).filter((d) => ['ENVIADO', 'FALHA'].includes(d.status) || (d.status === 'IGNORADO' && d.motivo === 'Campanha cancelada'));
      const leads = await find(ctx, 'Lead', {});
      const avancado = new Set(leads.filter((l) => ['CONVERTIDO', 'PERDIDO', 'DIAGNOSTICO_ENVIADO'].includes(l.status)).map((l) => String(l.email || '').toLowerCase()));
      const fora = [];
      const contatos = [];
      ds.sort((a, b) => (a.ordem || 0) - (b.ordem || 0)).forEach((d, i) => {
        if (avancado.has(d.email)) fora.push({ linha: i + 2, email: d.email, motivo: 'Já virou cliente, recebeu o diagnóstico ou foi descartado' });
        else contatos.push({ email: d.email, nome: d.nome, empresa: d.empresa, segmento: d.segmento, whatsapp: d.whatsapp, linha: i + 2 });
      });
      exigir(contatos.length, 'Ninguém desta campanha pode receber de novo agora');
      const lista = await conferirLista(ctx, contatos);
      lista.ignorados = [...fora, ...lista.ignorados];
      const m = await modeloEscolhido(ctx, { modelo_id: input.modelo_id || c.modelo_id, assunto: input.modelo_id ? undefined : c.assunto, corpo: input.modelo_id ? undefined : c.corpo });
      const recentes = lista.ignorados.filter((x) => /últimos \d+ dias/.test(x.motivo)).length;
      if (input.previa) return { validos: lista.validos.length, ignorados: lista.ignorados.slice(0, 200), total_ignorados: lista.ignorados.length, recentes, dias_sem_repetir: DIAS_SEM_REPETIR, modelo_nome: m.modelo_nome };
      exigir(lista.validos.length, recentes ? `Todos receberam e-mail nos últimos ${DIAS_SEM_REPETIR} dias. Para proteger o seu domínio de cair no spam, recomece depois desse prazo.` : 'Nenhum contato desta campanha pode receber de novo');
      return criarCampanhaInterna(ctx, { ...input, nome: input.nome || `${c.nome} (recomeço)`, modelo_id: input.modelo_id || c.modelo_id, arquivo_nome: c.arquivo_nome, assunto: input.modelo_id ? undefined : c.assunto, corpo: input.modelo_id ? undefined : c.corpo }, lista);
    },
  },


  listarCampanhas: {
    perm: 'lead.gerenciar',
    async run(ctx) {
      await organizarFila(ctx);
      const cs = (await find(ctx, 'CampanhaEmail', {})).sort((a, b) => (a.criada_em < b.criada_em ? 1 : -1));
      const fila = cs.filter((c) => EM_ABERTO.includes(c.status)).sort(porCriacao).map((c) => c.id);
      const out = [];
      for (const c of cs.slice(0, 100)) out.push({ ...(await resumo(ctx, c)), posicao_fila: fila.includes(c.id) ? fila.indexOf(c.id) + 1 : null });
      return { itens: out, total: cs.length, enviados_hoje: await enviadosHoje(ctx), limite_diario: LIMITE_DIARIO_COMERCIAL };
    },
  },

  destinatariosCampanha: {
    perm: 'lead.gerenciar',
    async run(ctx, { id, status }) {
      const c = await getById(ctx, 'CampanhaEmail', id);
      if (!c) throw new AccessError('Campanha não encontrada', 404);
      let ds = await find(ctx, 'CampanhaDestinatario', { campanha_id: id });
      if (status) ds = ds.filter((d) => d.status === status);
      return ds.sort((a, b) => (a.ordem || 0) - (b.ordem || 0)).slice(0, 2000);
    },
  },

  alterarCampanha: {
    perm: 'lead.gerenciar',
    async run(ctx, { id, acao }) {
      const c = await getById(ctx, 'CampanhaEmail', id);
      if (!c) throw new AccessError('Campanha não encontrada', 404);
      if (acao === 'reativar') {
        // volta a campanha cancelada para a fila: só os que não receberam por causa do cancelamento; quem já recebeu não recebe de novo
        exigir(c.status === 'CANCELADA', 'Só uma campanha cancelada pode ser reativada');
        const voltar = (await find(ctx, 'CampanhaDestinatario', { campanha_id: id, status: 'IGNORADO' })).filter((d) => d.motivo === 'Campanha cancelada');
        exigir(voltar.length, 'Esta campanha não tem e-mails pendentes para retomar: todos já foram enviados ou ignorados por outro motivo');
        for (const d of voltar) await ctx.db.CampanhaDestinatario.update(d.id, { status: 'PENDENTE', motivo: null });
        const r = await alterar(ctx, 'CampanhaEmail', c, { status: 'AGUARDANDO', concluida_em: null, fila_em: ctx.now().toISOString() }, 'CAMPANHA_REATIVAR');
        await organizarFila(ctx); // se não houver outra em andamento, ela já começa
        return { ...r, retomados: voltar.length };
      }
      const novo = { pausar: 'PAUSADA', retomar: 'ATIVA', cancelar: 'CANCELADA' }[acao];
      exigir(novo, 'Ação inválida');
      exigir(acao === 'pausar' ? c.status === 'ATIVA' : acao === 'retomar' ? c.status === 'PAUSADA' : EM_ABERTO.includes(c.status), 'Não é possível nesta situação');
      if (acao === 'cancelar') for (const d of await find(ctx, 'CampanhaDestinatario', { campanha_id: id, status: 'PENDENTE' })) await ctx.db.CampanhaDestinatario.update(d.id, { status: 'IGNORADO', motivo: 'Campanha cancelada' });
      const r = await alterar(ctx, 'CampanhaEmail', c, { status: novo, ...(acao === 'cancelar' ? { concluida_em: ctx.now().toISOString() } : {}) }, `CAMPANHA_${acao.toUpperCase()}`);
      if (acao === 'cancelar') await organizarFila(ctx); // a próxima da fila começa
      return r;
    },
  },

  /** Envia agora o próximo lote (sem esperar a próxima hora), dentro do limite do dia. */
  enviarLoteCampanha: {
    perm: 'lead.gerenciar',
    async run(ctx, { id }) {
      const c = await getById(ctx, 'CampanhaEmail', id);
      if (!c) throw new AccessError('Campanha não encontrada', 404);
      exigir(c.status === 'ATIVA', 'A campanha não está ativa');
      exigir(await enviadosHoje(ctx) < LIMITE_DIARIO_COMERCIAL, `O limite de ${LIMITE_DIARIO_COMERCIAL} e-mails de hoje já foi usado. O envio continua amanhã, sozinho.`);
      return processarCampanhas(ctx, { max: LOTE_POR_RODADA });
    },
  },
};
