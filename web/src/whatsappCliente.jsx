// WhatsApp oficial de cada cliente: número no app da Meta DO CLIENTE (as mensagens são pagas pela Acorly, inclusas no plano).
// A implantação é feita só pela equipe Acorly, na ficha da empresa, em até 7 dias após a assinatura; o cliente vê só a situação e o agente de IA.
import { useState } from 'react';
import { useSessao } from './sessao.jsx';
import { useApi, useExecutar, useConfirm } from './ui.jsx';
import { dataHora } from './format.js';

const STATUS_WEBHOOK = { OK: 'recebida', ASSINATURA_INVALIDA_CLIENTE: 'RECUSADA: assinatura inválida (a Chave secreta do app do cliente cadastrada não confere)', ASSINATURA_INVALIDA: 'RECUSADA: assinatura inválida (confira o WHATSAPP_APP_SECRET no Render)', WHATSAPP_NAO_CONFIGURADO: 'RECUSADA: WhatsApp da Acorly não configurado no servidor' };
const VAZIO = { phone_number_id: '', waba_id: '', token: '', app_secret: '', modelo: 'lembrete_mensalidade' };

function Copiar({ valor }) {
  const [ok, setOk] = useState(false);
  return <button className="btn sm" onClick={async () => { try { await navigator.clipboard.writeText(valor); setOk(true); setTimeout(() => setOk(false), 2000); } catch { window.prompt('Copie:', valor); } }}>{ok ? 'Copiado' : 'Copiar'}</button>;
}

/** Endereço e token que o cliente cola no app dele na Meta (WhatsApp → Configuração → Webhook). */
function DadosWebhook({ w }) {
  if (!w?.url) return null;
  return (
    <div className="card stack" style={{ padding: 12, gap: 6 }}>
      <strong className="small">No app da Meta do cliente: WhatsApp → Configuração → Webhook → Editar</strong>
      <div className="row small" style={{ gap: 6, flexWrap: 'wrap' }}><span>URL de retorno:</span><code>{w.url}</code><Copiar valor={w.url} /></div>
      {w.verify_token && <div className="row small" style={{ gap: 6, flexWrap: 'wrap' }}><span>Token de verificação:</span><code>{w.verify_token}</code><Copiar valor={w.verify_token} /></div>}
      <span className="small muted">Depois clique em "Verificar e salvar" e, em Campos do webhook, assine <strong>messages</strong>. {w.ultima_notificacao_em ? `Última notificação recebida: ${dataHora(w.ultima_notificacao_em)}.` : 'Nenhuma notificação recebida ainda.'}</span>
    </div>
  );
}

function Agente({ empresaId, agente, onFeito }) {
  const { executar, enviando } = useExecutar();
  const [f, setF] = useState({ nome: agente?.nome || '', instrucoes: agente?.instrucoes || '' });
  const salvar = async (extra, msg) => { await executar('configurarAgenteCliente', { ...(empresaId ? { empresa_id: empresaId } : {}), nome: f.nome, instrucoes: f.instrucoes, ...extra }, msg); onFeito(); };
  return (
    <div className="card stack" style={{ padding: 12 }}>
      <strong>Agente de IA de cobrança</strong>
      {!agente?.ia_configurada && <div className="aviso alerta small">A IA ainda não está configurada no servidor da Acorly: o agente não responde até ela ser ativada.</div>}
      <p className="small">{agente?.ativo ? 'Ligado: responde os clientes neste número, manda o link de pagamento ou de negociação (só as condições autorizadas), registra promessas e chama a equipe quando precisa. Acompanhe em Conversas no WhatsApp.' : 'Desligado: as mensagens ficam para a equipe em Conversas no WhatsApp.'}</p>
      <div className="grid g2">
        <div className="campo"><label>Nome do agente</label><input value={f.nome} maxLength={40} onChange={(ev) => setF((x) => ({ ...x, nome: ev.target.value }))} placeholder="Ex.: Ana" /></div>
        <div className="campo"><label>Informações para o agente (opcional)</label><textarea value={f.instrucoes} maxLength={1500} onChange={(ev) => setF((x) => ({ ...x, instrucoes: ev.target.value }))} placeholder="Ex.: secretaria atende de 8h às 17h; segunda via na recepção; dúvidas de matrícula pelo (71) 3333-4444" /></div>
      </div>
      <div className="row">
        <button className="btn" disabled={enviando} onClick={() => salvar({}, 'Agente atualizado')}>Salvar</button>
        <button className={`btn ${agente?.ativo ? 'perigo' : 'prim'}`} disabled={enviando} onClick={() => salvar({ ativo: !agente?.ativo }, agente?.ativo ? 'Agente desligado' : 'Agente ligado')}>{agente?.ativo ? 'Desligar o agente' : 'Ligar o agente'}</button>
      </div>
    </div>
  );
}

function Diagnostico() {
  const { executar } = useExecutar();
  const [d, setD] = useState(null);
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div><button className="btn sm" onClick={async () => setD(await executar('diagnosticoWhatsApp', {}))}>Diagnóstico: últimas notificações da Meta</button></div>
      {d && (d.itens.length ? (
        <table className="small"><tbody>{d.itens.map((x, i) => (
          <tr key={i}><td>{dataHora(x.em)}</td><td>Número: {x.numero_de}{x.numero ? ` (${x.numero})` : ''}{x.via ? ` · ${x.via}` : ''}</td><td>{x.mensagens ? `mensagem de …${x.de_final}` : x.status_entrega ? 'status de entrega' : '—'}</td><td>{STATUS_WEBHOOK[x.status] || x.status}</td></tr>
        ))}</tbody></table>
      ) : <div className="aviso small">Nenhuma notificação da Meta desde a última publicação do sistema. Mande uma mensagem e clique de novo.</div>)}
    </div>
  );
}

/** empresaId + hs: tela da equipe Acorly (ficha da empresa). Sem empresaId: a própria empresa. */
export function WhatsAppOficial({ empresaId = null, hs = false }) {
  const { executar, enviando } = useExecutar();
  const confirmar = useConfirm();
  const alvo = empresaId ? { empresa_id: empresaId } : {};
  const st = useApi('whatsappDoClienteStatus', alvo);
  const [f, setF] = useState(VAZIO);
  const [modelo, setModelo] = useState(null);
  const set = (k) => (ev) => setF((x) => ({ ...x, [k]: ev.target.value }));
  const d = st.data;
  const acesso = useSessao().acesso;
  // Na plataforma do cliente: só a situação. A implantação na Meta é toda feita pela equipe Acorly.
  if (!hs) {
    return (
      <div className="stack">
        <h3>WhatsApp oficial da sua empresa</h3>
        {!d ? <p className="small muted">Carregando…</p> : d.conectado ? (
          <>
            <div className="aviso ok small">Ativo: {d.numero}{d.nome ? ` (${d.nome})` : ''}. Os lembretes saem sozinhos por este número e as respostas dos seus clientes chegam em Conversas no WhatsApp. As mensagens estão inclusas no plano.</div>
            <Agente empresaId={empresaId} agente={d.agente} onFeito={st.recarregar} />
          </>
        ) : acesso?.modo === 'TESTE' ? (
          <p className="small muted" style={{ margin: 0 }}>No teste grátis, você envia os lembretes pelo seu WhatsApp com um clique, no painel de Mensalidades. Depois da assinatura, a equipe Acorly faz toda a implantação do WhatsApp oficial da sua empresa <strong>em até 7 dias</strong>: os lembretes passam a sair sozinhos e o agente de IA responde seus clientes. Você não precisa configurar nada.</p>
        ) : (
          <div className="aviso small">Implantação em andamento: a equipe Acorly conclui o WhatsApp oficial da sua empresa <strong>{d.implantacao_prazo ? `até ${d.implantacao_prazo.split('-').reverse().join('/')}` : 'em até 7 dias após a assinatura'}</strong> e avisa você quando estiver ativo. Enquanto isso, envie os lembretes pelo seu WhatsApp com um clique, no painel de Mensalidades.</div>
        )}
      </div>
    );
  }
  return (
    <div className="stack">
      <h3>WhatsApp oficial do cliente</h3>
      {!d ? <p className="small muted">Carregando…</p> : d.conectado ? (
        <>
          <div className="aviso ok small">Conectado: {d.numero}{d.nome ? ` (${d.nome})` : ''} · modelo de lembrete "{d.modelo}" · desde {dataHora(d.conectado_em)}. Lembretes, mensagens de cobrança e respostas passam por este número.</div>
          {d.aviso && <div className="aviso alerta small">{d.aviso}</div>}
          <DadosWebhook w={d.webhook} />
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <button className="btn sm" onClick={async () => setModelo(await executar('modeloLembreteMeta', alvo))}>Situação do modelo de lembrete</button>
            <button className="btn sm" onClick={async () => setModelo(await executar('modeloLembreteMeta', { ...alvo, criar: true }, 'Modelo enviado para aprovação da Meta'))}>Criar o modelo na Meta</button>
            <button className="btn sm perigo" onClick={async () => { if (await confirmar({ titulo: 'Desconectar o número?', perigo: true, mensagem: 'Os lembretes passam a ir só por e-mail, a cobrança pelo WhatsApp volta ao envio manual e o agente de IA é desligado.' })) { await executar('desconectarWhatsAppEmpresa', alvo, 'Número desconectado'); st.recarregar(); } }}>Desconectar</button>
          </div>
          {modelo && <div className="aviso small">Modelo "{modelo.nome}": {modelo.status === 'APPROVED' ? 'aprovado pela Meta' : modelo.status === 'NAO_CRIADO' ? 'ainda não criado' : modelo.status === 'REJECTED' ? 'recusado pela Meta' : 'em análise pela Meta'}.</div>}
          <Agente empresaId={empresaId} agente={d.agente} onFeito={st.recarregar} />
        </>
      ) : (
        <>
          <div className="small stack" style={{ gap: 4 }}>
            <span>Implantação feita pela equipe Acorly, em até 7 dias após a assinatura (o cliente não vê esta parte). O número oficial fica num <strong>app da Meta da própria empresa</strong>, e as mensagens estão <strong>inclusas no plano</strong>: cadastre o cartão da Acorly como forma de pagamento da conta do WhatsApp. Passo a passo:</span>
            <ol style={{ margin: 0, paddingLeft: 18 }}>
              <li>Em developers.facebook.com, crie um app do tipo <strong>Empresa</strong> e adicione o produto <strong>WhatsApp</strong>.</li>
              <li>Em WhatsApp → Configuração da API, adicione o <strong>número oficial</strong> e copie o <strong>ID do número</strong> e o <strong>ID da conta do WhatsApp</strong>.</li>
              <li>No Gerenciador de Negócios, crie um <strong>usuário do sistema</strong> com acesso ao app e à conta do WhatsApp e gere um <strong>token permanente</strong> (permissões whatsapp_business_messaging e whatsapp_business_management).</li>
              <li>Em Configurações do app → Básico, copie a <strong>Chave secreta do app</strong>.</li>
              <li>Preencha abaixo e conecte. Depois, cole no Webhook do app a URL e o token de verificação que vão aparecer aqui.</li>
            </ol>
          </div>
          <div className="grid g2">
            <div className="campo"><label>ID do número de telefone</label><input value={f.phone_number_id} onChange={set('phone_number_id')} /></div>
            <div className="campo"><label>ID da conta do WhatsApp (WABA)</label><input value={f.waba_id} onChange={set('waba_id')} /></div>
            <div className="campo"><label>Token permanente (usuário do sistema)</label><input type="password" autoComplete="off" value={f.token} onChange={set('token')} /></div>
            <div className="campo"><label>Chave secreta do app</label><input type="password" autoComplete="off" value={f.app_secret} onChange={set('app_secret')} /></div>
            <div className="campo"><label>Nome do modelo de lembrete</label><input value={f.modelo} onChange={set('modelo')} /></div>
          </div>
          <div><button className="btn prim" disabled={!f.phone_number_id || !f.waba_id || !f.token || !f.app_secret || enviando} onClick={async () => { await executar('conectarWhatsAppEmpresa', { ...alvo, ...f }, 'Número conectado'); setF(VAZIO); st.recarregar(); }}>Conectar o número</button></div>
          <DadosWebhook w={d.webhook} />
        </>
      )}
      {hs && <Diagnostico />}
    </div>
  );
}
