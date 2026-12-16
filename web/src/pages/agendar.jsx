// acorly.com.br/agendar (e /agendar/:token, vindo do link pessoal enviado pela sala de vendas):
// a escola ou o condomínio escolhe um horário livre da agenda da Acorly e recebe o link do Google Meet.
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CalendarCheck, Video, MessageCircle, ArrowLeft, Clock } from 'lucide-react';
import { Marca } from '../layout.jsx';
import { Ic } from '../icones.jsx';
import { anuncioConversao } from '../anuncios.js';

const SEGMENTOS_AGENDA = [['ESCOLA_CURSO', 'Escola ou curso'], ['CONDOMINIO', 'Condomínio ou administradora'], ['COOPERATIVA_CREDITO', 'Cooperativa de crédito'], ['SAUDE', 'Clínica, consultório ou laboratório'], ['VAREJO', 'Loja com crediário'], ['OUTRO', 'Outro tipo de empresa']];

/** Dados de quem acabou de pedir o diagnóstico nesta aba: a agenda já abre preenchida. */
function dadosDoDiagnostico() {
  try { return JSON.parse(sessionStorage.getItem('acorly_agendar') || 'null'); } catch { return null; }
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const rotuloDia = (dia, semana) => { const [, m, d] = dia.split('-'); return { semana: semana.charAt(0).toUpperCase() + semana.slice(1, 3), data: `${Number(d)} ${MESES[Number(m) - 1]}` }; };
const mascaraFone = (v) => { const d = v.replace(/\D/g, '').slice(0, 11); return d.length <= 10 ? d.replace(/(\d{2})(\d)/, '($1) $2').replace(/(\d{4})(\d)/, '$1-$2') : d.replace(/(\d{2})(\d)/, '($1) $2').replace(/(\d{5})(\d)/, '$1-$2'); };
const zap = (fone, texto) => `https://wa.me/${String(fone || '').replace(/\D/g, '')}?text=${encodeURIComponent(texto)}`;

export function Agendar() {
  const { token } = useParams();
  const [dados, setDados] = useState(null);
  const [erroCarga, setErroCarga] = useState(null);
  const [dia, setDia] = useState(null);
  const [hora, setHora] = useState(null);
  const [f, setF] = useState({ nome: '', empresa: '', email: '', whatsapp: '', segmento: '', observacao: '' });
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState(null);
  const [pronto, setPronto] = useState(null);
  const carregar = async () => {
    try {
      const r = await fetch(`/api/publico/agendar${token ? `?t=${encodeURIComponent(token)}` : ''}`, { credentials: 'omit' });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || 'Não foi possível carregar a agenda.');
      setDados(j.data);
      const c = j.data.contato || dadosDoDiagnostico();
      if (c) setF((x) => ({ ...x, nome: c.nome || '', empresa: c.empresa || '', email: c.email || '', whatsapp: c.whatsapp ? mascaraFone(String(c.whatsapp).replace(/^55/, '')) : '', segmento: SEGMENTOS_AGENDA.some(([k]) => k === c.segmento) ? c.segmento : '' }));
      if (j.data.dias?.length) setDia((d) => d && j.data.dias.some((x) => x.dia === d) ? d : j.data.dias[0].dia);
    } catch (e) { setErroCarga(e.message); }
  };
  useEffect(() => { carregar(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k) => (e) => setF({ ...f, [k]: k === 'whatsapp' ? mascaraFone(e.target.value) : e.target.value });
  const enviar = async (e) => {
    e.preventDefault(); setEnviando(true); setErro(null);
    try {
      const r = await fetch('/api/publico/agendar', { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json', 'X-HS': '1' }, body: JSON.stringify({ ...f, inicio: `${dia}T${hora}`, t: token || undefined }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) {
        if (/ocupad/i.test(j.error || '')) { setHora(null); carregar(); }
        throw new Error(j.error || 'Não foi possível marcar agora. Tente de novo.');
      }
      anuncioConversao('AGENDAMENTO');
      setPronto(j.data);
    } catch (er) { setErro(er.message); } finally { setEnviando(false); }
  };
  const doDia = dados?.dias?.find((d) => d.dia === dia);
  const completo = f.nome.trim() && f.empresa.trim() && /\S+@\S+\.\S+/.test(f.email) && f.whatsapp.replace(/\D/g, '').length >= 10;
  return (
    <div className="pagar">
      <div style={{ width: '100%', maxWidth: 620 }} className="row between"><Link to="/" aria-label="Acorly"><Marca escura /></Link></div>
      <div className="pagar-cartao" style={{ maxWidth: 620 }}>
        <div><span className="pagar-rotulo">Conversa de 15 minutos</span><h1 style={{ fontSize: 22, margin: '2px 0 0', color: 'var(--navy)' }}>Escolha o melhor horário para conversarmos</h1></div>
        {pronto ? (
          <div className="stack" style={{ gap: 10 }}>
            <div className="aviso ok"><strong className="ic-txt"><Ic i={CalendarCheck} /> Conversa marcada: {pronto.quando}</strong><div className="small">Horário de Brasília · {pronto.duracao} minutos por vídeo. O convite foi para o seu e-mail e você recebe um lembrete na véspera e 1 hora antes.</div></div>
            {pronto.link_meet && <a className="btn prim" style={{ height: 44 }} href={pronto.link_meet} target="_blank" rel="noreferrer"><Ic i={Video} /> Link do Google Meet</a>}
            <p className="small muted" style={{ margin: 0 }}>Na conversa mostramos como a Acorly recupera as mensalidades/taxas em atraso: régua automática por WhatsApp, acordo e pagamento por Pix, e você só paga sobre o que for recuperado.</p>
          </div>
        ) : erroCarga ? <div className="aviso critico small">{erroCarga}</div> : !dados ? <p className="muted">Carregando horários…</p> : !dados.ativo || !dados.dias?.length ? (
          <div className="stack" style={{ gap: 10 }}>
            <p style={{ margin: 0 }}>{dados.ativo ? 'Os horários desta semana já foram preenchidos.' : 'O agendamento online está indisponível agora.'} Fale com a gente pelo WhatsApp que combinamos o melhor horário.</p>
            {dados.whatsapp && <a className="btn prim" style={{ height: 44 }} href={zap(dados.whatsapp, 'Olá! Quero marcar uma conversa sobre a Acorly.')} target="_blank" rel="noreferrer"><Ic i={MessageCircle} /> Combinar pelo WhatsApp</a>}
          </div>
        ) : !hora ? (
          <div className="stack" style={{ gap: 12 }}>
            <p style={{ margin: 0 }}>Uma conversa rápida por vídeo (Google Meet) para entender a inadimplência da sua escola ou condomínio e mostrar como a Acorly recupera esses valores. <span className="muted">Horários de Brasília.</span></p>
            <div className="agendar-dias" role="tablist" aria-label="Dias">
              {dados.dias.map((d) => { const r = rotuloDia(d.dia, d.semana); return <button key={d.dia} type="button" role="tab" aria-selected={d.dia === dia} className={`agendar-dia${d.dia === dia ? ' ativo' : ''}`} onClick={() => setDia(d.dia)}><span>{r.semana}</span><strong>{r.data}</strong></button>; })}
            </div>
            <div className="agendar-horas">
              {doDia?.horas.map((h) => <button key={h} type="button" className="btn" onClick={() => setHora(h)}><Ic i={Clock} size={15} /> {h}</button>)}
            </div>
            {dados.whatsapp && <p className="small muted" style={{ margin: 0 }}>Nenhum horário serve? <a href={zap(dados.whatsapp, 'Olá! Quero marcar uma conversa sobre a Acorly, mas nenhum horário do site serve.')} target="_blank" rel="noreferrer">Fale com a gente pelo WhatsApp</a>.</p>}
          </div>
        ) : (
          <form className="stack" style={{ gap: 10 }} onSubmit={enviar}>
            <div className="row between" style={{ gap: 8, flexWrap: 'wrap' }}>
              <strong className="ic-txt"><Ic i={CalendarCheck} /> {rotuloDia(dia, doDia?.semana || '').semana}, {rotuloDia(dia, '').data} às {hora} · {dados.duracao} min</strong>
              <button type="button" className="btn sm" onClick={() => setHora(null)}><Ic i={ArrowLeft} /> Trocar horário</button>
            </div>
            <div className="campo"><label htmlFor="ag-nome">Seu nome</label><input id="ag-nome" autoComplete="name" value={f.nome} onChange={set('nome')} /></div>
            <div className="campo"><label htmlFor="ag-empresa">Empresa, escola ou condomínio</label><input id="ag-empresa" autoComplete="organization" value={f.empresa} onChange={set('empresa')} /></div>
            <div className="campo"><label htmlFor="ag-seg">Você fala por</label>
              <select id="ag-seg" value={f.segmento} onChange={set('segmento')}><option value="">Escolha</option>{SEGMENTOS_AGENDA.map(([k, r]) => <option key={k} value={k}>{r}</option>)}</select></div>
            <div className="campo"><label htmlFor="ag-email">E-mail (para o convite)</label><input id="ag-email" type="email" autoComplete="email" value={f.email} onChange={set('email')} /></div>
            <div className="campo"><label htmlFor="ag-zap">WhatsApp (para o lembrete)</label><input id="ag-zap" inputMode="tel" autoComplete="tel" value={f.whatsapp} onChange={set('whatsapp')} placeholder="(00) 00000-0000" /></div>
            <div className="campo"><label htmlFor="ag-obs">Quer adiantar algo? (opcional)</label><textarea id="ag-obs" rows={2} maxLength={500} value={f.observacao} onChange={set('observacao')} placeholder="Ex.: quantos alunos/unidades, quanto está em atraso" /></div>
            {erro && <div className="aviso critico small">{erro}</div>}
            <button className="btn prim" style={{ height: 44 }} disabled={!completo || enviando}><Ic i={Video} /> {enviando ? 'Marcando…' : 'Confirmar conversa'}</button>
            <p className="small muted" style={{ margin: 0 }}>Usamos seus dados só para marcar e lembrar a conversa.</p>
          </form>
        )}
      </div>
      <p className="small muted pagar-marca">Acorly · recuperação de crédito para escolas e condomínios · acorly.com.br</p>
    </div>
  );
}
