// Conversas de cobrança no WhatsApp oficial de cada cliente: o agente de IA responde e a equipe acompanha,
// assume quando precisa e devolve ao agente.
import { useState } from 'react';
import { Tabela, Badge, Cabecalho, Modal, useApi, useExecutar, Carregando, ErroCarga } from '../ui.jsx';
import { dataHora } from '../format.js';
import { useSessao } from '../sessao.jsx';

const STATUS = { IA: 'Agente de IA', HUMANO: 'Com a equipe', ENCERRADA: 'Encerrada' };
const TOM = { IA: 'ATIVA', HUMANO: 'AGUARDANDO_OPERADOR', ENCERRADA: 'CANCELADA' };
const AUTOR = { DEVEDOR: 'Cliente', AGENTE: 'Agente de IA', EQUIPE: 'Equipe', SISTEMA: 'Sistema' };

export function ConversasCobranca() {
  const s = useSessao();
  const [sel, setSel] = useState(null);
  const [rec, setRec] = useState(0);
  const hs = !!s?.ehHS;
  return (
    <div className="stack">
      <Cabecalho titulo="Conversas de cobrança" sub={hs ? 'Conversas com devedores no WhatsApp oficial de cada cliente. O agente de IA responde; quando precisa, a conversa vem para a equipe.' : 'Conversas com os seus clientes no seu WhatsApp oficial. O agente de IA responde e chama a equipe quando precisa.'} />
      <Tabela acao="listarConversasCobranca" recarregar={rec}
        filtros={[{ nome: 'status', rotulo: 'Situação', opcoes: Object.entries(STATUS).map(([valor, rotulo]) => ({ valor, rotulo })) }]}
        vazio={<div className="vazio"><p>Nenhuma conversa ainda.</p></div>}
        colunas={[
          { titulo: 'Cliente', render: (c) => <><button className="btn link" onClick={() => setSel(c.id)}>{c.devedor_nome}</button>{c.nao_lida && <> <Badge status="ATIVA">nova</Badge></>}{hs && <div className="small muted">{c.empresa_nome}</div>}</> },
          { titulo: 'Situação', render: (c) => <><Badge status={TOM[c.status]}>{STATUS[c.status]}</Badge>{c.status === 'HUMANO' && c.motivo_humano && <div className="small muted">{c.motivo_humano}</div>}</> },
          { titulo: 'Resumo', render: (c) => <span className="small">{c.resumo || '—'}</span> },
          { titulo: 'Última mensagem', render: (c) => (c.ultima_mensagem_em ? dataHora(c.ultima_mensagem_em) : '—') },
        ]} />
      {sel && <Conversa id={sel} onClose={() => { setSel(null); setRec((x) => x + 1); }} />}
    </div>
  );
}

function Conversa({ id, onClose }) {
  const { data, carregando, erro, recarregar } = useApi('detalheConversaCobranca', { conversa_id: id });
  const { executar, enviando } = useExecutar();
  const [texto, setTexto] = useState('');
  const c = data?.conversa;
  const fazer = async (acao, msg, extra = {}) => { await executar(acao, { conversa_id: id, ...extra }, msg); recarregar(); };
  return (
    <Modal titulo={c ? `Conversa com ${c.devedor_nome}` : 'Conversa'} onClose={onClose} grande rodape={c && <>
      {c.status === 'IA' && <button className="btn" onClick={() => fazer('assumirConversaCobranca', 'Conversa assumida')}>Assumir a conversa</button>}
      {c.status === 'HUMANO' && <button className="btn" onClick={() => fazer('devolverConversaAgente', 'Devolvida ao agente')}>Devolver ao agente de IA</button>}
      <button className="btn" onClick={onClose}>Fechar</button>
    </>}>
      {carregando && !data ? <Carregando /> : erro ? <ErroCarga erro={erro} onRetry={recarregar} /> : (
        <div className="stack">
          {c.resumo && <div className="aviso small">Resumo do agente: {c.resumo}{c.promessa_data ? ` · Prometeu pagar em ${c.promessa_data.split('-').reverse().join('/')}` : ''}</div>}
          <div className="stack" style={{ gap: 8, maxHeight: 420, overflowY: 'auto' }}>
            {data.mensagens.map((m) => (
              <div key={m.id} className={`card ${m.de === 'DEVEDOR' ? '' : 'p0'}`} style={{ padding: 10, marginLeft: m.de === 'DEVEDOR' ? 0 : 48, marginRight: m.de === 'DEVEDOR' ? 48 : 0, background: m.de === 'SISTEMA' ? 'transparent' : undefined }}>
                <div className="small muted">{AUTOR[m.de]} · {dataHora(m.em)}{m.erro ? ` · não enviada: ${m.erro}` : ''}</div>
                <div style={{ whiteSpace: 'pre-wrap' }}>{m.texto}</div>
              </div>
            ))}
          </div>
          {c.status !== 'ENCERRADA' && (data.janela_aberta ? (
            <div className="stack" style={{ gap: 6 }}>
              <textarea value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={2000} placeholder="Responder pelo WhatsApp oficial do cliente (o agente para de responder esta conversa)" />
              <div><button className="btn prim" disabled={!texto.trim() || enviando} onClick={async () => { await fazer('responderConversaCobranca', 'Mensagem enviada', { texto }); setTexto(''); }}>Enviar</button></div>
            </div>
          ) : <div className="aviso small">Passaram 24 horas da última mensagem do cliente: pelo WhatsApp, só é possível retomar com um modelo aprovado pela Meta.</div>)}
        </div>
      )}
    </Modal>
  );
}

export default ConversasCobranca;
