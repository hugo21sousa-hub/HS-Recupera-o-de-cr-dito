// Portal do devedor (público): confirma a identidade, mostra o que deve, deixa escolher uma condição
// (à vista com desconto ou parcelado) e pagar com Pix. Sem dados do devedor antes da confirmação.
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ShieldCheck, Check, QrCode, FileSignature, CalendarClock, MessageCircle } from 'lucide-react';
import { brl, data } from '../format.js';
import { Ic } from '../icones.jsx';

const chaveSessao = (t) => `portal:${t}`;
const ler = (t) => { try { return sessionStorage.getItem(chaveSessao(t)); } catch { return null; } };
const gravar = (t, v) => { try { if (v) sessionStorage.setItem(chaveSessao(t), v); else sessionStorage.removeItem(chaveSessao(t)); } catch { /* sem armazenamento */ } };

async function api(caminho, { metodo = 'GET', corpo, sessao } = {}) {
  const r = await fetch(caminho, {
    method: metodo, credentials: 'omit',
    headers: { ...(corpo ? { 'Content-Type': 'application/json', 'X-HS': '1' } : {}), ...(sessao ? { 'X-Portal-Sessao': sessao } : {}) },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw Object.assign(new Error(j.error || 'Não foi possível carregar. Tente de novo.'), { status: r.status });
  return j.data;
}

function Oferta({ o, sel, onSel, saldo }) {
  const economia = o.desconto_centavos || 0;
  return (
    <button type="button" className={`portal-oferta ${sel ? 'sel' : ''}`} onClick={onSel} aria-pressed={sel}>
      <span className="portal-radio" aria-hidden="true">{sel && <Ic i={Check} size={14} />}</span>
      <span style={{ flex: 1, textAlign: 'left' }}>
        <strong>{o.pagamentos === 1 ? 'À vista' : `${o.pagamentos}x`}</strong>
        <span className="small muted" style={{ display: 'block' }}>{String(o.rotulo).replace(/^\d+x: /, '').replace(/^À vista com /, 'Com ')}</span>
      </span>
      <span style={{ textAlign: 'right' }}>
        <strong className="portal-total">{brl(o.valor_proposto_centavos)}</strong>
        {economia > 0 && <span className="small" style={{ display: 'block', color: 'var(--ok)', fontWeight: 600 }}>economia de {brl(economia)}</span>}
        {economia === 0 && saldo === o.valor_proposto_centavos && <span className="small muted" style={{ display: 'block' }}>sem juros</span>}
      </span>
    </button>
  );
}

function Divida({ d, token, sessao, onAtualizar, credor, pix }) {
  const [sel, setSel] = useState(d.ofertas?.[0]?.id || null);
  const [nome, setNome] = useState('');
  const [li, setLi] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState(null);
  const oferta = d.ofertas?.find((o) => o.id === sel);
  const aceitar = async () => {
    setEnviando(true); setErro(null);
    try { await api(`/api/publico/portal/${token}/aceitar`, { metodo: 'POST', corpo: { caso_id: d.caso_id, oferta_id: sel, nome }, sessao }); await onAtualizar(); } catch (e) { setErro(e.message); } finally { setEnviando(false); }
  };
  return (
    <div className="pagar-cartao" style={{ gap: 12 }}>
      <div className="row between" style={{ alignItems: 'flex-start', gap: 8 }}>
        <div><span className="pagar-rotulo">Referente a</span><strong>{d.descricao}{d.documento ? ` · ${d.documento}` : ''}</strong>{d.vencimento && <span className="small muted" style={{ display: 'block' }}>Venceu em {data(d.vencimento)}{d.dias_atraso ? ` (${d.dias_atraso} dias)` : ''}</span>}</div>
        <div style={{ textAlign: 'right' }}><span className="pagar-rotulo">{d.tipo === 'ACORDO' ? 'Acordo' : 'Valor em aberto'}</span><strong className="pagar-valor">{brl(d.tipo === 'ACORDO' ? d.acordo.valor_centavos : d.saldo_centavos)}</strong></div>
      </div>

      {d.tipo === 'OFERTAS' && (
        <>
          <span className="pagar-rotulo">Escolha como quer pagar</span>
          <div className="stack" style={{ gap: 8 }}>{d.ofertas.map((o) => <Oferta key={o.id} o={o} sel={sel === o.id} onSel={() => setSel(o.id)} saldo={d.saldo_centavos} />)}</div>
          {oferta && (
            <div className="portal-resumo small">
              {oferta.entrada_centavos > 0 && <div><Ic i={CalendarClock} size={14} /> {oferta.pagamentos === 1 ? 'Pagamento' : 'Entrada'} de <strong>{brl(oferta.entrada_centavos)}</strong> até <strong>{data(oferta.data_entrada)}</strong></div>}
              {oferta.parcelas?.length > 0 && <div><Ic i={CalendarClock} size={14} /> {oferta.parcelas.length}x de <strong>{brl(oferta.valor_parcela_centavos)}</strong>, a partir de <strong>{data(oferta.parcelas[0].vencimento)}</strong></div>}
            </div>
          )}
          <label className="check small"><input type="checkbox" checked={li} onChange={(e) => setLi(e.target.checked)} /> Reconheço o débito e aceito este acordo com a {credor}. O pagamento é feito diretamente a ela.</label>
          <div className="campo"><label htmlFor={`nome-${d.caso_id}`}>Seu nome completo, para confirmar</label><input id={`nome-${d.caso_id}`} value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" maxLength={150} /></div>
          {erro && <div className="aviso critico small">{erro}</div>}
          <button className="btn prim" style={{ height: 44 }} disabled={!sel || !li || nome.trim().split(/\s+/).length < 2 || enviando} onClick={aceitar}><Ic i={FileSignature} /> {enviando ? 'Fechando o acordo…' : 'Fechar acordo'}</button>
          <p className="small muted" style={{ margin: 0 }}>Ao confirmar, registramos data, hora, endereço IP e aparelho como aceite eletrônico do termo de acordo.</p>
        </>
      )}

      {d.tipo === 'ACORDO' && (
        <>
          <div className="aviso ok small"><strong className="ic-txt"><Ic i={Check} size={15} /> Acordo fechado.</strong> {pix ? 'Pague cada parcela com Pix pelo botão ao lado. Você pode voltar a este link quando quiser.' : `A ${credor} vai te enviar a forma de pagamento.`}</div>
          <div className="stack" style={{ gap: 6 }}>
            {d.parcelas.map((p) => (
              <div key={p.numero} className="portal-parcela">
                <span><strong>{p.numero === 0 ? 'Entrada' : `Parcela ${p.numero}`}</strong><span className="small muted" style={{ display: 'block' }}>vence {data(p.vencimento)}</span></span>
                <strong>{brl(p.valor_centavos)}</strong>
                {p.paga ? <span className="small" style={{ color: 'var(--ok)', fontWeight: 700 }}>Paga</span>
                  : p.pagar_token ? <a className="btn sm prim" href={`/pagar/${p.pagar_token}`} target="_blank" rel="noreferrer"><Ic i={QrCode} /> Pagar com Pix</a>
                    : <span className="small muted">aguardando</span>}
              </div>
            ))}
          </div>
          {d.acordo.termo_token && <a className="small" href={`/acordo/${d.acordo.termo_token}`} target="_blank" rel="noreferrer">Ver o termo do acordo</a>}
        </>
      )}
      {d.tipo === 'EM_ANALISE' && <div className="aviso info small">Há uma proposta sua em análise pela {credor}. Você recebe a resposta pelo mesmo contato.</div>}
      {d.tipo === 'CONTATO' && <div className="aviso info small">Para negociar esta dívida, fale com a {credor} pelo contato abaixo.</div>}
    </div>
  );
}

export function PortalDevedor() {
  const { token } = useParams();
  const [inicio, setInicio] = useState(null);
  const [dados, setDados] = useState(null);
  const [sessao, setSessao] = useState(() => ler(token));
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState(null);
  const [falha, setFalha] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const carregarDados = async (s = sessao) => {
    try { setDados(await api(`/api/publico/portal/${token}/dados`, { sessao: s })); } catch (e) { if (e.status === 401) { gravar(token, null); setSessao(null); } else setFalha(e.message); }
  };
  useEffect(() => { api(`/api/publico/portal/${token}`).then(setInicio).catch((e) => setFalha(e.message)); }, [token]);
  useEffect(() => { if (sessao) carregarDados(sessao); }, [sessao]); // eslint-disable-line react-hooks/exhaustive-deps
  const entrar = async (e) => {
    e?.preventDefault(); setEnviando(true); setErro(null);
    try { const r = await api(`/api/publico/portal/${token}/entrar`, { metodo: 'POST', corpo: { codigo } }); gravar(token, r.sessao); setSessao(r.sessao); } catch (er) { setErro(er.message); } finally { setEnviando(false); }
  };
  if (falha) return <div className="pagar"><div className="pagar-cartao"><h1 style={{ fontSize: 20 }}>Link indisponível</h1><p className="muted">{falha}</p></div></div>;
  if (!inicio) return <div className="pagar"><div className="pagar-cartao"><p className="muted">Carregando…</p></div></div>;
  const credor = inicio.credor;
  return (
    <div className="pagar">
      <div className="pagar-cartao">
        <div className="pagar-topo"><div><span className="pagar-rotulo">Seu débito com</span><strong className="pagar-credor">{credor}</strong></div><span className="pagar-selo">Pix</span></div>
        {!sessao ? (
          <form className="stack" style={{ gap: 10 }} onSubmit={entrar}>
            <p style={{ margin: 0 }}>Olá, <strong>{inicio.nome}</strong>! Aqui você vê o seu débito, escolhe a melhor forma de pagar (à vista com desconto ou parcelado) e paga com Pix.</p>
            {inicio.pergunta ? (
              <>
                <div className="aviso info small ic-txt"><Ic i={ShieldCheck} size={16} /> Para proteger seus dados, confirme que é você.</div>
                <div className="campo"><label htmlFor="codigo">{inicio.pergunta}</label><input id="codigo" inputMode="numeric" autoComplete="off" maxLength={inicio.tamanho} value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ''))} style={{ fontSize: 20, letterSpacing: '0.3em', maxWidth: 160 }} autoFocus /></div>
                {erro && <div className="aviso critico small">{erro}</div>}
                <button className="btn prim" style={{ height: 44 }} disabled={codigo.length !== inicio.tamanho || enviando}>{enviando ? 'Conferindo…' : 'Ver meu débito'}</button>
              </>
            ) : <div className="aviso alerta small">Não foi possível confirmar sua identidade por aqui. Fale com a {credor}.</div>}
          </form>
        ) : !dados ? <p className="muted">Carregando…</p> : (
          <p style={{ margin: 0 }}>Olá, <strong>{dados.nome.split(' ')[0]}</strong>! {dados.dividas.length ? 'Confira abaixo e escolha como resolver.' : 'Não encontramos débitos em aberto neste link. Obrigado!'}</p>
        )}
      </div>
      {sessao && dados?.dividas.map((d) => <Divida key={d.caso_id} d={d} token={token} sessao={sessao} credor={credor} pix={dados.pix_disponivel} onAtualizar={() => carregarDados()} />)}
      {sessao && dados && (dados.contato.telefone || dados.contato.email) && (
        <div className="pagar-cartao small" style={{ gap: 4 }}>
          <span className="pagar-rotulo">Dúvidas? Fale com a {credor}</span>
          <span className="ic-txt"><Ic i={MessageCircle} size={14} /> {[dados.contato.telefone, dados.contato.email].filter(Boolean).join(' · ')}</span>
        </div>
      )}
      <p className="small muted pagar-marca">O pagamento vai direto para a {credor}. Portal organizado pela plataforma Acorly · acorly.com.br</p>
    </div>
  );
}
