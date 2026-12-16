import { StrictMode, useEffect } from 'react';
import { CobrarHoje } from './pages/hoje.jsx';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, MemoryRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { DEMO } from './api.js';
import { registrarVisita } from './visitas.js';
import { anuncioPaginaVista } from './anuncios.js';
import './styles.css';
import { SessaoProvider, useSessao } from './sessao.jsx';
import { ToastProvider, ConfirmProvider, Carregando, Vazio } from './ui.jsx';
import { Layout } from './layout.jsx';
import { Entrar, Cadastro, Convite, Onboarding, Documento, Esqueci } from './pages/acesso.jsx';
import { Exigir2FA } from './pages/seguranca.jsx';
import { Site } from './pages/site.jsx';
import { Comissoes } from './pages/comissao.jsx';
import { PainelEmpresa, PainelHS } from './pages/painel.jsx';
import { Devedores, DevedorDetalhe, Dividas, DividaDetalhe, Parcelas, Importar } from './pages/cadastros.jsx';
import { MinhasCobrancas, CobrancasHS, Carteiras, CarteiraDetalhe, Encaminhar, Autorizacoes } from './pages/cobranca.jsx';
import { CasoDetalhe } from './pages/caso.jsx';
import { Negociacoes, Acordos, Pagamentos, Relatorios } from './pages/financeiro.jsx';
import { CentralMensagens } from './pages/central.jsx';
import { Diagnostico } from './pages/diagnostico.jsx';
import { MensagensPublicas } from './pages/mensagensPublicas.jsx';
import { PagarPix } from './pages/pagar.jsx';
import { TermoPublico } from './termo.jsx';
import { PortalDevedor } from './pages/portalDevedor.jsx';
import { PainelPortal } from './pages/painelPortal.jsx';
import { SalaDeVendas } from './pages/vendas.jsx';
import { Negociar } from './pages/negociar.jsx';
import { Agendar } from './pages/agendar.jsx';
import { CalculadoraPagina } from './pages/calculadoraPagina.jsx';
import { Leads } from './pages/leads.jsx';
import { AtendimentoWhatsApp } from './pages/atendimento.jsx';
import { Conteudo } from './pages/conteudo.jsx';
import { IndicadoresNegocio } from './pages/negocio.jsx';
import { FinanceiroHS } from './pages/financeiroHS.jsx';
import { Usuarios, Contratos, Assinatura, Configuracoes, MinhaConta, Modelos } from './pages/gestao.jsx';
import { Mensalidades } from './pages/mensalidades.jsx';
import { ConversasCobranca } from './pages/conversasCobranca.jsx';
import { TriagemWhatsApp } from './pages/hs.jsx';
import { Empresas, EmpresasAtendidas, CarteirasRecebidas, Validacao, Distribuicao, MeusCasos, TodosCasos, Interacoes, Tarefas, Operadores, ContratosHS, Planos, Auditoria } from './pages/hs.jsx';

// Link de indicação de parceiro (?ref=codigo): guarda para o pedido de diagnóstico, mesmo que a pessoa navegue antes.
try { const r = new URLSearchParams(window.location.search).get('ref'); if (r) localStorage.setItem('acorly_ref', JSON.stringify({ r: r.slice(0, 40), t: Date.now() })); } catch { /* sem armazenamento */ }

function Protegida({ p, children }) {
  const s = useSessao();
  const ok = !p || (Array.isArray(p) ? s.podeAlgum(...p) : s.pode(p));
  return ok ? children : <Vazio titulo="Acesso não permitido">Seu perfil não tem permissão para esta área.</Vazio>;
}

/** Conta a página vista (só no site público, para quem não está logado). */
function ContadorVisitas() {
  const { pathname } = useLocation();
  useEffect(() => { if (!pathname.startsWith('/convite/') && !pathname.startsWith('/pagar/') && !pathname.startsWith('/acordo/') && !pathname.startsWith('/portal/') && pathname !== '/negociar' && pathname !== '/agendar' && !pathname.startsWith('/agendar/')) { registrarVisita('VISITA', pathname); anuncioPaginaVista(pathname); } }, [pathname]);
  return null;
}

function Raiz() {
  const s = useSessao();
  const loc = useLocation();
  if (s.carregando) return <div style={{ padding: 40 }}><Carregando /></div>;
  const publicas = ['/entrar', '/cadastro', '/esqueci', '/termos', '/privacidade'];
  const ehConvite = loc.pathname.startsWith('/convite/');
  if (!s.logado) {
    return (
      <>
      <ContadorVisitas />
      <Routes>
        <Route path="/" element={<Site />} />
        <Route path="/entrar" element={<Entrar />} />
        <Route path="/cadastro" element={<Cadastro />} />
        <Route path="/esqueci" element={<Esqueci />} />
        <Route path="/convite/:token" element={<Convite />} />
        <Route path="/termos" element={<Documento tipo="termos" />} />
        <Route path="/privacidade" element={<Documento tipo="privacidade" />} />
        <Route path="/diagnostico" element={<Diagnostico />} />
        <Route path="/mensagens" element={<MensagensPublicas />} />
        <Route path="/pagar/:token" element={<PagarPix />} />
        <Route path="/acordo/:token" element={<TermoPublico />} />
        <Route path="/portal/:token" element={<PortalDevedor />} />
        <Route path="/negociar" element={<Negociar />} />
        <Route path="/agendar" element={<Agendar />} />
        <Route path="/agendar/:token" element={<Agendar />} />
        <Route path="/calculadora" element={<CalculadoraPagina />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </>
    );
  }
  if (ehConvite) return <Routes><Route path="/convite/:token" element={<Convite />} /></Routes>;
  if (loc.pathname === '/termos' || loc.pathname === '/privacidade') return <Documento tipo={loc.pathname.slice(1)} />;
  if (loc.pathname === '/diagnostico') return <Diagnostico />;
  if (loc.pathname === '/calculadora') return <CalculadoraPagina />;
  if (loc.pathname.startsWith('/pagar/')) return <Routes><Route path="/pagar/:token" element={<PagarPix />} /></Routes>;
  if (loc.pathname.startsWith('/acordo/')) return <Routes><Route path="/acordo/:token" element={<TermoPublico />} /></Routes>;
  if (loc.pathname.startsWith('/portal/')) return <Routes><Route path="/portal/:token" element={<PortalDevedor />} /></Routes>;
  if (loc.pathname === '/negociar') return <Negociar />;
  if (loc.pathname === '/agendar' || loc.pathname.startsWith('/agendar/')) return <Routes><Route path="/agendar" element={<Agendar />} /><Route path="/agendar/:token" element={<Agendar />} /></Routes>;
  // /mensagens é a página pública de exemplos; para quem cobra pelo sistema, é a Central de mensagens
  if (loc.pathname === '/mensagens' && !s.pode('interacao.registrar')) return <MensagensPublicas />;
  if (s.perfil?.seguranca?.exige_2fa && !s.perfil?.seguranca?.dois_fatores_ativo) return <Exigir2FA />;
  if (s.perfil?.precisa_onboarding && !s.ehHS) return <Routes><Route path="*" element={<Onboarding />} /></Routes>;
  if (s.usuario?.status && s.usuario.status !== 'ATIVO') return <Vazio titulo="Acesso bloqueado">Fale com o administrador da sua empresa.</Vazio>;
  const inicio = s.ehHS ? (s.pode('relatorio.hs') ? '/hs' : s.pode('conteudo.ler') && !s.pode('caso.ler_atribuidos') ? '/hs/conteudo' : '/hs/hoje') : s.empresa?.somente_acorly ? '/cobranca-hs' : s.pode('relatorio.empresa') ? '/painel' : '/dividas';
  if (publicas.includes(loc.pathname)) return <Navigate to={inicio} replace />;
  const P = (p, el) => <Protegida p={p}>{el}</Protegida>;
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Navigate to={inicio} replace />} />
        <Route path="/conta" element={<MinhaConta />} />
        <Route path="/casos/:id" element={<CasoDetalhe />} />
        {!s.ehHS && <>
          <Route path="/hoje" element={P('interacao.registrar', <CobrarHoje />)} />
          <Route path="/painel" element={P('relatorio.empresa', <PainelEmpresa />)} />
          <Route path="/mensalidades" element={P('divida.ler', <Mensalidades />)} />
          <Route path="/conversas" element={P('interacao.registrar', <ConversasCobranca />)} />
          <Route path="/devedores" element={P('devedor.ler', <Devedores />)} />
          <Route path="/devedores/:id" element={P('devedor.ler', <DevedorDetalhe />)} />
          <Route path="/dividas" element={P('divida.ler', <Dividas />)} />
          <Route path="/dividas/:id" element={P('divida.ler', <DividaDetalhe />)} />
          <Route path="/parcelas" element={P('divida.ler', <Parcelas />)} />
          <Route path="/importar" element={P('divida.editar', <Importar />)} />
          <Route path="/cobrancas" element={P('caso.ler_empresa', <MinhasCobrancas />)} />
          <Route path="/mensagens" element={P('interacao.registrar', <CentralMensagens />)} />
          <Route path="/cobranca-hs" element={P('caso.ler_empresa', <CobrancasHS />)} />
          <Route path="/cobranca-hs/encaminhar" element={P('carteira.encaminhar_hs', <Encaminhar />)} />
          <Route path="/cobranca-hs/autorizacoes" element={P('carteira.ler', <Autorizacoes />)} />
          <Route path="/carteiras" element={P('carteira.ler', <Carteiras />)} />
          <Route path="/carteiras/:id" element={P('carteira.ler', <CarteiraDetalhe />)} />
          <Route path="/negociacoes" element={P('negociacao.ler', <Negociacoes />)} />
          <Route path="/acordos" element={P('acordo.ler', <Acordos />)} />
          <Route path="/pagamentos" element={P('pagamento.ler', <Pagamentos />)} />
          <Route path="/relatorios" element={P('relatorio.empresa', <Relatorios />)} />
          <Route path="/usuarios" element={P('usuario.gerenciar_empresa', <Usuarios />)} />
          <Route path="/contratos" element={P('contrato.ler', <Contratos />)} />
          <Route path="/assinatura" element={P('assinatura.ler', <Assinatura />)} />
          <Route path="/configuracoes" element={P('empresa.ler', <Configuracoes />)} />
        </>}
        {s.ehHS && <>
          <Route path="/hs" element={P('relatorio.hs', <PainelHS />)} />
          <Route path="/hs/empresas" element={P('empresa.gerenciar_todas', <Empresas />)} />
          <Route path="/hs/conversas" element={P('interacao.registrar', <ConversasCobranca />)} />
          <Route path="/hs/atendidas" element={P('caso.ler_todos_hs', <EmpresasAtendidas />)} />
          <Route path="/hs/carteiras" element={P('caso.ler_todos_hs', <CarteirasRecebidas />)} />
          <Route path="/hs/validacao" element={P('carteira.validar', <Validacao />)} />
          <Route path="/hs/distribuicao" element={P('caso.distribuir', <Distribuicao />)} />
          <Route path="/hs/meus" element={P(['caso.ler_atribuidos', 'caso.ler_todos_hs'], <MeusCasos />)} />
          <Route path="/hs/casos" element={P('caso.ler_todos_hs', <TodosCasos />)} />
          <Route path="/hs/conteudo" element={P('conteudo.ler', <Conteudo />)} />
          <Route path="/hs/leads" element={P('lead.gerenciar', <Leads />)} />
          <Route path="/hs/atendimento" element={P('lead.gerenciar', <AtendimentoWhatsApp />)} />
          <Route path="/hs/negocio" element={P('plano.gerenciar', <IndicadoresNegocio />)} />
          <Route path="/hs/financeiro" element={P('financeiro.hs', <FinanceiroHS />)} />
          <Route path="/hs/mensagens" element={P('interacao.registrar', <CentralMensagens />)} />
          <Route path="/hs/interacoes" element={<Navigate to="/hs/mensagens" replace />} />
          <Route path="/hs/negociacoes" element={P('negociacao.propor', <Negociacoes />)} />
          <Route path="/hs/acordos" element={P('negociacao.propor', <Acordos />)} />
          <Route path="/hs/pagamentos" element={P('pagamento.informar', <Pagamentos />)} />
          <Route path="/hs/hoje" element={P('interacao.registrar', <CobrarHoje />)} />
          <Route path="/hs/tarefas" element={P('tarefa.gerenciar', <Tarefas />)} />
          <Route path="/hs/relatorios" element={P('prestacao.gerar', <Relatorios />)} />
          <Route path="/hs/operadores" element={P('caso.distribuir', <Operadores />)} />
          <Route path="/hs/equipe" element={P('usuario.gerenciar_interno', <Usuarios internos />)} />
          <Route path="/hs/contratos" element={P('contrato.gerenciar', <ContratosHS />)} />
          <Route path="/hs/planos" element={P('plano.gerenciar', <Planos />)} />
          <Route path="/hs/modelos" element={P('config.sistema', <Modelos global />)} />
          <Route path="/hs/comissoes" element={P('config.sistema', <Comissoes />)} />
          <Route path="/hs/portal" element={P('config.sistema', <PainelPortal />)} />
          <Route path="/hs/vendas" element={P('lead.gerenciar', <SalaDeVendas />)} />
          <Route path="/hs/whatsapp" element={P('caso.distribuir', <TriagemWhatsApp />)} />
          <Route path="/hs/auditoria" element={P('auditoria.ler', <Auditoria />)} />
        </>}
        <Route path="*" element={<Vazio titulo="Página não encontrada" />} />
      </Route>
    </Routes>
  );
}

// Na demonstração (página publicada), a navegação fica em memória
const Roteador = DEMO ? MemoryRouter : BrowserRouter;

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Roteador {...(DEMO && window.location.pathname.startsWith('/demonstracao') ? { initialEntries: ['/entrar'] } : {})}>
      <ToastProvider><ConfirmProvider><SessaoProvider><Raiz /></SessaoProvider></ConfirmProvider></ToastProvider>
    </Roteador>
  </StrictMode>,
);
