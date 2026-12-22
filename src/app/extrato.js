// Baixa pelo extrato: a empresa envia o extrato do banco dela (OFX ou CSV, qualquer banco) e o sistema
// encontra quais mensalidades foram pagas. Só dá baixa sozinho quando é seguro (identificador do Pix, ou
// valor exato + nome de quem pagou); o resto vira sugestão para a empresa confirmar com um clique.
import { lerExtrato, conciliar, valoresAceitos } from '../core/extrato.js';
import { AccessError, getById, find, exigir, paginar, empresaAlvo } from './context.js';
import { darBaixa, configDe, encargosDe } from './mensalidades.js';

const ABERTAS = ['A_VENCER', 'ATRASADA', 'COM_ACORLY'];
const MAX_BYTES = 3 * 1024 * 1024;

function exigirEmpresa(ctx) { if (!ctx.user?.empresa_id) throw new AccessError('Somente a empresa envia o extrato dela'); }

async function abertasDaEmpresa(ctx, empresa_id) {
  // com multa e juros ligados, o crédito pode vir com o valor atualizado
  const encargos = encargosDe(await configDe(ctx, empresa_id));
  const nomes = new Map();
  const out = [];
  for (const m of (await find(ctx, 'Mensalidade', { empresa_id })).filter((x) => ABERTAS.includes(x.status))) {
    if (!nomes.has(m.devedor_id)) nomes.set(m.devedor_id, (await getById(ctx, 'Devedor', m.devedor_id))?.nome || '');
    out.push({ ...m, nome: nomes.get(m.devedor_id), encargos });
  }
  return out;
}

async function lancamentoDaEmpresa(ctx, id) {
  const l = await getById(ctx, 'LancamentoExtrato', id);
  if (!l || l.empresa_id !== ctx.user.empresa_id) throw new AccessError('Lançamento não encontrado', 404);
  return l;
}

export const actions = {
  /** Lê o extrato, ignora o que já foi importado e concilia os créditos com as mensalidades em aberto. */
  importarExtrato: {
    perm: 'pagamento.confirmar',
    async run(ctx, input) {
      exigirEmpresa(ctx);
      const empresa_id = ctx.user.empresa_id;
      const texto = String(input.conteudo || '');
      exigir(texto.trim(), 'Arquivo vazio');
      exigir(texto.length <= MAX_BYTES, 'Arquivo grande demais: exporte um período menor (até 3 MB)');
      const lidos = lerExtrato(texto, input.nome_arquivo || '');
      exigir(lidos.length, 'Não encontrei lançamentos no arquivo. Exporte o extrato em OFX (Money/Quicken) ou CSV, com as colunas de data, descrição e valor.');
      const creditos = lidos.filter((l) => l.valor_centavos > 0);
      const ja = new Set((await find(ctx, 'LancamentoExtrato', { empresa_id })).map((l) => l.chave));
      let abertas = await abertasDaEmpresa(ctx, empresa_id);
      const agora = ctx.now().toISOString();
      const r = { lancamentos: lidos.length, creditos: creditos.length, repetidos: 0, baixados: [], sugestoes: 0, sem_par: 0 };
      const vistos = new Set();
      for (const l of creditos.sort((a, b) => a.data.localeCompare(b.data))) {
        if (ja.has(l.chave) || vistos.has(l.chave)) { r.repetidos++; continue; }
        vistos.add(l.chave);
        const c = conciliar(l, abertas);
        const base = { empresa_id, chave: l.chave, data: l.data, valor_centavos: l.valor_centavos, descricao: String(l.descricao || '').slice(0, 300), arquivo: String(input.nome_arquivo || '').slice(0, 120), importado_em: agora, importado_por: ctx.user.nome || ctx.user.email };
        if (c.tipo === 'AUTO') {
          const m = abertas.find((x) => x.id === c.mensalidade_id);
          await darBaixa(ctx, m, { valor: l.valor_centavos, quando: `${l.data}T12:00:00.000Z`, baixa: 'EXTRATO', por: `Extrato do banco (${c.motivo})` });
          await ctx.db.LancamentoExtrato.create({ ...base, situacao: 'BAIXADO', mensalidade_id: m.id, motivo: c.motivo });
          abertas = abertas.filter((x) => x.id !== m.id);
          r.baixados.push({ nome: m.nome, descricao: m.descricao, valor_centavos: l.valor_centavos, data: l.data });
        } else if (c.tipo === 'SUGESTAO') {
          await ctx.db.LancamentoExtrato.create({ ...base, situacao: 'SUGESTAO', candidatas: c.candidatas });
          r.sugestoes++;
        } else {
          await ctx.db.LancamentoExtrato.create({ ...base, situacao: 'SEM_PAR' });
          r.sem_par++;
        }
      }
      return r;
    },
  },

  /** Créditos esperando confirmação, com as mensalidades possíveis. */
  conferenciaExtrato: {
    perm: 'pagamento.ler',
    async run(ctx, input = {}) {
      const empresa_id = await empresaAlvo(ctx, input);
      const rows = (await find(ctx, 'LancamentoExtrato', { empresa_id, situacao: input.situacao || 'SUGESTAO' }));
      const itens = [];
      for (const l of rows) {
        const opcoes = [];
        for (const id of l.candidatas || []) {
          const m = await getById(ctx, 'Mensalidade', id);
          if (m && ABERTAS.includes(m.status)) opcoes.push({ id: m.id, descricao: m.descricao, vencimento: m.vencimento, valor_centavos: m.valor_centavos, nome: (await getById(ctx, 'Devedor', m.devedor_id))?.nome || '—' });
        }
        // outras mensalidades em aberto com o mesmo valor (caso a sugestão não seja a certa)
        const ja = new Set(opcoes.map((o) => o.id));
        const outras = [];
        const encargos = encargosDe(await configDe(ctx, l.empresa_id));
        for (const m of (await find(ctx, 'Mensalidade', { empresa_id: l.empresa_id })).filter((x) => ABERTAS.includes(x.status) && valoresAceitos({ ...x, encargos }, l.data).has(l.valor_centavos) && !ja.has(x.id)).slice(0, 30)) {
          outras.push({ id: m.id, descricao: m.descricao, vencimento: m.vencimento, nome: (await getById(ctx, 'Devedor', m.devedor_id))?.nome || '—' });
        }
        itens.push({ ...l, opcoes, outras });
      }
      return paginar(itens, { ...input, ordenarPor: 'data', ordem: 'desc', camposBusca: ['descricao'] });
    },
  },

  /** Confirma que o crédito pagou esta mensalidade (escolhida entre as sugeridas ou qualquer outra em aberto). */
  confirmarExtrato: {
    perm: 'pagamento.confirmar',
    async run(ctx, input) {
      exigirEmpresa(ctx);
      const l = await lancamentoDaEmpresa(ctx, input.lancamento_id);
      exigir(['SUGESTAO', 'SEM_PAR'].includes(l.situacao), 'Este crédito já foi conferido');
      const m = await getById(ctx, 'Mensalidade', input.mensalidade_id);
      if (!m || m.empresa_id !== l.empresa_id) throw new AccessError('Mensalidade não encontrada', 404);
      exigir(ABERTAS.includes(m.status), 'Esta mensalidade não está em aberto');
      await darBaixa(ctx, m, { valor: l.valor_centavos, quando: `${l.data}T12:00:00.000Z`, baixa: 'EXTRATO', por: `Extrato do banco (confirmado por ${ctx.user.nome || ctx.user.email})` });
      return ctx.db.LancamentoExtrato.update(l.id, { situacao: 'BAIXADO', mensalidade_id: m.id, motivo: 'Confirmado pela empresa' });
    },
  },

  /** Não é mensalidade (outra receita): some da conferência. */
  ignorarExtrato: {
    perm: 'pagamento.confirmar',
    async run(ctx, input) {
      exigirEmpresa(ctx);
      const l = await lancamentoDaEmpresa(ctx, input.lancamento_id);
      exigir(['SUGESTAO', 'SEM_PAR'].includes(l.situacao), 'Este crédito já foi conferido');
      return ctx.db.LancamentoExtrato.update(l.id, { situacao: 'IGNORADO' });
    },
  },
};
