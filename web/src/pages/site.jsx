import { useEffect, useState } from 'react';
import { Ic } from '../icones.jsx';
import { Menu, Check, X, UserPlus, BellRing, Bot, Wallet, ShieldCheck, GraduationCap, Dumbbell, Stethoscope, Calculator, Building2, Landmark, Lock, Clock, HandCoins, PlayCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { publico } from '../api.js';
import { Marca } from '../layout.jsx';
import { WhatsAppFlutuante, linkWhatsApp } from '../whatsapp.jsx';
import { registrarVisita } from '../visitas.js';
import { brl, mascaraFone, pct } from '../format.js';
import { Calculadora } from '../calculadora.jsx';
import { Faixa, useRevelar } from '../siteVisual.jsx';

// Posicionamento: a Acorly organiza tudo o que a empresa tem a receber, lembra cada cliente no WhatsApp antes do
// vencimento, responde com um agente de IA, dá baixa nos pagamentos e, se o cliente atrasar, a equipe Acorly cobra.
// Também recupera carteiras de dívidas antigas. Nada aqui promete resultado ou número que o sistema não entrega.

const PASSOS = [
  [UserPlus, 'Cadastre', 'Seus clientes, valores e vencimentos. Ou suba a planilha.'],
  [BellRing, 'A Acorly lembra', '2 dias antes, no WhatsApp da sua empresa, com Pix.'],
  [Bot, 'A IA responde', 'Tira dúvidas e manda o link de pagamento.'],
  [Wallet, 'Você recebe', 'Direto na sua conta, com baixa automática.'],
  [HandCoins, 'Atrasou? A gente cobra', 'Você só paga sobre o que recuperar.'],
];

const ANTES = ['Cobrar cliente por cliente no WhatsApp', 'Planilha para saber quem pagou', 'Conversa constrangedora com o cliente', 'Atraso que vira prejuízo'];
const DEPOIS = ['O lembrete sai sozinho, antes de vencer', 'Você vê quem pagou na hora', 'A IA e a equipe Acorly falam por você', 'Quem atrasa é cobrado com educação'];

const NUMEROS = [
  ['2 dias', 'antes do vencimento, o lembrete chega no WhatsApp'],
  ['100%', 'do pagamento vai direto para a sua conta'],
  ['R$ 0', 'para começar: 7 dias grátis, sem cartão'],
  ['8h–20h', 'a IA responde seus clientes, de segunda a sábado'],
];

const PUBLICOS = [
  [GraduationCap, 'Escolas e cursos'],
  [Dumbbell, 'Academias e estúdios'],
  [Stethoscope, 'Clínicas'],
  [Calculator, 'Contabilidade'],
  [Building2, 'Condomínios'],
  [Landmark, 'Cooperativas'],
];

const CONFIANCA = [
  [Wallet, 'O dinheiro é seu', 'Vai direto para a sua conta. A Acorly não recebe nada.'],
  [ShieldCheck, 'Cobrança respeitosa', 'Sem ameaça, sem exposição, em horário comercial.'],
  [Lock, 'Dados protegidos', 'LGPD, ambiente isolado e dados de saúde escondidos.'],
  [Clock, 'Sem instalar nada', 'Funciona no navegador do computador e do celular.'],
];

const FAIXA = ['Lembrete no WhatsApp antes do vencimento', 'Mensagens do WhatsApp inclusas', 'IA que responde seus clientes', 'Funciona com qualquer banco', 'Dinheiro direto na sua conta', 'Atrasou, a Acorly cobra', 'Proteção de dados (LGPD)'];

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
  const links = [['como-funciona', 'Como funciona'], ['simulador', 'Simulador'], ['para-quem', 'Para quem'], ['planos', 'Planos'], ['duvidas', 'Dúvidas']];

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
        <div className="site-largura site-hero-in">
          <div className="site-hero-texto">
            <h1>Receba em dia, sem correr atrás de ninguém.</h1>
            <p className="site-hero-lead">Lembrete no WhatsApp da sua empresa, IA que responde e cobrança de quem atrasar. Tudo num lugar só.</p>
            <div className="row">
              <Link className="btn prim site-btn-grande" to="/cadastro">Testar grátis por {dados?.dias_teste || 7} dias</Link>
              <a className="btn site-btn-grande site-btn-claro" href="#como-funciona" onClick={ir('como-funciona')}>Ver como funciona</a>
            </div>
            <div className="site-hero-chips">
              <span><Ic i={Check} size={16} /> Sem cartão</span>
              <span><Ic i={Check} size={16} /> WhatsApp incluso</span>
              <span><Ic i={Check} size={16} /> Qualquer banco</span>
            </div>
          </div>
          <div className="site-hero-video">
            <video autoPlay muted loop playsInline preload="metadata" poster="/video/acorly-anuncio.jpg" aria-label="Animação: lembrete no WhatsApp, resposta da IA e pagamento confirmado">
              <source src="/video/acorly-anuncio.mp4" type="video/mp4" />
            </video>
            <a className="site-hero-video-link" href="/video/acorly-demo.mp4" target="_blank" rel="noreferrer"><Ic i={PlayCircle} size={18} /> Ver o vídeo completo (2 min)</a>
          </div>
        </div>
      </section>
      <Faixa itens={FAIXA.map((t) => <><Ic i={Check} size={16} cor="var(--azul)" /> {t}</>)} className="site-faixa" velocidade={45} />

      <section id="como-funciona" className="site-secao">
        <div className="site-largura">
          <h2 className="site-titulo site-centro revela">Como funciona</h2>
          <ol className="site-fluxo">
            {PASSOS.map(([Icone, t, d], k) => (
              <li key={t} className="revela" style={{ transitionDelay: `${k * 0.1}s` }}>
                <span className="site-fluxo-icone"><Icone size={28} /></span>
                <h3>{t}</h3>
                <p>{d}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="site-secao site-secao-alt">
        <div className="site-largura">
          <h2 className="site-titulo site-centro revela">O que muda na sua rotina</h2>
          <div className="site-antes-depois revela">
            <div className="site-coluna antes">
              <span className="site-coluna-rotulo">Sem a Acorly</span>
              <ul>{ANTES.map((t) => <li key={t}><Ic i={X} size={18} /> {t}</li>)}</ul>
            </div>
            <div className="site-coluna depois">
              <span className="site-coluna-rotulo">Com a Acorly</span>
              <ul>{DEPOIS.map((t) => <li key={t}><Ic i={Check} size={18} /> {t}</li>)}</ul>
            </div>
          </div>
          <div className="site-numeros">
            {NUMEROS.map(([n, t], k) => <div key={n} className="site-numero revela" style={{ transitionDelay: `${k * 0.1}s` }}><strong>{n}</strong><span>{t}</span></div>)}
          </div>
        </div>
      </section>

      <section id="simulador" className="site-secao">
        <div className="site-largura">
          <div className="revela site-centro">
            <h2 className="site-titulo">Quanto pode voltar para o seu caixa?</h2>
            <p className="site-sub" style={{ marginInline: 'auto' }}>Três números e você vê o resultado.</p>
          </div>
          <div className="revela"><Calculadora /></div>
        </div>
      </section>

      <section id="para-quem" className="site-secao site-secao-alt">
        <div className="site-largura">
          <h2 className="site-titulo site-centro revela">Para quem recebe todo mês</h2>
          <div className="site-publicos">
            {PUBLICOS.map(([Icone, t], k) => <div key={t} className="site-publico revela" style={{ transitionDelay: `${k * 0.07}s` }}><span><Icone size={30} /></span>{t}</div>)}
          </div>
        </div>
      </section>

      <section id="planos" className="site-secao">
        <div className="site-largura">
          <div className="site-centro">
            <h2 className="site-titulo">Planos</h2>
            <p className="site-sub" style={{ marginInline: 'auto' }}>Tudo incluso, inclusive as mensagens do WhatsApp. {dados?.dias_teste || 7} dias grátis, sem cartão.</p>
          </div>
          <div className="site-planos revela">
            {!dados ? <p className="muted">Carregando planos…</p> : dados.planos.length ? dados.planos.map((p, i) => (
              <article key={p.nome} className={`site-cartao site-plano ${i === 1 ? 'recomendado' : ''}`}>
                {i === 1 && <span className="site-selo-plano">Recomendado</span>}
                <h3>{String(p.nome).replace(/^ACORLY\s+/i, '')}</h3>
                <div className="site-valor">{brl(p.preco_mensal_centavos)}<small>/mês</small></div>
                <p className="small muted">{p.limite_devedores ? `Até ${p.limite_devedores.toLocaleString('pt-BR')} clientes` : 'Clientes ilimitados'} · {p.limite_usuarios ? `${p.limite_usuarios} usuários` : 'usuários ilimitados'}</p>
                <Link className={`btn ${i === 1 ? 'prim' : ''}`} to="/cadastro">Testar grátis</Link>
              </article>
            )) : <p className="muted">Fale conosco para conhecer os planos.</p>}
          </div>
          <div id="cobranca-gerenciada" className="site-comissao-faixas revela">
            <div><strong>Cobrança de quem atrasar</strong><span>Você só paga sobre o que recuperar</span></div>
            {(dados?.comissao || []).map((f) => <div key={f.faixa} className="site-faixa-pct"><strong>{pct(f.bps)}</strong><span>{f.faixa}</span></div>)}
          </div>
        </div>
      </section>

      <section id="seguranca" className="site-secao site-secao-escura">
        <div className="site-largura">
          <h2 className="site-titulo site-centro">Confiança para você e para o seu cliente</h2>
          <div className="site-confianca">
            {CONFIANCA.map(([Icone, t, d]) => <div key={t} className="site-confianca-item revela"><Icone size={26} /><strong>{t}</strong><span>{d}</span></div>)}
          </div>
        </div>
      </section>

      <section id="duvidas" className="site-secao">
        <div className="site-largura site-estreita">
          <h2 className="site-titulo site-centro">Dúvidas frequentes</h2>
          <div className="site-faq">
            {(todasDuvidas ? DUVIDAS : DUVIDAS.slice(0, 5)).map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
          </div>
          {!todasDuvidas && <div style={{ textAlign: 'center', marginTop: 14 }}><button className="btn" onClick={() => setTodasDuvidas(true)}>Ver todas as dúvidas ({DUVIDAS.length})</button></div>}
        </div>
      </section>

      <section className="site-secao site-chamada">
        <div className="site-largura site-estreita" style={{ textAlign: 'center' }}>
          <h2 className="site-titulo">Pronto para receber em dia?</h2>
          <p className="site-sub" style={{ marginInline: 'auto' }}>Crie a conta em minutos e suba a sua planilha.</p>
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
