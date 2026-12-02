import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cenario, cnpj, cpf } from './helpers.js';

const CLIENTE = (x = {}) => ({
  razao_social: 'Colégio Horizonte Ltda', nome_fantasia: 'Colégio Horizonte', cnpj: cnpj(42), email: 'financeiro@horizonte.com.br', telefone: '71999991234',
  endereco: 'Rua das Palmeiras, 100, Salvador/BA', responsavel_legal: 'Ana Souza', admin_nome: 'Ana Souza', admin_email: 'ana@horizonte.com.br', ...x,
});

test('superadmin cadastra cliente só de acompanhamento: sem mensalidade, sem cobrança própria, encaminha para a Acorly e a comissão vale pelo contrato', async () => {
  const t = await cenario();
  await t.falha(t.empresas.A.adm, 'cadastrarClienteAcompanhamento', CLIENTE(), 403);
  const r = await t.ok('super@hs.com', 'cadastrarClienteAcompanhamento', CLIENTE());
  assert.deepEqual([r.empresa.status, r.empresa.somente_acorly, r.empresa.modalidade_servico, r.usuario.perfil, r.contrato.status], ['ATIVA', true, 'HS_GERENCIADA', 'ADMIN_EMPRESA', 'PROPOSTO']);
  assert.match(r.mensagem, /Sem mensalidade/);
  assert.match(r.mensagem, /ana@horizonte\.com\.br/);
  await t.falha('super@hs.com', 'cadastrarClienteAcompanhamento', CLIENTE({ admin_email: 'outra@x.com' }), 422); // CNPJ repetido

  const ana = 'ana@horizonte.com.br';
  const perfil = await t.ok(ana, 'meuPerfil');
  assert.deepEqual([perfil.acesso.modo, perfil.precisa_onboarding, perfil.acesso.com_contrato], ['ACOMPANHAMENTO', false, false]);
  // cadastra devedores e dívidas (sem limite de plano), mas não cobra por conta própria
  const dev = await t.ok(ana, 'salvarDevedor', { nome: 'Pedro Lima', tipo_pessoa: 'PF', cpf_cnpj: cpf(301), whatsapp: '71988880000' });
  const div = await t.ok(ana, 'salvarDivida', { devedor_id: dev.id, descricao: 'Mensalidades', valor_original_centavos: 120000, data_vencimento: '2026-09-05' });
  const e = await t.falha(ana, 'abrirCobrancaPropria', { divida_id: div.id }, 403);
  assert.match(e.error, /acompanha a cobrança feita pela equipe Acorly/);
  // aceita o contrato (e os termos de uso) e encaminha com um clique
  await t.ok(ana, 'aceitarContrato', { contrato_id: r.contrato.id, aceite: true });
  const emp = (await t.db.Empresa.filter({ id: r.empresa.id }))[0];
  assert.ok(emp.aceite_termos_em, 'termos aceitos junto com o contrato');
  const enc = await t.ok(ana, 'encaminharAcorly', { devedor_id: dev.id, confirmacao: true });
  assert.equal(enc.casos_criados, 1);
  const caso = (await t.db.CasoCobranca.filter({ divida_id: div.id }))[0];
  assert.equal(caso.modalidade_cobranca, 'HS_GERENCIADA');
  assert.ok(caso.contrato_servico_id, 'caso ligado ao contrato: a comissão segue a tabela do contrato');
  // acompanha: lista e detalhe das cobranças Acorly
  assert.equal((await t.ok(ana, 'listarCasos', { filtros: { modalidade_cobranca: 'HS_GERENCIADA' } })).total, 1);
  await t.ok(ana, 'detalheCaso', { caso_id: caso.id });

  // superadmin volta a empresa para a plataforma completa
  await t.ok('super@hs.com', 'definirContaAcompanhamento', { empresa_id: r.empresa.id, ativo: false });
  assert.notEqual((await t.ok(ana, 'meuPerfil')).acesso.modo, 'ACOMPANHAMENTO');
  await t.falha(t.empresas.A.adm, 'definirContaAcompanhamento', { empresa_id: r.empresa.id, ativo: true }, 403);
});
