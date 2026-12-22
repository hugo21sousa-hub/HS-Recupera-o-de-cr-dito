// Copiloto da ligação com IA: só roda quando o vendedor clica ("o que eu falo agora?") e no resumo final.
// Cada chamada grava o gasto no contador (UsoIA). A transcrição não é guardada.
import { AccessError, exigir, find } from '../context.js';
import { registrarUsoIA, resumoUsoIA, LIMITE_COPILOTO_DIA } from '../usoIA.js';

const PERM = 'lead.gerenciar';
const MAX_TRANSCRICAO = 8000;
const PUBLICO = { ESCOLA_CURSO: 'escola particular, curso ou creche (decide: dono/mantenedor, direção ou financeiro)', ACADEMIA: 'academia, estúdio ou escolinha de esporte (decide: o dono, muitas vezes também professor, ou o gerente)', SAUDE: 'clínica com tratamento parcelado: odonto, ortodontia, fisioterapia, estética (decide: dono da clínica ou gerente administrativo; nunca falar de tratamento ou saúde do paciente, só de parcelas)', CONTABILIDADE: 'escritório de contabilidade: cliente para receber os próprios honorários em dia e, de bônus, parceiro que indica clientes (decide: o sócio; não prometer comissão pela indicação)', COOPERATIVA_CREDITO: 'cooperativa de crédito (decide: diretor executivo, diretor financeiro ou de operações/crédito; gerente de recuperação de crédito)', CONDOMINIO: 'administradora de condomínio ou síndico (decide: dono/gerente da administradora ou o síndico)' };

export const PROMPT_COPILOTO = `Você é o copiloto de vendas da Acorly, em tempo real, numa ligação telefônica. O vendedor lê o que você escrever enquanto fala com o cliente, então seja curto, natural e em português do Brasil falado.

# A Acorly
Plataforma para empresas receberem em dia: a empresa cadastra os clientes e os vencimentos; antes de vencer, cada cliente recebe no WhatsApp oficial da empresa um lembrete com Pix ou boleto; um agente de IA responde as dúvidas de pagamento; e quem atrasar a equipe Acorly cobra com o nome da empresa, de forma educada (o dinheiro cai direto na conta do cliente da Acorly, nunca passa pela Acorly). Preço: plano mensal conforme a quantidade de clientes cadastrados, a partir de R$ 159, com as mensagens do WhatsApp inclusas, e 7 dias grátis; na cobrança dos atrasos, comissão só sobre o que for recuperado (10% a 25%, conforme o atraso). Quem já está em atraso também pode ir para a cobrança com um clique.

# Objetivo da ligação
Passar pela secretaria/recepção até quem decide e marcar uma conversa de 15 minutos por vídeo (oferecendo dois horários). Não tente explicar tudo nem fechar o contrato por telefone.

# Como responder
- "fala": a próxima frase exata que o vendedor deve dizer agora (no máximo 2 frases curtas, tom de conversa, sem jargão). Use o nome do cliente se ele apareceu.
- "por_que": em até 12 palavras, o motivo (ex.: "ela citou ex-alunos: foque neles").
- "etapa": onde a conversa está.
- "objecao": a objeção que o cliente acabou de levantar, em poucas palavras, ou vazio.
- "alerta": um aviso curto e importante (ex.: "peça o telefone direto da diretora", "ofereça os horários agora", "não discuta preço, volte para o piloto") ou vazio.
- Baseie-se no que o CLIENTE disse por último. A transcrição vem de um microfone no viva-voz e mistura as duas vozes, com erros de reconhecimento: deduza quem falou pelo contexto.
- Nunca invente números, clientes, depoimentos ou garantias além dos fatos acima.`;

export const PROMPT_RESUMO = `Você resume ligações de vendas da Acorly (recuperação de crédito para escolas e condomínios) para o histórico do CRM. A transcrição vem de um microfone no viva-voz, mistura as vozes e tem erros de reconhecimento. Escreva em português do Brasil, só com fatos ditos na ligação (nunca invente).
- "resumo": 2 a 3 frases: com quem falou, situação da inadimplência (números citados), objeções e como terminou.
- "resultado": o melhor resultado da lista para registrar.
- "decisor_nome", "decisor_cargo", "decisor_telefone", "melhor_horario", "email": se foram ditos; senão vazio.
- "retorno": data combinada para ligar de novo (AAAA-MM-DD) se houve, senão vazio. "reuniao": data e hora combinadas para a reunião (AAAA-MM-DDTHH:MM, horário de Brasília) se houve, senão vazio.
- "proximo_passo": uma frase com o que o vendedor deve fazer agora.`;

const str = (description) => ({ type: 'string', description });
export const ESQUEMA_SUGESTAO = {
  type: 'object', additionalProperties: false, required: ['fala', 'por_que', 'etapa', 'objecao', 'alerta'],
  properties: {
    fala: str('Próxima frase para o vendedor dizer'), por_que: str('Motivo em poucas palavras'),
    etapa: { type: 'string', enum: ['RECEPCAO', 'ABERTURA', 'PERGUNTAS', 'OFERTA', 'MARCAR_REUNIAO', 'ENCERRAMENTO'] },
    objecao: str('Objeção atual ou vazio'), alerta: str('Aviso curto ou vazio'),
  },
};
export const ESQUEMA_RESUMO = {
  type: 'object', additionalProperties: false,
  required: ['resumo', 'resultado', 'decisor_nome', 'decisor_cargo', 'decisor_telefone', 'melhor_horario', 'email', 'retorno', 'reuniao', 'proximo_passo'],
  properties: {
    resumo: str('Resumo para o histórico'),
    resultado: { type: 'string', enum: ['NAO_ATENDEU', 'NUMERO_ERRADO', 'FALOU_RECEPCAO', 'DECISOR_RETORNAR', 'DECISOR_SEM_INTERESSE', 'REUNIAO_MARCADA'] },
    decisor_nome: str(''), decisor_cargo: str(''), decisor_telefone: str(''), melhor_horario: str(''), email: str(''),
    retorno: str('AAAA-MM-DD ou vazio'), reuniao: str('AAAA-MM-DDTHH:MM ou vazio'), proximo_passo: str(''),
  },
};

function entrada(ctx, input) {
  exigir(ctx.ia?.gerar, 'A IA não está configurada no servidor (falta ANTHROPIC_API_KEY no Render). As sugestões grátis continuam funcionando.');
  const t = String(input.transcricao || '').replace(/\s+/g, ' ').trim();
  exigir(t.length >= 15, 'Ainda não ouvi o suficiente da conversa. Espere o cliente falar um pouco.');
  return t.slice(-MAX_TRANSCRICAO);
}
async function limite(ctx) {
  const dia = new Date(ctx.now().getTime() - 3 * 3600e3).toISOString().slice(0, 10);
  const n = (await find(ctx, 'UsoIA', { dia })).filter((x) => x.recurso.startsWith('COPILOTO')).length;
  exigir(n < LIMITE_COPILOTO_DIA, `Limite de ${LIMITE_COPILOTO_DIA} usos da IA no copiloto por dia atingido. As sugestões grátis continuam funcionando.`);
}
const contexto = (input) => [
  `Público: ${PUBLICO[input.segmento] || PUBLICO.ESCOLA_CURSO}.`,
  input.empresa ? `Empresa ligada: ${String(input.empresa).slice(0, 120)}.` : '',
  input.contato ? `Contato conhecido: ${String(input.contato).slice(0, 80)}.` : '',
  input.vendedor ? `Vendedor: ${String(input.vendedor).slice(0, 40)}.` : '',
  input.roteiro ? `Trecho do roteiro na tela agora: ${String(input.roteiro).slice(0, 600)}` : '',
].filter(Boolean).join('\n');

async function chamar(ctx, recurso, params) {
  let r;
  try { r = await ctx.ia.gerar(params); } catch (e) { throw new AccessError(`A IA não respondeu agora (${String(e.message || '').slice(0, 80)}). Tente de novo.`, 502); }
  if (r.uso) await registrarUsoIA(ctx, recurso, r.uso, ctx.user.id);
  exigir(!r.recusa, 'A IA não conseguiu sugerir para este trecho. Siga o roteiro.');
  const { uso, ...dados } = r;
  return { ...dados, gasto: await resumoUsoIA(ctx) };
}

export const actions = {
  copilotoSugestao: {
    perm: PERM,
    async run(ctx, input) {
      const t = entrada(ctx, input);
      await limite(ctx);
      return chamar(ctx, 'COPILOTO_SUGESTAO', {
        sistema: PROMPT_COPILOTO, esquema: ESQUEMA_SUGESTAO, maxTokens: 1200,
        mensagens: [{ role: 'user', content: `${contexto(input)}\n\nTranscrição da ligação até agora (o fim é o mais recente):\n"""${t}"""\n\nO que o vendedor deve dizer agora?` }],
      });
    },
  },
  copilotoResumo: {
    perm: PERM,
    async run(ctx, input) {
      const t = entrada(ctx, input);
      await limite(ctx);
      const hoje = new Date(ctx.now().getTime() - 3 * 3600e3).toISOString().slice(0, 10);
      return chamar(ctx, 'COPILOTO_RESUMO', {
        sistema: PROMPT_RESUMO, esquema: ESQUEMA_RESUMO, maxTokens: 1500,
        mensagens: [{ role: 'user', content: `${contexto(input)}\nHoje é ${hoje}.\n\nTranscrição completa:\n"""${t}"""` }],
      });
    },
  },
  gastoIA: {
    perm: PERM,
    async run(ctx) { return resumoUsoIA(ctx); },
  },
};
