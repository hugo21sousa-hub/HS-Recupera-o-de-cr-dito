// Copiloto da ligação: com o celular no viva-voz, o navegador (Chrome) ouve pelo microfone, transcreve em português
// e mostra a próxima fala, a resposta da objeção e, no fim, preenche o registro. Grátis: sem IA paga, sem gravar áudio.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Mic, ChevronLeft, ChevronRight, Square, AlertTriangle, Sparkles, Bot, Wallet } from 'lucide-react';
import { hs } from '../api.js';
import { Ic } from '../icones.jsx';
import { ROTEIROS, preencher } from './roteiros.js';
import { analisarLigacao, resultadoSugerido, resumoLigacao } from './copiloto.js';

const COTACAO = 5.5; // aproximada, só para mostrar o gasto em reais
const usd = (v) => `US$ ${(v || 0).toFixed(2).replace('.', ',')}`;
const brlAprox = (v) => `≈ R$ ${((v || 0) * COTACAO).toFixed(2).replace('.', ',')}`;
const RESULTADOS_IA = ['NAO_ATENDEU', 'NUMERO_ERRADO', 'FALOU_RECEPCAO', 'DECISOR_RETORNAR', 'DECISOR_SEM_INTERESSE', 'REUNIAO_MARCADA'];

/** Contador de gasto com IA no mês (copiloto + atendimento do WhatsApp). */
export function GastoIA({ gasto }) {
  if (!gasto) return null;
  const cop = ['COPILOTO_SUGESTAO', 'COPILOTO_RESUMO'].reduce((t, k) => t + (gasto.por_recurso?.[k]?.chamadas || 0), 0);
  const copUsd = ['COPILOTO_SUGESTAO', 'COPILOTO_RESUMO'].reduce((t, k) => t + (gasto.por_recurso?.[k]?.custo_usd || 0), 0);
  return (
    <span className="small muted ic-txt" title={`Copiloto: ${cop} usos (${usd(copUsd)}). Atendimento WhatsApp: ${gasto.por_recurso?.ATENDIMENTO_WHATSAPP?.chamadas || 0} respostas. Hoje: ${usd(gasto.custo_hoje_usd)}. Cotação aproximada R$ ${COTACAO.toFixed(2).replace('.', ',')}.`}>
      <Ic i={Wallet} size={14} /> IA no mês: <strong>{usd(gasto.custo_mes_usd)}</strong> ({brlAprox(gasto.custo_mes_usd)}) · {gasto.chamadas_mes} usos
    </span>
  );
}

const Reconhecedor = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;

export function CopilotoLigacao({ item, vendedor, onRegistrar }) {
  const [ativo, setAtivo] = useState(false);
  const [finais, setFinais] = useState([]);
  const [parcial, setParcial] = useState('');
  const [erro, setErro] = useState(null);
  const [manual, setManual] = useState(null);
  const [inicio, setInicio] = useState(null);
  const [agora, setAgora] = useState(Date.now());
  const rec = useRef(null);
  const [ia, setIa] = useState(null);
  const [pensando, setPensando] = useState(false);
  const [erroIa, setErroIa] = useState(null);
  const [gasto, setGasto] = useState(null);
  const [resumoIa, setResumoIa] = useState(true);
  const ligado = useRef(false);
  const segmento = ['CONDOMINIO', 'COOPERATIVA_CREDITO'].includes(item.segmento) ? item.segmento : 'ESCOLA_CURSO';
  const r = ROTEIROS[segmento];
  const v = { vendedor, contato: item.decisor_nome, empresa: item.empresa, agendar: item.agendar_link };
  const texto = finais.join(' ');
  const a = useMemo(() => analisarLigacao(`${texto} ${parcial}`, segmento), [texto, parcial, segmento]);
  const etapa = Math.min(r.etapas.length - 1, Math.max(0, manual ?? a.etapa));
  const e = r.etapas[etapa];

  useEffect(() => () => { ligado.current = false; try { rec.current?.abort(); } catch { /* já parado */ } }, []);
  useEffect(() => { if (!ativo) return undefined; const id = setInterval(() => setAgora(Date.now()), 1000); return () => clearInterval(id); }, [ativo]);
  useEffect(() => { setManual(null); }, [a.etapa]);
  useEffect(() => { hs('gastoIA', {}).then(setGasto).catch(() => {}); }, []);
  const base = () => ({ transcricao: `${texto} ${parcial}`.trim(), segmento, empresa: item.empresa, contato: item.decisor_nome || '', vendedor, roteiro: e.texto ? preencher(e.texto, v) : (e.lista || []).join(' ') });
  const perguntarIA = async () => {
    setPensando(true); setErroIa(null);
    try { const r = await hs('copilotoSugestao', base()); setIa(r); setGasto(r.gasto); } catch (er) { setErroIa(er.message); } finally { setPensando(false); }
  };

  const ligar = () => {
    if (!Reconhecedor) { setErro('Este navegador não transcreve voz. Use o Google Chrome no computador ou no Android.'); return; }
    setErro(null); setFinais([]); setParcial(''); setManual(null); setInicio(Date.now()); setIa(null); setErroIa(null);
    const sr = new Reconhecedor();
    sr.lang = 'pt-BR'; sr.continuous = true; sr.interimResults = true;
    sr.onresult = (ev) => {
      let p = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const t = ev.results[i][0].transcript;
        if (ev.results[i].isFinal) setFinais((x) => [...x, t.trim()]); else p += t;
      }
      setParcial(p);
    };
    sr.onerror = (ev) => {
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') { ligado.current = false; setAtivo(false); setErro('O navegador não liberou o microfone. Clique no cadeado ao lado do endereço e permita o microfone.'); }
    };
    // O Chrome encerra a escuta depois de alguns segundos de silêncio: religa enquanto o copiloto estiver ativo
    sr.onend = () => { if (ligado.current) { try { sr.start(); } catch { /* religando */ } } };
    rec.current = sr; ligado.current = true;
    try { sr.start(); setAtivo(true); } catch (er) { setErro(er.message); }
  };
  const encerrar = async () => {
    ligado.current = false; try { rec.current?.stop(); } catch { /* já parado */ }
    setAtivo(false);
    const dur = inicio ? (Date.now() - inicio) / 1000 : 0;
    const falou = texto.split(' ').filter(Boolean).length * 0.4;
    const gratis = { resultado: resultadoSugerido(a, { falouSegundos: falou }), observacao: texto.trim() ? resumoLigacao(a, { segmento, duracaoSeg: dur }) : '' };
    if (!resumoIa || texto.trim().length < 40) { onRegistrar(gratis); return; }
    setPensando(true); setErroIa(null);
    try {
      const r = await hs('copilotoResumo', base());
      setGasto(r.gasto);
      onRegistrar({
        resultado: RESULTADOS_IA.includes(r.resultado) ? r.resultado : gratis.resultado,
        observacao: `${r.resumo}${r.proximo_passo ? ` Próximo passo: ${r.proximo_passo}` : ''}`.slice(0, 900),
        campos: { decisor_nome: r.decisor_nome, decisor_cargo: r.decisor_cargo, decisor_telefone: r.decisor_telefone, melhor_horario: r.melhor_horario, email: r.email, retorno_em: /^\d{4}-\d{2}-\d{2}$/.test(r.retorno) ? r.retorno : '', reuniao_em: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(r.reuniao) ? r.reuniao : '' },
      });
    } catch (er) { setErroIa(`Resumo por IA indisponível (${er.message}); usei o resumo grátis.`); onRegistrar(gratis); } finally { setPensando(false); }
  };

  const seg = inicio ? Math.floor((agora - inicio) / 1000) : 0;
  if (!ativo) {
    return (
      <div className="copiloto">
        <div className="row between" style={{ gap: 8, flexWrap: 'wrap' }}>
          <strong className="ic-txt"><Ic i={Sparkles} /> Copiloto da ligação</strong>
          <button type="button" className="btn sm prim" onClick={ligar}><Ic i={Mic} /> Ligar copiloto</button>
        </div>
        <p className="small muted" style={{ margin: 0 }}>Ponha o celular no viva-voz perto do computador e ligue o copiloto: ele ouve a conversa, mostra a próxima fala e a resposta de cada objeção e, no fim, preenche o registro. Grátis, sem gravar o áudio. Funciona no Google Chrome.</p>
        <label className="small row" style={{ gap: 6 }}><input type="checkbox" checked={resumoIa} onChange={(ev) => setResumoIa(ev.target.checked)} /> Ao encerrar, a IA escreve o resumo e preenche quem decide, retorno e reunião (custa centavos)</label>
        {pensando && <p className="small muted" style={{ margin: 0 }}>A IA está escrevendo o resumo…</p>}
        {erroIa && <div className="aviso alerta small">{erroIa}</div>}
        {erro && <div className="aviso critico small">{erro}</div>}
        <GastoIA gasto={gasto} />
      </div>
    );
  }
  const aceitou = etapa >= 4 && a.sinais.aceite;
  return (
    <div className="copiloto ativo">
      <div className="row between" style={{ gap: 8, flexWrap: 'wrap' }}>
        <strong className="ic-txt"><span className="copiloto-ponto" aria-hidden /> Ouvindo · {Math.floor(seg / 60)}:{String(seg % 60).padStart(2, '0')}</strong>
        <button type="button" className="btn sm" onClick={encerrar}><Ic i={Square} /> Encerrar e registrar</button>
      </div>
      {a.sinais.numero_errado && <div className="aviso alerta small">Parece telefone errado. Confirme e encerre.</div>}
      {a.objecao_atual && (
        <div className="copiloto-objecao" role="status">
          <span className="small ic-txt"><Ic i={AlertTriangle} size={14} /> Objeção: <strong>{a.objecao_atual[0]}</strong></span>
          <p>{preencher(a.objecao_atual[1], v)}</p>
        </div>
      )}
      <div className="row between" style={{ gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="btn prim" disabled={pensando} onClick={perguntarIA}><Ic i={Bot} /> {pensando ? 'Pensando…' : 'IA: o que eu falo agora?'}</button>
        <GastoIA gasto={gasto} />
      </div>
      {erroIa && <div className="aviso alerta small">{erroIa}</div>}
      {ia && (
        <div className="copiloto-ia" role="status">
          <span className="small ic-txt"><Ic i={Bot} size={14} /> <strong>Sugestão da IA</strong>{ia.por_que ? ` · ${ia.por_que}` : ''}</span>
          <p>{ia.fala}</p>
          {ia.alerta && <span className="small"><strong>Atenção:</strong> {ia.alerta}</span>}
        </div>
      )}
      <div className="copiloto-fala">
        <div className="row between" style={{ gap: 6 }}>
          <span className="small"><strong>Agora: {e.titulo}</strong></span>
          <span className="row" style={{ gap: 4 }}>
            <button type="button" className="btn sm" aria-label="Etapa anterior" disabled={etapa === 0} onClick={() => setManual(etapa - 1)}><Ic i={ChevronLeft} /></button>
            <button type="button" className="btn sm" aria-label="Próxima etapa" disabled={etapa === r.etapas.length - 1} onClick={() => setManual(etapa + 1)}><Ic i={ChevronRight} /></button>
          </span>
        </div>
        {e.texto && <p className="copiloto-texto">{preencher(e.texto, v)}</p>}
        {e.lista && <ul className="copiloto-texto" style={{ paddingLeft: 18 }}>{e.lista.map((l) => <li key={l}>{l}</li>)}</ul>}
        {aceitou ? <p className="small" style={{ margin: 0, color: 'var(--ok)' }}><strong>Aceitou!</strong> Confirme o dia e a hora, peça o e-mail para o convite e o WhatsApp para o lembrete.</p>
          : e.dica && <p className="small muted" style={{ margin: 0 }}>{preencher(e.dica, v)}</p>}
      </div>
      {a.numeros.length > 0 && <div className="small"><strong>Repita os números:</strong> {a.numeros.join(' · ')}</div>}
      <div className="copiloto-transcricao small muted" aria-live="off">{(texto + (parcial ? ` ${parcial}` : '')).slice(-320) || 'Aguardando a conversa…'}</div>
    </div>
  );
}
export const copilotoDisponivel = () => !!Reconhecedor;
