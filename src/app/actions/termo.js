// Termo de acordo com aceite eletrônico: para dívidas a partir de R$ 5.000, quem formaliza o acordo pode
// enviar ao devedor um termo (acordo e confissão de dívida) para ele ler e aceitar por um link.
// O texto é fixado na geração e identificado por um hash (SHA-256); o aceite guarda data, hora, IP,
// aparelho e o nome digitado. É prova do acordo; não substitui assinatura com certificado/provedor.
import { hashTexto } from '../../core/contrato.js';
import { formatBRL } from '../../core/money.js';
import { formatarDocumento, identificacaoCredor } from '../../core/documento.js';
import { AccessError, getById, find, alterar, carregarCaso, exigir, notificar } from '../context.js';
import { isHS } from '../../core/permissions.js';

export const LIMITE_TERMO_CENTAVOS = 500000; // R$ 5.000,00
export const DIAS_TOLERANCIA_TERMO = 30;
const dataBR = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '');

/** CPF/CNPJ do devedor mascarado no termo (o link é público): só os últimos dígitos. */
function docMascarado(doc) {
  const f = formatarDocumento(doc || '');
  if (!f) return '';
  return f.replace(/\d(?=[\d.\-/]{5})/g, '•');
}

/** Saldo da dívida que serve de base para a regra dos R$ 5.000 (o da proposta que virou o acordo). */
export async function baseDoTermo(ctx, acordo) {
  const neg = acordo.negociacao_id ? await getById(ctx, 'Negociacao', acordo.negociacao_id) : null;
  return neg?.saldo_base_centavos ?? (acordo.valor_acordado_centavos + (acordo.desconto_centavos || 0));
}

export async function textoTermo(ctx, acordo) {
  const [empresa, divida, caso] = await Promise.all([getById(ctx, 'Empresa', acordo.empresa_id), getById(ctx, 'Divida', acordo.divida_id), getById(ctx, 'CasoCobranca', acordo.caso_id)]);
  const devedor = await getById(ctx, 'Devedor', caso.devedor_id);
  const parcelas = (await find(ctx, 'Parcela', { acordo_id: acordo.id })).filter((p) => p.status !== 'SUBSTITUIDA').sort((a, b) => a.numero - b.numero);
  const base = await baseDoTermo(ctx, acordo);
  const credor = empresa.razao_social || empresa.nome_fantasia;
  const doc = docMascarado(devedor.cpf_cnpj);
  const ref = [divida.descricao, divida.documento_referencia].filter(Boolean).join(', ');
  const linhasParcelas = parcelas.map((p) => `   - ${p.numero === 0 ? 'Entrada' : `Parcela ${p.numero} de ${parcelas.filter((x) => x.numero > 0).length}`}: ${formatBRL(p.valor_original_centavos)}, vencimento em ${dataBR(p.vencimento)}`);
  return [
    'TERMO DE ACORDO E CONFISSÃO DE DÍVIDA',
    '',
    `CREDOR: ${credor}${identificacaoCredor(empresa)}${empresa.nome_fantasia && empresa.nome_fantasia !== credor ? `, nome fantasia ${empresa.nome_fantasia}` : ''}.`,
    `DEVEDOR: ${devedor.nome}${doc ? `, ${String(devedor.cpf_cnpj).replace(/\D/g, '').length === 14 ? 'CNPJ' : 'CPF'} ${doc}` : ''}.`,
    '',
    `1. O DEVEDOR reconhece que deve ao CREDOR o valor de ${formatBRL(base)}, saldo em aberto${ref ? ` referente a ${ref}` : ''}${divida.data_vencimento ? `, vencido desde ${dataBR(divida.data_vencimento)}` : ''}.`,
    '',
    `2. As partes fazem acordo para o pagamento de ${formatBRL(acordo.valor_acordado_centavos)}${acordo.desconto_centavos ? `, com desconto de ${formatBRL(acordo.desconto_centavos)} sobre o saldo` : ''}, da seguinte forma:`,
    ...linhasParcelas,
    '',
    `3. Os pagamentos são feitos diretamente ao CREDOR, pelas formas de pagamento (Pix ou boleto) que ele informar. Cada pagamento é abatido do valor acordado.`,
    '',
    `4. Se qualquer pagamento ficar em atraso por mais de ${DIAS_TOLERANCIA_TERMO} dias, o CREDOR poderá considerar este acordo desfeito: o desconto deixa de valer e os valores já pagos são abatidos do saldo original da dívida.`,
    '',
    '5. O DEVEDOR declara que leu este termo e o aceita por meio eletrônico. O aceite fica registrado com data, hora, endereço IP, identificação do aparelho e o nome digitado, e este texto é identificado pelo código de verificação abaixo, que muda se qualquer palavra for alterada.',
  ].join('\n');
}

const novoToken = () => { const b = new Uint8Array(18); globalThis.crypto.getRandomValues(b); return [...b].map((x) => x.toString(16).padStart(2, '0')).join(''); };
const linkTermo = (ctx, token) => `${ctx.urlBase || ''}/acordo/${token}`;

export function mensagemTermo({ nome, credor, link }) {
  return `Olá, ${String(nome || '').split(' ')[0]}! Conforme combinamos, segue o termo do seu acordo com a ${credor}. Leia com atenção e, se estiver de acordo, confirme pelo link:\n\n${link}\n\nQualquer dúvida, é só responder esta mensagem.`;
}

async function acordoComAcesso(ctx, acordo_id) {
  const acordo = await getById(ctx, 'Acordo', acordo_id);
  if (!acordo) throw new AccessError('Acordo não encontrado', 404);
  const caso = await carregarCaso(ctx, acordo.caso_id);
  return { acordo, caso };
}

/** Gera (uma vez) o termo do acordo e devolve o link e a mensagem pronta para enviar ao devedor. */
export async function gerarTermo(ctx, acordo) {
  exigir(acordo.status === 'ATIVO', 'O acordo não está ativo');
  exigir(acordo.termo_status !== 'ACEITO', 'O devedor já aceitou o termo');
  exigir(await baseDoTermo(ctx, acordo) >= LIMITE_TERMO_CENTAVOS, `O termo de acordo é para dívidas a partir de ${formatBRL(LIMITE_TERMO_CENTAVOS)}`);
  let a = acordo;
  if (!a.termo_token) {
    const texto = await textoTermo(ctx, a);
    a = await alterar(ctx, 'Acordo', a, {
      termo_status: 'AGUARDANDO_ACEITE', termo_token: novoToken(), termo_texto: texto, termo_hash: await hashTexto(texto),
      termo_gerado_em: ctx.now().toISOString(), termo_gerado_por: ctx.user.id,
    }, 'GERAR_TERMO_ACORDO');
  }
  const [caso, empresa] = await Promise.all([getById(ctx, 'CasoCobranca', a.caso_id), getById(ctx, 'Empresa', a.empresa_id)]);
  const devedor = await getById(ctx, 'Devedor', caso.devedor_id);
  const link = linkTermo(ctx, a.termo_token);
  return { acordo_id: a.id, termo_status: a.termo_status, link, hash: a.termo_hash, mensagem: mensagemTermo({ nome: devedor.nome, credor: empresa.nome_fantasia || empresa.razao_social, link }), assunto: `Termo do seu acordo com a ${empresa.nome_fantasia || empresa.razao_social}` };
}

/** Página pública do termo (sem login): texto, situação e o registro do aceite. */
export async function termoPublico(ctx, token) {
  const t = String(token || '').trim();
  if (!/^[a-f0-9]{36}$/.test(t)) return null;
  const a = (await find(ctx, 'Acordo', { termo_token: t }))[0];
  if (!a || !a.termo_texto) return null;
  const empresa = await getById(ctx, 'Empresa', a.empresa_id);
  return {
    credor: empresa.nome_fantasia || empresa.razao_social, texto: a.termo_texto, hash: a.termo_hash, gerado_em: a.termo_gerado_em,
    situacao: a.termo_status === 'ACEITO' ? 'ACEITO' : a.status !== 'ATIVO' ? 'ENCERRADO' : 'AGUARDANDO_ACEITE',
    aceito_em: a.termo_aceito_em || null, aceite_nome: a.termo_aceite_nome || null,
  };
}

/** Aceite do devedor pela página pública: grava data, IP, aparelho e o nome digitado. */
export async function aceitarTermo(ctx, token, { nome, ip, aparelho }) {
  const t = String(token || '').trim();
  const a = /^[a-f0-9]{36}$/.test(t) ? (await find(ctx, 'Acordo', { termo_token: t }))[0] : null;
  if (!a || !a.termo_texto) throw new AccessError('Link do termo inválido', 404);
  if (a.termo_status === 'ACEITO') return termoPublico(ctx, t);
  exigir(a.status === 'ATIVO', 'Este acordo foi encerrado. Fale com quem enviou o termo.');
  const nomeLimpo = String(nome || '').trim().replace(/\s+/g, ' ').slice(0, 150);
  exigir(nomeLimpo.split(' ').length >= 2, 'Digite o seu nome completo para confirmar');
  exigir(await hashTexto(a.termo_texto) === a.termo_hash, 'O termo foi alterado; peça um novo link');
  const agora = ctx.now().toISOString();
  await ctx.db.Acordo.update(a.id, { termo_status: 'ACEITO', termo_aceito_em: agora, termo_aceite_ip: String(ip || '').slice(0, 64), termo_aceite_aparelho: String(aparelho || '').slice(0, 300), termo_aceite_nome: nomeLimpo, meio_aceite: 'DOCUMENTO_ASSINADO' });
  const caso = await getById(ctx, 'CasoCobranca', a.caso_id);
  await ctx.db.Interacao.create({
    empresa_id: a.empresa_id, caso_id: a.caso_id, operador_id: null, canal: 'INTERNO', data_hora: agora, tipo_interacao: 'NOTA_INTERNA',
    mensagem: `Termo de acordo aceito eletronicamente por "${nomeLimpo}".`, resposta: '', resultado: null, proxima_acao: '',
    observacoes: `Aceite registrado em ${agora} · IP ${ip || '—'} · código de verificação ${a.termo_hash.slice(0, 16)}…`, envio_automatico: false, recebida_por_integracao: true,
  });
  await notificar(ctx, a.empresa_id, { perfis: ['ADMIN_EMPRESA', 'FINANCEIRO_EMPRESA'], tipo: 'TERMO_ACEITO', titulo: 'Termo de acordo aceito', mensagem: `O devedor aceitou o termo do acordo de ${formatBRL(a.valor_acordado_centavos)}.`, link: `/casos/${a.caso_id}` });
  if (caso?.operador_id) await ctx.db.Notificacao.create({ empresa_id: null, usuario_id: caso.operador_id, tipo: 'TERMO_ACEITO', titulo: 'Termo de acordo aceito', mensagem: `O devedor aceitou o termo do acordo de ${formatBRL(a.valor_acordado_centavos)}.`, link: `/casos/${a.caso_id}`, lida: false, data_criacao: agora });
  return termoPublico(ctx, t);
}

export const actions = {
  /** Gera o termo (se ainda não existe) e devolve o link e a mensagem pronta para enviar ao devedor. */
  termoAcordo: {
    perm: 'negociacao.propor',
    async run(ctx, { acordo_id }) {
      const { acordo, caso } = await acordoComAcesso(ctx, acordo_id);
      if (!isHS(ctx.user)) exigir(caso.modalidade_cobranca === 'AUTOCONTRATADA', 'Nos casos Acorly, quem envia o termo é a equipe Acorly');
      return gerarTermo(ctx, acordo);
    },
  },
  /** Texto e registro do aceite, para quem vê o caso (baixar o PDF). */
  verTermoAcordo: {
    perm: null,
    async run(ctx, { acordo_id }) {
      const { acordo } = await acordoComAcesso(ctx, acordo_id);
      exigir(acordo.termo_texto, 'Este acordo não tem termo');
      return {
        texto: acordo.termo_texto, hash: acordo.termo_hash, status: acordo.termo_status, gerado_em: acordo.termo_gerado_em,
        aceito_em: acordo.termo_aceito_em || null, aceite_nome: acordo.termo_aceite_nome || null, aceite_ip: acordo.termo_aceite_ip || null, aceite_aparelho: acordo.termo_aceite_aparelho || null,
      };
    },
  },
};
