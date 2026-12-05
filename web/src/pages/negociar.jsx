// acorly.com.br/negociar: o devedor que chega pelo site encontra o próprio débito (CPF/CNPJ completo +
// 4 últimos números do celular cadastrado) e entra no portal para negociar e pagar com Pix.
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShieldCheck, ArrowRight, Search } from 'lucide-react';
import { Marca } from '../layout.jsx';
import { Ic } from '../icones.jsx';

const mascaraDoc = (v) => {
  const d = v.replace(/\D/g, '').slice(0, 14);
  if (d.length <= 11) return d.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/(\d{3})\.(\d{3})\.(\d{3})(\d)/, '$1.$2.$3-$4');
  return d.replace(/(\d{2})(\d)/, '$1.$2').replace(/(\d{2})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1/$2').replace(/(\d{4})(\d)/, '$1-$2');
};

export function Negociar() {
  const nav = useNavigate();
  const [doc, setDoc] = useState('');
  const [fim, setFim] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState(null);
  const [credores, setCredores] = useState(null);
  const entrar = (x) => { try { sessionStorage.setItem(`portal:${x.token}`, x.sessao); } catch { /* sem armazenamento */ } nav(`/portal/${x.token}`); };
  const buscar = async (e) => {
    e.preventDefault(); setEnviando(true); setErro(null);
    try {
      const r = await fetch('/api/publico/negociar', { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json', 'X-HS': '1' }, body: JSON.stringify({ documento: doc, final_celular: fim }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw new Error(j.error || 'Não foi possível consultar agora. Tente de novo.');
      if (j.data.length === 1) entrar(j.data[0]); else setCredores(j.data);
    } catch (er) { setErro(er.message); } finally { setEnviando(false); }
  };
  const digitos = doc.replace(/\D/g, '').length;
  return (
    <div className="pagar">
      <div style={{ width: '100%', maxWidth: 560 }} className="row between"><Link to="/" aria-label="Acorly"><Marca escura /></Link></div>
      <div className="pagar-cartao">
        <div><span className="pagar-rotulo">Negociar meu débito</span><h1 style={{ fontSize: 22, margin: '2px 0 0', color: 'var(--navy)' }}>Consulte e resolva pelo celular</h1></div>
        <p style={{ margin: 0 }}>Recebeu uma cobrança de uma empresa que usa a Acorly? Aqui você vê o valor, escolhe <strong>à vista com desconto ou parcelado</strong> e paga com <strong>Pix</strong>, sem precisar ligar para ninguém.</p>
        {!credores ? (
          <form className="stack" style={{ gap: 10 }} onSubmit={buscar}>
            <div className="campo"><label htmlFor="doc">Seu CPF ou CNPJ</label><input id="doc" inputMode="numeric" autoComplete="off" value={doc} onChange={(e) => setDoc(mascaraDoc(e.target.value))} placeholder="000.000.000-00" /></div>
            <div className="campo"><label htmlFor="fim">Os 4 últimos números do seu celular</label><input id="fim" inputMode="numeric" autoComplete="off" maxLength={4} value={fim} onChange={(e) => setFim(e.target.value.replace(/\D/g, ''))} placeholder="0000" style={{ maxWidth: 140, letterSpacing: '0.25em' }} /><span className="ajuda">O celular que a empresa tem no seu cadastro.</span></div>
            {erro && <div className="aviso critico small">{erro}</div>}
            <button className="btn prim" style={{ height: 44 }} disabled={![11, 14].includes(digitos) || fim.length !== 4 || enviando}><Ic i={Search} /> {enviando ? 'Consultando…' : 'Consultar meu débito'}</button>
            <p className="small muted ic-txt" style={{ margin: 0, alignItems: 'flex-start' }}><Ic i={ShieldCheck} size={16} /> Pedimos o documento e o celular juntos para que ninguém veja os seus dados. O pagamento vai direto para a empresa credora.</p>
          </form>
        ) : (
          <div className="stack" style={{ gap: 8 }}>
            <p style={{ margin: 0 }}>Encontramos débitos com {credores.length} empresas. Escolha uma:</p>
            {credores.map((c) => <button key={c.token} className="btn" style={{ justifyContent: 'space-between', height: 48 }} onClick={() => entrar(c)}><strong>{c.credor}</strong><Ic i={ArrowRight} /></button>)}
          </div>
        )}
      </div>
      <p className="small muted pagar-marca">Acorly · plataforma de recuperação de crédito · acorly.com.br</p>
    </div>
  );
}
