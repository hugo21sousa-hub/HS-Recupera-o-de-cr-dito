// Copiloto de ligação (grátis): lê a transcrição ao vivo e, só com regras tiradas dos roteiros (sem IA paga),
// diz em que etapa a conversa está, qual a próxima fala, qual objeção apareceu e o que registrar no fim.
import { ROTEIROS } from './roteiros.js';

export const norm = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ');

// Objeções: gatilho (o que a pessoa costuma dizer) → começo do título da objeção no roteiro
const OBJECOES = {
  ACADEMIA: [
    [/cartao recorrente|recorrencia|debito automatico|cobro no cartao/, 'A gente usa cartão'],
    [/(ja )?(uso|usamos|temos) (um )?(sistema|software|app)|tecnofit|nextfit|evo|pacto|cloudgym/, 'Já uso um sistema'],
    [/perder (o )?aluno|aluno vai (sair|reclamar)|constrang|incomodar/, 'Não quero perder aluno'],
    [/caro|nao (tenho|tem) (dinheiro|orcamento)|apertad/, 'É caro'],
    [/eu mesm[oa] (mando|cobro)|(nos|a gente) mesmos? cobra/, 'Eu mesmo mando'],
    [/alta temporada|agora nao|correria|sem tempo|muito ocupad/, 'Agora não'],
    [/manda (por|no|um) (whats|zap|e-?mail)|me manda (um )?material/, 'Manda por WhatsApp'],
    [/confia|golpe|nunca ouvi fal|quem sao voces|como (eu )?sei que/, 'Como sei que vocês'],
  ],
  SAUDE: [
    [/perder (o )?paciente|paciente vai (sair|reclamar)|constrang|incomodar/, 'Não quero perder o paciente'],
    [/sigilo|lgpd|dados (do|dos) paciente|prontuario|protecao de dados|cfo|crm|conselho/, 'E o sigilo'],
    [/(ja )?(uso|usamos|temos) (um )?(sistema|software)|clinicorp|simples dental|feegow|ninsaude/, 'Já uso um sistema'],
    [/(nos|a gente) mesmos? cobra|a recepcao (ja )?cobra|cobramos internamente/, 'Nós mesmos cobramos'],
    [/caro|taxa alta|nao (tenho|temos) orcamento/, 'É caro'],
    [/manda (por|no|um) (whats|zap|e-?mail)|me manda (um )?material/, 'Manda por WhatsApp'],
    [/(falar|ver) com (o|a) (doutor|doutora|dr|dra|dentista|socio)|nao sou eu que decid/, 'Preciso falar com o(a) doutor(a)'],
    [/confia|golpe|nunca ouvi fal|quem sao voces|como (eu )?sei que/, 'Como sei que vocês'],
  ],
  CONTABILIDADE: [
    [/(nao quero|nao gosto de) cobrar|relacionamento com (o )?cliente|perder (o )?cliente|constrang/, 'Não quero cobrar meu cliente'],
    [/boleto|(ja )?(uso|usamos|temos) (um )?(sistema|software)|dominio|alterdata|questor|onvio/, 'Já uso boleto'],
    [/sem tempo|fechamento|imposto de renda|correria|agora nao/, 'Estamos sem tempo'],
    [/caro|taxa alta|nao (tenho|temos) orcamento/, 'É caro'],
    [/o que (eu )?ganho|comissao|remunera|qual (a )?vantagem|indicar/, 'O que eu ganho'],
    [/manda (por|no|um) (whats|zap|e-?mail)|me manda (um )?material/, 'Manda por e-mail'],
  ],
  ESCOLA_CURSO: [
    [/(nos|a gente|nós) mesmos? (ja )?cobra|ja cobramos|a secretaria (ja )?cobra|cobramos internamente/, 'Nós mesmos'],
    [/constrang|expor (as )?famil|nao quero (incomodar|pressionar)|imagem da escola|pais vao reclamar/, 'Não quero constranger'],
    [/escola nao pode cobrar|nao (pode|podemos) cobrar|proibid|procon/, 'A escola não pode'],
    [/(ja )?(temos|tem|tenho|usamos) (uma )?(empresa de cobranca|assessoria|advogad|juridico|escritorio)/, 'Já temos empresa'],
    [/(10|dez) ?(%|por ?cento).{0,20}(caro|muito|alto)|muito caro|caro demais|taxa alta/, '10% é caro'],
    [/rematricula|correria|agora nao|nao (e|eh) uma boa hora|sem tempo|muito ocupad/, 'Agora não'],
    [/manda (por|um|no) (e-?mail|email)|me manda (um )?material|envia (por )?e-?mail/, 'Manda por e-mail'],
    [/(falar|ver|conversar) com (o|a) (dono|dona|mantenedor|diretor|socio)|nao sou eu que decid|quem decide e/, 'Preciso falar com o dono'],
    [/lgpd|dados dos (pais|alunos|responsaveis)|protecao de dados/, 'Posso passar os dados'],
    [/confia|golpe|nunca ouvi fal|quem sao voces|como (eu )?sei que/, 'Como sei que vocês'],
  ],
  COOPERATIVA_CREDITO: [
    [/(temos|tem|usamos) (uma )?(assessoria|advogad|juridico|escritorio|empresa de cobranca)|terceiriz/, 'Já temos assessoria'],
    [/(nos|a gente|nós) mesmos? (ja )?cobra|setor de cobranca|equipe de (cobranca|recuperacao)|cobramos internamente/, 'Nós mesmos cobramos'],
    [/relacionamento|cooperado vai (reclamar|sair)|imagem da cooperativa|constrang/, 'Medo de desgastar'],
    [/conselho|diretoria (precisa|tem que)|aprovar|comite/, 'Precisa passar na diretoria'],
    [/central|sicoob|sicredi|unicred|cresol|ailos|sistema (ja )?(tem|faz)/, 'A central já faz'],
    [/(10|dez) ?(%|por ?cento).{0,20}(caro|muito|alto)|muito caro|caro demais|taxa alta/, '10% é caro'],
    [/manda (por|um|no) (e-?mail|email)|me manda (um )?material|envia (por )?e-?mail/, 'Manda por e-mail'],
    [/agora nao|nao (e|eh) uma boa hora|sem tempo|muito ocupad|fim de ano/, 'Agora não'],
    [/lgpd|sigilo bancario|dados dos cooperados|protecao de dados|bacen|banco central/, 'Sigilo bancário'],
    [/confia|golpe|nunca ouvi fal|quem sao voces|como (eu )?sei que/, 'Como sei que vocês'],
  ],
  CONDOMINIO: [
    [/(temos|tem|usamos) (uma )?(assessoria|advogad|juridico|escritorio)/, 'Já temos assessoria'],
    [/garantidora|garantia de receita|receita garantida/, 'Já temos garantidora'],
    [/briga|vizinh|desgast|constrang|expor (os )?morador/, 'O síndico não quer briga'],
    [/assembleia|conselho|aprovar com os condominos/, 'Precisa passar em assembleia'],
    [/(10|dez) ?(%|por ?cento).{0,20}(caro|muito|alto)|muito caro|caro demais|taxa alta/, '10% é caro'],
    [/manda (por|um|no) (e-?mail|email)|me manda (um )?material|envia (por )?e-?mail/, 'Manda por e-mail'],
    [/agora nao|nao (e|eh) uma boa hora|sem tempo|muito ocupad|fim de ano/, 'Agora não'],
    [/lgpd|dados dos morador|protecao de dados/, 'E a LGPD'],
    [/confia|golpe|nunca ouvi fal|quem sao voces|como (eu )?sei que/, 'Como sei que vocês'],
  ],
};

// Sinais da conversa (para a etapa e para o resultado sugerido)
const SINAIS = {
  numero_errado: /numero errado|engano|nao (e|eh) (aqui|daqui)|nao existe (essa|esta) (escola|empresa)|nao conheco/,
  recepcao: /secretaria|recepcao|portaria|ela (nao esta|saiu|chega)|ele (nao esta|saiu|chega)|deixa(r)? (o )?recado|quem gostaria|quem (fala|deseja)|vou (te )?passar|um momento|so um minuto|aguarde/,
  decisor: /sou (eu|o dono|a dona|o diretor|a diretora|o sindico|a sindica|o gerente|a gerente|do financeiro|da financeira|o responsavel|a responsavel|a mantenedora|o mantenedor|o presidente|a presidente)|eu (cuido|que cuido|sou responsavel)|pode falar|pois nao|e (comigo|ela mesma|ele mesmo)/,
  numeros: /\d+ ?(familias|alunos|pacientes|parcelas|clientes|unidades|apartamentos|condominios|contratos|cooperados|mil|reais|%|por ?cento)|r\$ ?\d/,
  oferta: /piloto|lembrete|teste gratis|7 dias|(10|dez) ?(%|por ?cento)|so paga se|30 dias|agente de ia|inteligencia artificial/,
  aceite: /pode ser|fechado|combinado|vamos (marcar|fazer|sim)|pode marcar|me manda o link|manda o link|perfeito|(as|às) \d{1,2}(h| horas)|amanha|segunda|terca|quarta|quinta|sexta/,
  retornar: /(liga|ligue|retorna|me procura|fala comigo) (de novo |mais )?(depois|amanha|semana que vem|mes que vem|outro dia|em janeiro|em fevereiro|mais tarde)|depois (da|do) (rematricula|assembleia|ferias)|agora nao/,
  sem_interesse: /nao (tenho|temos) interesse|nao (quero|queremos|precisamos|precisa)|nao (e|eh) pra (gente|nos)|pode tirar|nao liga mais|nao me liga/,
};

/** Números citados na conversa ("40 famílias", "60 mil") para repetir e anotar. */
export function numerosCitados(texto) {
  const t = String(texto || '').toLowerCase().replace(/\s+/g, ' ');
  const achados = t.match(/(r\$ ?)?\d+([.,]\d+)? ?(mil )?(fam[ií]lias|alunos|pacientes|parcelas|clientes|unidades|apartamentos|condom[ií]nios|reais|mil|%|por ?cento)/g) || [];
  return [...new Set(achados.map((x) => x.trim()))].slice(-6);
}

/**
 * Lê a transcrição inteira e devolve o estado da ligação.
 * etapa: índice em ROTEIROS[segmento].etapas (0 recepção, 1 abertura, 2 perguntas, 3 oferta, 4 fechar).
 */
export function analisarLigacao(texto, segmento = 'ESCOLA_CURSO') {
  const r = ROTEIROS[segmento] || ROTEIROS.ESCOLA_CURSO;
  const t = norm(texto);
  const tem = (k) => SINAIS[k].test(t);
  const sinais = Object.fromEntries(Object.keys(SINAIS).map((k) => [k, tem(k)]));
  let etapa = 0;
  if (sinais.decisor || /duas perguntas|perguntas rapidas/.test(t)) etapa = 1;
  if (/duas perguntas|perguntas rapidas|quantos (alunos|pacientes|clientes)|quantas (familias|unidades|parcelas)|como (e feita|voces fazem) a cobranca/.test(t)) etapa = 2;
  if (sinais.numeros && etapa >= 1) etapa = Math.max(etapa, 2);
  if (sinais.oferta) etapa = 3;
  if (/15 minutos|por video|(10|15)h ou|qual (horario|dia) fica melhor/.test(t)) etapa = 4;
  const objecoes = (OBJECOES[segmento] || OBJECOES.ESCOLA_CURSO)
    .filter(([re]) => re.test(t))
    .map(([, titulo]) => r.objecoes.find(([o]) => norm(o).includes(norm(titulo))))
    .filter(Boolean);
  // Última objeção citada (a que apareceu mais perto do fim) fica em destaque
  const ultimaObj = (() => {
    let melhor = null, pos = -1;
    for (const [re, titulo] of OBJECOES[segmento] || OBJECOES.ESCOLA_CURSO) {
      const g = new RegExp(re.source, 'g'); let m;
      while ((m = g.exec(t))) { if (m.index > pos) { pos = m.index; melhor = titulo; } if (!m[0].length) g.lastIndex++; }
    }
    return melhor ? r.objecoes.find(([o]) => norm(o).includes(norm(melhor))) || null : null;
  })();
  return { etapa, sinais, objecoes, objecao_atual: ultimaObj, numeros: numerosCitados(texto) };
}

/** Resultado sugerido para registrar no fim da ligação. */
export function resultadoSugerido(a, { falouSegundos = 0 } = {}) {
  const s = a.sinais;
  if (falouSegundos < 8 && !s.recepcao && !s.decisor) return 'NAO_ATENDEU';
  if (s.numero_errado) return 'NUMERO_ERRADO';
  if (a.etapa >= 4 && s.aceite && !s.sem_interesse) return 'REUNIAO_MARCADA';
  if (s.sem_interesse && a.etapa >= 1) return 'DECISOR_SEM_INTERESSE';
  if (a.etapa >= 1 || s.decisor) return 'DECISOR_RETORNAR';
  return 'FALOU_RECEPCAO';
}

/** Anotação curta para o histórico (sem guardar o áudio nem a conversa inteira). */
export function resumoLigacao(a, { segmento = 'ESCOLA_CURSO', duracaoSeg = 0 } = {}) {
  const r = ROTEIROS[segmento] || ROTEIROS.ESCOLA_CURSO;
  const min = Math.max(1, Math.round(duracaoSeg / 60));
  const partes = [`Copiloto: ligação de ~${min} min, chegou em "${r.etapas[a.etapa].titulo.replace(/^\d+\.\s*/, '')}"`];
  if (a.numeros.length) partes.push(`números citados: ${a.numeros.join(', ')}`);
  if (a.objecoes.length) partes.push(`objeções: ${a.objecoes.map(([o]) => o.replace(/"/g, '').replace(/[.?!]+$/, '')).join(' / ')}`);
  if (a.sinais.retornar) partes.push('pediu para retornar depois');
  if (a.sinais.sem_interesse) partes.push('disse que não tem interesse');
  return `${partes.join('; ')}.`.slice(0, 480);
}
