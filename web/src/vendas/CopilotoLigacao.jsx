// Copiloto da ligação: com o celular no viva-voz, o navegador (Chrome) ouve pelo microfone, transcreve em português
// e mostra a próxima fala, a resposta da objeção e, no fim, preenche o registro. Grátis: sem IA paga, sem gravar áudio.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Mic, ChevronLeft, ChevronRight, Square, AlertTriangle, Sparkles } from 'lucide-react';
import { Ic } from '../icones.jsx';
import { ROTEIROS, preencher } from './roteiros.js';
import { analisarLigacao, resultadoSugerido, resumoLigacao } from './copiloto.js';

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
  const ligado = useRef(false);
  const segmento = item.segmento === 'CONDOMINIO' ? 'CONDOMINIO' : 'ESCOLA_CURSO';
  const r = ROTEIROS[segmento];
  const v = { vendedor, contato: item.decisor_nome, empresa: item.empresa, agendar: item.agendar_link };
  const texto = finais.join(' ');
  const a = useMemo(() => analisarLigacao(`${texto} ${parcial}`, segmento), [texto, parcial, segmento]);
  const etapa = Math.min(r.etapas.length - 1, Math.max(0, manual ?? a.etapa));
  const e = r.etapas[etapa];

  useEffect(() => () => { ligado.current = false; try { rec.current?.abort(); } catch { /* já parado */ } }, []);
  useEffect(() => { if (!ativo) return undefined; const id = setInterval(() => setAgora(Date.now()), 1000); return () => clearInterval(id); }, [ativo]);
  useEffect(() => { setManual(null); }, [a.etapa]);

  const ligar = () => {
    if (!Reconhecedor) { setErro('Este navegador não transcreve voz. Use o Google Chrome no computador ou no Android.'); return; }
    setErro(null); setFinais([]); setParcial(''); setManual(null); setInicio(Date.now());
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
  const encerrar = () => {
    ligado.current = false; try { rec.current?.stop(); } catch { /* já parado */ }
    setAtivo(false);
    const dur = inicio ? (Date.now() - inicio) / 1000 : 0;
    const falou = texto.split(' ').filter(Boolean).length * 0.4;
    onRegistrar({ resultado: resultadoSugerido(a, { falouSegundos: falou }), observacao: texto.trim() ? resumoLigacao(a, { segmento, duracaoSeg: dur }) : '' });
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
        {erro && <div className="aviso critico small">{erro}</div>}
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
