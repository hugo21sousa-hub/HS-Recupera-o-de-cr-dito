// "Cobrar hoje": a fila do dia. Mostra, em ordem de prioridade, quem precisa de ação hoje
// e deixa resolver dali mesmo (abrir, marcar como feito, adiar).
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useSessao } from '../sessao.jsx';
import { Badge, Cabecalho, Carregando, ErroCarga, Vazio, useApi, useExecutar } from '../ui.jsx';
import { brl, data, mascaraFone, diasUteisAFrente } from '../format.js';
import { EnviarMensagem, RegistrarResposta } from '../mensagens.jsx';

export const GRUPOS = {
  PROMESSA: { curto: 'Promessas', titulo: 'Promessas de pagamento', icone: '🤝', ajuda: 'O devedor prometeu pagar até hoje. Confira se o pagamento entrou; se não, cobre de novo.' },
  RESPONDEU: { curto: 'Responderam', titulo: 'Responderam e aguardam você', icone: '💬', ajuda: 'O devedor respondeu e ninguém deu retorno ainda. É a hora mais fácil de fechar acordo.' },
  PARCELA: { curto: 'Parcelas', titulo: 'Parcelas de acordo vencendo ou atrasadas', icone: '📅', ajuda: 'Parcelas de acordos vencendo hoje ou atrasadas há até 30 dias, sem pagamento informado.' },
  RETORNO: { curto: 'Retornos', titulo: 'Retornos agendados', icone: '📞', ajuda: 'Contatos que você marcou para hoje (ou que ficaram atrasados).' },
  SEM_CONTATO: { curto: 'Sem contato', titulo: 'Ainda sem nenhum contato', icone: '🆕', ajuda: 'Cobranças abertas em que ninguém falou com o devedor ainda.' },
  SEM_RETORNO: { curto: 'Sem resposta', titulo: 'Sem resposta há dias', icone: '⏳', ajuda: 'Você falou com o devedor, ele não respondeu e não há retorno marcado.' },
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
        {i.tem_whatsapp && i.contatos_hoje < f.limite_diario && <button className="btn sm prim" onClick={() => abrir({ tipo: 'enviar', caso: i.caso_id, canal: 'WHATSAPP' })}>WhatsApp</button>}
        {i.tem_email && i.contatos_hoje < f.limite_diario && <button className="btn sm" onClick={() => abrir({ tipo: 'enviar', caso: i.caso_id, canal: 'EMAIL' })}>E-mail</button>}
        <button className="btn sm" title="Registrar o que o devedor respondeu (ou a promessa de pagamento)" onClick={() => abrir({ tipo: 'resposta', caso: i.caso_id })}>Resposta</button>
        <Link className="btn sm" to={`/casos/${i.caso_id}`}>Abrir</Link>
        {i.tarefa_id && <button className="btn sm" disabled={enviando} onClick={() => rodar('concluirTarefa', { tarefa_id: i.tarefa_id }, 'Feito! Saiu da fila de hoje')}>✓ Feito</button>}
        <button className="btn sm" disabled={enviando} title={`Volta para a fila em ${data(amanha)}`} onClick={() => adiar(amanha)}>Amanhã</button>
        <input type="date" aria-label="Outra data" title="Escolher outra data" style={{ width: 140 }} min={amanha} value={data_} onChange={(e) => { setData(e.target.value); if (e.target.value) adiar(e.target.value); }} />
      </div>
    </div>
  );
}

export function CobrarHoje() {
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
      <Cabecalho titulo="Cobrar hoje" sub="Tudo o que precisa de ação hoje, em ordem de prioridade. Resolva um por um: abra, fale com o devedor e marque o próximo passo. Quem você contata sai da lista sozinho." />
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        {Object.entries(GRUPOS).map(([g, x]) => <a key={g} href={`#${g}`} className="btn sm" style={{ opacity: f.por_tipo[g] ? 1 : 0.5 }}>{x.icone} {x.curto}: <strong>{f.por_tipo[g]}</strong></a>)}
      </div>
      {v?.quantidade > 0 && (
        <div className="aviso alerta row between" style={{ flexWrap: 'wrap', gap: 8 }}>
          <span><strong>{v.quantidade} {v.quantidade === 1 ? 'dívida vencida' : 'dívidas vencidas'}</strong> ({brl(v.valor_centavos)}) ainda não {v.quantidade === 1 ? 'está' : 'estão'} em cobrança.</span>
          {s.pode('carteira.editar') || s.pode('pagamento.confirmar')
            ? <button className="btn sm prim" disabled={enviando} onClick={() => executar('abrirCobrancaPropria', { todas_vencidas: true }, 'Cobrança iniciada').then(recarregar).catch(() => {})}>Iniciar cobrança das vencidas</button>
            : <Link className="btn sm" to="/dividas">Ver dívidas</Link>}
        </div>
      )}
      {!grupos.length ? (
        <div className="card"><Vazio titulo="Tudo em dia por hoje 🎉">Não há promessas, respostas, retornos nem parcelas esperando você. Novos itens aparecem aqui sozinhos.</Vazio></div>
      ) : grupos.map((g) => (
        <div key={g} id={g} className="card p0">
          <div style={{ padding: '12px 14px' }}>
            <strong>{GRUPOS[g].icone} {GRUPOS[g].titulo} ({f.grupos[g].length})</strong>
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
