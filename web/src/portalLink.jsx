// Janela "Portal do devedor": gera o link de autoatendimento e a mensagem pronta para enviar.
import { useEffect, useState } from 'react';
import { Copy, MessageCircle, Mail, ExternalLink } from 'lucide-react';
import { hs } from './api.js';
import { Modal, Carregando, useToast } from './ui.jsx';
import { data } from './format.js';
import { Ic } from './icones.jsx';
import { EnviarMensagem } from './mensagens.jsx';

export function EnviarPortal({ devedorId, casoId, apiWhatsApp = false, emailDisponivel = false, onClose }) {
  const toast = useToast();
  const [r, setR] = useState(null);
  const [erro, setErro] = useState(null);
  const [canal, setCanal] = useState(null);
  useEffect(() => { hs('portalDoDevedor', { devedor_id: devedorId }).then(setR).catch((e) => setErro(e.message)); }, [devedorId]);
  const copiar = async (t, msg) => { try { await navigator.clipboard.writeText(t); toast.ok(msg); } catch { window.prompt('Copie:', t); } };
  if (canal && r) return <EnviarMensagem casoId={casoId} canalInicial={canal} textoInicial={r.mensagem} assuntoInicial={r.assunto} apiWhatsApp={apiWhatsApp} emailDisponivel={emailDisponivel} onClose={onClose} onEnviado={() => {}} />;
  return (
    <Modal titulo="Portal do devedor" onClose={onClose} rodape={<button className="btn" onClick={onClose}>Fechar</button>}>
      {erro ? <div className="aviso critico">{erro}</div> : !r ? <Carregando /> : (
        <div className="stack">
          <p style={{ margin: 0 }}>Pelo link, o devedor confirma a identidade, vê o que deve, escolhe <strong>à vista com desconto ou parcelado</strong> (dentro das regras em Configurações → Portal do devedor), aceita e paga com Pix. O acordo é formalizado sozinho e você recebe um aviso.</p>
          <div className="row" style={{ gap: 6 }}><input readOnly value={r.link} onFocus={(e) => e.target.select()} style={{ flex: 1 }} /><button className="btn" onClick={() => copiar(r.link, 'Link copiado')}><Ic i={Copy} /> Copiar</button></div>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {casoId ? <button className="btn prim" onClick={() => setCanal('WHATSAPP')}><Ic i={MessageCircle} /> Enviar por WhatsApp</button>
              : r.telefone ? <a className="btn prim" href={`https://wa.me/${r.telefone}?text=${encodeURIComponent(r.mensagem)}`} target="_blank" rel="noreferrer"><Ic i={MessageCircle} /> Enviar por WhatsApp</a> : null}
            {casoId && emailDisponivel && <button className="btn" onClick={() => setCanal('EMAIL')}><Ic i={Mail} /> Enviar por e-mail</button>}
            <button className="btn" onClick={() => copiar(r.mensagem, 'Mensagem copiada')}><Ic i={Copy} /> Copiar mensagem</button>
            <a className="btn" href={r.link} target="_blank" rel="noreferrer"><Ic i={ExternalLink} /> Ver como o devedor vê</a>
          </div>
          <p className="small muted" style={{ margin: 0 }}>O link vale até {data(String(r.expira_em).slice(0, 10))}. Para abrir, o devedor confirma os primeiros números do CPF (ou os últimos do celular).</p>
        </div>
      )}
    </Modal>
  );
}
