import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analisarLigacao, resultadoSugerido, resumoLigacao, numerosCitados } from '../web/src/vendas/copiloto.js';

test('copiloto: acompanha as etapas da ligação de escola, acha objeções e sugere o registro', () => {
  let t = 'Bom dia, Colégio Aurora, secretaria. Quem gostaria? Ela não está, chega às duas';
  let a = analisarLigacao(t, 'ESCOLA_CURSO');
  assert.equal(a.etapa, 0);
  assert.equal(resultadoSugerido(a, { falouSegundos: 20 }), 'FALOU_RECEPCAO');

  t = 'Alô, sou a diretora, pode falar. Posso te fazer duas perguntas rápidas? Pode. Hoje temos umas 40 famílias atrasadas, uns 60 mil reais';
  a = analisarLigacao(t, 'ESCOLA_CURSO');
  assert.equal(a.etapa, 2);
  assert.deepEqual(a.numeros, ['40 famílias', '60 mil reais']);

  t += '. Você me passa até 20 famílias no piloto e só paga 10% do que entrar. Olha, 10% é muito caro';
  a = analisarLigacao(t, 'ESCOLA_CURSO');
  assert.equal(a.etapa, 3);
  assert.match(a.objecao_atual[0], /10% é caro/);

  t += '. Te mostro em 15 minutos por vídeo, amanhã às 10h ou às 15h? Pode ser amanhã às 10h, me manda o link';
  a = analisarLigacao(t, 'ESCOLA_CURSO');
  assert.equal(a.etapa, 4);
  assert.equal(resultadoSugerido(a, { falouSegundos: 120 }), 'REUNIAO_MARCADA');
  const resumo = resumoLigacao(a, { segmento: 'ESCOLA_CURSO', duracaoSeg: 240 });
  assert.match(resumo, /~4 min/);
  assert.match(resumo, /40 famílias/);
  assert.match(resumo, /10% é caro/);
});

test('copiloto: condomínio, sem interesse, telefone errado e ligação muda', () => {
  const a = analisarLigacao('Sou o síndico. Precisa passar em assembleia. Não temos interesse, obrigado', 'CONDOMINIO');
  assert.ok(a.objecoes.some(([o]) => /assembleia/.test(o)));
  assert.equal(resultadoSugerido(a, { falouSegundos: 30 }), 'DECISOR_SEM_INTERESSE');
  assert.equal(resultadoSugerido(analisarLigacao('Não, aqui não é escola, número errado', 'ESCOLA_CURSO'), { falouSegundos: 10 }), 'NUMERO_ERRADO');
  assert.equal(resultadoSugerido(analisarLigacao('', 'ESCOLA_CURSO'), { falouSegundos: 0 }), 'NAO_ATENDEU');
  assert.deepEqual(numerosCitados('são 12 unidades e R$ 35 mil'), ['12 unidades', 'r$ 35 mil']);
});
