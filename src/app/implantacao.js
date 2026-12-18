// Implantação do WhatsApp oficial de cada cliente: começa quando a assinatura é ativada e a equipe Acorly tem até 7 dias.
// Avisa o superadmin e o cliente, mostra as pendentes no painel do admin e no e-mail das 7h.
import { find, getById, notificar } from './context.js';

export const PRAZO_IMPLANTACAO_DIAS = 7;
const hojeBR = (ctx) => new Date(ctx.now().getTime() - 3 * 3600e3).toISOString().slice(0, 10);
const somaDias = (iso, d) => new Date(Date.parse(`${iso}T12:00:00Z`) + d * 864e5).toISOString().slice(0, 10);
const diasEntre = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);
export const dataBR = (iso) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');
const nome = (e) => e?.nome_fantasia || e?.razao_social || 'cliente';

/** Na primeira ativação da assinatura: abre a implantação (uma vez por empresa) e avisa a equipe e o cliente. */
export async function iniciarImplantacaoWhatsApp(ctx, empresa_id) {
  let cfg = (await find(ctx, 'ConfiguracaoEmpresa', { empresa_id }))[0];
  if (cfg?.zap_conectado_em || cfg?.zap_implantacao_inicio) return null;
  const empresa = await getById(ctx, 'Empresa', empresa_id);
  if (!empresa || empresa.conta_teste) return null;
  const inicio = hojeBR(ctx);
  const prazo = somaDias(inicio, PRAZO_IMPLANTACAO_DIAS);
  cfg = cfg || await ctx.db.ConfiguracaoEmpresa.create({ empresa_id });
  await ctx.db.ConfiguracaoEmpresa.update(cfg.id, { zap_implantacao_inicio: inicio, zap_implantacao_prazo: prazo });
  await notificar(ctx, null, {
    perfis: ['SUPERADMIN_HS'], tipo: 'ASSINATURA', titulo: `Nova assinatura: implantar o WhatsApp oficial de ${nome(empresa)} até ${dataBR(prazo)}`,
    mensagem: `A assinatura foi ativada hoje. Prazo de ${PRAZO_IMPLANTACAO_DIAS} dias: criar o app na Meta do cliente, cadastrar o cartão da Acorly e conectar o número na ficha da empresa.`, link: '/hs/empresas',
  });
  await notificar(ctx, empresa_id, {
    perfis: ['ADMIN_EMPRESA'], tipo: 'ASSINATURA', titulo: 'Implantação do seu WhatsApp oficial começou',
    mensagem: `A equipe Acorly conclui até ${dataBR(prazo)} e avisa você. Enquanto isso, envie os lembretes pelo seu WhatsApp com um clique, em Mensalidades.`, link: '/mensalidades',
  });
  return { inicio, prazo };
}

/** Quando a equipe Acorly conecta o número: avisa o cliente que está ativo. */
export async function concluirImplantacaoWhatsApp(ctx, empresa_id, numero) {
  await notificar(ctx, empresa_id, {
    perfis: ['ADMIN_EMPRESA'], tipo: 'ASSINATURA', titulo: 'Seu WhatsApp oficial está ativo',
    mensagem: `Os lembretes passam a sair sozinhos pelo número ${numero || 'da sua empresa'}, e as respostas dos seus clientes chegam em Conversas no WhatsApp.`, link: '/mensalidades',
  });
}

/** Implantações abertas (assinatura ativa e número ainda não conectado), da mais urgente para a menos. */
export async function implantacoesPendentes(ctx) {
  const hoje = hojeBR(ctx);
  const out = [];
  for (const c of await find(ctx, 'ConfiguracaoEmpresa', {})) {
    if (!c.zap_implantacao_inicio || c.zap_conectado_em) continue;
    const e = await getById(ctx, 'Empresa', c.empresa_id);
    if (!e || ['CANCELADA', 'SUSPENSA'].includes(e.status)) continue;
    const faltam = diasEntre(hoje, c.zap_implantacao_prazo);
    out.push({ empresa_id: e.id, empresa: nome(e), telefone: e.contato_telefone || e.telefone || '', inicio: c.zap_implantacao_inicio, prazo: c.zap_implantacao_prazo, faltam, atrasada: faltam < 0, ficha: e });
  }
  return out.sort((a, b) => a.faltam - b.faltam);
}

export const actions = {
  listarImplantacoesWhatsApp: {
    perm: 'empresa.gerenciar_todas',
    async run(ctx) { return { itens: await implantacoesPendentes(ctx), prazo_dias: PRAZO_IMPLANTACAO_DIAS }; },
  },
};
