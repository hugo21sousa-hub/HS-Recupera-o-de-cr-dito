// Dez clientes imaginários, cada um com a operação e a planilha do seu ramo, usando a plataforma de ponta a ponta:
// cadastro → importação da carteira → cobrança em lote → mensagem → acordo → Pix → pagamento → painel.
// Cada passo que trava vira uma "trava" no relatório; o teste exige zero travas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { app, cnpj, cpf } from './helpers.js';

/** CPF válido a partir de 9 dígitos (permite gerar CPF que começa com zero, que o Excel corta). */
function cpfDe(base9) {
  const b = String(base9).padStart(9, '0').split('').map(Number);
  const dv = (arr) => { const s = arr.reduce((a, d, i) => a + d * (arr.length + 1 - i), 0); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  b.push(dv(b)); b.push(dv(b));
  return b.join('');
}
const semZeros = (d) => d.replace(/^0+/, ''); // como o Excel mostra um CPF que começa com 0
const fmtCnpj = (c) => c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');

const PERSONAS = [
  {
    id: 'escola', nome: 'Escola Pequeno Príncipe', doc: () => cnpj(31), operador: 'adm', pix: 'financeiro@pequenoprincipe.com.br',
    // Exportação do sistema escolar: responsável financeiro paga; CPF começando com 0 perdeu o zero no Excel; data sem zero à esquerda
    csv: () => [
      'Aluno;Responsável Financeiro;CPF do Responsável;Celular;E-mail;Mês de Referência;Valor da Mensalidade;Vencimento',
      `Pedro Lima;Carla Lima;${semZeros(cpfDe(12345678))};(71) 99876-1111;carla@gmail.com;Setembro/2026;850,00;5/9/2026`,
      `Pedro Lima;Carla Lima;${semZeros(cpfDe(12345678))};(71) 99876-1111;carla@gmail.com;Outubro/2026;850,00;5/10/2026`,
      `Ana Souza;Marcos Souza;${cpf(41)};71 98888-2222;;Outubro/2026;920,50;05/10/2026`,
    ].join('\n'),
    espera: { devedores: 2, dividas: 2, parcelas: 2 }, agrupar: true,
  },
  {
    id: 'clinica', nome: 'Clínica Sorriso Odontologia', doc: () => cnpj(32), operador: 'fin', pix: '71988776655',
    // Tratamento parcelado; a recepção/financeiro é quem cobra (perfil Financeiro)
    csv: () => [
      'Paciente;CPF;Telefone;Tratamento;Parcela;Valor;Data de Vencimento',
      `Joana Prado;${cpf(51)};71 3333-4444;Implante;3/10;R$ 480,00;10/08/2026`,
      `Rui Barros;${cpf(52)};71991234567;Aparelho;5/12;R$ 210,00;15/09/2026`,
    ].join('\n'),
    espera: { devedores: 2, dividas: 2 },
  },
  {
    id: 'academia', nome: 'Academia FitMax', doc: () => cnpj(33), operador: 'adm', pix: null,
    // Muitos alunos sem CPF no cadastro; só nome, telefone e plano
    csv: () => [
      'Nome;Matrícula;Plano;Telefone;Valor;Vencimento',
      'Bruno Alves;1021;Mensal;71 99111-0001;99,90;10/10/2026',
      'Carla Dias;1022;Trimestral;71 99111-0002;269,90;10/09/2026',
      'Diego Reis;1023;Mensal;(71) 99111-0003;99,9;10/10/2026',
    ].join('\n'),
    espera: { devedores: 3, dividas: 3 },
  },
  {
    id: 'condominio', nome: 'Administradora Jardins (condomínio)', doc: () => cnpj(34), operador: 'adm', pix: 'aleatoria',
    // Taxa condominial + multa + juros em colunas separadas; uma unidade é de empresa (CNPJ formatado)
    csv: () => [
      'Unidade;Proprietário;CPF/CNPJ;Telefone;Competência;Taxa Condominial;Multa;Juros;Vencimento',
      `Apto 101;Helena Rocha;${cpf(61)};71 98765-0001;08/2026;650,00;13,00;6,50;10/08/2026`,
      `Sala 3;Rocha Imóveis Ltda;${fmtCnpj(cnpj(62))};71 3555-0002;08/2026;1.200,00;24,00;12,00;10/08/2026`,
    ].join('\n'),
    espera: { devedores: 2, dividas: 2, encargos: 5550 },
  },
  {
    id: 'loja', nome: 'Moda Center (crediário)', doc: () => cnpj(35), operador: 'adm', pix: 'cnpj',
    // Carnê: o mesmo cliente com várias parcelas; coluna "Vencto"; valor sem centavos completos
    csv: () => [
      'Cliente;CPF;Fone;Carnê;Parcela;Valor Parcela;Vencto',
      `Sônia Melo;${cpf(71)};7133224455;C-881;2/6;89,9;10/08/2026`,
      `Sônia Melo;${cpf(71)};7133224455;C-881;3/6;89,9;10/09/2026`,
      `Sônia Melo;${cpf(71)};7133224455;C-881;4/6;89,9;10/10/2026`,
    ].join('\n'),
    espera: { devedores: 1, dividas: 1, parcelas: 3 }, agrupar: true,
  },
  {
    id: 'distribuidora', nome: 'Bahia Alimentos (B2B)', doc: () => cnpj(36), operador: 'adm', pix: 'cnpj',
    // Clientes são empresas; duplicatas de valor alto; CNPJ formatado; "Tipo" como Jurídica
    csv: () => [
      'Razão Social;Tipo;CNPJ;Contato;Telefone;Duplicata;Valor;Vencimento;Juros',
      `Mercado Bom Preço Ltda;Jurídica;${fmtCnpj(cnpj(81))};Seu Zé;71 3222-1000;DP-5501;15.250,00;20/09/2026;152,50`,
      `Padaria Pão Quente ME;J;${fmtCnpj(cnpj(82))};Dona Rita;71 3222-2000;DP-5502;4.780,90;25/09/2026;0`,
    ].join('\n'),
    espera: { devedores: 2, dividas: 2 },
  },
  {
    id: 'provedor', nome: 'NetFibra (provedor de internet)', doc: () => cnpj(37), operador: 'adm', pix: 'cnpj',
    // Base grande (25 clientes) no teste grátis de 20 devedores: a prévia precisa avisar antes de importar
    csv: () => ['Cliente;Documento;Celular;Plano;Fatura;Valor;Vencimento',
      ...Array.from({ length: 25 }, (_, i) => `Cliente ${i + 1};${cpf(900 + i)};7199000${String(1000 + i)};100 Mega;F-${i + 1};79,90;10/10/2026`)].join('\n'),
    espera: { devedores: 20, limite: true },
  },
  {
    id: 'imobiliaria', nome: 'Imobiliária Lar Doce Lar', doc: () => cnpj(38), operador: 'adm', pix: 'cnpj',
    // Sistema de locação exporta data com hora e coluna "Valor Total"
    csv: () => [
      'Inquilino;CPF;Telefone;Imóvel;Valor Total;Data Vencimento',
      `Otávio Nunes;${cpf(91)};71 99333-1111;Rua das Flores, 20 - apto 302;2.350,00;2026-09-05 00:00:00`,
    ].join('\n'),
    espera: { devedores: 1, dividas: 1 },
  },
  {
    id: 'idiomas', nome: 'Speak Up Idiomas', doc: () => cnpj(39), operador: 'adm', pix: 'cnpj',
    // Planilha com cabeçalhos em inglês (sistema importado) e ano com 2 dígitos
    csv: () => [
      'name,document,phone,email,amount,due_date',
      `Lucas Prado,${cpf(95)},71999887766,lucas@email.com,"1.050,00",08/09/26`,
    ].join('\n'),
    espera: { devedores: 1, dividas: 1 },
  },
  {
    id: 'psicologa', nome: 'Dra. Ana Clara (psicóloga autônoma)', doc: () => cpf(99), operador: 'adm', pix: 'cpf', semImportacao: true,
    // Profissional liberal com CPF (sem CNPJ); cadastra os pacientes à mão; um deles não informou CPF
    manuais: [{ nome: 'Paciente Rafael', tipo_pessoa: 'PF', cpf_cnpj: '', whatsapp: '71998887766', valor: 60000, descricao: 'Sessões de setembro' }],
    espera: { devedores: 1, dividas: 1 },
  },
];

async function jornada(t, p, travas) {
  const adm = `dono@${p.id}.com`, fin = `fin@${p.id}.com`;
  const passo = async (nome, fn) => { try { return await fn(); } catch (e) { travas.push(`${p.nome}: ${nome} → ${e.message}`); return null; } };
  const ok = async (email, acao, dados) => { const r = await t.as(email, acao, dados); if (r.status !== 200) throw new Error(r.body?.error || `HTTP ${r.status}`); return r.body.data; };

  const reg = await passo('cadastrar a empresa', () => ok(adm, 'registrarEmpresa', {
    razao_social: p.nome, nome_fantasia: p.nome, cnpj: p.doc(), email: `contato@${p.id}.com.br`, telefone: '71999990000',
    endereco: 'Av. Sete, 100 - Salvador/BA', responsavel_legal: 'Responsável', admin_nome: 'Dono', aceite_termos: true, aceite_privacidade: true,
  }));
  if (!reg) return;
  await passo('escolher o serviço', () => ok(adm, 'escolherServico', { modalidade_servico: 'PLATAFORMA' }));
  await passo('convidar o financeiro', () => ok(adm, 'convidarUsuario', { nome: 'Financeiro', email: fin, perfil: 'FINANCEIRO_EMPRESA' }));
  const quem = p.operador === 'fin' ? fin : adm;

  if (!p.semImportacao) {
    const previa = await passo('ver a prévia da planilha', () => ok(adm, 'importarPlanilha', { csv: p.csv(), dryRun: true, agrupar_por_devedor: !!p.agrupar }));
    if (!previa) return;
    if (previa.com_erro) travas.push(`${p.nome}: prévia com ${previa.com_erro} linha(s) com erro → ${previa.erros.slice(0, 3).map((e) => `linha ${e.linha}: ${e.erros.join(', ')}`).join(' | ')}`);
    if (p.espera.limite && !previa.aviso_limite) travas.push(`${p.nome}: a prévia não avisa que o plano/teste não comporta todos os devedores`);
    const imp = await passo('importar a planilha', () => ok(adm, 'importarPlanilha', { csv: p.csv(), dryRun: false, agrupar_por_devedor: !!p.agrupar }));
    if (!imp) return;
  } else {
    for (const m of p.manuais) {
      const dev = await passo('cadastrar paciente sem CPF', () => ok(quem, 'salvarDevedor', { nome: m.nome, tipo_pessoa: m.tipo_pessoa, cpf_cnpj: m.cpf_cnpj, whatsapp: m.whatsapp }));
      if (!dev) return;
      await passo('lançar a dívida', () => ok(quem, 'salvarDivida', { devedor_id: dev.id, descricao: m.descricao, valor_original_centavos: m.valor, data_vencimento: '2026-09-30' }));
    }
  }
  const devedores = await t.db.Devedor.filter({ empresa_id: reg.empresa.id });
  const dividas = await t.db.Divida.filter({ empresa_id: reg.empresa.id });
  if (devedores.length !== p.espera.devedores) travas.push(`${p.nome}: esperava ${p.espera.devedores} devedores, ficaram ${devedores.length}`);
  if (p.espera.dividas && dividas.length !== p.espera.dividas) travas.push(`${p.nome}: esperava ${p.espera.dividas} dívida(s) (uma por devedor/título), ficaram ${dividas.length}`);
  if (p.espera.parcelas) {
    const parc = (await t.db.Parcela.filter({ empresa_id: reg.empresa.id })).filter((x) => x.status !== 'SUBSTITUIDA');
    if (parc.length !== p.espera.parcelas) travas.push(`${p.nome}: esperava ${p.espera.parcelas} parcelas guardadas, ficaram ${parc.length}`);
  }
  if (p.espera.encargos) {
    const enc = dividas.reduce((s, d) => s + (d.encargos_centavos || 0), 0);
    if (enc !== p.espera.encargos) travas.push(`${p.nome}: multa e juros não entraram como encargos (somou ${enc} centavos)`);
  }
  if (!dividas.length) return;

  // Cobrança em lote: todas as dívidas vencidas de uma vez
  const casos = await passo('iniciar a cobrança de todas as dívidas de uma vez', () => ok(quem, 'abrirCobrancaPropria', { divida_ids: dividas.map((d) => d.id) }));
  const listaCasos = await t.db.CasoCobranca.filter({ empresa_id: reg.empresa.id });
  if (!listaCasos.length) { travas.push(`${p.nome}: nenhuma cobrança aberta`); return; }
  const caso = listaCasos[0];
  await passo('preparar a mensagem de WhatsApp', () => ok(quem, 'prepararMensagem', { caso_id: caso.id, canal: 'WHATSAPP' }));

  if (p.pix) {
    const chave = p.pix === 'cnpj' ? reg.empresa.cnpj : p.pix === 'cpf' ? reg.empresa.cnpj : p.pix === 'aleatoria' ? '123e4567-e89b-42d3-a456-426614174000' : p.pix;
    await passo('cadastrar a chave Pix', () => ok(adm, 'salvarRecebimentoPix', { chave, nome: p.nome.slice(0, 25), cidade: 'Salvador' }));
  }
  const neg = await passo('propor acordo (entrada + 3x)', () => ok(quem, 'proporNegociacao', { caso_id: caso.id, desconto_bps: 500, entrada_centavos: 1000, quantidade_parcelas: 3, primeira_data_vencimento: '2026-12-10', data_entrada: '2026-11-14' }));
  if (!neg) return;
  const ac = await passo('formalizar o acordo', () => ok(quem, 'formalizarAcordo', { negociacao_id: neg.id, aceite_devedor: true, meio_aceite: 'WHATSAPP', data_aceite: '2026-11-11' }));
  if (!ac) return;
  if (p.pix) {
    const pags = await t.db.PagamentoParcela.filter({ empresa_id: reg.empresa.id });
    if (!pags.some((x) => x.token_publico)) travas.push(`${p.nome}: acordo sem página de Pix para o devedor pagar`);
  }
  const pag = await passo('registrar o pagamento da entrada', () => ok(fin, 'informarPagamento', { caso_id: caso.id, valor_centavos: 1000, data_informada: '2026-11-14' }));
  if (pag) await passo('confirmar o pagamento', () => ok(fin, 'confirmarPagamento', { pagamento_id: pag.id, valor_confirmado_centavos: 1000 }));
  await passo('ver o painel', () => ok(adm, 'dashboardEmpresa', {}));
}

test('10 clientes de ramos diferentes usam a plataforma de ponta a ponta sem travar', async () => {
  const t = app();
  await t.db.UsuarioPlataforma.create({ nome: 'Super', email: 'super@hs.com', perfil: 'SUPERADMIN_HS', empresa_id: null, status: 'ATIVO' });
  await t.ok('super@hs.com', 'seedPlanos');
  const travas = [];
  for (const p of PERSONAS) await jornada(t, p, travas);
  if (travas.length) console.log(`\nTRAVAS (${travas.length}):\n- ${travas.join('\n- ')}\n`);
  assert.deepEqual(travas, []);
});
