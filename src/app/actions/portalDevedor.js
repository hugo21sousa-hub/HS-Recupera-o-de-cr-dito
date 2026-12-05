// Ações internas do portal do devedor: gerar o link (com mensagem pronta) e as regras que o credor define.
import { isHS, podeAcessarCasoHS, requirePerm } from '../../core/permissions.js';
import { getById, find, alterar, exigir, AccessError } from '../context.js';
import { telefoneBR } from '../../core/documento.js';
import { linkDoPortal, mensagemPortal, politicaPortal, ofertasPortal, PADRAO_PORTAL } from '../portal.js';

async function devedorComAcesso(ctx, devedor_id) {
  const d = await getById(ctx, 'Devedor', devedor_id);
  if (!d) throw new AccessError('Devedor não encontrado', 404);
  if (isHS(ctx.user)) {
    const casos = await find(ctx, 'CasoCobranca', { devedor_id: d.id });
    if (!casos.some((c) => podeAcessarCasoHS(ctx.user, c))) throw new AccessError('Devedor não encontrado', 404);
  } else if (d.empresa_id !== ctx.user.empresa_id) throw new AccessError('Devedor não encontrado', 404);
  return d;
}

async function configDaEmpresa(ctx, empresa_id) {
  return (await find(ctx, 'ConfiguracaoEmpresa', { empresa_id }))[0] || await ctx.db.ConfiguracaoEmpresa.create({ empresa_id });
}

export const actions = {
  /** Link do portal para o devedor + mensagem pronta (WhatsApp ou e-mail). */
  portalDoDevedor: {
    perm: 'interacao.registrar',
    async run(ctx, { devedor_id }) {
      const d = await devedorComAcesso(ctx, devedor_id);
      exigir(!d.nao_contatar, 'O devedor pediu para não ser contatado.');
      const cfg = (await find(ctx, 'ConfiguracaoEmpresa', { empresa_id: d.empresa_id }))[0];
      exigir(cfg?.portal_ativo !== false, 'O portal do devedor está desligado nas configurações do credor.');
      const p = await linkDoPortal(ctx, d);
      const empresa = await getById(ctx, 'Empresa', d.empresa_id);
      const link = `${ctx.urlBase || ''}/portal/${p.token}`;
      return { link, expira_em: p.expira_em, telefone: telefoneBR(d.whatsapp) || telefoneBR(d.telefone) || null, mensagem: mensagemPortal({ nome: d.nome, credor: empresa.nome_fantasia || empresa.razao_social, link }), assunto: `Seu débito com a ${empresa.nome_fantasia || empresa.razao_social}: pague com desconto ou parcelado` };
    },
  },

  /** Regras do portal da empresa e um exemplo de como fica para uma dívida de R$ 1.000. */
  regrasPortal: {
    perm: 'empresa.ler',
    async run(ctx, input = {}) {
      const empresa_id = isHS(ctx.user) ? input.empresa_id : ctx.user.empresa_id;
      exigir(empresa_id, 'Empresa obrigatória');
      const cfg = (await find(ctx, 'ConfiguracaoEmpresa', { empresa_id }))[0];
      const pol = politicaPortal(cfg);
      return { ...pol, padrao: PADRAO_PORTAL, exemplo: ofertasPortal(100000, pol, ctx.now().toISOString().slice(0, 10)).map((o) => o.rotulo) };
    },
  },

  salvarRegrasPortal: {
    perm: 'empresa.editar',
    async run(ctx, input) {
      requirePerm(ctx.user, 'empresa.editar');
      const cfg = await configDaEmpresa(ctx, ctx.user.empresa_id);
      const desc = Number(input.desconto_bps), max = Number(input.max_pagamentos), ent = Number(input.entrada_min_bps), min = Number(input.parcela_min_centavos);
      exigir(Number.isInteger(desc) && desc >= 0 && desc <= 9000, 'Desconto à vista entre 0% e 90%');
      exigir(Number.isInteger(max) && max >= 1 && max <= 24, 'Máximo de pagamentos entre 1 (só à vista) e 24');
      exigir(Number.isInteger(ent) && ent >= 0 && ent <= 9000, 'Entrada mínima entre 0% e 90%');
      exigir(Number.isInteger(min) && min >= 0, 'Parcela mínima inválida');
      await alterar(ctx, 'ConfiguracaoEmpresa', cfg, { portal_ativo: input.ativo !== false, portal_desconto_avista_bps: desc, portal_max_parcelas: max, portal_entrada_min_bps: ent, portal_parcela_min_centavos: min }, 'REGRAS_PORTAL_DEVEDOR');
      return actions.regrasPortal.run(ctx, {});
    },
  },
};
