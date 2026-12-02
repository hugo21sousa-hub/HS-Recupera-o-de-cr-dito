// Termo de acordo com aceite eletrônico: janela para enviar ao devedor, PDF e a página pública de aceite.
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { jsPDF } from 'jspdf';
import { FileSignature, Copy, MessageCircle, Mail, Download, Check } from 'lucide-react';
import { Modal, useToast } from './ui.jsx';
import { dataHora } from './format.js';
import { Ic } from './icones.jsx';
import { EnviarMensagem } from './mensagens.jsx';

export const LIMITE_TERMO_CENTAVOS = 500000;

/** PDF do termo, com o registro do aceite quando houver. */
export function baixarTermoPdf(t, nomeArquivo = 'termo-de-acordo.pdf') {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const M = 18, L = 174, ALT = 297;
  let y = 20;
  const escrever = (texto, { tam = 10.5, negrito = false, esp = 5.2 } = {}) => {
    doc.setFont('helvetica', negrito ? 'bold' : 'normal'); doc.setFontSize(tam);
    for (const l of doc.splitTextToSize(texto, L)) { if (y > ALT - 20) { doc.addPage(); y = 20; } doc.text(l, M, y); y += esp; }
  };
  const [titulo, ...resto] = String(t.texto).split('\n');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.text(titulo, 105, y, { align: 'center' }); y += 10;
  for (const p of resto) { if (!p.trim()) { y += 2.5; continue; } escrever(p); }
  y += 6;
  escrever('REGISTRO DO ACEITE ELETRÔNICO', { negrito: true, tam: 10 });
  if (t.aceito_em) {
    escrever(`Aceito em: ${dataHora(t.aceito_em)}`, { tam: 9.5 });
    escrever(`Nome digitado: ${t.aceite_nome}`, { tam: 9.5 });
    if (t.aceite_ip) escrever(`Endereço IP: ${t.aceite_ip}`, { tam: 9.5 });
    if (t.aceite_aparelho) escrever(`Aparelho: ${t.aceite_aparelho}`, { tam: 8.5, esp: 4.4 });
  } else escrever('Aguardando o aceite do devedor.', { tam: 9.5 });
  escrever(`Termo gerado em: ${t.gerado_em ? dataHora(t.gerado_em) : '—'}`, { tam: 9.5 });
  escrever(`Código de verificação (SHA-256 do texto): ${t.hash}`, { tam: 8.5, esp: 4.4 });
  doc.save(nomeArquivo);
}

/** Janela: link do termo + enviar por WhatsApp ou e-mail (mensagem pronta) + copiar. */
export function EnviarTermo({ termo, casoId, apiWhatsApp, emailDisponivel, onClose }) {
  const toast = useToast();
  const [enviar, setEnviar] = useState(null);
  const copiar = async () => { try { await navigator.clipboard.writeText(termo.link); toast.ok('Link copiado'); } catch { window.prompt('Copie o link do termo:', termo.link); } };
  if (enviar) return <EnviarMensagem casoId={casoId} canalInicial={enviar} textoInicial={termo.mensagem} assuntoInicial={termo.assunto} apiWhatsApp={apiWhatsApp} emailDisponivel={emailDisponivel} onClose={onClose} onEnviado={() => {}} />;
  return (
    <Modal titulo="Enviar o termo de acordo" onClose={onClose} rodape={<button className="btn" onClick={onClose}>Fechar</button>}>
      <div className="stack">
        <p style={{ margin: 0 }} className="ic-txt"><Ic i={FileSignature} cor="var(--azul)" /> O termo foi gerado. O devedor abre o link, lê e confirma digitando o nome completo. O aceite aparece no histórico do caso.</p>
        <div className="row" style={{ gap: 6 }}><input readOnly value={termo.link} onFocus={(e) => e.target.select()} style={{ flex: 1 }} /><button className="btn" onClick={copiar}><Ic i={Copy} /> Copiar</button></div>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <button className="btn prim" onClick={() => setEnviar('WHATSAPP')}><Ic i={MessageCircle} /> Enviar por WhatsApp</button>
          {emailDisponivel && <button className="btn" onClick={() => setEnviar('EMAIL')}><Ic i={Mail} /> Enviar por e-mail</button>}
        </div>
        <p className="small muted" style={{ margin: 0 }}>A mensagem já vem pronta, com o link. O aceite com data, hora, IP e código de verificação é prova do acordo; não é assinatura com certificado digital.</p>
      </div>
    </Modal>
  );
}

/** Página pública do termo, aberta pelo devedor (sem login). */
export function TermoPublico() {
  const { token } = useParams();
  const [d, setD] = useState(null);
  const [erro, setErro] = useState(null);
  const [nome, setNome] = useState('');
  const [li, setLi] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erroAceite, setErroAceite] = useState(null);
  useEffect(() => {
    fetch(`/api/publico/acordo/${encodeURIComponent(token)}`, { credentials: 'omit' })
      .then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok || !j.ok) throw new Error(j.error || 'Link inválido.'); setD(j.data); })
      .catch((e) => setErro(e.message));
  }, [token]);
  const aceitar = async () => {
    setEnviando(true); setErroAceite(null);
    try {
      const r = await fetch(`/api/publico/acordo/${encodeURIComponent(token)}/aceitar`, { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json', 'X-HS': '1' }, body: JSON.stringify({ nome }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw new Error(j.error || 'Não foi possível registrar o aceite.');
      setD(j.data);
    } catch (e) { setErroAceite(e.message); } finally { setEnviando(false); }
  };
  if (erro) return <div className="pagar"><div className="pagar-cartao"><h1>Link inválido</h1><p className="muted">Confira se o link está completo ou peça um novo a quem enviou o termo.</p></div></div>;
  if (!d) return <div className="pagar"><div className="pagar-cartao"><p className="muted">Carregando…</p></div></div>;
  const [titulo, ...resto] = d.texto.split('\n');
  return (
    <div className="pagar">
      <div className="pagar-cartao" style={{ maxWidth: 720 }}>
        <div className="pagar-topo"><div><span className="pagar-rotulo">Acordo com</span><strong className="pagar-credor">{d.credor}</strong></div><span className="pagar-selo">Termo</span></div>
        <h1 style={{ fontSize: 18, textAlign: 'center', margin: '8px 0 12px' }}>{titulo}</h1>
        <div style={{ whiteSpace: 'pre-wrap', fontSize: 14.5, lineHeight: 1.55 }}>{resto.join('\n').trim()}</div>
        <p className="small muted" style={{ wordBreak: 'break-all' }}>Código de verificação: {d.hash}</p>
        {d.situacao === 'ACEITO' ? (
          <div className="aviso ok stack" style={{ gap: 6 }}>
            <strong className="ic-txt"><Ic i={Check} /> Termo aceito em {dataHora(d.aceito_em)} por {d.aceite_nome}.</strong>
            <span className="small">Guarde uma cópia. O pagamento é feito diretamente à {d.credor}, pelas formas que ela informar.</span>
            <div><button className="btn" onClick={() => baixarTermoPdf(d)}><Ic i={Download} /> Baixar cópia (PDF)</button></div>
          </div>
        ) : d.situacao === 'ENCERRADO' ? (
          <div className="aviso alerta">Este acordo foi encerrado. Fale com a {d.credor}.</div>
        ) : (
          <div className="stack" style={{ gap: 8, borderTop: '1px solid var(--borda)', paddingTop: 12 }}>
            <label className="check"><input type="checkbox" checked={li} onChange={(e) => setLi(e.target.checked)} />Li o termo acima e concordo com as condições do acordo.</label>
            <div className="campo"><label htmlFor="nome-aceite">Digite o seu nome completo para confirmar</label><input id="nome-aceite" value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" maxLength={150} /></div>
            {erroAceite && <div className="aviso critico small">{erroAceite}</div>}
            <button className="btn prim" disabled={!li || nome.trim().split(/\s+/).length < 2 || enviando} onClick={aceitar}><Ic i={FileSignature} /> {enviando ? 'Registrando…' : 'Aceitar o acordo'}</button>
            <p className="small muted" style={{ margin: 0 }}>Ao aceitar, registramos a data, a hora, o endereço IP e o aparelho, junto com o código de verificação deste texto.</p>
          </div>
        )}
      </div>
    </div>
  );
}
