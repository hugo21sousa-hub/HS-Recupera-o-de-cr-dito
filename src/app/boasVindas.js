// Quando uma empresa se cadastra sozinha: aviso imediato para a equipe Acorly (notificação + e-mail, com telefone
// e WhatsApp para ligar no mesmo dia) e e-mail de boas-vindas para o cliente com os 3 primeiros passos.
import { find } from './context.js';
import { DIAS_TESTE } from './acesso.js';

const so = (v) => String(v || '').replace(/\D/g, '');
const waLink = (n, texto) => { const d = so(n); return d.length >= 10 ? `https://wa.me/${d.length <= 11 ? `55${d}` : d}${texto ? `?text=${encodeURIComponent(texto)}` : ''}` : ''; };
const primeiro = (n) => String(n || '').trim().split(/\s+/)[0] || '';

export async function avisarNovaEmpresa(ctx, empresa, usuario) {
  const nome = empresa.nome_fantasia || empresa.razao_social;
  const pessoa = usuario?.nome || empresa.contato_nome || empresa.responsavel_legal || '';
  const fone = so(empresa.contato_telefone || empresa.telefone);
  const emailCliente = usuario?.email || empresa.contato_email || empresa.email;
  const base = ctx.urlBase || 'https://acorly.com.br';
  const abordagem = `Oi${pessoa ? `, ${primeiro(pessoa)}` : ''}! Aqui é o Hugo Sousa, da Acorly. Vi que você criou a conta da ${nome}, seja bem-vindo! Quero te ajudar a colocar os primeiros devedores e ver o resultado ainda esta semana. Tem 15 minutos hoje ou amanhã?`;

  // Aviso no sistema (o e-mail vai abaixo, mais completo, em vez do e-mail padrão de notificação)
  const admins = (await find(ctx, 'UsuarioPlataforma', { perfil: 'SUPERADMIN_HS' })).filter((u) => u.status === 'ATIVO');
  for (const u of admins) {
    await ctx.db.Notificacao.create({
      empresa_id: null, usuario_id: u.id, tipo: 'LEAD', titulo: `Nova empresa cadastrada: ${nome}. Ligue hoje!`,
      mensagem: [pessoa, emailCliente, fone].filter(Boolean).join(' · '), link: '/hs/empresas', lida: false, data_criacao: ctx.now().toISOString(),
    });
  }
  if (!ctx.aposConfirmar || !ctx.email?.disponivel) return;

  const equipe = new Set(admins.filter((u) => u.email).map((u) => u.email.toLowerCase()));
  if (ctx.contato?.email) equipe.add(ctx.contato.email.toLowerCase());
  const zapCliente = waLink(fone, abordagem);
  ctx.aposConfirmar.push(async () => {
    for (const para of equipe) {
      await ctx.email.enviar({
        para, assunto: `Nova empresa na Acorly: ${nome}`, titulo: `${nome} acabou de criar a conta`,
        paragrafos: [
          `Responsável: ${pessoa || 'não informado'}${usuario?.email ? ` (${usuario.email})` : ''}.`,
          `Telefone: ${fone || 'não informado'}. Cidade/endereço: ${empresa.endereco || 'não informado'}.`,
          `Teste grátis de ${DIAS_TESTE} dias começou agora. Quem recebe ajuda nos primeiros dias tem muito mais chance de assinar: ligue ou mande WhatsApp hoje.`,
          `Mensagem sugerida: "${abordagem}"`,
          ...(zapCliente ? [`WhatsApp com a mensagem pronta: ${zapCliente}`] : []),
        ],
        botao: { texto: 'Ver a empresa no painel', url: `${base}/hs/empresas` },
      });
    }
    if (emailCliente) {
      const zapAcorly = waLink(ctx.contato?.whatsapp, `Olá! Acabei de criar a conta da ${nome} na Acorly e quero ajuda para começar.`);
      await ctx.email.enviar({
        para: emailCliente, assunto: `Bem-vindo à Acorly, ${primeiro(pessoa) || nome}!`, titulo: `Sua conta da ${nome} está pronta`,
        paragrafos: [
          `Olá${pessoa ? `, ${primeiro(pessoa)}` : ''}! Obrigado por criar a sua conta. Você tem ${DIAS_TESTE} dias grátis para usar tudo, sem cartão.`,
          'Em 3 passos você já começa a recuperar:',
          '1. Cadastre ou importe os clientes em atraso (uma planilha com nome, telefone, valor e vencimento basta).',
          '2. Escolha a mensagem: elas já vêm prontas, cordiais e com o nome da sua empresa.',
          '3. Envie e acompanhe: o pagamento cai direto na conta da sua empresa.',
          'Prefere que a nossa equipe cobre por você? Peça a cobrança gerenciada no painel: você só paga sobre o que for recuperado.',
          `Quer ajuda para começar? Fale comigo no WhatsApp${zapAcorly ? `: ${zapAcorly}` : ''}. Respondo pessoalmente.`,
          'Hugo Sousa · Acorly Recuperação de Crédito, uma plataforma da HS Recuperação de Crédito',
        ],
        botao: { texto: 'Entrar na minha conta', url: `${base}/entrar` },
      });
    }
  });
}
