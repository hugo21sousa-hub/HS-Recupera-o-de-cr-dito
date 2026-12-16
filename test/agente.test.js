import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cenario, casosHS, AGORA } from './helpers.js';
import { processarWebhookWhatsApp } from '../src/app/actions/whatsapp.js';
import { processarAgenteCobranca, PROMPT_AGENTE } from '../src/app/agenteCobranca.js';

const SISTEMA = { id: 'sistema', nome: 'Sistema', email: 'sistema', perfil: 'SISTEMA', status: 'ATIVO' };
const NUMERO = '5550001112';

async function montar({ agente = true } = {}) {
  const t = await cenario();
  const A = t.empresas.A;
  await t.db.ConfiguracaoEmpresa.create({ empresa_id: A.empresa.id, zap_phone_id: NUMERO, zap_waba_id: '5550009999', zap_token_cifrado: 'c:tok', zap_conectado_em: '2026-11-01T00:00:00Z', agente_ativo: agente, agente_nome: 'Ana' });
  const [caso] = await casosHS(t, 'A', [0]);
  const enviados = [];
  const zap = { disponivel: true, enviarTexto: async (para, texto) => { enviados.push({ para, texto }); return `wamid.a${enviados.length}`; } };
  const acorly = { disponivel: true, enviarTexto: async () => { throw new Error('número da Acorly usado com devedor'); } };
  const decisoes = [];
  const chamadas = [];
  const ia = { agente: async (x) => { chamadas.push(x); return { ...decisoes.shift(), uso: { input_tokens: 1000, output_tokens: 100 }, modelo: 'claude-opus-5-5' }; } };
  let agora = AGORA;
  const ctxDe = (pos = []) => ({ db: t.db, user: SISTEMA, authEmail: 'sistema', now: () => agora, urlBase: 'https://acorly.com.br', whatsapp: acorly, cofre: { decifrar: (x) => String(x).slice(2) }, whatsappDe: () => zap, ia, aposConfirmar: pos });
  const transacao = async (fn) => { const pos = []; const r = await fn(pos); for (const f of pos) await f(); return r; };
  const receber = (id, texto) => transacao((pos) => processarWebhookWhatsApp(ctxDe(pos), { entry: [{ changes: [{ value: { metadata: { phone_number_id: NUMERO }, messages: [{ id, from: '5511988887777', timestamp: String(agora.getTime() / 1000), type: 'text', text: { body: texto } }] } }] }] }));
  const rodar = () => processarAgenteCobranca({ transacao, ctxDe, ia });
  return { t, A, caso, enviados, decisoes, chamadas, receber, rodar, setAgora: (d) => { agora = new Date(d); } };
}

test('agente de IA: responde no número do cliente com o link de negociação e registra a conversa no caso', async () => {
  const { t, caso, enviados, decisoes, chamadas, receber, rodar } = await montar();
  const r = await receber('in.1', 'Oi, quanto eu devo? Dá pra parcelar?');
  assert.equal(r.agente, 1);
  decisoes.push({ resposta: 'Olá! Aqui é a Ana, assistente virtual da Loja A. Seu saldo é de R$ 1.000,00 e dá para parcelar. Veja as opções no link:', acao: 'LINK_NEGOCIACAO', data_promessa: '', motivo: '', resumo: 'Quer parcelar' });
  const x = await rodar();
  assert.equal(x.respondidas, 1);
  assert.equal(enviados.length, 1);
  assert.equal(enviados[0].para, '5511988887777');
  assert.match(enviados[0].texto, /\nhttps:\/\/acorly\.com\.br\/portal\/[a-f0-9]{36}$/);
  // o agente recebe as regras (cache) e o contexto com as condições permitidas, e só a conversa como mensagens
  assert.equal(chamadas[0].sistema[0].text, PROMPT_AGENTE);
  assert.match(chamadas[0].sistema[1].text, /Condições permitidas pelo link de negociação: À vista com 10% de desconto/);
  assert.match(chamadas[0].sistema[1].text, /Nome do assistente: Ana/);
  assert.deepEqual(chamadas[0].mensagens, [{ role: 'user', content: 'Oi, quanto eu devo? Dá pra parcelar?' }]);
  const inter = await t.db.Interacao.filter({ caso_id: caso.id });
  assert.ok(inter.some((i) => i.tipo_interacao === 'MENSAGEM_ENVIADA' && i.observacoes.startsWith('Agente de IA')));
  assert.equal((await t.db.UsoIA.filter({ recurso: 'AGENTE_COBRANCA' }))[0].custo_usd, 0.006);

  // promessa: registrada no caso e a equipe é avisada
  await receber('in.2', 'Vou pagar dia 20');
  decisoes.push({ resposta: 'Combinado, anotei o dia 20/11. Obrigado!', acao: 'PROMESSA', data_promessa: '2026-11-20', motivo: '', resumo: 'Prometeu pagar dia 20' });
  await rodar();
  assert.ok((await t.db.Interacao.filter({ caso_id: caso.id })).some((i) => i.resultado === 'PROMESSA_PAGAMENTO'));
  assert.equal((await t.db.ConversaCobranca.filter({}))[0].promessa_data, '2026-11-20');
});

test('agente de IA: chama a equipe, bloqueia linguagem proibida, respeita horário e o pedido de parar', async () => {
  const { t, enviados, decisoes, receber, rodar, setAgora } = await montar();
  // contestação: passa para a equipe
  await receber('in.1', 'Eu nunca fiz essa compra');
  decisoes.push({ resposta: 'Entendi. Vou passar para uma pessoa da equipe, que vai te responder por aqui.', acao: 'CHAMAR_EQUIPE', data_promessa: '', motivo: 'Contesta o débito', resumo: 'Não reconhece' });
  await rodar();
  let c = (await t.db.ConversaCobranca.filter({}))[0];
  assert.equal(c.status, 'HUMANO');
  assert.ok((await t.db.Notificacao.filter({ tipo: 'AGENTE_COBRANCA' })).length >= 1);
  // com a equipe: o agente não responde mais
  await receber('in.2', 'Alô?');
  assert.equal((await rodar()).respondidas, 0);
  await t.ok('gestor@hs.com', 'devolverConversaAgente', { conversa_id: c.id });

  // texto com ameaça nunca sai
  await receber('in.3', 'E se eu não pagar?');
  decisoes.push({ resposta: 'Se não pagar vamos te processar na justiça.', acao: 'NENHUMA', data_promessa: '', motivo: '', resumo: '' });
  const n = enviados.length;
  await rodar();
  assert.equal(enviados.length, n);
  assert.equal((await t.db.ConversaCobranca.filter({}))[0].status, 'HUMANO');
  await t.ok('gestor@hs.com', 'devolverConversaAgente', { conversa_id: c.id });

  // fora do horário (domingo): espera
  setAgora('2026-11-15T14:00:00Z');
  await receber('in.4', 'Oi');
  decisoes.push({ resposta: 'Oi!', acao: 'NENHUMA', data_promessa: '', motivo: '', resumo: '' });
  assert.equal((await rodar()).respondidas, 0);
  setAgora('2026-11-16T13:00:00Z');
  assert.equal((await rodar()).respondidas, 1);

  // pediu para parar
  await receber('in.5', 'não quero mais receber mensagem de vocês');
  decisoes.push({ resposta: 'Tudo bem, não enviaremos mais mensagens. Obrigado.', acao: 'PAROU', data_promessa: '', motivo: '', resumo: '' });
  await rodar();
  c = (await t.db.ConversaCobranca.filter({}))[0];
  assert.equal(c.status, 'ENCERRADA');
  assert.equal((await t.db.Devedor.filter({ id: c.devedor_id }))[0].nao_contatar, true);
});

test('agente desligado: a mensagem fica para a equipe; empresa e operador só veem as próprias conversas', async () => {
  const { t, A, decisoes, receber, rodar } = await montar({ agente: false });
  const r = await receber('in.1', 'Quero pagar');
  assert.ok(!r.agente);
  decisoes.push({ resposta: 'x', acao: 'NENHUMA', data_promessa: '', motivo: '', resumo: '' });
  assert.equal((await rodar()).respondidas, 0);
  const lista = await t.ok('gestor@hs.com', 'listarConversasCobranca');
  assert.equal(lista.itens[0].status, 'HUMANO');
  assert.equal((await t.ok(t.empresas.B.adm, 'listarConversasCobranca')).total, 0);
  assert.equal((await t.ok(A.fin, 'listarConversasCobranca')).total, 1);
  assert.equal((await t.ok('op2@hs.com', 'listarConversasCobranca')).total, 0, 'caso é do op1');
  await t.falha('super@hs.com', 'configurarAgenteCliente', { empresa_id: t.empresas.B.empresa.id, ativo: true }, 422);
  await t.falha(t.empresas.B.adm, 'configurarAgenteCliente', { empresa_id: A.empresa.id, ativo: true }, 404);
  await t.falha(A.vis, 'configurarAgenteCliente', { ativo: true }, 403);
  assert.equal((await t.ok(A.adm, 'configurarAgenteCliente', { ativo: false })).ativo, false, 'a própria empresa liga e desliga o agente');
  assert.equal((await t.ok('super@hs.com', 'configurarAgenteCliente', { empresa_id: A.empresa.id, ativo: true, nome: 'Bia' })).ativo, true);
});

test('celular que a Meta manda sem o 9 da frente é reconhecido como o mesmo cliente', async () => {
  const { t, receber, decisoes, rodar, enviados } = await montar();
  const r = await receber('in.1', 'oi');
  assert.equal(r.agente, 1);
  // mesma pessoa, mas o WhatsApp informa 55 11 8888-7777 (sem o 9)
  const { processarWebhookWhatsApp } = await import('../src/app/actions/whatsapp.js');
  const ctx = { db: t.db, user: SISTEMA, now: () => AGORA, aposConfirmar: [] };
  const r2 = await processarWebhookWhatsApp(ctx, { entry: [{ changes: [{ value: { metadata: { phone_number_id: NUMERO }, messages: [{ id: 'in.sem9', from: '551188887777', type: 'text', text: { body: 'quanto devo?' } }] } }] }] });
  assert.equal(r2.mensagens, 1, 'reconheceu o caso do devedor');
  decisoes.push({ resposta: 'Olá!', acao: 'NENHUMA', data_promessa: '', motivo: '', resumo: '' }, { resposta: 'Olá de novo!', acao: 'NENHUMA', data_promessa: '', motivo: '', resumo: '' });
  await rodar();
  assert.ok(enviados.length >= 1);
});
