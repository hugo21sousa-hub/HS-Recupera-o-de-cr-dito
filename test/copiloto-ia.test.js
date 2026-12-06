import { test } from 'node:test';
import assert from 'node:assert/strict';
import { app } from './helpers.js';
import { custoIA } from '../src/app/usoIA.js';
import { PROMPT_COPILOTO } from '../src/app/actions/copiloto.js';

const S = 'super@hs.com';
const USO = { input_tokens: 2000, output_tokens: 150, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };

test('custo da IA: Haiku 5.5 a US$ 0,10 / 0,50 por milhão de tokens', () => {
  assert.equal(custoIA(USO).custo_usd, 0.000275);
  assert.equal(custoIA({ input_tokens: 1e6, output_tokens: 1e6, cache_read_input_tokens: 1e6, cache_creation_input_tokens: 1e6 }).custo_usd, 0.735);
});

test('copiloto com IA: sugestão sob demanda, resumo final, contador de gasto e IA desligada', async () => {
  const t = app();
  await t.db.UsuarioPlataforma.create({ nome: 'Hugo Sousa', email: S, perfil: 'SUPERADMIN_HS', empresa_id: null, status: 'ATIVO' });
  const pedidos = [];
  const respostas = [];
  t.estado.extras.ia = { gerar: async (p) => { pedidos.push(p); return { ...respostas.shift(), uso: USO }; } };
  const base = { segmento: 'ESCOLA_CURSO', empresa: 'Colégio Aurora', vendedor: 'Hugo', transcricao: 'Alô, sou a diretora Márcia. Olha, a gente tem uns 30 ex-alunos devendo, mas já temos advogado.' };

  respostas.push({ fala: 'Perfeito, Márcia. A gente entra antes do advogado, só com os ex-alunos. Posso te mostrar em 15 minutos?', por_que: 'ela citou advogado e ex-alunos', etapa: 'OFERTA', objecao: 'já temos advogado', alerta: '' });
  const s = await t.ok(S, 'copilotoSugestao', base);
  assert.match(s.fala, /ex-alunos/);
  assert.equal(pedidos[0].sistema, PROMPT_COPILOTO, 'prompt fixo (cache)');
  assert.match(pedidos[0].mensagens[0].content, /30 ex-alunos/);
  assert.equal(s.gasto.chamadas_mes, 1);
  assert.equal(s.gasto.custo_mes_usd, 0.000275);

  respostas.push({ resumo: 'Falou com a diretora Márcia: 30 ex-alunos devendo.', resultado: 'REUNIAO_MARCADA', decisor_nome: 'Márcia', decisor_cargo: 'diretora', decisor_telefone: '', melhor_horario: '', email: '', retorno: '', reuniao: '2026-11-12T10:00', proximo_passo: 'Mandar o link do Meet.' });
  const r = await t.ok(S, 'copilotoResumo', base);
  assert.equal(r.resultado, 'REUNIAO_MARCADA');
  assert.equal(r.gasto.chamadas_mes, 2);
  assert.equal(r.gasto.por_recurso.COPILOTO_RESUMO.chamadas, 1);
  assert.equal((await t.ok(S, 'gastoIA')).copiloto_hoje, 2);

  await t.falha(S, 'copilotoSugestao', { ...base, transcricao: 'alô' }, 422);
  t.estado.extras.ia = null;
  assert.match((await t.falha(S, 'copilotoSugestao', base, 422)).error, /ANTHROPIC_API_KEY/);
});
