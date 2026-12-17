import { test } from 'node:test';
import assert from 'node:assert/strict';
import { app, cenario, cnpj, cpf } from './helpers.js';
import { parseCSV, normalizarLinhasImportacao, dataFlexivel, documentoFlexivel, tipoPessoaFlexivel } from '../src/core/csvImport.js';
import { identificacaoCredor } from '../src/core/documento.js';

test('datas, documentos e tipo de pessoa como vêm das planilhas', () => {
  assert.equal(dataFlexivel('5/9/2026'), '2026-09-05');
  assert.equal(dataFlexivel('05-09-2026'), '2026-09-05');
  assert.equal(dataFlexivel('05.09.26'), '2026-09-05');
  assert.equal(dataFlexivel('2026-09-05 00:00:00'), '2026-09-05');
  assert.equal(dataFlexivel('46270'), '2026-09-05', 'número de série do Excel');
  const c = '01234567890';
  assert.equal(documentoFlexivel('1234567890'), c, 'Excel cortou o zero do CPF');
  assert.equal(documentoFlexivel(cnpj(5).replace(/^0+/, '')), cnpj(5));
  assert.equal(tipoPessoaFlexivel('Jurídica', ''), 'PJ');
  assert.equal(tipoPessoaFlexivel('F', ''), 'PF');
  assert.equal(tipoPessoaFlexivel('', cnpj(5)), 'PJ');
});

test('colunas com nomes de cada ramo; multa e juros somados; detalhes viram descrição; erros explicam o que falta', () => {
  const l = normalizarLinhasImportacao(parseCSV([
    'Aluno;Responsável Financeiro;CPF do Responsável;Celular;Mês de Referência;Valor da Mensalidade;Multa;Juros;Vencimento',
    `Pedro;Carla Lima;${cpf(3)};71998761111;Setembro/2026;850,00;17,00;8,50;5/9/2026`,
  ].join('\n')));
  assert.deepEqual(l[0].erros, []);
  assert.equal(l[0].devedor.nome, 'Carla Lima');
  assert.equal(l[0].devedor.whatsapp, '71998761111');
  assert.equal(l[0].divida.encargos_centavos, 2550);
  assert.equal(l[0].divida.descricao, 'Aluno: Pedro · Mês de Referência: Setembro/2026');
  assert.equal(l.colunas.valor_original, 'Valor da Mensalidade');
  const ruim = normalizarLinhasImportacao(parseCSV('Cliente;Quantia\nJoão;10'));
  assert.match(ruim[0].erros.join(' '), /coluna do valor/);
  assert.match(ruim[0].erros.join(' '), /coluna do vencimento/);
});

test('devedor sem CPF: aceito com telefone; reconhecido de novo pelo nome + telefone; sem contato nenhum é recusado', async () => {
  const t = await cenario();
  const A = t.empresas.A;
  const d = await t.ok(A.adm, 'salvarDevedor', { nome: 'Bruno Alves', tipo_pessoa: 'PF', cpf_cnpj: '', whatsapp: '71991110001' });
  assert.equal(d.cpf_cnpj, '');
  const r = await t.falha(A.adm, 'salvarDevedor', { nome: 'Bruno Alves', tipo_pessoa: 'PF', cpf_cnpj: '', whatsapp: '(71) 99111-0001' }, 422);
  assert.match(r.error, /nome e telefone/);
  await t.falha(A.adm, 'salvarDevedor', { nome: 'Sem Contato', tipo_pessoa: 'PF', cpf_cnpj: '' }, 422);
  await t.falha(A.adm, 'salvarDevedor', { nome: 'CPF errado', tipo_pessoa: 'PF', cpf_cnpj: '12345678900', whatsapp: '71990000000' }, 422);
});

test('importar juntando as linhas do mesmo devedor: uma dívida com as parcelas; reimportar não duplica', async () => {
  const t = await cenario();
  const A = t.empresas.A;
  const csv = ['Cliente;CPF;Fone;Carnê;Parcela;Valor Parcela;Vencto',
    `Sônia Melo;${cpf(71)};7133224455;C-881;2/6;89,9;10/08/2026`,
    `Sônia Melo;${cpf(71)};7133224455;C-881;3/6;89,9;10/09/2026`].join('\n');
  const p = await t.ok(A.adm, 'importarPlanilha', { csv, dryRun: true, agrupar_por_devedor: true });
  assert.deepEqual([p.validas, p.devedores_novos, p.dividas_previstas], [2, 1, 1]);
  const r = await t.ok(A.adm, 'importarPlanilha', { csv, dryRun: false, agrupar_por_devedor: true });
  assert.equal(r.dividas_criadas, 1);
  const div = (await t.db.Divida.filter({ empresa_id: A.empresa.id })).find((x) => x.documento_referencia === 'C-881');
  assert.equal(div.valor_original_centavos, 17980);
  assert.equal(div.data_vencimento, '2026-08-10', 'vencimento da parcela mais antiga');
  const parc = await t.db.Parcela.filter({ divida_id: div.id });
  assert.deepEqual(parc.map((x) => [x.numero, x.valor_original_centavos, x.vencimento]).sort(), [[1, 8990, '2026-08-10'], [2, 8990, '2026-09-10']]);
  const de_novo = await t.ok(A.adm, 'importarPlanilha', { csv, dryRun: false, agrupar_por_devedor: true });
  assert.equal(de_novo.dividas_criadas, 0);
});

test('cobrança em lote: todas as vencidas de uma vez, pelo financeiro também; as que não podem entrar vêm com o motivo', async () => {
  const t = await cenario();
  const A = t.empresas.A;
  const r = await t.ok(A.fin, 'abrirCobrancaPropria', { todas_vencidas: true });
  assert.equal(r.abertos, 3);
  const de_novo = await t.ok(A.adm, 'abrirCobrancaPropria', { divida_ids: A.dividas.map((d) => d.id) });
  assert.equal(de_novo.abertos, 0);
  assert.deepEqual([...new Set(de_novo.ignoradas.map((x) => x.motivo))], ['Já está em cobrança']);
  await t.falha(A.vis, 'abrirCobrancaPropria', { todas_vencidas: true }, 403);
  await t.falha('admin@b.com', 'abrirCobrancaPropria', { divida_ids: [A.dividas[0].id] });
});

test('profissional autônomo com CPF: cria a conta e o CPF não aparece nas mensagens ao devedor', async () => {
  const t = app();
  await t.db.UsuarioPlataforma.create({ nome: 'Super', email: 'super@hs.com', perfil: 'SUPERADMIN_HS', empresa_id: null, status: 'ATIVO' });
  await t.ok('super@hs.com', 'seedPlanos');
  const { empresa } = await t.ok('ana@psi.com', 'registrarEmpresa', {
    razao_social: 'Ana Clara Psicologia', cnpj: cpf(99), email: 'ana@psi.com', telefone: '71999990000', endereco: 'Rua A, 1', responsavel_legal: 'Ana Clara',
    admin_nome: 'Ana', aceite_termos: true, aceite_privacidade: true,
  });
  assert.equal(empresa.cnpj.length, 11);
  assert.equal(identificacaoCredor(empresa), '');
  assert.match(identificacaoCredor({ cnpj: cnpj(1) }), /^ \(CNPJ \d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\)$/);
  await t.falha('outra@psi.com', 'registrarEmpresa', { razao_social: 'X', cnpj: '12345678900', email: 'x@x.com', telefone: '7199', endereco: 'R', responsavel_legal: 'X', aceite_termos: true, aceite_privacidade: true }, 422);
});

test('juntar dívidas do mesmo devedor: uma dívida com uma parcela por dívida; originais canceladas e ligadas; cobrança reaberta', async () => {
  const t = await cenario();
  const A = t.empresas.A;
  const dev = await t.ok(A.adm, 'salvarDevedor', { nome: 'Carla Lima', tipo_pessoa: 'PF', cpf_cnpj: '', whatsapp: '71998761111' });
  const d1 = await t.ok(A.adm, 'salvarDivida', { devedor_id: dev.id, descricao: 'Mensalidade setembro', valor_original_centavos: 85000, encargos_centavos: 1700, data_vencimento: '2026-09-05' });
  const d2 = await t.ok(A.adm, 'salvarDivida', { devedor_id: dev.id, descricao: 'Mensalidade outubro', valor_original_centavos: 85000, data_vencimento: '2026-10-05' });
  await t.ok(A.adm, 'abrirCobrancaPropria', { divida_id: d1.id });
  const an = await t.ok(A.adm, 'dividasJuntaveis', { devedor_id: dev.id });
  assert.equal(an.juntaveis.length, 2);
  await t.falha(A.vis, 'juntarDividas', { devedor_id: dev.id }, 403);
  const r = await t.ok(A.adm, 'juntarDividas', { devedor_id: dev.id });
  assert.deepEqual([r.juntadas, r.parcelas, r.divida.valor_original_centavos, r.divida.encargos_centavos, r.divida.saldo_atual_centavos, r.divida.data_vencimento], [2, 2, 170000, 1700, 171700, '2026-09-05']);
  const parc = (await t.db.Parcela.filter({ divida_id: r.divida.id })).sort((a, b) => a.numero - b.numero);
  assert.deepEqual(parc.map((p) => [p.valor_original_centavos, p.vencimento, p.descricao]), [[86700, '2026-09-05', 'Mensalidade setembro'], [85000, '2026-10-05', 'Mensalidade outubro']]);
  const orig = await t.db.Divida.filter({ id: d1.id });
  assert.deepEqual([orig[0].status_financeiro, orig[0].saldo_atual_centavos, orig[0].juntada_em], ['CANCELADA', 0, r.divida.id]);
  assert.ok(r.caso_id, 'a cobrança que estava aberta continua, na dívida nova');
  const det = await t.ok(A.adm, 'detalheDevedor', { devedor_id: dev.id });
  assert.equal(det.totais.saldo_centavos, 171700, 'saldo do devedor não muda');
  await t.falha(A.adm, 'juntarDividas', { devedor_id: dev.id }, 422);
});

test('encaminhar para a Acorly com um clique: usa o contrato e os limites; devedor sem CPF e sem documento anexado entra', async () => {
  const t = await cenario();
  const A = t.empresas.A;
  const dev = await t.ok(A.adm, 'salvarDevedor', { nome: 'Bruno Alves', tipo_pessoa: 'PF', cpf_cnpj: '', whatsapp: '71991110001' });
  const d = await t.ok(A.adm, 'salvarDivida', { devedor_id: dev.id, descricao: 'Plano trimestral', valor_original_centavos: 26990, data_vencimento: '2026-09-10' });
  const previa = await t.ok(A.adm, 'encaminharAcorly', { devedor_id: dev.id });
  assert.equal(previa.encaminhado, false);
  assert.equal(previa.entram.length, 1);
  assert.deepEqual([previa.autorizacao.limite_desconto_bps, previa.autorizacao.limite_parcelamento], [2000, 6]);
  const r = await t.ok(A.adm, 'encaminharAcorly', { divida_ids: [d.id], confirmacao: true });
  assert.equal(r.casos_criados, 1);
  const div = (await t.db.Divida.filter({ id: d.id }))[0];
  assert.equal(div.modalidade_cobranca, 'HS_GERENCIADA');
  // sem contrato: explica o que fazer
  const B = t.empresas.B;
  for (const c of await t.db.ContratoServico.filter({ empresa_id: B.empresa.id })) await t.db.ContratoServico.update(c.id, { status: 'ENCERRADO' });
  const e = await t.falha(B.adm, 'encaminharAcorly', { divida_ids: [B.dividas[0].id] }, 422);
  assert.match(e.error, /aceite o contrato de cobrança online/);
});
