// Roteiros da sala de vendas: ligação, perguntas, oferta, objeções e mensagens de WhatsApp.
// Foco dos primeiros meses: escolas e condomínios (administradoras e síndicos).
// Marcações: {vendedor} {contato} {empresa}

export const NOME_SEGMENTO = { ESCOLA_CURSO: 'Escolas e cursos', CONDOMINIO: 'Condomínios e administradoras' };

export const ROTEIROS = {
  ESCOLA_CURSO: {
    publico: 'Escolas particulares, cursos e creches',
    decisor: 'Dono(a) ou mantenedor(a), diretor(a) administrativo(a) ou responsável pelo financeiro. A secretaria quase nunca decide: o objetivo dela é te passar para quem decide.',
    momento: 'Dezembro a fevereiro é a rematrícula: a escola quer resolver os atrasos antes de renovar a matrícula, e a família quer começar o ano em dia. Em junho e julho acontece o mesmo com a rematrícula do 2º semestre.',
    etapas: [
      {
        titulo: '1. Passar pela secretaria',
        texto: '"Bom dia! Aqui é {vendedor}, da Acorly. Quem cuida da parte financeira da escola, das mensalidades em atraso? … Qual o nome dela? E qual o melhor horário para eu falar com ela? Tem um WhatsApp ou ramal direto?"',
        dica: 'Anote o nome, o cargo, o melhor horário e o telefone direto em "Falou com a secretaria". Se pedirem e-mail: "Mando sim. Só para eu direcionar certo: é com a direção ou com o financeiro?"',
      },
      {
        titulo: '2. Abertura com quem decide (20 segundos)',
        texto: '"{contato}, aqui é {vendedor}, da Acorly. Ajudo escolas a recuperar mensalidades atrasadas antes da rematrícula, sem constranger as famílias, e a escola só paga se o dinheiro entrar. Posso te fazer duas perguntas rápidas para ver se faz sentido para vocês?"',
        dica: 'Fale devagar e com sorriso na voz. A meta da ligação é marcar 15 minutos de conversa por vídeo, não explicar tudo.',
      },
      {
        titulo: '3. Perguntas (deixe a pessoa falar)',
        lista: [
          'Hoje, mais ou menos quantas famílias estão com mensalidade atrasada?',
          'Quem faz essa cobrança hoje, e como? (secretaria, WhatsApp, boleto, ninguém?)',
          'O que acontece com quem chega na rematrícula ainda devendo?',
          'Tem ex-alunos que saíram devendo e ninguém cobra mais?',
        ],
        dica: 'Repita o número que a pessoa disser: "Então são umas 40 famílias, uns R$ 60 mil parados." Isso é o que vende.',
      },
      {
        titulo: '4. Oferta (Piloto Sem Risco)',
        texto: '"Vamos fazer assim: você me passa até 20 famílias, pode começar só pelos ex-alunos que vocês já desistiram de cobrar. Durante 30 dias a gente cobra com o nome da escola, de forma educada, sem ameaça e sem expor ninguém. O pagamento cai direto na conta da escola, e vocês só pagam 10% do que entrar. Se não entrar nada, não pagam nada."',
      },
      {
        titulo: '5. Fechar o próximo passo',
        texto: '"Consigo te mostrar em 15 minutos, por vídeo, como fica com os números da escola. Amanhã às 10h ou às 15h fica melhor?"',
        dica: 'Sempre ofereça dois horários. Na reunião, faça o cadastro junto com a pessoa (acorly.com.br/cadastro) e já suba a planilha: fechar = piloto ativado na hora.',
      },
    ],
    objecoes: [
      ['"Nós mesmos já cobramos."', '"Que ótimo, então vocês já sabem o quanto isso toma tempo da secretaria. A ideia não é substituir: é ficar com quem vocês já tentaram e não resolveu, principalmente ex-alunos. Se não entrar nada, não custa nada."'],
      ['"Não quero constranger as famílias."', '"Essa é exatamente a nossa forma de trabalhar: mensagem educada, com o nome da escola, sem ameaça, sem expor e sem ligar fora de horário. A família ainda pode negociar sozinha pelo celular, sem falar com ninguém. Posso te mostrar as mensagens agora: acorly.com.br/mensagens."'],
      ['"A escola não pode cobrar."', '"A lei não deixa a escola reter documento ou impedir prova por causa de atraso, e é por isso que a cobrança precisa acontecer fora da sala de aula, de forma organizada. É isso que a gente faz, sem envolver o aluno."'],
      ['"Já temos empresa de cobrança ou jurídico."', '"A gente entra antes, na fase amigável, quando a família ainda quer resolver e o custo é menor. O que não responder continua indo para quem vocês já usam. Dá para testar com 20 famílias sem mexer no que já existe."'],
      ['"10% é caro."', '"Os 10% só existem sobre o dinheiro que entrar na conta da escola. Hoje esse dinheiro está em 0%. E não tem mensalidade no piloto: se não recuperar, não paga."'],
      ['"Agora não, estamos na correria da rematrícula."', '"Justamente por isso: quem chega na rematrícula devendo é a melhor hora de resolver. A gente cuida da cobrança e a secretaria fica livre. Te mostro em 15 minutos amanhã?"'],
      ['"Manda por e-mail."', '"Mando sim, agora. Para eu mandar o que faz sentido: hoje são mais ou menos quantas famílias atrasadas?" Depois da resposta: "Te mando e te ligo quinta para tirar dúvidas, pode ser?"'],
      ['"Preciso falar com o dono/mantenedor."', '"Claro. Que tal a gente marcar 15 minutos com ele junto? Assim eu já tiro as dúvidas dele direto. Qual o melhor dia?"'],
      ['"Posso passar os dados dos pais? E a LGPD?"', '"Pode: a LGPD permite usar os dados para cobrar uma dívida (proteção do crédito). A gente usa só para a cobrança, com acesso restrito, e a escola tem um painel para acompanhar tudo."'],
      ['"Como sei que vocês são confiáveis?"', '"O dinheiro nunca passa por nós: cai direto na conta da escola. Vocês acompanham cada mensagem e cada acordo pelo painel, e podem encerrar quando quiserem, sem multa."'],
    ],
    whatsapp: [
      ['Para quem decide, depois de falar com a secretaria', 'Olá, {contato}! Tudo bem? Aqui é {vendedor}, da Acorly. Falei agora há pouco com a secretaria da {empresa}, que me passou seu contato. Ajudo escolas a recuperar mensalidades atrasadas antes da rematrícula, sem constranger as famílias, e a escola só paga se o dinheiro entrar. Posso te mostrar em 15 minutos por vídeo? Escolha o melhor horário aqui: {agendar}'],
      ['Depois da ligação (resumo)', 'Olá, {contato}! Obrigado pela conversa. Como combinamos: vocês passam até 20 famílias (pode começar pelos ex-alunos), nós cobramos por 30 dias com o nome da {empresa}, de forma educada, e o pagamento cai direto na conta da escola. Vocês só pagam 10% do que entrar. Veja as mensagens que as famílias recebem: acorly.com.br/mensagens'],
      ['Confirmação da reunião', 'Olá, {contato}! Confirmando nossa conversa de 15 minutos sobre as mensalidades em atraso da {empresa}. Se puder, tenha em mãos uma ideia de quantas famílias estão atrasadas e o valor aproximado. Até lá!'],
      ['Sem resposta (2º contato)', 'Olá, {contato}! Passando aqui de novo, sem querer incomodar. Fiz uma conta rápida: uma escola com 30 famílias atrasadas em R$ 800 tem R$ 24 mil parados. Calcule o da {empresa} em 30 segundos: acorly.com.br/calculadora. Se fizer sentido, escolha um horário de 15 minutos: {agendar}'],
      ['Sem resposta (último contato)', 'Olá, {contato}! Vou parar de te chamar para não atrapalhar. Se em algum momento quiser recuperar as mensalidades atrasadas sem pagar nada adiantado, é só responder esta mensagem. Boa rematrícula!'],
      ['Depois da reunião (fechar)', 'Olá, {contato}! Como combinamos, este é o link para ativar o piloto da {empresa}: acorly.com.br/cadastro. Depois é só subir a planilha com até 20 famílias (pode ser o modelo que te mandei). Qualquer dúvida, me chama aqui.'],
    ],
  },

  CONDOMINIO: {
    publico: 'Administradoras de condomínio, síndicos profissionais e síndicos moradores',
    decisor: 'Na administradora: o dono, o gerente de condomínios ou o responsável pela cobrança. No condomínio: o síndico. Uma administradora atende vários condomínios, então um "sim" pode valer por muitos clientes.',
    momento: 'Antes das assembleias (normalmente no 2º semestre) o síndico precisa mostrar a inadimplência baixando. No fim do ano, com o 13º, o morador tem mais condição de quitar.',
    etapas: [
      {
        titulo: '1. Passar pela recepção',
        texto: '"Bom dia! Aqui é {vendedor}, da Acorly. Quem cuida da cobrança das taxas condominiais em atraso aí na administradora? … Qual o nome? E qual o melhor horário para eu falar com ele(a)?"',
        dica: 'Em condomínio sem administradora, peça o contato do síndico na portaria ou zeladoria. Anote nome, cargo, horário e telefone direto.',
      },
      {
        titulo: '2. Abertura com quem decide (20 segundos)',
        texto: '"{contato}, aqui é {vendedor}, da Acorly. Ajudo administradoras e síndicos a reduzir a inadimplência da taxa condominial sem o síndico precisar cobrar o vizinho: cobrança educada, com o nome do condomínio, e o dinheiro cai direto na conta do condomínio. Só paga se entrar. Posso te fazer duas perguntas rápidas?"',
        dica: 'Para a administradora, o ganho é tirar trabalho da equipe e mostrar resultado ao síndico. Para o síndico, é não se desgastar com os vizinhos.',
      },
      {
        titulo: '3. Perguntas (deixe a pessoa falar)',
        lista: [
          'Quantos condomínios vocês administram? (administradora)',
          'Hoje, mais ou menos quantas unidades estão com taxa atrasada? Qual o percentual de inadimplência?',
          'Como é feita a cobrança hoje, e depois de quanto tempo vai para o jurídico?',
          'Quanto isso pesa no caixa: já precisou de taxa extra ou atrasou alguma conta do condomínio?',
        ],
        dica: 'Repita os números: "Então são 12 unidades em atraso, uns R$ 35 mil faltando no caixa do condomínio."',
      },
      {
        titulo: '4. Oferta (Piloto Sem Risco)',
        texto: '"Vamos testar em um condomínio só: até 20 unidades em atraso. Durante 30 dias a gente cobra com o nome do condomínio, de forma educada, sem expor ninguém. O pagamento cai direto na conta do condomínio, e só se paga 10% do que entrar. Se não entrar nada, não paga nada. Funcionando, vocês levam para os outros condomínios."',
      },
      {
        titulo: '5. Fechar o próximo passo',
        texto: '"Te mostro em 15 minutos, por vídeo, como fica com os números de um dos condomínios. Amanhã às 10h ou às 15h fica melhor?"',
        dica: 'Na reunião, escolha junto o condomínio do piloto (o que tem mais atraso), faça o cadastro (acorly.com.br/cadastro) e suba a planilha na hora.',
      },
    ],
    objecoes: [
      ['"Já temos assessoria jurídica."', '"A gente entra antes, na fase amigável, quando o morador ainda quer resolver e o custo é bem menor para o condomínio. O que não responder segue para o jurídico de vocês, já com o histórico de contato."'],
      ['"Já temos garantidora."', '"A garantidora cobra uma taxa sobre toda a arrecadação, todo mês. Nós cobramos só sobre o atraso que for recuperado. Vale comparar nos condomínios que não têm garantidora ou que estão pensando em sair dela."'],
      ['"O síndico não quer briga com vizinho."', '"É exatamente o que resolvemos: quem cobra é a Acorly, com mensagem educada e sem exposição. O síndico não precisa cobrar ninguém no elevador."'],
      ['"Precisa passar em assembleia."', '"Como não tem mensalidade nem custo fixo, muitos síndicos autorizam dentro da gestão. Se o regimento pedir, eu preparo um resumo de uma página para você levar ao conselho."'],
      ['"10% é caro."', '"Os 10% só existem sobre o que entrar na conta do condomínio, e hoje esse valor está parado. Não tem mensalidade no piloto: se não recuperar, não paga."'],
      ['"Manda por e-mail."', '"Mando sim. Para eu mandar o que faz sentido: quantos condomínios vocês administram e mais ou menos quantas unidades estão em atraso?" Depois: "Te ligo quinta para tirar dúvidas, pode ser?"'],
      ['"Agora não."', '"Sem problema. Quando é a próxima assembleia? Posso te procurar um mês antes, para você chegar lá com a inadimplência menor?" (registre o retorno com a data)'],
      ['"E a LGPD? Posso passar os dados dos moradores?"', '"Pode: a LGPD permite usar os dados para cobrar uma dívida (proteção do crédito). Usamos só para a cobrança, com acesso restrito, e o condomínio acompanha tudo pelo painel."'],
      ['"Como sei que vocês são confiáveis?"', '"O dinheiro nunca passa por nós: cai direto na conta do condomínio. Vocês acompanham cada mensagem e cada acordo pelo painel e podem encerrar quando quiserem."'],
    ],
    whatsapp: [
      ['Para quem decide, depois de falar com a recepção', 'Olá, {contato}! Tudo bem? Aqui é {vendedor}, da Acorly. Falei há pouco com a equipe da {empresa}, que me passou seu contato. Ajudo administradoras e síndicos a reduzir a inadimplência da taxa condominial sem desgaste com os moradores, e o condomínio só paga se o dinheiro entrar. Posso te mostrar em 15 minutos por vídeo? Escolha o melhor horário aqui: {agendar}'],
      ['Depois da ligação (resumo)', 'Olá, {contato}! Obrigado pela conversa. Como combinamos: testamos em um condomínio, com até 20 unidades em atraso, por 30 dias. A cobrança é educada, com o nome do condomínio, e o pagamento cai direto na conta dele. Só se paga 10% do que entrar. Veja as mensagens que o morador recebe: acorly.com.br/mensagens'],
      ['Confirmação da reunião', 'Olá, {contato}! Confirmando nossa conversa de 15 minutos sobre a inadimplência dos condomínios. Se puder, separe o número de unidades em atraso de um deles e o valor aproximado. Até lá!'],
      ['Sem resposta (2º contato)', 'Olá, {contato}! Passando de novo, sem querer incomodar. Um condomínio com 10 unidades atrasadas em 4 taxas de R$ 700 tem R$ 28 mil faltando no caixa. Calcule o seu em 30 segundos: acorly.com.br/calculadora. Se fizer sentido, escolha um horário de 15 minutos: {agendar}'],
      ['Sem resposta (último contato)', 'Olá, {contato}! Vou parar de te chamar para não atrapalhar. Se quiser reduzir a inadimplência dos condomínios sem pagar nada adiantado, é só responder esta mensagem. Um abraço!'],
      ['Depois da reunião (fechar)', 'Olá, {contato}! Como combinamos, este é o link para ativar o piloto: acorly.com.br/cadastro. Depois é só subir a planilha com até 20 unidades do condomínio escolhido. Qualquer dúvida, me chama aqui.'],
    ],
  },
};

export const LINK_AGENDAR = 'acorly.com.br/agendar';

export function preencher(texto, { vendedor, contato, empresa, agendar }) {
  const nome = contato ? String(contato).trim().split(' ')[0] : '';
  let x = String(texto);
  if (!nome) x = x.replaceAll('Olá, {contato}!', 'Olá!').replaceAll('"{contato}, aqui', '"Olá, aqui').replaceAll('{contato}', 'você');
  return x.replaceAll('{contato}', nome).replaceAll('{vendedor}', vendedor || 'equipe Acorly').replaceAll('{empresa}', empresa || 'sua empresa').replaceAll('{agendar}', String(agendar || LINK_AGENDAR).replace(/^https?:\/\//, ''));
}
