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

const DIA_MS = 864e5;
const diaBR = (ms) => new Date(ms - 3 * 3600e3).toISOString().slice(0, 10);
/** Acordos fechados pelo próprio devedor (os anteriores ao campo "origem" são reconhecidos pelo aceite sem usuário). */
const diaAcordo = (a) => (a.termo_aceito_em ? diaBR(Date.parse(a.termo_aceito_em)) : a.data_aceite || '');
const doPortal = (a) => a.origem === 'PORTAL' || (!a.origem && !a.formalizado_por && !a.termo_gerado_por && !!a.termo_aceite_nome);

export const actions = {
  /** Painel do superadmin: uso do portal do devedor em todas as empresas (links, buscas no site, acessos e acordos). */
  painelPortal: {
    perm: 'config.sistema',
    async run(ctx, { dias = 30 } = {}) {
      exigir(isHS(ctx.user), 'Somente a equipe Acorly');
      dias = [7, 30, 90, 365].includes(Number(dias)) ? Number(dias) : 30;
      const agoraMs = ctx.now().getTime();
      const desde = diaBR(agoraMs - (dias - 1) * DIA_MS);
      const empresas = (await find(ctx, 'Empresa', {})).filter((e) => !e.conta_teste);
      const empNome = new Map(empresas.map((e) => [e.id, e.nome_fantasia || e.razao_social]));
      const valida = (empresa_id) => !empresa_id || empNome.has(empresa_id);
      const eventos = (await find(ctx, 'EventoPortal', {})).filter((ev) => ev.dia >= desde && valida(ev.empresa_id));
      const acordosTodos = (await find(ctx, 'Acordo', {})).filter((a) => empNome.has(a.empresa_id) && diaAcordo(a) >= desde);
      const acordos = acordosTodos.filter(doPortal);
      const ids = new Set(acordos.map((a) => a.id));
      const recebidoPor = new Map();
      for (const pg of await find(ctx, 'Pagamento', { status_confirmacao: 'CONFIRMADO' })) {
        if (pg.acordo_id && ids.has(pg.acordo_id)) recebidoPor.set(pg.acordo_id, (recebidoPor.get(pg.acordo_id) || 0) + (pg.valor_centavos || 0));
      }
      const origemAcordo = new Map(eventos.filter((ev) => ev.tipo === 'ACORDO' && ev.acordo_id).map((ev) => [ev.acordo_id, ev.origem]));
      const conta = (f) => eventos.filter(f).length;
      const acessos = eventos.filter((ev) => ev.tipo === 'ACESSO');
      const devedoresAcesso = new Set(acessos.map((ev) => ev.devedor_id).filter(Boolean));
      const valor = acordos.reduce((t, a) => t + (a.valor_acordado_centavos || 0), 0);
      const recebido = [...recebidoPor.values()].reduce((t, v) => t + v, 0);

      // série diária
      const serie = [];
      for (let i = dias - 1; i >= 0; i--) {
        const dia = diaBR(agoraMs - i * DIA_MS);
        serie.push({ dia, acessos: acessos.filter((ev) => ev.dia === dia).length, acordos: acordos.filter((a) => diaAcordo(a) === dia).length });
      }

      // por empresa
      const cfgs = new Map((await find(ctx, 'ConfiguracaoEmpresa', {})).map((c) => [c.empresa_id, c]));
      const porEmpresa = new Map();
      const linha = (id) => {
        if (!porEmpresa.has(id)) porEmpresa.set(id, { empresa_id: id, empresa: empNome.get(id) || '—', portal_ativo: cfgs.get(id)?.portal_ativo !== false, links: 0, acessos: 0, acordos: 0, valor_centavos: 0, recebido_centavos: 0 });
        return porEmpresa.get(id);
      };
      for (const ev of eventos) {
        if (!ev.empresa_id) continue;
        if (ev.tipo === 'LINK_GERADO') linha(ev.empresa_id).links++;
        if (ev.tipo === 'ACESSO') linha(ev.empresa_id).acessos++;
      }
      for (const a of acordos) { const l = linha(a.empresa_id); l.acordos++; l.valor_centavos += a.valor_acordado_centavos || 0; l.recebido_centavos += recebidoPor.get(a.id) || 0; }

      const ultimos = [];
      for (const a of [...acordos].sort((x, y) => ((x.termo_aceito_em || x.data_aceite || '') < (y.termo_aceito_em || y.data_aceite || '') ? 1 : -1)).slice(0, 20)) {
        const caso = await getById(ctx, 'CasoCobranca', a.caso_id);
        const dev = caso ? await getById(ctx, 'Devedor', caso.devedor_id) : null;
        ultimos.push({
          acordo_id: a.id, caso_id: a.caso_id, quando: a.termo_aceito_em || a.data_aceite, empresa: empNome.get(a.empresa_id) || '—', devedor: dev?.status === 'ANONIMIZADO' ? 'Titular anonimizado' : dev?.nome || '—',
          modalidade: caso?.modalidade_cobranca || null, pagamentos: (a.quantidade_parcelas || 0) + (a.entrada_centavos > 0 ? 1 : 0), valor_centavos: a.valor_acordado_centavos, recebido_centavos: recebidoPor.get(a.id) || 0,
          status: a.status, origem: origemAcordo.get(a.id) || 'LINK',
        });
      }

      return {
        dias, desde, gerado_em: new Date(agoraMs).toISOString(),
        links_gerados: conta((ev) => ev.tipo === 'LINK_GERADO'),
        buscas_site: conta((ev) => ev.tipo === 'BUSCA_SITE'), buscas_encontradas: conta((ev) => ev.tipo === 'BUSCA_SITE' && ev.encontrou),
        acessos: acessos.length, acessos_link: acessos.filter((ev) => ev.origem === 'LINK').length, acessos_site: acessos.filter((ev) => ev.origem === 'SITE').length,
        devedores_acessaram: devedoresAcesso.size,
        acordos: acordos.length, acordos_site: acordos.filter((a) => origemAcordo.get(a.id) === 'SITE').length, valor_acordado_centavos: valor, recebido_centavos: recebido,
        acordos_total_periodo: acordosTodos.length,
        participacao_bps: acordosTodos.length ? Math.round((acordos.length / acordosTodos.length) * 10000) : null,
        conversao_bps: devedoresAcesso.size ? Math.round((Math.min(acordos.length, devedoresAcesso.size) / devedoresAcesso.size) * 10000) : null,
        ticket_medio_centavos: acordos.length ? Math.round(valor / acordos.length) : null,
        serie,
        por_empresa: [...porEmpresa.values()].sort((a, b) => b.acordos - a.acordos || b.acessos - a.acessos),
        portal_desligado: empresas.filter((e) => cfgs.get(e.id)?.portal_ativo === false).map((e) => e.nome_fantasia || e.razao_social),
        ultimos,
      };
    },
  },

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
