// Sala de vendas: fila de ligações do dia (escolas e condomínios), resultado de cada contato, metas e roteiros.
import { useEffect, useMemo, useState } from 'react';
import { Phone, MessageCircle, Check, X, CalendarClock, UserRound, Video, Plus, Target, History, Copy } from 'lucide-react';
import { hs } from '../api.js';
import { Cabecalho, useApi, useToast, Carregando, ErroCarga, Vazio, Badge, Modal, Abas } from '../ui.jsx';
import { useSessao } from '../sessao.jsx';
import { brl, data, dataHora } from '../format.js';
import { Ic } from '../icones.jsx';
import { ROTEIROS, NOME_SEGMENTO, preencher } from '../vendas/roteiros.js';
import { CopilotoLigacao } from '../vendas/CopilotoLigacao.jsx';

const ETAPA = { NOVO: ['info', 'Nunca contatado'], TENTANDO: ['PENDENTE', 'Tentando contato'], RECEPCAO: ['PENDENTE', 'Falou com a secretaria'], DECISOR: ['ATIVA', 'Falou com quem decide'], REUNIAO: ['ATIVA', 'Reunião marcada'], PILOTO: ['ATIVA', 'Cliente fechado'], PERDIDO: ['CANCELADA', 'Não seguiu'] };
const RESULTADO = {
  NAO_ATENDEU: 'Não atendeu', NUMERO_ERRADO: 'Telefone errado', FALOU_RECEPCAO: 'Falou com a secretaria/recepção', MENSAGEM_ENVIADA: 'WhatsApp enviado',
  DECISOR_RETORNAR: 'Quem decide pediu retorno', DECISOR_SEM_INTERESSE: 'Quem decide não quis', REUNIAO_MARCADA: 'Reunião marcada', REUNIAO_FEITA: 'Reunião feita', PILOTO_FECHADO: 'Piloto fechado', PERDIDO: 'Não seguiu',
};
const METAS = [['ligacoes', 'Ligações'], ['decisores', 'Conversas com quem decide'], ['reunioes', 'Reuniões marcadas'], ['pilotos', 'Clientes fechados']];
const foneBR = (n) => { const d = String(n || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, ''); return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : n; };
const wa = (n, texto) => { const d = String(n || '').replace(/\D/g, ''); return `https://wa.me/${d.length <= 11 ? `55${d}` : d}?text=${encodeURIComponent(texto)}`; };
const amanha = () => { const d = new Date(Date.now() - 3 * 3600e3 + 864e5); if (d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() + 2); if (d.getUTCDay() === 0) d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };

function Metas({ d }) {
  return (
    <div className="grid g4">
      {METAS.map(([k, r]) => {
        const feito = d.feito_hoje[k] || 0, meta = d.metas[k] || 0;
        const pct = meta ? Math.min(100, Math.round((feito / meta) * 100)) : 0;
        return (
          <div key={k} className="card" style={{ padding: 14 }}>
            <div className="small muted">{r} hoje</div>
            <div style={{ fontSize: 26, fontWeight: 800, color: feito >= meta && meta ? 'var(--ok)' : undefined }}>{feito}<span className="muted" style={{ fontSize: 15, fontWeight: 600 }}> / {meta}</span></div>
            <div className="portal-barra" style={{ height: 8 }}><div style={{ width: `${pct}%`, background: feito >= meta ? 'var(--ok)' : 'var(--azul)' }} /></div>
            <div className="small muted" style={{ marginTop: 4 }}>{d.feito_meu[k] !== feito ? `Você: ${d.feito_meu[k] || 0}` : feito >= meta && meta ? 'Meta batida!' : `Faltam ${Math.max(0, meta - feito)}`}</div>
          </div>
        );
      })}
    </div>
  );
}

function Roteiro({ segmento, item, vendedor }) {
  const [aba, setAba] = useState('ligacao');
  const r = ROTEIROS[segmento] || ROTEIROS.ESCOLA_CURSO;
  const v = { vendedor, contato: item?.decisor_nome, empresa: item?.empresa, agendar: item?.agendar_link };
  const toast = useToast();
  const copiar = async (txt) => { try { await navigator.clipboard.writeText(txt); toast.ok('Mensagem copiada'); } catch { toast.erro(new Error('Não foi possível copiar')); } };
  const zap = item && (item.decisor_telefone || item.whatsapp || item.telefone);
  return (
    <div className="card stack" style={{ gap: 10 }}>
      <div className="row between" style={{ gap: 8, flexWrap: 'wrap' }}>
        <h2 style={{ margin: 0 }}>Roteiro: {NOME_SEGMENTO[segmento] || 'Escolas e cursos'}</h2>
      </div>
      <Abas abas={[{ id: 'ligacao', rotulo: 'Ligação' }, { id: 'objecoes', rotulo: 'Objeções' }, { id: 'whatsapp', rotulo: 'WhatsApp' }]} ativa={aba} onChange={setAba} />
      {aba === 'ligacao' && (
        <div className="stack" style={{ gap: 12 }}>
          <div className="small"><strong>Quem decide:</strong> {r.decisor}</div>
          <div className="small aviso info"><strong>Momento:</strong> {r.momento}</div>
          {r.etapas.map((e) => (
            <div key={e.titulo}>
              <strong>{e.titulo}</strong>
              {e.texto && <p style={{ margin: '4px 0', lineHeight: 1.5 }}>{preencher(e.texto, v)}</p>}
              {e.lista && <ul style={{ margin: '4px 0', paddingLeft: 18, lineHeight: 1.5 }}>{e.lista.map((l) => <li key={l}>{l}</li>)}</ul>}
              {e.dica && <p className="small muted" style={{ margin: 0 }}>{preencher(e.dica, v)}</p>}
            </div>
          ))}
        </div>
      )}
      {aba === 'objecoes' && (
        <div className="stack" style={{ gap: 10 }}>
          {r.objecoes.map(([o, resp]) => (
            <details key={o} className="vendas-objecao"><summary><strong>{o}</strong></summary><p style={{ margin: '6px 0 0', lineHeight: 1.5 }}>{preencher(resp, v)}</p></details>
          ))}
        </div>
      )}
      {aba === 'whatsapp' && (
        <div className="stack" style={{ gap: 10 }}>
          {!item && <p className="small muted" style={{ margin: 0 }}>Escolha um contato da fila para as mensagens saírem com o nome dele.</p>}
          {r.whatsapp.map(([titulo, texto]) => {
            const msg = preencher(texto, v);
            return (
              <div key={titulo} className="vendas-msg">
                <strong className="small">{titulo}</strong>
                <p className="small" style={{ margin: '4px 0 8px', whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>{msg}</p>
                <div className="row" style={{ gap: 6 }}>
                  <button type="button" className="btn sm" onClick={() => copiar(msg)}><Ic i={Copy} /> Copiar</button>
                  {zap && <a className="btn sm ok" href={wa(zap, msg)} target="_blank" rel="noreferrer"><Ic i={MessageCircle} /> Abrir no WhatsApp</a>}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Formulário do resultado: pede só o que cada resultado precisa. */
function Registrar({ item, onFeito, sugestao }) {
  const toast = useToast();
  const [res, setRes] = useState(null);
  const [f, setF] = useState({});
  const [enviando, setEnviando] = useState(false);
  const [meet, setMeet] = useState(null);
  const [recado, setRecado] = useState(null);
  useEffect(() => { setRes(null); setMeet(null); setRecado(null); setF({ decisor_nome: item.decisor_nome, decisor_cargo: item.decisor_cargo, decisor_telefone: item.decisor_telefone, melhor_horario: item.melhor_horario, email: item.email, retorno_em: amanha(), observacao: '' }); }, [item.tipo, item.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // O copiloto terminou a ligação: abre o resultado sugerido já com a anotação (você confere e salva)
  useEffect(() => {
    if (!sugestao) return;
    const campos = Object.fromEntries(Object.entries(sugestao.campos || {}).filter(([, val]) => val));
    setRes(sugestao.resultado);
    setF((x) => ({ ...x, ...campos, observacao: [sugestao.observacao, x.observacao].filter(Boolean).join(' ') }));
  }, [sugestao]);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const enviar = async (resultado, canal = 'LIGACAO') => {
    setEnviando(true);
    try {
      const corpo = { tipo: item.tipo, id: item.id, canal, resultado, observacao: f.observacao || '' };
      if (['FALOU_RECEPCAO', 'DECISOR_RETORNAR', 'REUNIAO_MARCADA', 'REUNIAO_FEITA', 'PILOTO_FECHADO'].includes(resultado)) Object.assign(corpo, { decisor_nome: f.decisor_nome || '', decisor_cargo: f.decisor_cargo || '', decisor_telefone: f.decisor_telefone || '', melhor_horario: f.melhor_horario || '' });
      if (item.tipo === 'PROSPECT' && f.email && f.email !== item.email) corpo.email = f.email;
      if (['FALOU_RECEPCAO', 'DECISOR_RETORNAR', 'REUNIAO_FEITA'].includes(resultado)) corpo.retorno_em = f.retorno_em;
      if (resultado === 'REUNIAO_MARCADA') corpo.reuniao_em = f.reuniao_em;
      const r = await hs('registrarAtividadeVenda', corpo);
      toast.ok(resultado === 'PILOTO_FECHADO' ? 'Cliente fechado! 🎉' : r.proximo ? `Registrado. Próximo contato: ${data(r.proximo)}` : 'Registrado');
      if (resultado === 'REUNIAO_MARCADA') { setMeet({ inicio: f.reuniao_em }); return; }
      if (r.recado) { setRecado(r.recado); return; }
      onFeito();
    } catch (e) { toast.erro(e); } finally { setEnviando(false); }
  };
  const gerarMeet = async () => {
    setEnviando(true);
    try {
      const r = await hs('agendarReuniao', { titulo: `Acorly + ${item.empresa}`, descricao: 'Apresentação da Acorly (15 min): lembrete no WhatsApp, agente de IA e cobrança de quem atrasar.', inicio: meet.inicio, duracao_min: 30, convidado_nome: f.decisor_nome || '', convidado_email: f.email || '', convidado_whatsapp: f.decisor_telefone || item.whatsapp || '' });
      setMeet((m) => ({ ...m, link: r.reuniao.link_meet, mensagem: r.mensagem }));
      toast.ok(r.convite_por_email ? 'Reunião criada e convite enviado por e-mail' : 'Reunião criada no Google Meet');
    } catch (e) { toast.erro(e); } finally { setEnviando(false); }
  };

  if (recado) {
    const copiar = async () => { try { await navigator.clipboard.writeText(recado.texto); toast.ok('Recado copiado'); } catch { window.prompt('Copie o recado:', recado.texto); } };
    return (
      <div className="stack" style={{ gap: 8 }}>
        <div className="aviso ok small"><strong>Robô da secretária:</strong> mande este recado para ela repassar a quem decide. O link do diagnóstico e o da agenda chegam ao dono sem depender de outra ligação.</div>
        <textarea rows={9} readOnly value={recado.texto} style={{ fontSize: 13 }} />
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {recado.destino && <a className="btn ok" href={wa(recado.destino, recado.texto)} target="_blank" rel="noreferrer"><Ic i={MessageCircle} /> Mandar no WhatsApp {foneBR(recado.destino)}</a>}
          <button className="btn" onClick={copiar}><Ic i={Copy} /> Copiar</button>
          <button className="btn prim" onClick={onFeito}>Próximo contato</button>
        </div>
      </div>
    );
  }

  if (meet) {
    const zap = f.decisor_telefone || item.whatsapp || item.telefone;
    return (
      <div className="stack" style={{ gap: 8 }}>
        <div className="aviso ok small"><strong>Reunião registrada para {dataHora(`${meet.inicio}:00-03:00`)}.</strong></div>
        {!meet.link ? <button className="btn prim" disabled={enviando} onClick={gerarMeet}><Ic i={Video} /> Criar no Google Meet e gerar o link</button>
          : <div className="stack" style={{ gap: 6 }}><a href={meet.link} target="_blank" rel="noreferrer">{meet.link}</a>
            {zap && <a className="btn ok" href={wa(zap, meet.mensagem)} target="_blank" rel="noreferrer"><Ic i={MessageCircle} /> Enviar o link pelo WhatsApp</a>}</div>}
        <button className="btn" onClick={onFeito}>Próximo contato</button>
      </div>
    );
  }

  const B = ({ r, canal, children, tom }) => <button type="button" className={`btn sm ${res === r ? 'prim' : tom || ''}`} disabled={enviando} onClick={() => (['NAO_ATENDEU', 'NUMERO_ERRADO', 'MENSAGEM_ENVIADA'].includes(r) ? enviar(r, canal) : setRes(r))}>{children}</button>;
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="small muted">Como foi o contato?</div>
      <div className="vendas-resultados">
        <B r="NAO_ATENDEU"><Ic i={X} /> Não atendeu</B>
        <B r="FALOU_RECEPCAO"><Ic i={UserRound} /> Falou com a secretaria</B>
        <B r="DECISOR_RETORNAR"><Ic i={CalendarClock} /> Quem decide: retornar</B>
        <B r="REUNIAO_MARCADA" tom="ok"><Ic i={Video} /> Reunião marcada</B>
        <B r="REUNIAO_FEITA"><Ic i={Check} /> Reunião feita</B>
        <B r="PILOTO_FECHADO" tom="ok"><Ic i={Target} /> Fechou (criou a conta)</B>
        <B r="MENSAGEM_ENVIADA" canal="WHATSAPP"><Ic i={MessageCircle} /> Só mandei WhatsApp</B>
        <B r="DECISOR_SEM_INTERESSE">Quem decide não quis</B>
        <B r="NUMERO_ERRADO">Telefone errado</B>
      </div>
      {res && (
        <div className="vendas-form stack" style={{ gap: 8 }}>
          <strong>{RESULTADO[res]}</strong>
          {['FALOU_RECEPCAO', 'DECISOR_RETORNAR', 'REUNIAO_MARCADA', 'REUNIAO_FEITA', 'PILOTO_FECHADO'].includes(res) && (
            <div className="grid g2" style={{ gap: 8 }}>
              <div className="campo"><label>Quem decide (nome)</label><input value={f.decisor_nome || ''} onChange={set('decisor_nome')} placeholder="Ex.: Márcia" /></div>
              <div className="campo"><label>Cargo</label><input value={f.decisor_cargo || ''} onChange={set('decisor_cargo')} placeholder={item.segmento === 'ACADEMIA' ? 'Ex.: dono, gerente da unidade' : item.segmento === 'SAUDE' ? 'Ex.: dono da clínica, gerente administrativo' : item.segmento === 'CONTABILIDADE' ? 'Ex.: sócio, contador responsável' : item.segmento === 'CONDOMINIO' ? 'Ex.: síndico, gerente' : item.segmento === 'COOPERATIVA_CREDITO' ? 'Ex.: diretor financeiro, diretor executivo' : 'Ex.: diretora, financeiro'} /></div>
              <div className="campo"><label>Telefone/WhatsApp direto</label><input inputMode="tel" value={f.decisor_telefone || ''} onChange={set('decisor_telefone')} /></div>
              <div className="campo"><label>Melhor horário</label><input value={f.melhor_horario || ''} onChange={set('melhor_horario')} placeholder="Ex.: manhã, depois das 14h" /></div>
              {item.tipo === 'PROSPECT' && <div className="campo"><label>E-mail (para o convite)</label><input type="email" value={f.email || ''} onChange={set('email')} /></div>}
            </div>
          )}
          {['FALOU_RECEPCAO', 'DECISOR_RETORNAR', 'REUNIAO_FEITA'].includes(res) && <div className="campo"><label>Ligar de novo em</label><input type="date" value={f.retorno_em || ''} onChange={set('retorno_em')} /></div>}
          {res === 'REUNIAO_MARCADA' && <div className="campo"><label>Dia e horário da reunião (Brasília)</label><input type="datetime-local" value={f.reuniao_em || ''} onChange={set('reuniao_em')} /></div>}
          <div className="campo"><label>Anotação {res === 'DECISOR_SEM_INTERESSE' ? '(por que não quis?)' : '(opcional)'}</label><textarea rows={2} value={f.observacao || ''} onChange={set('observacao')} placeholder={res === 'FALOU_RECEPCAO' ? 'Ex.: a diretora só chega às 14h' : 'Ex.: 40 famílias atrasadas, uns R$ 60 mil'} /></div>
          <div className="row" style={{ gap: 6 }}>
            <button className="btn prim" disabled={enviando || (res === 'REUNIAO_MARCADA' && !f.reuniao_em)} onClick={() => enviar(res, res === 'REUNIAO_FEITA' || res === 'PILOTO_FECHADO' ? 'REUNIAO' : 'LIGACAO')}>Salvar e ir para o próximo</button>
            <button className="btn" onClick={() => setRes(null)}>Cancelar</button>
          </div>
        </div>
      )}
    </div>
  );
}

function Historico({ item }) {
  const { data: h, carregando } = useApi('historicoVenda', { tipo: item.tipo, id: item.id }, [item.ultimo_em]);
  if (carregando && !h) return <p className="small muted">Carregando…</p>;
  if (!h?.length) return <p className="small muted" style={{ margin: 0 }}>Nenhum contato registrado ainda.</p>;
  return <ul className="small" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6 }}>{h.map((a) => <li key={a.id}><strong>{dataHora(a.em)}</strong> · {RESULTADO[a.resultado] || a.resultado}{a.observacao ? ` — ${a.observacao}` : ''} <span className="muted">({a.usuario})</span></li>)}</ul>;
}

function Contato({ item, onFeito, vendedor }) {
  const [hist, setHist] = useState(false);
  const [sugestao, setSugestao] = useState(null);
  const fones = [...new Set([item.decisor_telefone, item.telefone, item.whatsapp].filter(Boolean))];
  const [tomE, txtE] = ETAPA[item.etapa] || ETAPA.NOVO;
  return (
    <div className="card stack" style={{ gap: 12, borderColor: 'var(--azul)' }}>
      <div className="row between" style={{ gap: 8, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <div>
          <h2 style={{ margin: 0 }}>{item.empresa}</h2>
          <div className="small muted">{NOME_SEGMENTO[item.segmento]}{item.cidade ? ` · ${item.cidade}` : ''} · {item.origem}</div>
        </div>
        <Badge status={tomE}>{txtE}</Badge>
      </div>
      <div className="small stack" style={{ gap: 4 }}>
        {item.decisor_nome && <div><Ic i={UserRound} size={14} /> <strong>{item.decisor_nome}</strong>{item.decisor_cargo ? ` · ${item.decisor_cargo}` : ''}{item.melhor_horario ? ` · melhor horário: ${item.melhor_horario}` : ''}</div>}
        {item.reuniao_em && item.etapa === 'REUNIAO' && <div><Ic i={Video} size={14} /> Reunião: <strong>{dataHora(item.reuniao_em)}</strong></div>}
        {item.ultimo_resultado && <div className="muted">Último contato: {RESULTADO[item.ultimo_resultado]} em {dataHora(item.ultimo_em)}{item.tentativas ? ` · ${item.tentativas} tentativa(s) sem resposta` : ''}</div>}
        {item.valor_aberto_centavos ? <div>Informou no site: <strong>{brl(item.valor_aberto_centavos)}</strong> em aberto</div> : null}
        {item.observacao && <div className="muted">{item.observacao}</div>}
        {item.email && <div className="muted">{item.email}</div>}
      </div>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        {fones.map((n) => <a key={n} className="btn prim" href={`tel:+55${String(n).replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '')}`}><Ic i={Phone} /> {foneBR(n)}</a>)}
        {item.site && <a className="btn" href={item.site} target="_blank" rel="noreferrer">Site</a>}
      </div>
      <CopilotoLigacao item={item} vendedor={vendedor} onRegistrar={setSugestao} />
      <Registrar item={item} onFeito={onFeito} sugestao={sugestao} />
      <button type="button" className="btn-link small" style={{ textAlign: 'left', padding: 0 }} onClick={() => setHist(!hist)}><Ic i={History} size={14} /> {hist ? 'Esconder histórico' : 'Ver histórico'}</button>
      {hist && <Historico item={item} />}
    </div>
  );
}

function NovoContato({ segmentos, onClose, onSalvo }) {
  const toast = useToast();
  const [f, setF] = useState({ segmento: segmentos[0] });
  const [enviando, setEnviando] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const salvar = async () => {
    setEnviando(true);
    try { const r = await hs('adicionarContatoVenda', f); toast.ok('Contato incluído na fila'); onSalvo(r); } catch (e) { toast.erro(e); } finally { setEnviando(false); }
  };
  return (
    <Modal titulo="Adicionar escola ou condomínio" onClose={onClose} rodape={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn prim" disabled={enviando} onClick={salvar}>Incluir na fila</button></>}>
      <div className="stack" style={{ gap: 8 }}>
        <div className="campo"><label>Público</label><select value={f.segmento} onChange={set('segmento')}>{segmentos.map((s) => <option key={s} value={s}>{NOME_SEGMENTO[s]}</option>)}</select></div>
        <div className="campo"><label>Nome da escola, condomínio ou administradora</label><input value={f.empresa || ''} onChange={set('empresa')} /></div>
        <div className="grid g2" style={{ gap: 8 }}>
          <div className="campo"><label>Telefone</label><input inputMode="tel" value={f.telefone || ''} onChange={set('telefone')} /></div>
          <div className="campo"><label>WhatsApp</label><input inputMode="tel" value={f.whatsapp || ''} onChange={set('whatsapp')} /></div>
          <div className="campo"><label>Cidade</label><input value={f.cidade || ''} onChange={set('cidade')} /></div>
          <div className="campo"><label>Bairro</label><input value={f.bairro || ''} onChange={set('bairro')} /></div>
          <div className="campo"><label>Contato (se souber)</label><input value={f.contato_nome || ''} onChange={set('contato_nome')} /></div>
          <div className="campo"><label>Cargo</label><input value={f.contato_cargo || ''} onChange={set('contato_cargo')} /></div>
        </div>
        <div className="campo"><label>E-mail</label><input type="email" value={f.email || ''} onChange={set('email')} /></div>
        <div className="campo"><label>Anotação</label><input value={f.observacao || ''} onChange={set('observacao')} placeholder="Ex.: indicação do contador João" /></div>
      </div>
    </Modal>
  );
}

function MetasModal({ d, onClose, onSalvo }) {
  const toast = useToast();
  const [m, setM] = useState({ ...d.metas });
  const [segs, setSegs] = useState(d.segmentos);
  const salvar = async () => {
    try { await hs('salvarMetasVendas', { metas: Object.fromEntries(Object.entries(m).map(([k, v]) => [k, Number(v)])), segmentos: segs }); toast.ok('Metas salvas'); onSalvo(); } catch (e) { toast.erro(e); }
  };
  return (
    <Modal titulo="Metas do dia e público" onClose={onClose} rodape={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn prim" onClick={salvar}>Salvar</button></>}>
      <div className="stack" style={{ gap: 8 }}>
        {METAS.map(([k, r]) => <div key={k} className="campo"><label>{r} por dia (equipe)</label><input type="number" min="0" value={m[k]} onChange={(e) => setM((x) => ({ ...x, [k]: e.target.value }))} /></div>)}
        <div className="campo"><label>Público em foco</label>
          {Object.entries(NOME_SEGMENTO).map(([s, r]) => <label key={s} className="check small"><input type="checkbox" checked={segs.includes(s)} onChange={(e) => setSegs((x) => (e.target.checked ? [...x, s] : x.filter((y) => y !== s)))} /> {r}</label>)}
        </div>
      </div>
    </Modal>
  );
}

/** Robô do seu dia: quem ligar primeiro e por quê (o mesmo plano vai por e-mail às 7h). */
function PlanoDoDia({ fila, abrir }) {
  const { data: p } = useApi('planoDoDia', {});
  const [aberto, setAberto] = useState(true);
  if (!p) return null;
  const naFila = (l) => fila.find((i) => (i.tipo === l.tipo && i.id === l.id) || (l.lead_id && i.lead_id === l.lead_id));
  return (
    <div className="card stack" style={{ gap: 8 }}>
      <div className="row between">
        <div><h2 style={{ margin: 0 }}>Seu plano de hoje</h2><span className="small muted">{p.ligacoes.length} ligações em ordem de prioridade{p.resumo.quentes ? ` · ${p.resumo.quentes} abriram ou clicaram no e-mail` : ''}. Chega também por e-mail às 7h.</span></div>
        <button className="btn sm" onClick={() => setAberto(!aberto)}>{aberto ? 'Recolher' : 'Ver'}</button>
      </div>
      {aberto && (
        <>
          {p.reunioes.length > 0 && <div className="aviso ok small"><strong>Reuniões hoje:</strong> {p.reunioes.map((r) => `${r.hora} ${r.convidado || r.titulo}`).join(' · ')}</div>}
          {p.conversas.length > 0 && <div className="aviso alerta small"><strong>WhatsApp esperando você:</strong> {p.conversas.map((c) => c.nome).join(', ')} · <a href="/hs/atendimento">abrir o Atendimento</a></div>}
          <ol className="small" style={{ margin: 0, paddingLeft: 20, lineHeight: 1.5 }}>
            {p.ligacoes.map((l, k) => {
              const i = naFila(l);
              return (
                <li key={k} style={{ marginBottom: 6 }}>
                  <strong>{l.empresa}</strong>{l.contato ? ` · ${l.contato}` : ''}{l.telefone ? ` · ${foneBR(l.telefone)}` : ''} <span className="muted">— {l.motivo}</span>
                  <div className="muted">Abra com: {l.frase}</div>
                  {i ? <button className="btn sm" style={{ marginTop: 2 }} onClick={() => abrir(`${i.tipo}:${i.id}`)}>Abrir</button> : l.telefone ? <a className="btn sm" style={{ marginTop: 2 }} href={wa(l.telefone, '')} target="_blank" rel="noreferrer">WhatsApp</a> : null}
                </li>
              );
            })}
          </ol>
        </>
      )}
    </div>
  );
}

export function SalaDeVendas() {
  const s = useSessao();
  const [segmento, setSegmento] = useState('');
  const { data: d, erro, recarregar } = useApi('salaDeVendas', segmento ? { segmento } : {});
  const [selId, setSelId] = useState(null);
  const [novo, setNovo] = useState(false);
  const [metas, setMetas] = useState(false);
  const fila = d?.fila || [];
  const sel = useMemo(() => fila.find((i) => `${i.tipo}:${i.id}` === selId) || fila[0] || null, [fila, selId]);
  if (erro) return <ErroCarga erro={erro} onRetry={recarregar} />;
  if (!d) return <Carregando linhas={8} />;
  const proximo = () => {
    const i = fila.findIndex((x) => x === sel);
    const prox = fila[i + 1];
    setSelId(prox ? `${prox.tipo}:${prox.id}` : null);
    recarregar();
  };
  const vendedor = s.usuario?.nome ? s.usuario.nome.split(' ')[0] : 'equipe Acorly';
  return (
    <div className="stack">
      <Cabecalho titulo="Sala de vendas" sub={`Fila de ligações do dia: ${d.segmentos.map((x) => NOME_SEGMENTO[x].toLowerCase()).join(' e ')}. Ligue, registre o resultado com um clique e o sistema agenda o próximo contato.`}>
        <button className="btn" onClick={() => setNovo(true)}><Ic i={Plus} /> Adicionar contato</button>
        {s.pode('config.sistema') && <button className="btn" onClick={() => setMetas(true)}><Ic i={Target} /> Metas</button>}
      </Cabecalho>

      <Metas d={d} />

      <PlanoDoDia fila={fila} abrir={setSelId} />

      {d.reunioes.length > 0 && (
        <div className="card">
          <h2>Reuniões marcadas</h2>
          <div className="stack" style={{ gap: 6 }}>{d.reunioes.map((r) => <div key={`${r.tipo}:${r.id}`} className="row between small" style={{ gap: 8 }}><span><strong>{dataHora(r.reuniao_em)}</strong> · {r.empresa}{r.decisor_nome ? ` · ${r.decisor_nome}` : ''}</span><button className="btn sm" onClick={() => setSelId(`${r.tipo}:${r.id}`)}>Abrir</button></div>)}</div>
        </div>
      )}

      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        {[['', 'Todos'], ...d.segmentos.map((x) => [x, NOME_SEGMENTO[x]])].map(([v, r]) => <button key={v} className={`btn sm ${segmento === v ? 'prim' : ''}`} onClick={() => { setSegmento(v); setSelId(null); }}>{r}{v && d.por_segmento[v] != null ? ` (${d.por_segmento[v]})` : ''}</button>)}
      </div>

      <div className="vendas-layout">
        <div className="stack" style={{ gap: 12 }}>
          {sel ? <Contato key={`${sel.tipo}:${sel.id}`} item={sel} onFeito={proximo} vendedor={vendedor} /> : (
            <div className="card"><Vazio titulo={d.sem_contatos ? 'Nenhuma escola ou condomínio cadastrado' : 'Fila do dia concluída!'}>
              {d.sem_contatos ? 'Adicione contatos pelo botão "Adicionar contato" ou aguarde a busca diária.' : `${d.agendados_depois} contato(s) com retorno marcado para os próximos dias.`}
            </Vazio></div>
          )}
          <div className="card">
            <div className="row between"><h2 style={{ margin: 0 }}>Fila de hoje</h2><span className="small muted">{d.fila_total} para ligar{d.agendados_depois ? ` · ${d.agendados_depois} agendado(s) depois` : ''}</span></div>
            <div className="vendas-fila">
              {fila.map((i) => {
                const ativo = sel && i.tipo === sel.tipo && i.id === sel.id;
                const [tomE, txtE] = ETAPA[i.etapa] || ETAPA.NOVO;
                return (
                  <button key={`${i.tipo}:${i.id}`} type="button" className={`vendas-item ${ativo ? 'ativo' : ''}`} onClick={() => setSelId(`${i.tipo}:${i.id}`)}>
                    <span style={{ flex: 1, minWidth: 0 }}><strong className="vendas-nome">{i.empresa}</strong><span className="small muted" style={{ display: 'block' }}>{i.decisor_nome ? `${i.decisor_nome} · ` : ''}{i.cidade || NOME_SEGMENTO[i.segmento]}</span></span>
                    <span style={{ textAlign: 'right' }}><Badge status={tomE}>{txtE}</Badge>{i.proximo && i.proximo < d.hoje && <span className="small" style={{ display: 'block', color: 'var(--critico)' }}>atrasado</span>}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
        <div className="stack" style={{ gap: 12 }}>
          <Roteiro segmento={sel?.segmento || segmento || d.segmentos[0]} item={sel} vendedor={vendedor} />
          <div className="card">
            <h2>Últimos 7 dias (equipe)</h2>
            <div style={{ overflowX: 'auto' }}><table>
              <thead><tr><th>Dia</th><th className="num">Ligações</th><th className="num">WhatsApp</th><th className="num">Decisores</th><th className="num">Reuniões</th><th className="num">Fechados</th></tr></thead>
              <tbody>{[...d.semana].reverse().map((x) => <tr key={x.dia}><td>{data(x.dia).slice(0, 5)}</td><td className="num">{x.ligacoes}</td><td className="num">{x.whatsapps}</td><td className="num">{x.decisores}</td><td className="num">{x.reunioes}</td><td className="num"><strong>{x.pilotos}</strong></td></tr>)}</tbody>
            </table></div>
            <h2 style={{ marginTop: 16 }}>Funil</h2>
            <div className="small stack" style={{ gap: 4 }}>{Object.entries(d.funil).map(([e, n]) => <div key={e} className="row between"><span>{ETAPA[e][1]}</span><strong>{n}</strong></div>)}</div>
          </div>
        </div>
      </div>

      {novo && <NovoContato segmentos={d.segmentos} onClose={() => setNovo(false)} onSalvo={(r) => { setNovo(false); setSelId(`${r.tipo}:${r.id}`); recarregar(); }} />}
      {metas && <MetasModal d={d} onClose={() => setMetas(false)} onSalvo={() => { setMetas(false); recarregar(); }} />}
    </div>
  );
}
