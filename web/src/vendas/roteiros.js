// Roteiros da sala de vendas: ligação, perguntas, oferta, objeções e mensagens de WhatsApp.
// Público: quem cobra mensalidade de pessoa física (escolas e cursos, academias e estúdios, clínicas com tratamento parcelado),
// contadores como parceiros, e condomínios e cooperativas só para a cobrança dos atrasados.
// Marcações: {vendedor} {contato} {empresa}

export const NOME_SEGMENTO = { ESCOLA_CURSO: 'Escolas e cursos', ACADEMIA: 'Academias e estúdios', SAUDE: 'Clínicas', CONTABILIDADE: 'Contadores (parceria)', CONDOMINIO: 'Condomínios e administradoras', COOPERATIVA_CREDITO: 'Cooperativas de crédito' };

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
        titulo: '4. Oferta (teste grátis)',
        texto: '"Funciona assim: vocês cadastram as famílias uma vez (ou sobem a planilha). Antes de vencer, cada família recebe no WhatsApp da escola um lembrete com Pix ou boleto, e um assistente de IA responde as dúvidas. Quem atrasar, a nossa equipe cobra com o nome da escola, de forma educada, e vocês só pagam sobre o que for recuperado. As famílias que já estão devendo também entram. Dá para testar grátis por 7 dias."',
      },
      {
        titulo: '5. Fechar o próximo passo',
        texto: '"Consigo te mostrar em 15 minutos, por vídeo, como fica com os números da escola. Amanhã às 10h ou às 15h fica melhor?"',
        dica: 'Sempre ofereça dois horários. Na reunião, crie a conta junto com a pessoa (acorly.com.br/cadastro) e suba a planilha: os atrasados aparecem na hora e ela já pode enviar para a Acorly cobrar.',
      },
    ],
    objecoes: [
      ['"Nós mesmos já cobramos."', '"Que ótimo, então vocês já sabem o quanto isso toma tempo da secretaria. A ideia não é substituir: é ficar com quem vocês já tentaram e não resolveu, principalmente ex-alunos. Se não entrar nada, não custa nada."'],
      ['"Não quero constranger as famílias."', '"Essa é exatamente a nossa forma de trabalhar: mensagem educada, com o nome da escola, sem ameaça, sem expor e sem ligar fora de horário. A família ainda pode negociar sozinha pelo celular, sem falar com ninguém. Posso te mostrar as mensagens agora: acorly.com.br/mensagens."'],
      ['"A escola não pode cobrar."', '"A lei não deixa a escola reter documento ou impedir prova por causa de atraso, e é por isso que a cobrança precisa acontecer fora da sala de aula, de forma organizada. É isso que a gente faz, sem envolver o aluno."'],
      ['"Já temos empresa de cobrança ou jurídico."', '"A gente entra antes, na fase amigável, quando a família ainda quer resolver e o custo é menor. O que não responder continua indo para quem vocês já usam. Dá para começar só pelas famílias que vocês já desistiram de cobrar, sem mexer no que já existe."'],
      ['"10% é caro."', '"A comissão só existe sobre o dinheiro que entrar na conta da escola, e hoje esse dinheiro está parado. Se não recuperar, não paga. E o lembrete antes do vencimento evita que muita gente atrase."'],
      ['"Agora não, estamos na correria da rematrícula."', '"Justamente por isso: quem chega na rematrícula devendo é a melhor hora de resolver. A gente cuida da cobrança e a secretaria fica livre. Te mostro em 15 minutos amanhã?"'],
      ['"Manda por e-mail."', '"Mando sim, agora. Para eu mandar o que faz sentido: hoje são mais ou menos quantas famílias atrasadas?" Depois da resposta: "Te mando e te ligo quinta para tirar dúvidas, pode ser?"'],
      ['"Preciso falar com o dono/mantenedor."', '"Claro. Que tal a gente marcar 15 minutos com ele junto? Assim eu já tiro as dúvidas dele direto. Qual o melhor dia?"'],
      ['"Posso passar os dados dos pais? E a LGPD?"', '"Pode: a LGPD permite usar os dados para cobrar uma dívida (proteção do crédito). A gente usa só para a cobrança, com acesso restrito, e a escola tem um painel para acompanhar tudo."'],
      ['"Como sei que vocês são confiáveis?"', '"O dinheiro nunca passa por nós: cai direto na conta da escola. Vocês acompanham cada mensagem e cada acordo pelo painel, e podem encerrar quando quiserem, sem multa."'],
    ],
    whatsapp: [
      ['Para quem decide, depois de falar com a secretaria', 'Olá, {contato}! Tudo bem? Aqui é {vendedor}, da Acorly. Falei agora há pouco com a secretaria da {empresa}, que me passou seu contato. Ajudo escolas a recuperar mensalidades atrasadas antes da rematrícula, sem constranger as famílias, e a escola só paga se o dinheiro entrar. Posso te mostrar em 15 minutos por vídeo? Escolha o melhor horário aqui: {agendar}'],
      ['Depois da ligação (resumo)', 'Olá, {contato}! Obrigado pela conversa. Como combinamos: a {empresa} cadastra as famílias, cada uma recebe o lembrete no WhatsApp da escola antes de vencer, e quem atrasar a nossa equipe cobra com o nome da escola, de forma educada. O pagamento cai direto na conta da escola e vocês só pagam sobre o que for recuperado. Veja as mensagens: acorly.com.br/mensagens'],
      ['Confirmação da reunião', 'Olá, {contato}! Confirmando nossa conversa de 15 minutos sobre as mensalidades em atraso da {empresa}. Se puder, tenha em mãos uma ideia de quantas famílias estão atrasadas e o valor aproximado. Até lá!'],
      ['Sem resposta (2º contato)', 'Olá, {contato}! Passando aqui de novo, sem querer incomodar. Fiz uma conta rápida: uma escola com 30 famílias atrasadas em R$ 800 tem R$ 24 mil parados. Calcule o da {empresa} em 30 segundos: acorly.com.br/calculadora. Se fizer sentido, escolha um horário de 15 minutos: {agendar}'],
      ['Sem resposta (último contato)', 'Olá, {contato}! Vou parar de te chamar para não atrapalhar. Se em algum momento quiser recuperar as mensalidades atrasadas sem pagar nada adiantado, é só responder esta mensagem. Boa rematrícula!'],
      ['Depois da reunião (fechar)', 'Olá, {contato}! Como combinamos, este é o link para criar a conta da {empresa} (7 dias grátis): acorly.com.br/cadastro. Depois é só subir a planilha das famílias. Quem já estiver em atraso aparece na hora para enviar à Acorly cobrar. Qualquer dúvida, me chama aqui.'],
    ],
  },

  ACADEMIA: {
    publico: 'Academias de bairro, estúdios (pilates, funcional, crossfit, dança, lutas) e escolinhas de esporte e natação',
    decisor: 'O dono, que muitas vezes também é professor (liga fora do horário de aula: de manhã cedo ou no meio da tarde), ou o gerente da unidade. A recepção passa recado, mas quem decide é o dono.',
    momento: 'Janeiro e fevereiro são o pico de matrículas e de planos novos; em março começam os atrasos e as desistências. Quem organiza a cobrança agora começa o ano recebendo em dia.',
    etapas: [
      {
        titulo: '1. Passar pela recepção',
        texto: '"Oi, tudo bem? Aqui é {vendedor}, da Acorly. Quem cuida das mensalidades dos alunos aí, é o próprio dono? … Qual o nome dele(a)? E qual o melhor horário, fora das aulas, para eu falar com ele(a)? Tem um WhatsApp direto?"',
        dica: 'Em academia e estúdio, o WhatsApp da unidade quase sempre é lido pelo dono. Anote o nome e o melhor horário em "Falou com a secretaria" e use o Robô da secretária para mandar o recado.',
      },
      {
        titulo: '2. Abertura com quem decide (20 segundos)',
        texto: '"{contato}, aqui é {vendedor}, da Acorly. Ajudo academias e estúdios a receber as mensalidades em dia sem ficar cobrando aluno por aluno no WhatsApp. Posso te fazer duas perguntas rápidas?"',
        dica: 'A dor aqui é o tempo do dono e o constrangimento de cobrar o próprio aluno. Fale disso, não de "recuperação de crédito".',
      },
      {
        titulo: '3. Perguntas (deixe a pessoa falar)',
        lista: [
          'Quantos alunos ativos vocês têm mais ou menos?',
          'Como vocês cobram hoje? Pix, cartão recorrente, boleto, dinheiro na recepção?',
          'Todo mês, quantos atrasam? E quem manda a mensagem de cobrança?',
          'Tem aluno que parou de vir e ficou devendo?',
        ],
        dica: 'Se usam cartão recorrente para quase todos, a dor é menor: foque nos que pagam por Pix ou boleto e nos que pararam de vir devendo.',
      },
      {
        titulo: '4. Oferta (teste grátis)',
        texto: '"Funciona assim: vocês cadastram os alunos uma vez (ou sobem a planilha). Antes de vencer, cada aluno recebe no WhatsApp da academia um lembrete com o Pix, e um assistente de IA responde as dúvidas. Quem atrasar, a nossa equipe cobra com o nome da academia, de forma educada, e vocês só pagam sobre o que for recuperado. O plano começa em R$ 159 por mês, com as mensagens inclusas, e dá para testar grátis por 7 dias."',
      },
      {
        titulo: '5. Fechar o próximo passo',
        texto: '"Consigo te mostrar em 15 minutos, por vídeo, já com a sua lista de alunos. Amanhã de manhã ou no meio da tarde fica melhor?"',
        dica: 'Ofereça horários fora do pico de aulas. Na reunião, crie a conta junto (acorly.com.br/cadastro) e suba a planilha: os atrasados aparecem na hora.',
      },
    ],
    objecoes: [
      ['"A gente usa cartão recorrente."', '"Ótimo, para esses fica como está. A Acorly entra nos que pagam por Pix, boleto ou dinheiro, e nos que tiveram o cartão recusado ou pararam de vir devendo. Quantos alunos pagam fora do cartão?"'],
      ['"Já uso um sistema de academia."', '"Perfeito, ele continua controlando acesso e treino. A Acorly cuida só do recebimento: o lembrete no WhatsApp antes de vencer e a cobrança de quem atrasar. Muitas academias têm o sistema, mas a cobrança continua na mão da recepção."'],
      ['"Não quero perder aluno cobrando."', '"Por isso a mensagem é um lembrete gentil antes de vencer, com o nome da academia e o Pix pronto. A maioria só esqueceu. E quem atrasa a gente cobra de forma educada, sem ameaça e sem expor."'],
      ['"É caro para mim."', '"Pense assim: com 100 alunos a R$ 120, cada 2 alunos que deixam de atrasar já pagam o plano. E na cobrança dos atrasados você só paga sobre o que entrar. Dá para testar 7 dias grátis e ver com os seus números."'],
      ['"Eu mesmo mando mensagem."', '"E quanto tempo isso te toma por mês? A ideia é você parar de fazer isso: o lembrete sai sozinho, o assistente responde, e você só vê no painel quem pagou."'],
      ['"Agora não, é alta temporada."', '"Justamente: janeiro é quando entram os planos novos. Se a cobrança já estiver organizada agora, março e abril não viram mês de atraso. Te mostro em 15 minutos?"'],
      ['"Manda por WhatsApp."', '"Mando agora. Para eu mandar o que faz sentido: são mais ou menos quantos alunos?" Depois: "Te mando e te chamo amanhã para tirar dúvidas, pode ser?"'],
      ['"Como sei que vocês são confiáveis?"', '"O dinheiro nunca passa por nós: o aluno paga no Pix da academia. Você acompanha tudo no painel e cancela quando quiser, sem multa."'],
    ],
    whatsapp: [
      ['Para o dono, depois de falar com a recepção', 'Olá, {contato}! Tudo bem? Aqui é {vendedor}, da Acorly. Falei agora há pouco com a recepção da {empresa}, que me passou seu contato. Ajudo academias e estúdios a receber as mensalidades em dia: o aluno recebe o lembrete com Pix no WhatsApp da academia antes de vencer, e quem atrasar a gente cobra de forma educada. Te mostro em 15 minutos? Escolha um horário aqui: {agendar}'],
      ['Depois da ligação (resumo)', 'Olá, {contato}! Obrigado pela conversa. Como combinamos: a {empresa} cadastra os alunos, cada um recebe o lembrete no WhatsApp da academia antes de vencer, com o Pix, e quem atrasar a nossa equipe cobra com o nome da academia. O pagamento cai direto na sua conta. Teste grátis por 7 dias: acorly.com.br/cadastro'],
      ['Sem resposta (2º contato)', 'Olá, {contato}! Passando de novo, sem querer incomodar. Uma academia com 15 alunos atrasando R$ 120 por mês deixa R$ 1.800 na mesa todo mês. Veja como fica o lembrete: acorly.com.br/mensagens. Se fizer sentido, escolha 15 minutos aqui: {agendar}'],
      ['Sem resposta (último contato)', 'Olá, {contato}! Vou parar de te chamar para não atrapalhar. Se quiser parar de cobrar aluno por aluno, é só responder aqui. Bom treino e boa temporada!'],
      ['Depois da reunião (fechar)', 'Olá, {contato}! Como combinamos, este é o link para criar a conta da {empresa} (7 dias grátis): acorly.com.br/cadastro. Depois é só subir a planilha dos alunos. Qualquer dúvida, me chama aqui.'],
    ],
  },

  SAUDE: {
    publico: 'Clínicas com tratamento parcelado: ortodontia e odontologia, fisioterapia, pilates clínico e estética com pacotes mensais',
    decisor: 'O dono da clínica (muitas vezes o dentista ou fisioterapeuta responsável) ou o gerente administrativo. A recepção e a secretária cuidam da agenda, não decidem: o objetivo é chegar no dono ou no administrativo.',
    momento: 'Janeiro e fevereiro: depois das festas, as parcelas do tratamento atrasam e o paciente some. Quem organiza o lembrete agora evita o buraco do 1º trimestre.',
    etapas: [
      {
        titulo: '1. Passar pela recepção',
        texto: '"Bom dia! Aqui é {vendedor}, da Acorly. Não é para agendar consulta: quem cuida da parte financeira da clínica, das parcelas dos tratamentos? … Qual o nome? E o melhor horário para eu falar com ele(a), entre um atendimento e outro?"',
        dica: 'Diga logo que não é paciente, senão a recepção tenta agendar. Ligue no começo da manhã ou no fim da tarde, quando a agenda está mais leve.',
      },
      {
        titulo: '2. Abertura com quem decide (20 segundos)',
        texto: '"{contato}, aqui é {vendedor}, da Acorly. Ajudo clínicas a receber as parcelas dos tratamentos em dia, sem a recepção precisar cobrar paciente. Posso te fazer duas perguntas rápidas?"',
        dica: 'Clínica tem medo de perder paciente e de expor dados de saúde. Deixe claro desde o começo: a mensagem fala só de parcela e vencimento, nunca do tratamento.',
      },
      {
        titulo: '3. Perguntas (deixe a pessoa falar)',
        lista: [
          'Vocês parcelam tratamento direto com a clínica (no boleto, Pix ou carnê)?',
          'Mais ou menos quantos pacientes estão pagando parcelas hoje?',
          'Quando alguém atrasa, quem cobra? E o que acontece com quem abandona o tratamento devendo?',
          'Quanto vocês acham que está em aberto hoje?',
        ],
        dica: 'Em ortodontia o tratamento dura 2 a 3 anos: o paciente que para de vir quase sempre para de pagar. Pergunte por eles.',
      },
      {
        titulo: '4. Oferta (teste grátis)',
        texto: '"Funciona assim: vocês cadastram os pacientes com as parcelas uma vez (ou sobem a planilha). Antes de vencer, cada um recebe no WhatsApp da clínica um lembrete com o Pix, falando só da parcela, nunca do tratamento. Um assistente de IA responde as dúvidas de pagamento. Quem atrasar, a nossa equipe cobra com o nome da clínica, de forma educada, e vocês só pagam sobre o que for recuperado. Dá para testar grátis por 7 dias."',
      },
      {
        titulo: '5. Fechar o próximo passo',
        texto: '"Consigo te mostrar em 15 minutos, por vídeo, num intervalo da agenda. Amanhã às 8h ou às 18h fica melhor?"',
        dica: 'Horários antes ou depois dos atendimentos. Na reunião, crie a conta junto (acorly.com.br/cadastro) e suba a planilha das parcelas.',
      },
    ],
    objecoes: [
      ['"Não quero perder o paciente."', '"Por isso o lembrete chega antes de vencer, gentil, com o nome da clínica e o Pix pronto: a maioria só esqueceu. Quem atrasa a gente cobra sem ameaça e sem expor, e o paciente pode negociar sozinho pelo celular."'],
      ['"E o sigilo do paciente? A LGPD?"', '"A mensagem fala só de parcela, valor e vencimento: nunca do tratamento, do procedimento ou de saúde. A LGPD permite usar os dados de contato para cobrar (proteção do crédito), e o acesso é restrito."'],
      ['"Já uso um sistema de clínica."', '"Ele continua com a agenda e o prontuário. A Acorly cuida só do recebimento: lembrete antes de vencer e cobrança de quem atrasar. Em muitas clínicas o sistema emite o boleto, mas ninguém cobra quem não paga."'],
      ['"Nós mesmos cobramos."', '"E quem cobra é a recepção, entre um paciente e outro? A ideia é tirar isso dela. E os que abandonaram o tratamento devendo, alguém ainda cobra?"'],
      ['"É caro."', '"Na cobrança dos atrasados, você só paga sobre o que entrar. E o plano, a partir de R$ 159 com as mensagens inclusas, se paga com uma ou duas parcelas que deixam de atrasar. Dá para testar 7 dias grátis."'],
      ['"Manda por WhatsApp."', '"Mando agora. Só para eu mandar o certo: vocês parcelam direto com a clínica ou pelo cartão?" Depois: "Te mando e te chamo amanhã para tirar dúvidas, pode ser?"'],
      ['"Preciso falar com o(a) doutor(a)."', '"Claro. Que tal 15 minutos com ele(a) junto, no começo ou no fim do dia? Qual o melhor dia?"'],
      ['"Como sei que vocês são confiáveis?"', '"O dinheiro nunca passa por nós: o paciente paga no Pix da clínica. Vocês veem tudo no painel e cancelam quando quiserem, sem multa."'],
    ],
    whatsapp: [
      ['Para quem decide, depois de falar com a recepção', 'Olá, {contato}! Tudo bem? Aqui é {vendedor}, da Acorly. Falei agora há pouco com a recepção da {empresa}, que me passou seu contato. Ajudo clínicas a receber as parcelas dos tratamentos em dia: o paciente recebe o lembrete com Pix no WhatsApp da clínica antes de vencer (só parcela e vencimento, nunca o tratamento), e quem atrasar a gente cobra de forma educada. Te mostro em 15 minutos? {agendar}'],
      ['Depois da ligação (resumo)', 'Olá, {contato}! Obrigado pela conversa. Como combinamos: a {empresa} cadastra as parcelas dos pacientes, cada um recebe o lembrete no WhatsApp da clínica antes de vencer, com o Pix, e quem atrasar a nossa equipe cobra com o nome da clínica. O pagamento cai direto na conta da clínica. Teste grátis por 7 dias: acorly.com.br/cadastro'],
      ['Sem resposta (2º contato)', 'Olá, {contato}! Passando de novo, sem querer incomodar. Veja como fica o lembrete para o paciente: acorly.com.br/mensagens. Se fizer sentido, escolha 15 minutos aqui: {agendar}'],
      ['Sem resposta (último contato)', 'Olá, {contato}! Vou parar de te chamar para não atrapalhar. Se quiser parar de cobrar parcela por parcela, é só responder aqui. Bom trabalho!'],
      ['Depois da reunião (fechar)', 'Olá, {contato}! Como combinamos, este é o link para criar a conta da {empresa} (7 dias grátis): acorly.com.br/cadastro. Depois é só subir a planilha das parcelas. Qualquer dúvida, me chama aqui.'],
    ],
  },

  CONTABILIDADE: {
    publico: 'Escritórios de contabilidade pequenos e médios que atendem escolas, cursos, academias, clínicas e comércio (parceiros que indicam)',
    decisor: 'O sócio ou o contador responsável. Escritório pequeno: quase sempre o próprio dono atende. O objetivo não é vender o plano para o escritório, é ele indicar a Acorly aos clientes.',
    momento: 'Janeiro a abril o escritório está cheio (fechamento e imposto de renda): ligue cedo, seja muito breve e proponha uma conversa curta. Dezembro e maio a julho são mais tranquilos.',
    etapas: [
      {
        titulo: '1. Passar pela recepção',
        texto: '"Bom dia! Aqui é {vendedor}, da Acorly. Não sou cliente: é sobre uma parceria para os clientes do escritório. Com qual dos sócios eu falo? … Qual o melhor horário?"',
        dica: 'Deixe claro que é parceria, não venda para o escritório. Anote o nome do sócio e o melhor horário.',
      },
      {
        titulo: '2. Abertura com o sócio (20 segundos)',
        texto: '"{contato}, aqui é {vendedor}, da Acorly. Ajudo escolas, academias e clínicas a receber as mensalidades em dia, com lembrete no WhatsApp delas e cobrança de quem atrasa. Imagino que vocês tenham clientes reclamando de inadimplência. Posso te fazer duas perguntas rápidas?"',
        dica: 'O contador vê o caixa dos clientes e ouve a reclamação de inadimplência. Ele quer parecer útil para o cliente: é isso que você oferece.',
      },
      {
        titulo: '3. Perguntas',
        lista: [
          'Quantos clientes do escritório cobram mensalidade? Escolas, cursos, academias, clínicas?',
          'Eles reclamam de inadimplência com vocês?',
          'Vocês já indicam algum serviço ou sistema para os clientes?',
        ],
        dica: 'Se ele citar 2 ou 3 clientes pelo nome, peça para apresentar você a um deles já nesta semana.',
      },
      {
        titulo: '4. Proposta de parceria',
        texto: '"A ideia é simples: quando um cliente seu reclamar de atraso, você indica a Acorly. O cliente testa grátis por 7 dias, o lembrete sai no WhatsApp dele, e quem atrasar a nossa equipe cobra, com comissão só sobre o que for recuperado. O dinheiro cai direto na conta do cliente. Você fica bem com ele e não tem trabalho nenhum."',
        dica: 'Não prometa comissão ao contador sem combinar antes com o Hugo. Se ele perguntar, diga que isso é conversado na reunião.',
      },
      {
        titulo: '5. Fechar o próximo passo',
        texto: '"Posso te mostrar em 15 minutos como funciona, para você indicar com segurança? Amanhã às 8h30 ou às 17h30?"',
        dica: 'Melhor ainda: peça para ele te apresentar a um cliente por WhatsApp. Uma apresentação do contador vale mais que dez ligações frias.',
      },
    ],
    objecoes: [
      ['"Não indico fornecedor para cliente."', '"Entendo, e faz sentido ser cuidadoso. Que tal conhecer primeiro, em 15 minutos? Se não fizer sentido, tudo bem. O cliente testa grátis e o dinheiro nunca passa por nós."'],
      ['"Estamos sem tempo agora."', '"Imagino, é época de fechamento. Te mando um resumo de 3 linhas pelo WhatsApp e você vê quando puder, pode ser?"'],
      ['"O que eu ganho com isso?"', '"Primeiro, cliente com caixa em dia paga o escritório em dia e reclama menos. Sobre uma remuneração pela indicação, o Hugo conversa direto com você na reunião."'],
      ['"Manda por e-mail."', '"Mando agora. Você tem algum cliente que reclamou de inadimplência recentemente? Se tiver, já mando pensando nele."'],
    ],
    whatsapp: [
      ['Para o sócio, depois de falar com a recepção', 'Olá, {contato}! Tudo bem? Aqui é {vendedor}, da Acorly. Falei agora há pouco com a recepção da {empresa}. Ajudo escolas, academias e clínicas a receber as mensalidades em dia: lembrete com Pix no WhatsApp delas antes de vencer, e quem atrasar a nossa equipe cobra, com comissão só sobre o que for recuperado. Pensei numa parceria para os clientes do escritório. Conversamos 15 minutos? {agendar}'],
      ['Resumo para repassar a um cliente', 'Olá! Indicação do escritório {empresa}: a Acorly ajuda a receber as mensalidades em dia. Cada cliente recebe um lembrete no WhatsApp da sua empresa antes de vencer, com o Pix, e quem atrasar a equipe Acorly cobra de forma educada, com comissão só sobre o que for recuperado. O dinheiro cai direto na sua conta. Teste grátis por 7 dias: acorly.com.br/cadastro'],
      ['Sem resposta', 'Olá, {contato}! Passando de novo, rapidinho. Se algum cliente do escritório reclamar de inadimplência, a Acorly pode ajudar sem custo inicial. Quando quiser conversar, é só responder aqui.'],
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
        titulo: '4. Oferta (teste grátis)',
        texto: '"Funciona assim: vocês cadastram as unidades e a taxa de cada condomínio. Antes de vencer, cada morador recebe no WhatsApp da administradora um lembrete com Pix ou boleto. Quem atrasar, a nossa equipe cobra com o nome do condomínio, de forma educada e sem expor ninguém, e só se paga sobre o que for recuperado. Dá para começar por um condomínio e testar grátis por 7 dias."',
      },
      {
        titulo: '5. Fechar o próximo passo',
        texto: '"Te mostro em 15 minutos, por vídeo, como fica com os números de um dos condomínios. Amanhã às 10h ou às 15h fica melhor?"',
        dica: 'Na reunião, crie a conta junto (acorly.com.br/cadastro) e suba a planilha do condomínio com mais atraso: os atrasados aparecem na hora para enviar à Acorly cobrar.',
      },
    ],
    objecoes: [
      ['"Já temos assessoria jurídica."', '"A gente entra antes, na fase amigável, quando o morador ainda quer resolver e o custo é bem menor para o condomínio. O que não responder segue para o jurídico de vocês, já com o histórico de contato."'],
      ['"Já temos garantidora."', '"A garantidora cobra uma taxa sobre toda a arrecadação, todo mês. Nós cobramos só sobre o atraso que for recuperado. Vale comparar nos condomínios que não têm garantidora ou que estão pensando em sair dela."'],
      ['"O síndico não quer briga com vizinho."', '"É exatamente o que resolvemos: quem cobra é a Acorly, com mensagem educada e sem exposição. O síndico não precisa cobrar ninguém no elevador."'],
      ['"Precisa passar em assembleia."', '"Como não tem mensalidade nem custo fixo, muitos síndicos autorizam dentro da gestão. Se o regimento pedir, eu preparo um resumo de uma página para você levar ao conselho."'],
      ['"10% é caro."', '"A comissão só existe sobre o que entrar na conta do condomínio, e hoje esse valor está parado. Se não recuperar, não paga. E o lembrete antes do vencimento ajuda a evitar o atraso."'],
      ['"Manda por e-mail."', '"Mando sim. Para eu mandar o que faz sentido: quantos condomínios vocês administram e mais ou menos quantas unidades estão em atraso?" Depois: "Te ligo quinta para tirar dúvidas, pode ser?"'],
      ['"Agora não."', '"Sem problema. Quando é a próxima assembleia? Posso te procurar um mês antes, para você chegar lá com a inadimplência menor?" (registre o retorno com a data)'],
      ['"E a LGPD? Posso passar os dados dos moradores?"', '"Pode: a LGPD permite usar os dados para cobrar uma dívida (proteção do crédito). Usamos só para a cobrança, com acesso restrito, e o condomínio acompanha tudo pelo painel."'],
      ['"Como sei que vocês são confiáveis?"', '"O dinheiro nunca passa por nós: cai direto na conta do condomínio. Vocês acompanham cada mensagem e cada acordo pelo painel e podem encerrar quando quiserem."'],
    ],
    whatsapp: [
      ['Para quem decide, depois de falar com a recepção', 'Olá, {contato}! Tudo bem? Aqui é {vendedor}, da Acorly. Falei há pouco com a equipe da {empresa}, que me passou seu contato. Ajudo administradoras e síndicos a reduzir a inadimplência da taxa condominial sem desgaste com os moradores, e o condomínio só paga se o dinheiro entrar. Posso te mostrar em 15 minutos por vídeo? Escolha o melhor horário aqui: {agendar}'],
      ['Depois da ligação (resumo)', 'Olá, {contato}! Obrigado pela conversa. Como combinamos: os moradores recebem o lembrete no WhatsApp antes de vencer, e quem atrasar a nossa equipe cobra com o nome do condomínio, de forma educada. O pagamento cai direto na conta do condomínio, e só se paga sobre o que for recuperado. Veja as mensagens que o morador recebe: acorly.com.br/mensagens'],
      ['Confirmação da reunião', 'Olá, {contato}! Confirmando nossa conversa de 15 minutos sobre a inadimplência dos condomínios. Se puder, separe o número de unidades em atraso de um deles e o valor aproximado. Até lá!'],
      ['Sem resposta (2º contato)', 'Olá, {contato}! Passando de novo, sem querer incomodar. Um condomínio com 10 unidades atrasadas em 4 taxas de R$ 700 tem R$ 28 mil faltando no caixa. Calcule o seu em 30 segundos: acorly.com.br/calculadora. Se fizer sentido, escolha um horário de 15 minutos: {agendar}'],
      ['Sem resposta (último contato)', 'Olá, {contato}! Vou parar de te chamar para não atrapalhar. Se quiser reduzir a inadimplência dos condomínios sem pagar nada adiantado, é só responder esta mensagem. Um abraço!'],
      ['Depois da reunião (fechar)', 'Olá, {contato}! Como combinamos, este é o link para criar a conta (7 dias grátis): acorly.com.br/cadastro. Depois é só subir a planilha das unidades. Quem já estiver em atraso aparece na hora para enviar à Acorly cobrar. Qualquer dúvida, me chama aqui.'],
    ],
  },
  COOPERATIVA_CREDITO: {
    publico: 'Cooperativas de crédito singulares, pequenas e médias (independentes ou ligadas a Sicoob, Sicredi, Cresol, Unicred, Ailos)',
    decisor: 'Diretor(a) executivo(a), diretor(a) financeiro(a) ou de operações/crédito, e o gerente de recuperação de crédito (cobrança). O presidente do conselho não cuida do dia a dia: use-o só para chegar na diretoria executiva.',
    momento: 'Fim de semestre e fim de ano (balanço): a cooperativa precisa baixar a inadimplência e a provisão (PDD) antes de fechar o resultado e as sobras. Em dezembro, com o 13º, o cooperado tem mais condição de pagar.',
    etapas: [
      {
        titulo: '1. Passar pelo atendimento',
        texto: '"Bom dia! Aqui é {vendedor}, da Acorly. Quem é o responsável pela recuperação de crédito, a cobrança das parcelas em atraso, aí na cooperativa? … Qual o nome? E o diretor financeiro ou executivo, qual o nome e o melhor horário?"',
        dica: 'Ligue na sede administrativa, não na agência. Anote nome, cargo, ramal e e-mail que a própria cooperativa informar.',
      },
      {
        titulo: '2. Abertura com quem decide (20 segundos)',
        texto: '"{contato}, aqui é {vendedor}, da Acorly Recuperação de Crédito. Ajudamos cooperativas a recuperar parcelas em atraso da faixa que a equipe não consegue cobrar de perto, com mensagens cordiais em nome da cooperativa, sem desgastar o cooperado. O pagamento cai direto na conta da cooperativa e só se paga sobre o que entrar. Posso te fazer duas perguntas rápidas?"',
        dica: 'Fale a língua deles: inadimplência acima de 90 dias, provisão (PDD), recuperação de prejuízo, relacionamento com o cooperado.',
      },
      {
        titulo: '3. Perguntas (deixe a pessoa falar)',
        lista: [
          'Hoje, quantos contratos estão em atraso, e qual faixa mais pesa: 15 a 90 dias ou acima de 90?',
          'Quem cobra hoje: a própria equipe, a central do sistema ou um escritório terceirizado?',
          'Tem alguma faixa que fica sem cobrança: valores pequenos, contratos já baixados para prejuízo?',
          'Quanto isso pesa no resultado: provisão, sobras do ano?',
        ],
        dica: 'Repita os números: "Então são uns 300 contratos acima de 90 dias, perto de R$ 1,2 milhão parado."',
      },
      {
        titulo: '4. Oferta (comece por uma faixa)',
        texto: '"Vamos começar por uma faixa que hoje fica sem cobrança. Vocês enviam os contratos, a gente cobra com o nome da cooperativa, de forma educada, com proposta de acordo dentro das regras de vocês. O pagamento cai direto na conta da cooperativa e só se paga sobre o que entrar, conforme o tempo de atraso. Se não entrar nada, não paga nada. Para os contratos em dia, o lembrete no WhatsApp antes do vencimento ajuda a evitar novos atrasos."',
      },
      {
        titulo: '5. Fechar o próximo passo',
        texto: '"Te mostro em 15 minutos, por vídeo, como fica com uma amostra da carteira. Amanhã às 10h ou às 15h fica melhor?"',
        dica: 'Na reunião, defina a faixa para começar (ex.: contratos baixados para prejuízo ou abaixo de R$ 5 mil) e as regras de desconto que a cooperativa autoriza.',
      },
    ],
    objecoes: [
      ['"Já temos assessoria de cobrança."', '"Ótimo, não é para substituir. Quase sempre sobra uma faixa que o escritório não prioriza: valores pequenos ou contratos antigos. Testamos só nessa faixa e vocês comparam o resultado."'],
      ['"Nós mesmos cobramos."', '"A equipe da cooperativa conhece o cooperado, e isso é ótimo. A gente entra onde ela não tem braço: o volume de contratos menores, com régua automática e acordo pelo WhatsApp, e devolve para a equipe quem precisa de conversa."'],
      ['"Medo de desgastar o cooperado."', '"Por isso a cobrança é cordial, com o nome da cooperativa e dentro das regras de vocês. O cooperado recebe uma proposta para regularizar, não uma ameaça. Vocês aprovam as mensagens antes."'],
      ['"Precisa passar na diretoria."', '"Claro. Preparo um resumo de uma página com a proposta, as regras e o custo zero se nada entrar, para você levar na reunião da diretoria. Quando é a próxima?"'],
      ['"A central já faz a cobrança."', '"Em muitas singulares a central cuida de parte da carteira. Vale ver se sobra alguma faixa sem cobrança ativa; testamos só nela, sem conflito com o que a central já faz."'],
      ['"10% é caro."', '"A comissão só existe sobre o que entrar, e hoje esse valor está parado e provisionado. Não tem valor fixo para a cobrança: se não recuperar, não paga."'],
      ['"Manda por e-mail."', '"Mando sim. Para eu mandar o que faz sentido: mais ou menos quantos contratos estão em atraso e em qual faixa de dias?" Depois: "Te ligo quinta para tirar dúvidas, pode ser?"'],
      ['"Agora não."', '"Sem problema. O fechamento do semestre é quando a provisão mais pesa: posso te procurar um mês antes?" (registre o retorno com a data)'],
      ['"E o sigilo bancário e a LGPD?"', '"A cooperativa pode contratar terceiros para cobrar o próprio crédito, com contrato de confidencialidade. Usamos só os dados necessários para a cobrança, com acesso restrito, e vocês acompanham tudo pelo painel."'],
      ['"Como sei que vocês são confiáveis?"', '"O dinheiro nunca passa por nós: cai direto na conta da cooperativa. Vocês aprovam as mensagens, acompanham cada acordo pelo painel e podem encerrar quando quiserem."'],
    ],
    whatsapp: [
      ['Para quem decide, depois de falar com o atendimento', 'Olá, {contato}! Tudo bem? Aqui é {vendedor}, da Acorly Recuperação de Crédito. Falei há pouco com a equipe da {empresa}, que me passou seu contato. Ajudamos cooperativas a recuperar parcelas em atraso da faixa que a equipe não consegue cobrar de perto, com mensagens cordiais em nome da cooperativa, e só se paga sobre o que entrar. Posso te mostrar em 15 minutos por vídeo? Escolha o melhor horário aqui: {agendar}'],
      ['Depois da ligação (resumo)', 'Olá, {contato}! Obrigado pela conversa. Como combinamos: começamos por uma faixa da carteira. A cobrança é cordial, em nome da cooperativa e dentro das regras de vocês, e o pagamento cai direto na conta da cooperativa. Só se paga sobre o que entrar, conforme o tempo de atraso. Veja as mensagens que o cooperado recebe: acorly.com.br/mensagens'],
      ['Confirmação da reunião', 'Olá, {contato}! Confirmando nossa conversa de 15 minutos sobre a carteira em atraso. Se puder, separe o número de contratos em atraso por faixa de dias e o valor aproximado. Até lá!'],
      ['Sem resposta (2º contato)', 'Olá, {contato}! Passando de novo, sem querer incomodar. Se 100 contratos de R$ 3 mil estão parados, são R$ 300 mil provisionados. Calcule o seu em 30 segundos: acorly.com.br/calculadora. Se fizer sentido, escolha 15 minutos: {agendar}'],
      ['Sem resposta (último contato)', 'Olá, {contato}! Vou parar de te chamar para não atrapalhar. Se quiser testar a recuperação de uma faixa da carteira sem pagar nada adiantado, é só responder esta mensagem. Um abraço!'],
      ['Depois da reunião (fechar)', 'Olá, {contato}! Como combinamos, este é o link para criar a conta: acorly.com.br/cadastro. Depois é só subir a planilha com os contratos da faixa escolhida e enviar para a Acorly cobrar. Qualquer dúvida, me chama aqui.'],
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
