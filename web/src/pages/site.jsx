import { useEffect, useState } from 'react';
import { Ic } from '../icones.jsx';
import { Menu, Check } from 'lucide-react';
import { Link } from 'react-router-dom';
import { publico } from '../api.js';
import { Marca } from '../layout.jsx';
import { WhatsAppFlutuante, linkWhatsApp } from '../whatsapp.jsx';
import { registrarVisita } from '../visitas.js';
import { brl, mascaraFone, pct } from '../format.js';
import { Calculadora } from '../calculadora.jsx';
import { Carrossel, Faixa, useRevelar, IlustraResultado, IlustraMensagens, IlustraEquipe, IlustraLembrete } from '../siteVisual.jsx';

// Posicionamento: a Acorly organiza tudo o que a empresa tem a receber, lembra cada cliente no WhatsApp antes do
// vencimento, responde com um agente de IA, dá baixa nos pagamentos e, se o cliente atrasar, a equipe Acorly cobra.
// Também recupera carteiras de dívidas antigas. Nada aqui promete resultado ou número que o sistema não entrega.

const CICLO = [
  ['Cadastre clientes e contratos', 'Quem paga, quanto e em que dia. Mensalidades que se repetem todo mês ou cobranças únicas. Dá para importar a planilha que você já tem.'],
  ['Lembrete antes do vencimento', 'Dias antes de vencer, cada cliente recebe no WhatsApp oficial da sua empresa um lembrete com o link de Pix ou boleto. Sem ninguém precisar digitar nada.'],
  ['O agente de IA responde', 'Se o cliente responde, o agente de IA conversa em nome da sua empresa para resolver o pagamento: manda o link, anota a data prometida e chama a sua equipe quando precisa.'],
  ['Baixa do pagamento', 'Com o Asaas, o boleto e o Pix são gerados e a baixa é automática. Com qualquer outro banco, você envia o extrato e o sistema reconhece quem pagou, ou dá baixa com um clique.'],
  ['Atrasou? A Acorly cobra', 'Depois do prazo que você definir, quem não pagou passa sozinho para a cobrança da equipe Acorly, com o nome da sua empresa. Você só paga sobre o que for recuperado.'],
];

const SERVICOS = [
  {
    etiqueta: 'Para receber em dia',
    nome: 'Gestão de recebimentos',
    resumo: 'Organize o que você tem a receber e pare de correr atrás de quem esquece.',
    preco: 'Plano mensal da plataforma, conforme a quantidade de clientes cadastrados.',
    itens: [
      'Clientes, contratos, valores e datas de vencimento num lugar só',
      'Lembrete automático no WhatsApp oficial da sua empresa, com Pix ou boleto',
      'Agente de IA que responde e resolve as questões de pagamento',
      'Baixa automática com o Asaas, ou por extrato e manual com qualquer banco',
      'Painel do mês: a vencer, pagas, atrasadas e em cobrança',
    ],
  },
  {
    etiqueta: 'Para quem atrasar',
    nome: 'Cobrança automática dos atrasos',
    resumo: 'Atrasou além do prazo? A equipe Acorly assume a cobrança sem você precisar encaminhar nada.',
    preco: 'Percentual só sobre o que for recuperado, conforme o tempo de atraso (tabela em Planos).',
    itens: [
      'Você define o prazo (ex.: 5 dias depois do vencimento) e os limites de negociação',
      'A cobrança sai com o nome da sua empresa, de forma cordial e dentro da lei',
      'Acordo e pagamento direto na sua conta, nunca na da Acorly',
      'Quem já pagou nunca é cobrado: o sistema confere antes',
      'Você acompanha cada contato e cada acordo pelo painel',
    ],
  },
  {
    etiqueta: 'Para o dinheiro parado',
    nome: 'Recuperação de dívidas antigas',
    resumo: 'Clientes que saíram devendo, parcelas esquecidas, carteira dada como perdida.',
    preco: 'Percentual só sobre o que for recuperado, conforme o tempo de atraso (tabela em Planos).',
    itens: [
      'Você envia a carteira (planilha) e escolhe o que encaminhar',
      'A Acorly valida e define um operador responsável pela sua carteira',
      'Contato por WhatsApp, telefone e e-mail, com o nome da sua empresa',
      'Propostas fora dos seus limites só seguem com a sua aprovação',
      'Prestação de contas mensal de tudo o que foi recebido',
    ],
  },
];

const RECURSOS = [
  ['WhatsApp oficial incluso', 'Cada cliente da Acorly usa o próprio número na API oficial da Meta, e as mensagens já estão no plano. Seus clientes falam com a sua marca, e as respostas voltam para você.'],
  ['Agente de IA que resolve', 'Responde dúvidas sobre o pagamento, envia o link certo e registra promessas. Nunca inventa desconto: negociação só nas condições que você autorizou.'],
  ['Asaas ou qualquer banco', 'Com o Asaas, boleto, Pix e baixa são automáticos (tarifa do Asaas só quando o cliente paga). Com outro banco, o dinheiro cai direto na sua conta e você dá baixa pelo extrato ou com um clique.'],
  ['Passagem automática para a cobrança', 'Você escolhe depois de quantos dias de atraso a Acorly começa a cobrar. Dá para segurar um cliente específico quando já está negociando com ele.'],
  ['Números do mês na tela', 'Quanto vence, quanto entrou, quem atrasou e o que está em cobrança. Sem planilha paralela.'],
  ['Dívidas antigas também', 'Tem uma carteira parada? Envie a planilha: a equipe Acorly cobra e você só paga sobre o que entrar.'],
];

const SEGMENTOS = ['Escolas e cursos', 'Academias e estúdios', 'Clínicas e consultórios', 'Escritórios de contabilidade', 'Condomínios e administradoras', 'Cooperativas de crédito', 'Serviços com mensalidade'];

const ATRASADOS = [
  ['1', 'Cadastre ou importe seus clientes', 'Inclusive quem já está devendo: parcelas vencidas, mensalidades atrasadas, clientes que saíram sem pagar.'],
  ['2', 'O sistema identifica quem está em atraso', 'Quem já venceu não recebe lembrete: a Acorly mostra quantos estão devendo e quanto isso soma.'],
  ['3', 'Com um clique, a Acorly cobra', 'A equipe Acorly cobra em nome da sua empresa, o pagamento cai direto na sua conta e você só paga sobre o que for recuperado.'],
];

const SLIDES = [
  { selo: 'Gestão de recebimentos', titulo: 'Receba em dia, sem correr atrás de ninguém.', texto: 'A Acorly lembra cada cliente no WhatsApp da sua empresa antes do vencimento, com Pix ou boleto, e mostra quem pagou. Quem atrasar, a equipe Acorly cobra por você.', cta: ['/cadastro', 'Testar grátis'], cta2: ['#como-funciona', 'Ver como funciona'], Ilustra: IlustraLembrete },
  { selo: 'Agente de IA', titulo: 'Um agente de IA atendendo seus clientes no seu WhatsApp.', texto: 'Ele responde, manda o link de pagamento, anota a data prometida e chama a sua equipe quando precisa. Sempre com o nome da sua empresa e só com as condições que você autorizou.', cta: ['/cadastro', 'Testar grátis'], cta2: ['/mensagens', 'Ver as mensagens'], Ilustra: IlustraMensagens },
  { selo: 'Cobrança automática', titulo: 'Atrasou? A Acorly assume a cobrança.', texto: 'Depois do prazo que você definir, o atraso passa sozinho para a equipe Acorly. O cliente paga direto na sua conta e você só paga sobre o que for recuperado.', cta: ['/cadastro', 'Criar conta da empresa'], Ilustra: IlustraEquipe },
  { selo: 'Clientes em atraso', titulo: 'Quem já está devendo vai direto para a cobrança.', texto: 'Ao cadastrar seus clientes, a Acorly identifica quem já está em atraso e, com um clique seu, a equipe Acorly cobra. Você só paga sobre o que for recuperado.', cta: ['/cadastro', 'Criar conta da empresa'], cta2: ['/diagnostico', 'Diagnóstico grátis'], Ilustra: IlustraResultado },
];

const FAIXA = ['Lembrete no WhatsApp antes do vencimento', 'Mensagens do WhatsApp inclusas no plano', 'Seu número oficial do WhatsApp', 'Agente de IA que resolve o pagamento', 'Baixa automática com o Asaas', 'Funciona com qualquer banco', 'Dinheiro direto na sua conta', 'Atrasou, a Acorly cobra', 'Sem ameaças e sem exposição', 'Proteção de dados (LGPD)'];

const EQUIPE = [
  ['Equipe preparada para negociar', 'Quem fala com os seus devedores é uma equipe treinada para cobrança cordial e eficiente: escuta o devedor, oferece condições dentro do que você autorizou e conduz até o acordo.'],
  ['Um responsável pela sua carteira', 'A sua carteira tem um operador da Acorly responsável por ela, que acompanha todos os seus devedores do primeiro contato ao pagamento e conhece a sua empresa. Nada fica esquecido.'],
  ['Regras que protegem o seu cliente', 'Atendimento dentro do Código de Defesa do Consumidor e da LGPD: horário comercial, sem ameaças, sem expor ninguém e sem falar com terceiros.'],
  ['Você acompanha tudo', 'No seu painel você vê cada contato, cada proposta e cada pagamento, e fala com a equipe direto pelo WhatsApp sempre que quiser.'],
];

const GARANTIAS = [
  ['O dinheiro vai direto para você', 'A Acorly não recebe os pagamentos dos seus clientes, não guarda saldo e não faz repasses.'],
  ['O WhatsApp é seu', 'Cada empresa usa o próprio número oficial na API da Meta. A Acorly não mistura o seu atendimento com o de ninguém.'],
  ['Cobrança respeitosa', 'O sistema bloqueia mensagens com ameaça ou exposição, respeita horário e quem pede para não ser contatado (CDC). O agente de IA segue regras ainda mais rígidas.'],
  ['Números reais', 'Só pagamentos confirmados contam como recebidos. Lembretes, promessas e acordos aparecem separados.'],
  ['Dados protegidos (LGPD)', 'Cada empresa enxerga só os próprios dados. Chaves e tokens ficam cifrados, e há registro de autorizações e atendimento ao titular.'],
  ['Sem instalar nada', 'Funciona no navegador do computador e do celular, com conexão protegida e trilha de auditoria.'],
];

const DUVIDAS = [
  ['A Acorly é só para cobrar inadimplentes?', 'Não. A Acorly organiza tudo o que a sua empresa tem a receber: clientes, contratos, valores e vencimentos. Lembra cada cliente antes de vencer, responde pelo agente de IA, dá baixa nos pagamentos e, se alguém atrasar, a equipe Acorly cobra. E também recupera carteiras de dívidas antigas.'],
  ['Como funciona o lembrete de pagamento?', 'Alguns dias antes do vencimento (você escolhe quantos), cada cliente recebe no WhatsApp oficial da sua empresa uma mensagem com o valor, a data e o link de Pix ou boleto. Quem não tem WhatsApp recebe por e-mail.'],
  ['O WhatsApp usado é o da minha empresa? Quem paga as mensagens?', 'O número é o oficial da sua empresa, na API da Meta, e as mensagens saem com o nome dela. As mensagens do WhatsApp estão inclusas no plano: a Acorly paga a Meta, dentro do uso normal de até 2 lembretes por cliente cadastrado por mês. Você não recebe conta da Meta.'],
  ['O agente de IA pode fechar acordo sozinho?', 'Ele não inventa condições. Para negociar, envia um link onde o cliente vê só as opções que você autorizou (desconto à vista, parcelas) e fecha sozinho. Contestação, dúvida fora do pagamento ou pedido diferente vão para a sua equipe.'],
  ['Como funciona o teste grátis de 7 dias?', 'Você cadastra seus clientes e vencimentos e usa tudo, com até 100 clientes e sem cartão. No teste, os lembretes saem pelo WhatsApp da sua empresa com um clique: a mensagem e o link de pagamento já vêm prontos. Depois da assinatura, a equipe Acorly faz toda a implantação do WhatsApp oficial da sua empresa em até 7 dias, sem você configurar nada: os lembretes passam a sair sozinhos e o agente de IA responde seus clientes.'],
  ['Preciso ter conta no Asaas?', 'Não. Com o Asaas, o boleto e o Pix são gerados e a baixa é automática. Com qualquer outro banco, o lembrete leva o Pix com a sua chave, o dinheiro cai direto na sua conta e você dá baixa pelo extrato do banco (o sistema reconhece quem pagou) ou com um clique.'],
  ['Quando a Acorly começa a cobrar quem atrasou?', 'Quando você quiser: você define o prazo (por exemplo, 5 dias depois do vencimento) e autoriza a passagem automática. Antes de cobrar, o sistema confere se o pagamento não entrou. Dá para segurar um cliente que já está negociando com você.'],
  ['Quanto custa?', 'Um plano mensal, conforme a quantidade de clientes cadastrados, com tudo incluso: lembretes e mensagens do WhatsApp, agente de IA e gestão dos recebimentos. Quando a equipe Acorly recupera um atraso ou uma dívida antiga, você paga um percentual só sobre o que entrar (veja a tabela em Planos). A tarifa do Asaas, se você usar, é paga direto a ele e só quando o cliente paga.'],
  ['Tenho clientes que já estão em atraso. A Acorly cobra também?', 'Sim. Ao cadastrar ou importar seus clientes, o sistema identifica quem já está devendo e pergunta se você quer enviar para a equipe Acorly cobrar. Também dá para enviar carteiras de dívidas antigas. Você define os limites de negociação e só paga sobre o que for recuperado, conforme o tempo de atraso.'],
  ['A Acorly recebe o dinheiro dos meus clientes?', 'Não. O pagamento vai sempre direto para a sua empresa: para a sua conta no Asaas ou para a sua chave Pix no seu banco.'],
  ['Preciso mandar dados dos meus clientes para o diagnóstico?', 'Não. O diagnóstico usa só o valor e a data de vencimento de cada atraso. Dados pessoais só são compartilhados se você decidir começar, depois de aceitar o contrato com as cláusulas de proteção de dados.'],
  ['Posso importar a minha lista de clientes?', 'Sim. Envie a planilha que você já tem (Excel ou CSV) com responsável, WhatsApp, valor e dia do vencimento. O sistema mostra o que entrou e o que precisa de ajuste.'],
  ['Outras empresas podem ver os meus dados?', 'Não. Cada empresa tem um ambiente isolado. A equipe Acorly só acessa os casos que passam para a cobrança, com a sua autorização.'],
];

export function Site() {
  const [dados, setDados] = useState(null);
  const [menu, setMenu] = useState(false);
  const [todasDuvidas, setTodasDuvidas] = useState(false);
  useRevelar();
  useEffect(() => { publico().then(setDados).catch(() => setDados({ planos: [], contato: {} })); }, []);
  const ano = new Date().getFullYear();
  const contato = dados?.contato || {};
  const ir = (id) => (e) => { e.preventDefault(); setMenu(false); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const links = [['como-funciona', 'Como funciona'], ['servicos', 'Soluções'], ['recursos', 'Recursos'], ['dividas-antigas', 'Clientes em atraso'], ['planos', 'Planos'], ['duvidas', 'Dúvidas']];

  return (
    <div className="site">
      <header className="site-topo">
        <div className="site-largura site-topo-in">
          <Marca escura />
          <nav className={`site-nav ${menu ? 'aberto' : ''}`} aria-label="Seções">
            {links.map(([id, r]) => <a key={id} href={`#${id}`} onClick={ir(id)}>{r}</a>)}
          </nav>
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <Link className="site-negociar site-oculta-cel" to="/negociar">Tem um débito? Negocie aqui</Link>
            <Link className="btn" to="/entrar">Entrar</Link>
            <Link className="btn prim site-oculta-cel" to="/cadastro">Criar conta</Link>
            <button className="btn icone site-menu" aria-label="Abrir menu" aria-expanded={menu} onClick={() => setMenu(!menu)}><Ic i={Menu} size={22} /></button>
          </div>
        </div>
      </header>

      <section className="site-hero">
        <div className="site-largura">
          <Carrossel itens={SLIDES} intervalo={6500} className="site-hero-carrossel" rotulo="Destaques da Acorly" render={(sl) => (
            <div className="site-hero-in">
              <div className="site-hero-texto">
                <span className="site-selo">{sl.selo}</span>
                <h1>{sl.titulo}</h1>
                <p>{sl.texto}</p>
                <div className="row">
                  <Link className="btn prim site-btn-grande" to={sl.cta[0]}>{sl.cta[1]}</Link>
                  {sl.cta2 && (sl.cta2[0].startsWith('#')
                    ? <a className="btn site-btn-grande site-btn-claro" href={sl.cta2[0]} onClick={ir(sl.cta2[0].slice(1))}>{sl.cta2[1]}</a>
                    : <Link className="btn site-btn-grande site-btn-claro" to={sl.cta2[0]}>{sl.cta2[1]}</Link>)}
                </div>
              </div>
              <div className="site-hero-ilustra"><sl.Ilustra /></div>
            </div>
          )} />
        </div>
      </section>
      <Faixa itens={FAIXA.map((t) => <><Ic i={Check} size={16} cor="var(--azul)" /> {t}</>)} className="site-faixa" velocidade={45} />

      <section id="como-funciona" className="site-secao">
        <div className="site-largura">
          <div className="revela" style={{ textAlign: 'center' }}>
            <h2 className="site-titulo">Do contrato ao dinheiro na conta, sem planilha paralela</h2>
            <p className="site-sub" style={{ marginInline: 'auto' }}>A Acorly cuida do ciclo inteiro de cada cobrança: organiza, lembra, responde, confere o pagamento e, se precisar, cobra.</p>
          </div>
          <ol className="site-passos cinco revela">
            {CICLO.map(([t, d], i) => <li key={t}><span className="site-num">{i + 1}</span><h3>{t}</h3><p>{d}</p></li>)}
          </ol>
          <div className="row revela" style={{ justifyContent: 'center', marginTop: 28 }}>
            <Link className="btn prim site-btn-grande" to="/cadastro">Testar grátis por {dados?.dias_teste || 7} dias</Link>
            <Link className="btn site-btn-grande" to="/mensagens">Ver as mensagens que o cliente recebe</Link>
          </div>
        </div>
      </section>

      <section id="servicos" className="site-secao site-secao-alt">
        <div className="site-largura">
          <h2 className="site-titulo">Uma plataforma, três soluções</h2>
          <p className="site-sub">Use só a gestão dos recebimentos, ligue a cobrança automática dos atrasos ou mande a sua carteira de dívidas antigas. Ou as três juntas.</p>
          <div className="site-servicos tres revela">
            {SERVICOS.map((sv) => (
              <article key={sv.nome} className="site-cartao">
                <span className="site-etiqueta">{sv.etiqueta}</span>
                <h3>{sv.nome}</h3>
                <p className="site-resumo">{sv.resumo}</p>
                <ul className="site-check">{sv.itens.map((i) => <li key={i}>{i}</li>)}</ul>
                <p className="site-preco-nota">{sv.preco}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="recursos" className="site-secao">
        <div className="site-largura">
          <div className="revela" style={{ textAlign: 'center' }}>
            <h2 className="site-titulo">O que muda no dia a dia da sua empresa</h2>
            <p className="site-sub" style={{ marginInline: 'auto' }}>Menos tempo cobrando, menos esquecimento, mais dinheiro entrando na data certa.</p>
          </div>
          <div className="site-recursos">
            {RECURSOS.map(([t, d], k) => <article key={t} className="site-cartao revela" style={{ transitionDelay: `${(k % 3) * 0.1}s` }}><h3>{t}</h3><p>{d}</p></article>)}
          </div>
          <div className="revela" style={{ textAlign: 'center', marginTop: 40 }}>
            <h3 className="site-titulo" style={{ fontSize: 22 }}>Para quem recebe todo mês</h3>
            <div className="site-segmentos">{SEGMENTOS.map((sg) => <span key={sg}>{sg}</span>)}</div>
          </div>
        </div>
      </section>

      <section id="calculadora" className="site-secao site-secao-alt">
        <div className="site-largura">
          <div className="revela" style={{ textAlign: 'center' }}>
            <h2 className="site-titulo">Quanto a inadimplência está custando para a sua empresa?</h2>
            <p className="site-sub" style={{ marginInline: 'auto' }}>Informe três números e veja quanto dinheiro está parado em mensalidades e parcelas atrasadas e quanto pode voltar ao caixa.</p>
          </div>
          <div className="revela"><Calculadora /></div>
        </div>
      </section>

      <section id="dividas-antigas" className="site-secao">
        <div className="site-largura">
          <div className="revela" style={{ textAlign: 'center' }}>
            <span className="site-selo" style={{ background: 'var(--azul-claro)', color: 'var(--azul)' }}>Clientes em atraso e dívidas antigas</span>
            <h2 className="site-titulo">Quem já está devendo vai direto para a cobrança</h2>
            <p className="site-sub" style={{ marginInline: 'auto' }}>Clientes que já chegam em atraso, que saíram devendo ou carteiras dadas como perdidas: a Acorly identifica e a equipe Acorly cobra. Você só paga sobre o que for recuperado.</p>
          </div>
          <div className="site-piloto-passos">
            {ATRASADOS.map(([n, t, d], k) => <article key={t} className="site-cartao site-passo-novo revela" style={{ transitionDelay: `${k * 0.12}s` }}><span className="site-num">{n}</span><h3>{t}</h3><p>{d}</p></article>)}
          </div>
          <div className="site-equipe revela">
            <div className="site-equipe-texto">
              <span className="site-selo">Quem cuida da sua carteira</span>
              <h3 className="site-equipe-titulo">Uma equipe competente, dedicada aos seus devedores</h3>
              <Link className="btn site-btn-grande site-btn-branco" to="/diagnostico">Quero o diagnóstico grátis</Link>
            </div>
            <Carrossel itens={EQUIPE} intervalo={4500} className="site-equipe-carrossel" rotulo="Como a equipe trabalha" render={([t, d]) => <div className="site-equipe-item"><strong>{t}</strong><p>{d}</p></div>} />
          </div>
        </div>
      </section>

      <section id="video" className="site-secao site-video">
        <div className="site-largura site-estreita" style={{ textAlign: 'center' }}>
          <h2 className="site-titulo">Veja a Acorly em menos de 2 minutos</h2>
          <p className="site-sub">Do cadastro dos clientes ao lembrete no WhatsApp, à resposta do agente de IA, à baixa do pagamento e à cobrança de quem atrasar.</p>
          <video className="site-video-player" controls preload="none" playsInline poster="/video/acorly-demo.jpg">
            <source src="/video/acorly-demo.mp4" type="video/mp4" />
          </video>
          <p className="small muted">Prefere explorar sozinho? <a href="/demonstracao">Abra a demonstração</a>, com dados fictícios e sem cadastro.</p>
        </div>
      </section>

      <section id="planos" className="site-secao">
        <div className="site-largura">
          <h2 className="site-titulo">Planos</h2>
          <p className="site-sub">Um plano mensal, conforme a quantidade de clientes cadastrados, com tudo incluso: gestão dos recebimentos, lembretes, <strong>mensagens do WhatsApp</strong> e agente de IA. Todos os planos têm todos os recursos. Comece com {dados?.dias_teste || 7} dias grátis, sem cartão. Quando a equipe Acorly cobra um atraso ou uma dívida antiga, você paga um percentual <a href="#cobranca-gerenciada">só sobre o que for recuperado</a>.</p>
          <div className="site-planos revela">
            {!dados ? <p className="muted">Carregando planos…</p> : dados.planos.length ? dados.planos.map((p, i) => (
              <article key={p.nome} className={`site-cartao site-plano ${i === 1 ? 'recomendado' : ''}`}>
                {i === 1 && <span className="site-selo-plano">Mais escolhido</span>}
                <h3>{p.nome}</h3>
                <div className="site-valor">{brl(p.preco_mensal_centavos)}<small>/mês</small></div>
                <p className="small muted">{p.limite_devedores ? `Até ${p.limite_devedores.toLocaleString('pt-BR')} clientes cadastrados` : 'Clientes ilimitados'} · {p.limite_usuarios ? `${p.limite_usuarios} usuários` : 'usuários ilimitados'}</p>
                <ul className="site-check">{['Mensalidades e contratos com vencimento', 'Lembrete no seu WhatsApp oficial', 'Mensagens do WhatsApp inclusas', 'Agente de IA de cobrança', 'Baixa com Asaas, extrato ou manual', 'Cobrança dos atrasos pela Acorly', 'Importação de planilhas e relatórios'].map((f) => <li key={f}>{f}</li>)}</ul>
                <Link className={`btn ${i === 1 ? 'prim' : ''}`} to="/cadastro">Testar grátis por {dados?.dias_teste || 7} dias</Link>
              </article>
            )) : <p className="muted">Fale conosco para conhecer os planos.</p>}
          </div>
          <div id="cobranca-gerenciada" className="site-cartao site-comissao">
            <div>
              <h3>Cobrança pela equipe Acorly: atrasos e dívidas antigas</h3>
              <p className="site-resumo">Você só paga sobre o que recuperar.</p>
              <p className="small muted" style={{ margin: 0 }}>A comissão é um percentual sobre os valores <strong>efetivamente recebidos e confirmados</strong> por você, conforme o tempo de atraso da dívida no dia em que ela é encaminhada. Se nada for recebido, não há comissão. A tabela ao lado é a referência do Acorly: as condições finais são combinadas com cada empresa e ficam no contrato. Você vê o percentual de cada dívida antes de encaminhar.</p>
            </div>
            {dados?.comissao?.length > 0 && (
              <table className="site-tabela-comissao">
                <thead><tr><th>Atraso da dívida</th><th className="num">Comissão de referência</th></tr></thead>
                <tbody>{dados.comissao.map((f) => <tr key={f.faixa}><td>{f.faixa}</td><td className="num"><strong>{pct(f.bps)}</strong></td></tr>)}</tbody>
              </table>
            )}
          </div>
          <p className="site-nota-centro">A cobrança pela equipe Acorly tem contrato próprio, com as autorizações e os limites definidos por você. As mensagens do WhatsApp estão inclusas no plano (até 2 lembretes por cliente cadastrado por mês). A tarifa do Asaas, para quem usa a baixa automática, é paga direto ao Asaas e só quando o cliente paga.</p>
        </div>
      </section>

      <section id="seguranca" className="site-secao site-secao-escura">
        <div className="site-largura">
          <h2 className="site-titulo">Feito para dar confiança a você e ao seu cliente</h2>
        </div>
        <Faixa className="site-faixa-cartoes" velocidade={55} itens={GARANTIAS.map(([t, d]) => <div className="site-garantia-cartao"><h3>{t}</h3><p>{d}</p></div>)} />
        <div className="site-largura">
        </div>
      </section>

      <section id="duvidas" className="site-secao">
        <div className="site-largura site-estreita">
          <h2 className="site-titulo">Dúvidas frequentes</h2>
          <div className="site-faq">
            {(todasDuvidas ? DUVIDAS : DUVIDAS.slice(0, 5)).map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
          </div>
          {!todasDuvidas && <div style={{ textAlign: 'center', marginTop: 14 }}><button className="btn" onClick={() => setTodasDuvidas(true)}>Ver todas as dúvidas ({DUVIDAS.length})</button></div>}
        </div>
      </section>

      <section className="site-secao site-chamada">
        <div className="site-largura site-estreita" style={{ textAlign: 'center' }}>
          <h2 className="site-titulo">Pronto para receber em dia?</h2>
          <p className="site-sub">Crie a conta da sua empresa em poucos minutos, importe os seus clientes e deixe a Acorly lembrar, responder e cobrar por você.</p>
          <div className="row" style={{ justifyContent: 'center' }}>
            <Link className="btn prim site-btn-grande" to="/cadastro">Criar conta da empresa</Link>
            <Link className="btn site-btn-grande" to="/entrar">Já tenho conta</Link>
          </div>
        </div>
      </section>

      <footer className="site-rodape">
        <div className="site-largura site-rodape-in">
          <div className="stack" style={{ gap: 6 }}>
            <Marca escura />
            <span className="small muted">© {ano} Acorly · uma plataforma da HS Recuperação de Crédito</span>
          </div>
          <div className="stack small" style={{ gap: 6 }}>
            <Link to="/negociar"><strong>Negociar meu débito</strong></Link>
            <Link to="/termos">Termos de Uso</Link>
            <Link to="/privacidade">Política de Privacidade</Link>
          </div>
          {dados?.redes && Object.keys(dados.redes).length > 0 && (
            <div className="stack small" style={{ gap: 6 }}>
              <strong>Redes sociais</strong>
              <div className="site-redes">{[['instagram', 'Instagram'], ['linkedin', 'LinkedIn'], ['facebook', 'Facebook'], ['youtube', 'YouTube'], ['tiktok', 'TikTok']].filter(([k]) => dados.redes[k]).map(([k, r]) => <a key={k} href={dados.redes[k]} target="_blank" rel="noreferrer noopener">{r}</a>)}</div>
            </div>
          )}
          {(contato.email || contato.whatsapp) && (
            <div className="stack small" style={{ gap: 6 }}>
              <strong>Fale conosco</strong>
              {contato.email && <span style={{ userSelect: 'all' }}>{contato.email}</span>}
              {contato.whatsapp && <a onClick={() => registrarVisita('WHATSAPP')} href={linkWhatsApp(contato.whatsapp, 'Olá! Vim pelo site da Acorly e gostaria de saber mais.')} target="_blank" rel="noreferrer">WhatsApp {mascaraFone(contato.whatsapp)}</a>}
            </div>
          )}
        </div>
      </footer>
      <WhatsAppFlutuante />
    </div>
  );
}
