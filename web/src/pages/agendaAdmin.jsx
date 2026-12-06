// Painel do superadmin: capa com a imagem da Acorly (trocável) e a agenda de reuniões com Google Meet.
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarPlus, Video, Copy, MessageCircle, X, ImageUp, RotateCcw, CalendarDays, Link2, ExternalLink, Globe } from 'lucide-react';
import { hs, enviarArquivo } from '../api.js';
import { useSessao } from '../sessao.jsx';
import { Modal, useApi, useToast, useConfirm, Carregando } from '../ui.jsx';
import { hojeISO } from '../format.js';
import { Ic, IconeChip } from '../icones.jsx';

const CAPA_PADRAO = '/capa-acorly.svg';
const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
// Horário de Brasília (UTC-3) para exibir
const local = (iso) => new Date(Date.parse(iso) - 3 * 3600e3);
const hora = (iso) => local(iso).toISOString().slice(11, 16);
const diaChave = (iso) => local(iso).toISOString().slice(0, 10);
function rotuloDia(chave) {
  const hoje = hojeISO();
  const amanha = new Date(Date.parse(`${hoje}T12:00:00Z`) + 864e5).toISOString().slice(0, 10);
  const d = new Date(`${chave}T12:00:00Z`);
  const base = `${DIAS[d.getUTCDay()]}, ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}`;
  return chave === hoje ? `Hoje · ${base}` : chave === amanha ? `Amanhã · ${base}` : base;
}
const saudacao = () => { const h = new Date().getHours(); return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'; };
const waLink = (fone, texto) => `https://wa.me/${fone}?text=${encodeURIComponent(texto)}`;

/** Capa do painel: imagem da Acorly (ou a escolhida pelo superadmin) com saudação e a próxima reunião. */
export function CapaPainel({ proxima }) {
  const s = useSessao();
  const toast = useToast();
  const { data, recarregar } = useApi('capaPainel', {});
  const [enviando, setEnviando] = useState(false);
  const input = useRef(null);
  const podeTrocar = s.pode('config.sistema');
  const trocar = async (file) => {
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { toast.erro(new Error('Use uma imagem PNG, JPG ou WEBP')); return; }
    setEnviando(true);
    try { const { file_uri } = await enviarArquivo(file); await hs('salvarCapaPainel', { file_uri }); toast.ok('Capa trocada'); recarregar(); } catch (e) { toast.erro(e); } finally { setEnviando(false); if (input.current) input.current.value = ''; }
  };
  const padrao = async () => { try { await hs('salvarCapaPainel', {}); toast.ok('Voltou à imagem padrão'); recarregar(); } catch (e) { toast.erro(e); } };
  const url = data?.url || CAPA_PADRAO;
  return (
    <div className="capa-painel" style={{ backgroundImage: `linear-gradient(90deg, rgba(0,12,51,.82) 0%, rgba(0,20,82,.55) 45%, rgba(0,20,82,0) 75%), url("${url}")` }}>
      <div className="capa-texto">
        <span className="capa-data">{((t) => t.charAt(0).toUpperCase() + t.slice(1))(new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }))}</span>
        <h1>{saudacao()}, {String(s.usuario?.nome || '').split(' ')[0]}</h1>
        {proxima
          ? <span className="capa-proxima"><Ic i={Video} size={15} /> Próxima reunião: <strong>{rotuloDia(diaChave(proxima.inicio)).split(' · ')[0]} às {hora(proxima.inicio)}</strong> · {proxima.titulo}</span>
          : <span className="capa-proxima">Nenhuma reunião marcada para os próximos dias.</span>}
      </div>
      {podeTrocar && (
        <div className="capa-acoes">
          <input ref={input} type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={(e) => trocar(e.target.files[0])} />
          <button className="btn sm capa-btn" disabled={enviando} onClick={() => input.current?.click()} title="Imagem larga, de preferência 1600 × 420 ou maior"><Ic i={ImageUp} /> {enviando ? 'Enviando…' : 'Trocar imagem'}</button>
          {data?.personalizada && <button className="btn sm capa-btn" onClick={padrao} title="Voltar à imagem padrão da Acorly"><Ic i={RotateCcw} /></button>}
        </div>
      )}
    </div>
  );
}

function NovaReuniao({ onClose, onCriada }) {
  const toast = useToast();
  const amanha = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
  const [v, setV] = useState({ titulo: '', data: amanha, hora: '10:00', duracao_min: 30, convidado_nome: '', convidado_email: '', convidado_whatsapp: '', descricao: '' });
  const [enviando, setEnviando] = useState(false);
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value });
  const salvar = async () => {
    setEnviando(true);
    try {
      const r = await hs('agendarReuniao', { ...v, titulo: v.titulo || `Reunião Acorly${v.convidado_nome ? ` · ${v.convidado_nome}` : ''}`, inicio: `${v.data}T${v.hora}`, duracao_min: Number(v.duracao_min) });
      onCriada(r);
    } catch (e) { toast.erro(e); } finally { setEnviando(false); }
  };
  return (
    <Modal titulo="Agendar reunião" onClose={onClose} rodape={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn prim" disabled={enviando || !v.data || !v.hora} onClick={salvar}><Ic i={Video} /> {enviando ? 'Criando o Meet…' : 'Agendar e gerar link'}</button></>}>
      <div className="stack">
        <div className="campo"><label>Título</label><input value={v.titulo} onChange={set('titulo')} placeholder={`Reunião Acorly${v.convidado_nome ? ` · ${v.convidado_nome}` : ''}`} maxLength={120} /></div>
        <div className="form-grid">
          <div className="campo"><label>Data *</label><input type="date" min={hojeISO()} value={v.data} onChange={set('data')} /></div>
          <div className="campo"><label>Horário (Brasília) *</label><input type="time" value={v.hora} onChange={set('hora')} step={300} /></div>
          <div className="campo"><label>Duração</label><select value={v.duracao_min} onChange={set('duracao_min')}>{[15, 30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>{m} min</option>)}</select></div>
        </div>
        <div className="form-grid">
          <div className="campo"><label>Nome do convidado</label><input value={v.convidado_nome} onChange={set('convidado_nome')} placeholder="Ex.: Ana, Colégio Horizonte" /></div>
          <div className="campo"><label>E-mail do convidado</label><input type="email" value={v.convidado_email} onChange={set('convidado_email')} placeholder="recebe o convite do Google" /></div>
          <div className="campo"><label>WhatsApp do convidado</label><input inputMode="tel" value={v.convidado_whatsapp} onChange={set('convidado_whatsapp')} placeholder="71 99999-0000" /></div>
        </div>
        <div className="campo"><label>Pauta (opcional)</label><textarea rows={3} value={v.descricao} onChange={set('descricao')} placeholder="Ex.: apresentar o diagnóstico da carteira" /></div>
        <p className="small muted" style={{ margin: 0 }}>O evento é criado na sua Google Agenda com o link do Google Meet. Com e-mail, o Google envia o convite ao convidado.</p>
      </div>
    </Modal>
  );
}

function LinkPronto({ r, onClose }) {
  const toast = useToast();
  const copiar = async (t, msg) => { try { await navigator.clipboard.writeText(t); toast.ok(msg); } catch { window.prompt('Copie:', t); } };
  const re = r.reuniao;
  return (
    <Modal titulo="Reunião agendada" onClose={onClose} rodape={<button className="btn" onClick={onClose}>Fechar</button>}>
      <div className="stack">
        <div className="aviso ok small">Evento criado na sua Google Agenda{r.convite_por_email ? ` e convite enviado para ${re.convidado_email}` : ''}.</div>
        {re.link_meet && <div className="row" style={{ gap: 6 }}><input readOnly value={re.link_meet} onFocus={(e) => e.target.select()} style={{ flex: 1 }} /><button className="btn" onClick={() => copiar(re.link_meet, 'Link copiado')}><Ic i={Copy} /> Copiar link</button></div>}
        <div className="campo"><label>Mensagem pronta</label><textarea readOnly rows={7} value={r.mensagem} /></div>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {re.convidado_whatsapp && <a className="btn prim" href={waLink(re.convidado_whatsapp, r.mensagem)} target="_blank" rel="noreferrer"><Ic i={MessageCircle} /> Enviar pelo WhatsApp</a>}
          <button className="btn" onClick={() => copiar(r.mensagem, 'Mensagem copiada')}><Ic i={Copy} /> Copiar mensagem</button>
          {re.link_evento && <a className="btn" href={re.link_evento} target="_blank" rel="noreferrer"><Ic i={ExternalLink} /> Ver na Google Agenda</a>}
        </div>
      </div>
    </Modal>
  );
}

const AVISOS_GOOGLE = {
  conectado: ['ok', 'Google Agenda conectada. Agora as reuniões já saem com link do Meet.'],
  recusado: ['erro', 'A conexão com o Google foi cancelada.'],
  erro: ['erro', 'Não foi possível conectar a Google Agenda. Tente de novo.'],
  nao_configurado: ['erro', 'A integração com o Google ainda não está configurada no servidor.'],
};

/** Agenda do administrador (próximas reuniões) com o botão de agendar. */

const SEMANA_CURTA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

/** Configura o link público de agendamento (acorly.com.br/agendar) usado pela sala de vendas, e-mails e IA do WhatsApp. */
function ConfigAgendamento({ onClose, conectado }) {
  const toast = useToast();
  const { data, recarregar } = useApi('configuracaoAgendamento', {});
  const [f, setF] = useState(null);
  const [salvando, setSalvando] = useState(false);
  useEffect(() => { if (data && !f) setF(data); }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!f) return <Modal titulo="Agendamento online" onClose={onClose}><Carregando linhas={3} /></Modal>;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const dia = (n) => setF({ ...f, dias: f.dias.includes(n) ? f.dias.filter((x) => x !== n) : [...f.dias, n].sort() });
  const salvar = async () => {
    setSalvando(true);
    try { const r = await hs('salvarAgendamento', f); setF(r); toast.ok(r.ativo ? 'Agendamento online ligado' : 'Configuração salva'); recarregar(); } catch (e) { toast.erro(e); } finally { setSalvando(false); }
  };
  const copiar = async () => { try { await navigator.clipboard.writeText(f.link); toast.ok('Link copiado'); } catch { window.prompt('Copie:', f.link); } };
  const previa = data?.previa;
  return (
    <Modal titulo="Agendamento online" onClose={onClose} grande>
      <div className="stack" style={{ gap: 12 }}>
        <p className="small muted" style={{ margin: 0 }}>Escolas e condomínios escolhem um horário livre da sua Google Agenda em <strong>{f.link}</strong>. A reunião entra na agenda com link do Meet, o contato vai para "Reunião marcada" na sala de vendas e o convidado recebe lembrete na véspera e 1 hora antes. A IA do WhatsApp também oferece esses horários.</p>
        {!conectado && <div className="aviso alerta small">Conecte a sua Google Agenda primeiro (botão "Conectar Google Agenda"): os horários livres saem dela.</div>}
        <label className="row" style={{ gap: 8 }}><input type="checkbox" checked={!!f.ativo} onChange={set('ativo')} /> <strong>Ligar o agendamento online</strong></label>
        {f.ativo && f.dono && !f.sou_dono && <div className="aviso info small">Hoje os horários saem da agenda de <strong>{f.dono}</strong>. Ao salvar, passam a sair da sua.</div>}
        <div className="campo"><label>Dias da semana</label>
          <div className="agendar-semana">{SEMANA_CURTA.map((d, i) => <button key={d} type="button" className={`btn sm${f.dias.includes(i) ? ' prim' : ''}`} aria-pressed={f.dias.includes(i)} onClick={() => dia(i)}>{d}</button>)}</div></div>
        <div className="agendar-config">
          <div className="campo"><label htmlFor="ag-ini">Começa às</label><input id="ag-ini" type="time" value={f.inicio} onChange={set('inicio')} /></div>
          <div className="campo"><label htmlFor="ag-fim">Termina às</label><input id="ag-fim" type="time" value={f.fim} onChange={set('fim')} /></div>
          <div className="campo"><label htmlFor="ag-pi">Pausa de</label><input id="ag-pi" type="time" value={f.pausa_inicio || ''} onChange={set('pausa_inicio')} /></div>
          <div className="campo"><label htmlFor="ag-pf">até</label><input id="ag-pf" type="time" value={f.pausa_fim || ''} onChange={set('pausa_fim')} /></div>
          <div className="campo"><label htmlFor="ag-dur">Duração</label><select id="ag-dur" value={f.duracao} onChange={set('duracao')}>{[15, 20, 30, 45, 60].map((n) => <option key={n} value={n}>{n} min</option>)}</select></div>
          <div className="campo"><label htmlFor="ag-ant">Antecedência mínima</label><select id="ag-ant" value={f.antecedencia_h} onChange={set('antecedencia_h')}>{[1, 2, 3, 6, 12, 24, 48].map((n) => <option key={n} value={n}>{n} h</option>)}</select></div>
          <div className="campo"><label htmlFor="ag-df">Mostrar até</label><select id="ag-df" value={f.dias_frente} onChange={set('dias_frente')}>{[5, 7, 10, 14, 21, 30].map((n) => <option key={n} value={n}>{n} dias à frente</option>)}</select></div>
        </div>
        <div className="campo"><label htmlFor="ag-tit">Título do evento</label><input id="ag-tit" maxLength={80} value={f.titulo} onChange={set('titulo')} /></div>
        <div className="campo"><label htmlFor="ag-mod">Modelo do WhatsApp para lembretes (opcional)</label><input id="ag-mod" value={f.modelo_whatsapp || ''} onChange={set('modelo_whatsapp')} placeholder="ex.: lembrete_reuniao" />
          <span className="ajuda">Fora da janela de 24 h o WhatsApp só aceita modelo aprovado pela Meta, com 3 variáveis: nome, data/hora e link do Meet. Sem modelo, o lembrete vai por e-mail (e por WhatsApp quando a pessoa falou com a gente nas últimas 24 h).</span></div>
        {data?.ativo && previa && (previa.ativo
          ? <div className="small"><strong>Próximos horários livres:</strong> {previa.dias.flatMap((d) => d.horas.map((h) => `${d.semana.slice(0, 3)} ${d.dia.slice(8)}/${d.dia.slice(5, 7)} ${h}`)).join(' · ') || 'nenhum'}</div>
          : <div className="aviso alerta small">{previa.motivo}</div>)}
        <div className="row between" style={{ gap: 8, flexWrap: 'wrap' }}>
          <div className="row" style={{ gap: 6 }}>
            <button type="button" className="btn" onClick={copiar}><Ic i={Copy} /> Copiar link</button>
            <a className="btn" href="/agendar" target="_blank" rel="noreferrer"><Ic i={ExternalLink} /> Ver a página</a>
          </div>
          <button type="button" className="btn prim" disabled={salvando || !f.dias.length} onClick={salvar}>{salvando ? 'Salvando…' : 'Salvar'}</button>
        </div>
      </div>
    </Modal>
  );
}

export function AgendaAdmin({ onReunioes }) {
  const toast = useToast();
  const confirmar = useConfirm();
  const [params, setParams] = useSearchParams();
  const status = useApi('statusAgenda', {});
  const { data: lista, carregando, recarregar } = useApi('listarReunioes', {});
  const [nova, setNova] = useState(false);
  const [pronta, setPronta] = useState(null);
  const [config, setConfig] = useState(false);
  useEffect(() => { onReunioes?.(lista || []); }, [lista]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const g = params.get('google');
    if (!g || !AVISOS_GOOGLE[g]) return;
    const [tipo, msg] = AVISOS_GOOGLE[g];
    if (tipo === 'ok') toast.ok(msg); else toast.erro(new Error(msg));
    params.delete('google'); setParams(params, { replace: true }); status.recarregar();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const st = status.data;
  const agora = Date.now();
  const futuras = (lista || []).filter((r) => Date.parse(r.inicio) + r.duracao_min * 60e3 >= agora);
  const grupos = futuras.reduce((m, r) => { (m[diaChave(r.inicio)] ||= []).push(r); return m; }, {});
  const cancelar = async (r) => {
    const ok = await confirmar({ titulo: 'Cancelar reunião', perigo: true, mensagem: `"${r.titulo}" será removida da sua Google Agenda${r.convidado_email ? ' e o convidado recebe o aviso de cancelamento' : ''}.` });
    if (!ok) return;
    try { await hs('cancelarReuniao', { id: r.id }); toast.ok('Reunião cancelada'); recarregar(); } catch (e) { toast.erro(e); }
  };
  const reenviar = async (r) => { try { const { mensagem } = await hs('mensagemReuniao', { id: r.id }); setPronta({ reuniao: r, mensagem, convite_por_email: false }); } catch (e) { toast.erro(e); } };
  const copiar = async (t) => { try { await navigator.clipboard.writeText(t); toast.ok('Link copiado'); } catch { window.prompt('Copie:', t); } };
  return (
    <div className="card stack" style={{ gap: 12 }}>
      <div className="row between" style={{ flexWrap: 'wrap', gap: 8 }}>
        <strong className="ic-txt" style={{ gap: 8, fontSize: 16 }}><IconeChip i={CalendarDays} /> Minha agenda</strong>
        <div className="row" style={{ gap: 6 }}>
          {st?.conectado && <span className="small muted ic-txt"><Ic i={Link2} size={14} /> {st.email_google || 'Google conectado'}</span>}
          {st && <button className="btn" onClick={() => setConfig(true)} title="Link público para escolas e condomínios marcarem a conversa"><Ic i={Globe} /> Agendamento online</button>}
          {st?.conectado ? <button className="btn prim" onClick={() => setNova(true)}><Ic i={CalendarPlus} /> Agendar reunião</button>
            : st?.google_configurado ? <a className="btn prim" href="/api/integracao/google/conectar"><Ic i={Link2} /> Conectar Google Agenda</a> : null}
        </div>
      </div>
      {st && !st.google_configurado && <div className="aviso alerta small">Para gerar links do Google Meet, falta configurar a integração com o Google no servidor (<strong>GOOGLE_CLIENT_ID</strong> e <strong>GOOGLE_CLIENT_SECRET</strong> no Render).</div>}
      {st?.google_configurado && !st.conectado && <div className="aviso info small">Conecte sua conta Google uma vez: cada reunião agendada aqui vira um evento na sua Google Agenda, com link do Meet e convite por e-mail ao convidado.</div>}
      {carregando && !lista ? <Carregando linhas={2} /> : !futuras.length ? (
        <p className="muted small" style={{ margin: 0 }}>Nenhuma reunião marcada. {st?.conectado ? 'Clique em "Agendar reunião" para marcar a primeira.' : ''}</p>
      ) : Object.entries(grupos).map(([dia, rs]) => (
        <div key={dia} className="stack" style={{ gap: 6 }}>
          <span className="small muted" style={{ fontWeight: 600 }}>{((t) => t.charAt(0).toUpperCase() + t.slice(1))(rotuloDia(dia))}</span>
          {rs.map((r) => (
            <div key={r.id} className="agenda-item">
              <div className="agenda-hora">{hora(r.inicio)}<span>{r.duracao_min} min</span></div>
              <div style={{ flex: 1, minWidth: 180 }}>
                <strong>{r.titulo}</strong>
                <div className="small muted">{[r.convidado_nome, r.convidado_email].filter(Boolean).join(' · ') || 'Sem convidado'}</div>
              </div>
              <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
                {r.link_meet && <a className="btn sm prim" href={r.link_meet} target="_blank" rel="noreferrer"><Ic i={Video} /> Entrar</a>}
                {r.link_meet && <button className="btn sm" onClick={() => copiar(r.link_meet)} title="Copiar o link do Meet"><Ic i={Copy} /></button>}
                <button className="btn sm" onClick={() => reenviar(r)} title="Mensagem pronta para enviar de novo"><Ic i={MessageCircle} /></button>
                <button className="btn sm" onClick={() => cancelar(r)} title="Cancelar reunião"><Ic i={X} /></button>
              </div>
            </div>
          ))}
        </div>
      ))}
      {nova && <NovaReuniao onClose={() => setNova(false)} onCriada={(r) => { setNova(false); setPronta(r); recarregar(); }} />}
      {pronta && <LinkPronto r={pronta} onClose={() => setPronta(null)} />}
      {config && <ConfigAgendamento conectado={!!st?.conectado} onClose={() => { setConfig(false); recarregar(); }} />}
    </div>
  );
}
