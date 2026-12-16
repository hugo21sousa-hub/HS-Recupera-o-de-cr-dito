// Página de segmento do site (acorly.com.br/escolas, /condominios, /cooperativas, /clinicas, /varejo):
// uma dor, uma oferta e uma ação principal (diagnóstico), para anúncios e buscas de cada público.
// O texto vem de src/core/segmentos.js, o mesmo que o servidor entrega no HTML para o Google.
import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { publico } from '../api.js';
import { Marca } from '../layout.jsx';
import { WhatsAppFlutuante } from '../whatsapp.jsx';
import { Calculadora } from '../calculadora.jsx';
import { IlustraDiagnostico } from '../siteVisual.jsx';
import { SEGMENTOS_SITE, PASSOS_PILOTO, segmentoPorSlug } from '../../../src/core/segmentos.js';

export function PaginaSegmento() {
  const { pathname } = useLocation();
  const s = segmentoPorSlug(pathname.replace(/^\/+|\/+$/g, ''));
  const [contato, setContato] = useState({});
  useEffect(() => { publico().then((d) => setContato(d?.contato || {})).catch(() => {}); }, []);
  useEffect(() => { if (s) { document.title = s.titulo; window.scrollTo(0, 0); } }, [s]);
  if (!s) return <Navigate to="/" replace />;
  const diagnostico = `/diagnostico?segmento=${s.segmento}`;
  const ano = new Date().getFullYear();

  return (
    <div className="site">
      <header className="site-topo">
        <div className="site-largura site-topo-in">
          <Link to="/" aria-label="Acorly"><Marca escura /></Link>
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <Link className="btn" to="/entrar">Entrar</Link>
            <Link className="btn prim site-oculta-cel" to={diagnostico}>Diagnóstico grátis</Link>
          </div>
        </div>
      </header>

      <section className="site-hero">
        <div className="site-largura">
          <div className="site-hero-in">
            <div className="site-hero-texto">
              <span className="site-selo">{s.selo}</span>
              <h1>{s.h1}</h1>
              <p>{s.sub}</p>
              <div className="row">
                <Link className="btn prim site-btn-grande" to={diagnostico}>Ver quanto dá para recuperar</Link>
                <Link className="btn site-btn-grande site-btn-claro" to="/agendar">Conversar 15 minutos</Link>
              </div>
            </div>
            <div className="site-hero-ilustra"><IlustraDiagnostico /></div>
          </div>
        </div>
      </section>

      <section className="site-secao">
        <div className="site-largura">
          <h2 className="site-titulo">O que trava a cobrança hoje</h2>
          <p className="site-sub">{s.momento}</p>
          <div className="site-piloto-passos">
            {s.dores.map(([t, d]) => <article key={t} className="site-cartao"><h3>{t}</h3><p>{d}</p></article>)}
          </div>
        </div>
      </section>

      <section className="site-secao site-secao-alt">
        <div className="site-largura">
          <h2 className="site-titulo">Piloto Sem Risco: você só paga se entrar</h2>
          <p className="site-sub">30 dias, até 20 devedores, sem mensalidade e sem fidelidade. Para atender cada piloto com cuidado, abrimos poucas vagas por mês.</p>
          <div className="site-piloto-passos">
            {PASSOS_PILOTO.map(([t, d], i) => <article key={t} className="site-cartao site-passo-novo"><span className="site-num">{i + 1}</span><h3>{t}</h3><p>{d}</p></article>)}
          </div>
        </div>
      </section>

      <section className="site-secao">
        <div className="site-largura">
          <h2 className="site-titulo">Quanto a inadimplência está custando?</h2>
          <p className="site-sub">Informe três números e veja quanto dinheiro está parado e quanto pode voltar ao caixa.</p>
          <Calculadora />
        </div>
      </section>

      <section className="site-secao site-secao-alt">
        <div className="site-largura site-estreita">
          <h2 className="site-titulo">Dúvidas</h2>
          <div className="site-faq">{s.duvidas.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
        </div>
      </section>

      <section className="site-secao site-chamada">
        <div className="site-largura site-estreita" style={{ textAlign: 'center' }}>
          <h2 className="site-titulo">Descubra quanto da sua inadimplência dá para recuperar</h2>
          <p className="site-sub">Só valor e vencimento de cada atraso, sem nome nem CPF. Você vê o valor parado na hora e já marca uma conversa de 15 minutos.</p>
          <div className="row" style={{ justifyContent: 'center' }}><Link className="btn prim site-btn-grande" to={diagnostico}>Quero meu diagnóstico gratuito</Link></div>
        </div>
      </section>

      <footer className="site-rodape">
        <div className="site-largura site-rodape-in">
          <div className="stack" style={{ gap: 6 }}>
            <Marca escura />
            <span className="small muted">© {ano} Acorly · uma plataforma da HS Recuperação de Crédito</span>
          </div>
          <div className="stack small" style={{ gap: 6 }}>
            <strong>Para quem</strong>
            {SEGMENTOS_SITE.map((x) => <Link key={x.slug} to={`/${x.slug}`}>{x.nome}</Link>)}
          </div>
          <div className="stack small" style={{ gap: 6 }}>
            <Link to="/termos">Termos de Uso</Link>
            <Link to="/privacidade">Política de Privacidade</Link>
            {contato.email && <span style={{ userSelect: 'all' }}>{contato.email}</span>}
          </div>
        </div>
      </footer>
      <WhatsAppFlutuante texto={`Olá! Vim pela página da Acorly para ${s.nome.toLowerCase()} e quero saber mais.`} />
    </div>
  );
}
