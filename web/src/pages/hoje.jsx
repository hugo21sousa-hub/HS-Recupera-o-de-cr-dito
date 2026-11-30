// "Cobrar hoje": a fila do dia (o que fazer agora) e o funil (em que etapa está cada devedor).
// A fila deixa resolver dali mesmo (mensagem, resposta, feito, adiar); o funil mostra a carteira inteira.
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useSessao } from '../sessao.jsx';
import { hs } from '../api.js';
import { Badge, Cabecalho, Carregando, ErroCarga, Modal, Vazio, useApi, useExecutar, useToast } from '../ui.jsx';
import { brl, data, mascaraFone, diasUteisAFrente } from '../format.js';
import { EnviarMensagem, RegistrarResposta } from '../mensagens.jsx';
import { Ic, IconeChip, Ponto } from '../icones.jsx';
import { Handshake, MessageCircle, CalendarClock, PhoneCall, UserPlus, Hourglass, Send, FileSignature, HandCoins, CircleCheck, CirclePause, Phone, Check, ClipboardList, SquareKanban, ChevronRight, Mail, Reply, ArrowUpRight, CalendarPlus } from 'lucide-react';

export const GRUPOS = {
  PROMESSA: { curto: 'Promessas', titulo: 'Promessas de pagamento', icone: Handshake, tom: 'ok', ajuda: 'O devedor prometeu pagar até hoje. Confira se o pagamento entrou; se não, cobre de novo.' },
  RESPONDEU: { curto: 'Responderam', titulo: 'Responderam e aguardam você', icone: MessageCircle, tom: 'azul', ajuda: 'O devedor respondeu e ninguém deu retorno ainda. É a hora mais fácil de fechar acordo.' },
  PARCELA: { curto: 'Parcelas', titulo: 'Parcelas de acordo vencendo ou atrasadas', icone: CalendarClock, tom: 'azul', ajuda: 'Parcelas de acordos vencendo hoje ou atrasadas há até 30 dias, sem pagamento informado.' },
  RETORNO: { curto: 'Retornos', titulo: 'Retornos agendados', icone: PhoneCall, tom: 'azul', ajuda: 'Contatos que você marcou para hoje (ou que ficaram atrasados).' },
  SEM_CONTATO: { curto: 'Sem contato', titulo: 'Ainda sem nenhum contato', icone: UserPlus, tom: 'neutro', ajuda: 'Cobranças abertas em que ninguém falou com o devedor ainda.' },
  SEM_RETORNO: { curto: 'Sem resposta', titulo: 'Sem resposta há dias', icone: Hourglass, tom: 'alerta', ajuda: 'Você falou com o devedor, ele não respondeu e não há retorno marcado.' },
};

const quando = (i) => (i.atraso_dias < 0 ? <Badge status="info">{i.atraso_dias === -1 ? 'vence amanhã' : `vence em ${-i.atraso_dias} dias`}</Badge> : i.atraso_dias === 0 ? <Badge status="PENDENTE">hoje</Badge> : <Badge status="REJEITADO">{i.atraso_dias === 1 ? 'há 1 dia' : `há ${i.atraso_dias} dias`}</Badge>);

function Item({ i, f, onMudou, abrir }) {
  const s = useSessao();
  const { executar, enviando } = useExecutar();
  const [data_, setData] = useState('');
  const rodar = (acao, payload, msg) => executar(acao, payload, msg).then(onMudou).catch(() => {});
  const amanha = diasUteisAFrente(1);
  const adiar = (d) => (i.tarefa_id
    ? rodar('adiarTarefa', { tarefa_id: i.tarefa_id, data_prazo: d }, `Adiado para ${data(d)}`)
    : rodar('salvarTarefa', { caso_id: i.caso_id, tipo: 'RETORNO', descricao: i.tipo === 'PARCELA' ? 'Cobrar parcela do acordo' : 'Retornar contato', data_prazo: d }, `Retorno marcado para ${data(d)}`));
  const pagamentos = s.ehHS ? '/hs/pagamentos' : '/pagamentos';
  return (
    <div className="row between" style={{ flexWrap: 'wrap', gap: 8, padding: '10px 14px', borderTop: '1px solid var(--borda)' }}>
      <div style={{ minWidth: 220, flex: 1 }}>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <Link to={`/casos/${i.caso_id}`} style={{ fontWeight: 600 }}>{i.devedor_nome}</Link>
          {quando(i)}
          {i.nao_contatar && <Badge status="REJEITADO">não contatar</Badge>}
          {i.pagamento_informado && <Badge status="CONFIRMADO">pagamento informado</Badge>}
        </div>
        <div className="small muted">
          {[i.credor, i.telefone && mascaraFone(String(i.telefone).replace(/^55/, '')), i.saldo_centavos != null && `saldo ${brl(i.saldo_centavos)}`].filter(Boolean).join(' · ')}
        </div>
        {i.texto && <div className="small" style={{ marginTop: 2 }}>{i.texto}</div>}
        {i.contatos_hoje > 0 && <div className="small muted">{i.contatos_hoje}/{f.limite_diario} contatos hoje{i.contatos_hoje >= f.limite_diario ? ' (limite do dia atingido)' : ''}</div>}
      </div>
      <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
        {i.pagamento_informado && <Link className="btn sm" to={pagamentos}>Conferir pagamento</Link>}
        {i.tem_whatsapp && i.contatos_hoje < f.limite_diario && <button className="btn sm prim" onClick={() => abrir({ tipo: 'enviar', caso: i.caso_id, canal: 'WHATSAPP' })}><Ic i={MessageCircle} /> WhatsApp</button>}
        {i.telefone_fixo && <a className="btn sm" href={`tel:+${i.telefone_fixo}`} title="Telefone fixo: em geral não tem WhatsApp. Depois da ligação, registre em Resposta."><Ic i={Phone} /> Ligar</a>}
        {i.tem_email && i.contatos_hoje < f.limite_diario && <button className="btn sm" onClick={() => abrir({ tipo: 'enviar', caso: i.caso_id, canal: 'EMAIL' })}><Ic i={Mail} /> E-mail</button>}
        <button className="btn sm" title="Registrar o que o devedor respondeu (ou a promessa de pagamento)" onClick={() => abrir({ tipo: 'resposta', caso: i.caso_id })}><Ic i={Reply} /> Resposta</button>
        <Link className="btn sm" to={`/casos/${i.caso_id}`}><Ic i={ArrowUpRight} /> Abrir</Link>
        {i.tarefa_id && <button className="btn sm" disabled={enviando} onClick={() => rodar('concluirTarefa', { tarefa_id: i.tarefa_id }, 'Feito! Saiu da fila de hoje')}><Ic i={Check} /> Feito</button>}
        <button className="btn sm" disabled={enviando} title={`Volta para a fila em ${data(amanha)}`} onClick={() => adiar(amanha)}><Ic i={CalendarPlus} /> Amanhã</button>
        <input type="date" aria-label="Outra data" title="Escolher outra data" style={{ width: 140 }} min={amanha} value={data_} onChange={(e) => { setData(e.target.value); if (e.target.value) adiar(e.target.value); }} />
      </div>
    </div>
  );
}

/** Valores de hoje: quanto está em jogo, o que está mais perto de entrar e o que já entrou no mês. */
function ValoresHoje({ f }) {
  const v = f.valores;
  const barras = Object.keys(GRUPOS).map((g) => [g, v.por_tipo[g] || 0]).filter(([, x]) => x > 0);
  const max = Math.max(1, ...barras.map(([, x]) => x));
  return (
    <div className="card stack" style={{ gap: 12 }}>
      <div className="grid g3" style={{ gap: 10 }}>
        <div className="stack" style={{ gap: 2 }}><span className="small muted">Em jogo hoje</span><strong style={{ fontSize: 22 }}>{brl(v.em_jogo_centavos)}</strong><span className="small muted">saldo dos devedores da lista de hoje</span></div>
        <div className="stack" style={{ gap: 2 }}><span className="small muted">Mais perto de entrar</span><strong style={{ fontSize: 22, color: 'var(--ok)' }}>{brl(v.mais_perto_centavos)}</strong><span className="small muted">promessas e parcelas de acordo com valor combinado</span></div>
        <div className="stack" style={{ gap: 2 }}><span className="small muted">Recuperado no mês</span><strong style={{ fontSize: 22 }}>{brl(v.recuperado_mes_centavos || 0)}</strong><span className="small muted">pagamentos confirmados por você</span></div>
      </div>
      <div className="stack" style={{ gap: 6 }} role="list" aria-label="Valor de hoje por tipo de ação">
        <span className="small muted">Valor por tipo de ação hoje</span>
        {barras.map(([g, x]) => (
          <a key={g} href={`#${g}`} role="listitem" className="barra-linha" title={`${GRUPOS[g].titulo}: ${brl(x)} (${f.por_tipo[g]} ${f.por_tipo[g] === 1 ? 'devedor' : 'devedores'})`}
            style={{ display: 'grid', gridTemplateColumns: 'minmax(110px, 150px) 1fr minmax(84px, auto)', alignItems: 'center', gap: 8, color: 'inherit', textDecoration: 'none', opacity: x ? 1 : 0.55 }}>
            <span className="small ic-txt"><Ic i={GRUPOS[g].icone} size={14} cor="var(--texto-3)" /> {GRUPOS[g].curto}</span>
            <span style={{ height: 10, background: 'var(--bg)', borderRadius: 4 }}><span style={{ display: 'block', height: '100%', width: `${(x / max) * 100}%`, minWidth: x ? 4 : 0, background: 'var(--azul)', borderRadius: '0 4px 4px 0' }} /></span>
            <span className="small right" style={{ fontVariantNumeric: 'tabular-nums' }}>{brl(x)}</span>
          </a>
        ))}
      </div>
    </div>
  );
}

function ListaHoje() {
  const s = useSessao();
  const { data: f, carregando, erro, recarregar } = useApi('cobrarHoje', {});
  const { executar, enviando } = useExecutar();
  const [modal, setModal] = useState(null);
  if (erro) return <ErroCarga erro={erro} onRetry={recarregar} />;
  if (carregando && !f) return <Carregando />;
  const v = f.vencidas_sem_cobranca;
  const grupos = Object.keys(GRUPOS).filter((g) => f.grupos[g]?.length);
  return (
    <div className="stack">
      {v?.quantidade > 0 && (
        <div className="aviso alerta row between" style={{ flexWrap: 'wrap', gap: 8 }}>
          <span><strong>{v.quantidade} {v.quantidade === 1 ? 'dívida vencida' : 'dívidas vencidas'}</strong> ({brl(v.valor_centavos)}) ainda não {v.quantidade === 1 ? 'está' : 'estão'} em cobrança.</span>
          {s.pode('carteira.editar') || s.pode('pagamento.confirmar')
            ? <button className="btn sm prim" disabled={enviando} onClick={() => executar('abrirCobrancaPropria', { todas_vencidas: true }, 'Cobrança iniciada').then(recarregar).catch(() => {})}>Iniciar cobrança das vencidas</button>
            : <Link className="btn sm" to="/dividas">Ver dívidas</Link>}
        </div>
      )}
      {f.total > 0 && <ValoresHoje f={f} />}
      {!grupos.length ? (
        <div className="card"><Vazio titulo="Tudo em dia por hoje">Não há promessas, respostas, retornos nem parcelas esperando você. Novos itens aparecem aqui sozinhos.</Vazio></div>
      ) : grupos.map((g) => (
        <div key={g} id={g} className="card p0">
          <div style={{ padding: '12px 14px' }}>
            <strong className="ic-txt" style={{ gap: 8 }}><IconeChip i={GRUPOS[g].icone} tom={GRUPOS[g].tom} /> {GRUPOS[g].titulo} ({f.grupos[g].length})</strong>
            <div className="small muted">{GRUPOS[g].ajuda}</div>
          </div>
          {f.grupos[g].map((i) => <Item key={i.chave} i={i} f={f} onMudou={recarregar} abrir={setModal} />)}
        </div>
      ))}
      {modal?.tipo === 'enviar' && <EnviarMensagem casoId={modal.caso} canalInicial={modal.canal} emailDisponivel={f.email_cobranca} apiWhatsApp={f.whatsapp_api} onClose={() => { setModal(null); recarregar(); }} onEnviado={() => {}} />}
      {modal?.tipo === 'resposta' && <RegistrarResposta casoId={modal.caso} onClose={() => setModal(null)} onFeito={recarregar} />}
    </div>
  );
}

export const ETAPAS = {
  SEM_CONTATO: { titulo: 'Sem contato', icone: UserPlus, tom: 'neutro' },
  CONTATADO: { titulo: 'Contatado', icone: Send, tom: 'azul' },
  RESPONDEU: { titulo: 'Respondeu', icone: MessageCircle, tom: 'azul' },
  NEGOCIANDO: { titulo: 'Negociando', icone: Handshake, tom: 'azul' },
  ACORDO: { titulo: 'Acordo', icone: FileSignature, tom: 'azul' },
  PAGANDO: { titulo: 'Pagando', icone: HandCoins, tom: 'azul' },
  PAGO: { titulo: 'Pago', icone: CircleCheck, tom: 'ok' },
  PARADO: { titulo: 'Parado', icone: CirclePause, tom: 'neutro' },
};

function Funil() {
  const s = useSessao();
  const nav = useNavigate();
  const toast = useToast();
  const [origem, setOrigem] = useState('PROPRIA');
  const { data: d, carregando, erro, recarregar } = useApi('funilCobranca', { origem }, [origem]);
  const [arrastando, setArrastando] = useState(null);
  const [alvo, setAlvo] = useState(null);
  const [semSucesso, setSemSucesso] = useState(null);
  const [motivo, setMotivo] = useState('');
  if (erro) return <ErroCarga erro={erro} onRetry={recarregar} />;
  if (carregando && !d) return <Carregando />;
  const max = Math.max(1, ...d.etapas.map((e) => d.colunas[e].valor_centavos));
  const mover = async (cartao, etapa, mot) => {
    const status = d.destino_arraste[etapa];
    try { await hsMover(cartao.caso_id, status, mot); toast.ok(`${cartao.devedor_nome}: ${ETAPAS[etapa].titulo}`); recarregar(); } catch (e) { toast.erro(e); }
  };
  const soltar = (etapa) => {
    const c = arrastando; setArrastando(null); setAlvo(null);
    if (!c || !d.destino_arraste[etapa] || d.colunas[etapa].cartoes.some((x) => x.caso_id === c.caso_id)) return;
    if (etapa === 'PARADO') { setSemSucesso(c); setMotivo(''); return; }
    mover(c, etapa);
  };
  return (
    <div className="stack">
      {!s.ehHS && (
        <div className="row" style={{ gap: 6 }}>
          {[['PROPRIA', 'Minhas cobranças'], ['ACORLY', 'Cobranças Acorly']].map(([k, r]) => <button key={k} className={`btn sm ${origem === k ? 'prim' : ''}`} onClick={() => setOrigem(k)}>{r}</button>)}
        </div>
      )}
      <p className="small muted" style={{ margin: 0 }}>
        Os cartões andam sozinhos conforme a cobrança avança (mensagem, resposta, acordo, pagamento). {origem === 'PROPRIA' || s.ehHS ? 'Para corrigir a etapa, arraste o cartão para Contatado, Respondeu, Negociando ou Parado (encerrar sem sucesso).' : 'As cobranças Acorly são conduzidas pela equipe Acorly: aqui você só acompanha.'} O ponto vermelho no cartão indica que o devedor está na lista de hoje. Pago e Parado mostram os últimos {d.encerrados_dias} dias.
      </p>
      <div className="row" style={{ gap: 4, flexWrap: 'wrap', alignItems: 'stretch' }} aria-label="Resumo do funil">
        {d.etapas.map((e, k) => (
          <div key={e} className="row" style={{ gap: 4 }}>
            <button className="btn sm" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 0, lineHeight: 1.25, padding: '4px 10px', opacity: d.colunas[e].quantidade ? 1 : 0.55 }}
              onClick={() => document.getElementById(`etapa-${e}`)?.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' })}>
              <span className="ic-txt"><Ic i={ETAPAS[e].icone} size={14} cor={ETAPAS[e].tom === 'ok' ? 'var(--ok)' : ETAPAS[e].tom === 'neutro' ? 'var(--texto-3)' : 'var(--azul)'} /> {ETAPAS[e].titulo} <strong>{d.colunas[e].quantidade}</strong></span>
              <span className="small muted" style={{ fontVariantNumeric: 'tabular-nums' }}>{brl(d.colunas[e].valor_centavos)}</span>
            </button>
            {k < d.etapas.length - 1 && <Ic i={ChevronRight} size={14} cor="var(--texto-3)" />}
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 10, overflowX: 'auto', paddingBottom: 8, scrollSnapType: 'x mandatory' }}>
        {d.etapas.map((e) => {
          const col = d.colunas[e];
          const podeSoltar = arrastando && d.destino_arraste[e] && !col.cartoes.some((x) => x.caso_id === arrastando.caso_id);
          return (
            <div key={e} id={`etapa-${e}`} onDragOver={(ev) => { if (podeSoltar) { ev.preventDefault(); setAlvo(e); } }} onDragLeave={() => setAlvo(null)} onDrop={() => soltar(e)}
              style={{ flex: '0 0 210px', scrollSnapAlign: 'start', background: alvo === e ? 'var(--azul-claro)' : 'var(--bg)', border: `1px ${podeSoltar ? 'dashed var(--azul)' : 'solid var(--borda)'}`, borderRadius: 'var(--raio)', padding: 8, display: 'flex', flexDirection: 'column', gap: 6, maxHeight: '70vh' }}>
              <div style={{ padding: '2px 4px' }}>
                <div className="row between"><strong className="small ic-txt" style={{ gap: 8 }}><IconeChip i={ETAPAS[e].icone} tom={ETAPAS[e].tom} size={14} /> {ETAPAS[e].titulo}</strong><span className="small muted">{col.quantidade}</span></div>
                <div className="small" style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>{brl(col.valor_centavos)}</div>
                <div style={{ height: 6, background: 'var(--card)', borderRadius: 4, marginTop: 4 }} title={`${ETAPAS[e].titulo}: ${brl(col.valor_centavos)}`}><div style={{ height: '100%', width: `${(col.valor_centavos / max) * 100}%`, minWidth: col.valor_centavos ? 4 : 0, background: e === 'PAGO' ? 'var(--ok)' : 'var(--azul)', borderRadius: '0 4px 4px 0' }} /></div>
              </div>
              <div style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                {col.cartoes.map((c) => (
                  <div key={c.caso_id} className="card" draggable={c.pode_mover && origem === 'PROPRIA' || (s.ehHS && c.pode_mover)} onDragStart={() => setArrastando({ ...c, etapa: e })} onDragEnd={() => { setArrastando(null); setAlvo(null); }}
                    onClick={() => nav(`/casos/${c.caso_id}`)} role="link" tabIndex={0} onKeyDown={(ev) => ev.key === 'Enter' && nav(`/casos/${c.caso_id}`)}
                    style={{ padding: '8px 10px', cursor: 'pointer', boxShadow: 'none' }}>
                    <div className="row between" style={{ gap: 4 }}><strong className="small" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.devedor_nome}</strong>{c.na_fila_hoje && <Ponto titulo="Está na lista de hoje" />}</div>
                    {c.credor && <div className="small muted">{c.credor}</div>}
                    <div className="small" style={{ fontVariantNumeric: 'tabular-nums' }}>{brl(c.valor_centavos)}</div>
                    <div className="small muted">{c.proxima_atividade && !['PAGO', 'PARADO'].includes(e) ? `próximo passo ${data(String(c.proxima_atividade).slice(0, 10))}` : c.dias_parado != null ? (c.dias_parado === 0 ? 'mexeu hoje' : `último contato há ${c.dias_parado} d`) : 'sem contato ainda'}</div>
                  </div>
                ))}
                {col.ocultos > 0 && <div className="small muted" style={{ textAlign: "center" }}>+{col.ocultos} (os de maior valor aparecem primeiro)</div>}
                {!col.quantidade && <div className="small muted" style={{ padding: 8, textAlign: "center" }}>—</div>}
              </div>
            </div>
          );
        })}
      </div>
      {semSucesso && (
        <Modal titulo={`Encerrar sem sucesso: ${semSucesso.devedor_nome}`} onClose={() => setSemSucesso(null)} rodape={<><button className="btn" onClick={() => setSemSucesso(null)}>Cancelar</button><button className="btn prim" disabled={!motivo.trim()} onClick={() => { mover(semSucesso, 'PARADO', motivo); setSemSucesso(null); }}>Encerrar</button></>}>
          <div className="campo"><label>Motivo *</label><input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: devedor não localizado, sem condições de pagar" autoFocus /></div>
          <p className="small muted">A cobrança é encerrada e sai das listas. A dívida continua cadastrada.</p>
        </Modal>
      )}
    </div>
  );
}

const hsMover = (caso_id, status, motivo) => hs('alterarStatusCaso', { caso_id, status, motivo });

export function CobrarHoje() {
  const [params, setParams] = useSearchParams();
  const ver = params.get('ver') === 'funil' ? 'funil' : 'hoje';
  return (
    <div className="stack">
      <Cabecalho titulo="Cobrar hoje" sub={ver === 'hoje' ? 'Tudo o que precisa de ação hoje, em ordem de prioridade. Quem você contata sai da lista sozinho.' : 'Em que etapa está cada devedor, com o valor de cada etapa.'}>
        <div className="row" style={{ gap: 0, border: '1px solid var(--borda)', borderRadius: 8, overflow: 'hidden' }} role="tablist">
          {[['hoje', 'Hoje', ClipboardList], ['funil', 'Funil', SquareKanban]].map(([k, r, I]) => <button key={k} role="tab" aria-selected={ver === k} className={`btn sm ${ver === k ? 'prim' : ''}`} style={{ border: 0, borderRadius: 0 }} onClick={() => setParams(k === 'hoje' ? {} : { ver: k })}><Ic i={I} /> {r}</button>)}
        </div>
      </Cabecalho>
      {ver === 'hoje' ? <ListaHoje /> : <Funil />}
    </div>
  );
}
