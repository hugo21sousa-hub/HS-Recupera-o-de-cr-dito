// Páginas de segmento do site (acorly.com.br/escolas, /condominios...): o mesmo texto serve a página React
// e o HTML que o servidor entrega pronto para o Google ler (ver src/server/seo.js).
// Sem promessa de percentual recuperado: números de piloto e comissão são os mesmos do site.

export const SEGMENTOS_SITE = [
  {
    slug: 'escolas', segmento: 'ESCOLA_CURSO', nome: 'Escolas e cursos',
    titulo: 'Cobrança de mensalidades escolares atrasadas | Acorly',
    descricao: 'Recupere mensalidades em atraso com cobrança cordial, no nome da escola e sem envolver o aluno. Diagnóstico grátis e piloto de 30 dias: só paga se recuperar.',
    selo: 'Para escolas particulares e cursos',
    h1: 'Mensalidades atrasadas de volta ao caixa, sem envolver o aluno.',
    sub: 'A equipe Acorly cobra as famílias com cordialidade, no nome da escola, e o dinheiro cai direto na conta da escola. Você só paga sobre o que entrar.',
    momento: 'De dezembro a fevereiro é a rematrícula: a escola quer resolver os atrasos antes de renovar, e a família quer começar o ano em dia.',
    dores: [
      ['A secretaria não precisa virar cobradora', 'A cobrança sai da recepção e da sala de aula. Quem fala com a família é uma equipe treinada, com o nome da escola.'],
      ['A lei limita o que a escola pode fazer', 'A escola não pode reter documento nem barrar prova por atraso. Por isso a cobrança precisa acontecer fora da escola, de forma organizada.'],
      ['Quem saiu da escola some', 'Famílias que já saíram costumam ficar sem cobrança nenhuma. O piloto começa justamente por elas, sem tocar em quem ainda estuda com você.'],
    ],
    duvidas: [
      ['A família vai ser exposta ou ameaçada?', 'Não. As mensagens saem com o nome da escola, em horário comercial, sem ameaça e sem falar com terceiros. Você aprova as mensagens antes de qualquer contato.'],
      ['A escola pode usar os dados dos responsáveis para cobrar?', 'Pode: a LGPD permite usar os dados para cobrar uma dívida (proteção do crédito). Usamos só para a cobrança, com acesso restrito e contrato com cláusulas de proteção de dados.'],
    ],
  },
  {
    slug: 'condominios', segmento: 'CONDOMINIO', nome: 'Condomínios e administradoras',
    titulo: 'Cobrança de taxa condominial em atraso | Acorly',
    descricao: 'Cobrança amigável de condôminos inadimplentes, no nome do condomínio e antes do jurídico. Para síndicos e administradoras. Só paga sobre o que for recuperado.',
    selo: 'Para síndicos e administradoras',
    h1: 'Menos inadimplência no condomínio, sem o síndico cobrar o vizinho.',
    sub: 'A equipe Acorly negocia com o morador na fase amigável, no nome do condomínio. O dinheiro cai direto na conta do condomínio e quem não responder segue para o jurídico com o histórico pronto.',
    momento: 'O melhor momento é um a dois meses antes da assembleia, para chegar lá com a inadimplência menor e sem precisar de taxa extra.',
    dores: [
      ['Taxa extra para cobrir quem não paga', 'Quando a inadimplência sobe, quem está em dia paga a conta. Recuperar os atrasos evita a próxima taxa extra.'],
      ['O síndico se desgasta com os vizinhos', 'A cobrança passa a ser feita por uma equipe neutra, com cordialidade e sem expor ninguém no condomínio.'],
      ['O jurídico é caro para valores pequenos', 'A Acorly entra antes, quando o morador ainda quer resolver e o custo é bem menor. O jurídico fica para os casos que precisam.'],
    ],
    duvidas: [
      ['E para a administradora, o que muda?', 'A equipe da administradora ganha tempo e mostra resultado ao síndico, com prestação de contas mensal de cada condomínio.'],
      ['Já temos garantidora. Faz sentido?', 'A garantidora cobra sobre toda a arrecadação. A Acorly cobra só sobre o atraso recuperado. Vale comparar nos condomínios sem garantidora ou que pensam em sair dela.'],
    ],
  },
  {
    slug: 'cooperativas', segmento: 'COOPERATIVA_CREDITO', nome: 'Cooperativas de crédito',
    titulo: 'Recuperação de crédito para cooperativas | Acorly',
    descricao: 'Recupere contratos pequenos e baixados para prejuízo com régua automática e acordo pelo WhatsApp, no nome da cooperativa. Piloto sem custo fixo.',
    selo: 'Para cooperativas de crédito',
    h1: 'A faixa de contratos que ninguém cobra pode voltar ao resultado.',
    sub: 'Contratos pequenos ou já baixados para prejuízo recebem régua automática e acordo pelo WhatsApp, no nome da cooperativa e dentro das suas regras. Você só paga sobre o que entrar.',
    momento: 'Antes do balanço de junho e de dezembro, quando a provisão mais pesa nas sobras. Em dezembro, com o 13º, o cooperado tem mais condição de pagar.',
    dores: [
      ['A provisão pesa no resultado', 'Cada contrato recuperado reduz a provisão e melhora as sobras do ano.'],
      ['Contratos pequenos ficam sem braço', 'A equipe interna e o escritório terceirizado priorizam valores maiores. A Acorly entra no volume que sobra.'],
      ['Medo de desgastar o cooperado', 'A cobrança é cordial, com o nome da cooperativa. O cooperado recebe uma proposta para regularizar, não uma ameaça.'],
    ],
    duvidas: [
      ['Substitui a nossa assessoria de cobrança?', 'Não. Testamos só na faixa que a assessoria não prioriza, e vocês comparam o resultado.'],
      ['E o sigilo bancário e a LGPD?', 'A cooperativa pode contratar terceiros para cobrar o próprio crédito, com contrato de confidencialidade. Usamos só os dados necessários, com acesso restrito.'],
    ],
  },
  {
    slug: 'clinicas', segmento: 'SAUDE', nome: 'Clínicas, consultórios e laboratórios',
    titulo: 'Cobrança de pacientes inadimplentes para clínicas | Acorly',
    descricao: 'Parcelas de tratamento em atraso? Cobrança cordial no nome da clínica, sem desgastar a recepção nem perder o paciente. Só paga sobre o que for recuperado.',
    selo: 'Para clínicas, consultórios e laboratórios',
    h1: 'Tratamento entregue, parcela atrasada: a gente resolve por você.',
    sub: 'A equipe Acorly negocia com o paciente com cordialidade, no nome da clínica e dentro do Código de Defesa do Consumidor. O dinheiro cai direto na conta da clínica.',
    momento: 'Janeiro e fevereiro: procedimentos parcelados no fim do ano começam a atrasar.',
    dores: [
      ['Constrangimento de cobrar o paciente', 'Uma equipe neutra faz a cobrança, e a relação do paciente com o dentista ou médico fica preservada.'],
      ['A recepção não tem tempo', 'Quem atende e agenda não consegue acompanhar cada parcela. A cobrança passa a ter dono e histórico.'],
      ['Carnê e boleto próprio sem controle', 'Cada contato, proposta e pagamento fica registrado no painel da clínica.'],
    ],
    duvidas: [
      ['Vou perder o paciente?', 'O piloto começa por quem já saiu da clínica ou tem dívida antiga. As mensagens são educadas e você aprova antes.'],
      ['Os dados de saúde são compartilhados?', 'Não. Usamos só os dados de contato e da dívida, nunca informações de prontuário.'],
    ],
  },
  {
    slug: 'varejo', segmento: 'VAREJO', nome: 'Lojas com crediário',
    titulo: 'Cobrança de crediário atrasado para lojas | Acorly',
    descricao: 'Crediário e carnês em atraso? A Acorly negocia no nome da sua loja, dentro dos limites que você define, e o dinheiro cai direto na sua conta.',
    selo: 'Para lojas com crediário próprio',
    h1: 'Crediário atrasado vira caixa, sem perder o cliente.',
    sub: 'Negativar registra a dívida, mas não negocia. A equipe Acorly fala com o cliente, propõe condições dentro dos seus limites e fecha o acordo. O dinheiro cai direto na conta da loja.',
    momento: 'Janeiro e fevereiro: o crediário das compras de fim de ano começa a vencer e a atrasar.',
    dores: [
      ['Negativou e o dinheiro não voltou', 'O birô registra a dívida. Alguém precisa negociar e fechar o acordo, e é isso que a Acorly faz.'],
      ['Cobrança mal feita afasta o cliente', 'Mensagens educadas deixam a porta aberta para o cliente voltar a comprar.'],
      ['Ninguém tem tempo de cobrar', 'Quem vende não consegue acompanhar cada carnê. A cobrança passa a ter dono e histórico.'],
    ],
    duvidas: [
      ['Posso definir o desconto máximo?', 'Sim. Você define desconto, parcelas e entrada mínima. Fora disso, a proposta vai para a sua aprovação.'],
      ['Preciso parar de negativar?', 'Não. Uma coisa complementa a outra: o registro pressiona, a negociação fecha o acordo.'],
    ],
  },
];

/** Passos do Piloto Sem Risco, iguais para todos os segmentos. */
export const PASSOS_PILOTO = [
  ['Diagnóstico grátis', 'Só valor e vencimento de cada atraso, sem nome nem CPF. Você vê na hora quanto está parado e marca uma conversa de 15 minutos.'],
  ['Piloto de 30 dias', 'Até 20 devedores escolhidos por você. Você aprova as mensagens e os limites de desconto antes de qualquer contato.'],
  ['Só paga se entrar', 'O devedor paga direto na sua conta. 10% só do que entrar nos 30 dias; se nada entrar, não paga nada.'],
];

export const segmentoPorSlug = (slug) => SEGMENTOS_SITE.find((s) => s.slug === slug) || null;
