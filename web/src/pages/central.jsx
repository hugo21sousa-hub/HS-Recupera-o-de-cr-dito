// Central de mensagens: histórico de mensagens (a fila do dia fica em Cobrar hoje).
import { Link } from 'react-router-dom';
import { useSessao } from '../sessao.jsx';
import { Tabela, Cabecalho, Vazio } from '../ui.jsx';
import { dataHora, rotulo } from '../format.js';

function Historico() {
  const s = useSessao();
  return (
    <Tabela acao="listarInteracoes" busca={false} colunas={[
      { titulo: 'Data', render: (i) => dataHora(i.data_hora) },
      ...(s.ehHS ? [{ titulo: 'Credor', campo: 'credor' }] : []),
      { titulo: 'Devedor', render: (i) => <Link to={`/casos/${i.caso_id}`}>{i.devedor_nome}</Link> },
      { titulo: 'Canal', render: (i) => rotulo(i.canal) },
      { titulo: 'Tipo', render: (i) => <>{rotulo(i.tipo_interacao)}{i.cancelada && <div className="small muted">envio desfeito</div>}</> },
      { titulo: 'Quem', campo: 'operador_nome' },
      { titulo: 'Mensagem', render: (i) => <span className="small">{(i.resposta || i.mensagem || '').slice(0, 110)}</span> },
    ]} vazio={<Vazio titulo="Nenhuma mensagem registrada" />} />
  );
}

export function CentralMensagens() {
  const s = useSessao();
  return (
    <div className="stack">
      <Cabecalho titulo="Central de mensagens" sub="Histórico de tudo o que foi enviado e respondido aos devedores." />
      <div className="aviso info row between" style={{ flexWrap: 'wrap', gap: 8 }}><span>Quem contatar hoje (com os botões de WhatsApp e e-mail) fica em <strong>Cobrar hoje</strong>.</span><Link className="btn sm prim" to={s.ehHS ? '/hs/hoje' : '/hoje'}>Cobrar hoje</Link></div>
      <div className="card p0"><Historico /></div>
    </div>
  );
}
