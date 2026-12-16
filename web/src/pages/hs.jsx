import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { hs } from '../api.js';
import { useSessao } from '../sessao.jsx';
import { Tabela, Badge, Cabecalho, FormModal, Modal, useApi, useToast, useConfirm, Vazio, Dl, useExecutar, Stat } from '../ui.jsx';
import { brl, data, dataHora, rotulo, mascaraDoc, pct, hojeISO } from '../format.js';
import { colunasCaso, ListaCasos } from './cobranca.jsx';
import { EditorFaixas, TabelaComissao } from './comissao.jsx';
import { JanelaContrato } from '../contrato.jsx';
import { Ic } from '../icones.jsx';
import { UserPlus, Copy, MessageCircle, Eye } from 'lucide-react';

const STATUS_EMPRESA = ['CADASTRO_INCOMPLETO', 'AGUARDANDO_VALIDACAO', 'ATIVA', 'SUSPENSA', 'CANCELADA'];
const TIPO_PIX = { CNPJ: 'CNPJ', CPF: 'CPF', EMAIL: 'e-mail', TELEFONE: 'celular', ALEATORIA: 'chave aleatória' };
/** Situação do Pix automático da empresa, com a chave parcialmente oculta. */
const pixDaEmpresa = (e) => {
  if (!e.pix_chave) return 'Não cadastrado: o cliente ainda informa boleto ou Pix à mão em cada acordo';
  const k = String(e.pix_chave);
  const oculta = k.length > 6 ? `${k.slice(0, 3)}•••${k.slice(-3)}` : '•••';
  return `Ativo · ${TIPO_PIX[e.pix_tipo] || 'chave'} ${oculta} · recebedor ${e.pix_nome || '—'}${e.pix_cidade ? `, ${e.pix_cidade}` : ''}`;
};

/** WhatsApp oficial do cliente: a equipe Acorly cadastra na contratação (número e custos da Meta são do cliente). */
function WhatsAppDoCliente({ empresaId }) {
  const { executar, enviando } = useExecutar();
  const confirmar = useConfirm();
  const st = useApi('whatsappDoClienteStatus', { empresa_id: empresaId });
  const [f, setF] = useState({ phone_number_id: '', waba_id: '', token: '', modelo: 'lembrete_mensalidade' });
  const [modelo, setModelo] = useState(null);
  const set = (k) => (ev) => setF((x) => ({ ...x, [k]: ev.target.value }));
  const d = st.data;
  return (
    <div className="stack">
      <h3>WhatsApp oficial do cliente</h3>
      {!d ? <p className="small muted">Carregando…</p> : d.conectado ? (
        <>
          <div className="aviso ok small">Conectado: {d.numero}{d.nome ? ` (${d.nome})` : ''} · modelo de lembrete "{d.modelo}" · desde {dataHora(d.conectado_em)}. Lembretes e mensagens de cobrança deste cliente saem por este número; as respostas voltam para ele.</div>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <button className="btn sm" onClick={async () => setModelo(await executar('modeloLembreteMeta', { empresa_id: empresaId }))}>Situação do modelo</button>
            <button className="btn sm" onClick={async () => setModelo(await executar('modeloLembreteMeta', { empresa_id: empresaId, criar: true }, 'Modelo enviado para aprovação da Meta'))}>Criar o modelo na Meta</button>
            <button className="btn sm perigo" onClick={async () => { if (await confirmar({ titulo: 'Desconectar o número do cliente?', perigo: true, mensagem: 'Os lembretes deste cliente passam a ir só por e-mail e a cobrança pelo WhatsApp volta ao envio manual.' })) { await executar('desconectarWhatsAppEmpresa', { empresa_id: empresaId }, 'Número desconectado'); st.recarregar(); } }}>Desconectar</button>
          </div>
          {modelo && <div className="aviso small">Modelo "{modelo.nome}": {modelo.status === 'APPROVED' ? 'aprovado pela Meta' : modelo.status === 'NAO_CRIADO' ? 'ainda não criado' : modelo.status === 'REJECTED' ? 'recusado pela Meta' : 'em análise pela Meta'}.</div>}
          <AgenteDoCliente empresaId={empresaId} agente={d.agente} onFeito={st.recarregar} />
        </>
      ) : (
        <>
          <p className="small">Cadastre quando o cliente contratar. A conta do WhatsApp (WABA) é do cliente, com o cartão dele para os custos da Meta, e precisa estar ligada ao app da Acorly para as respostas chegarem aqui. O número da Acorly nunca é usado com os clientes do cliente.</p>
          <div className="grid g2">
            <div className="campo"><label>ID do número de telefone</label><input value={f.phone_number_id} onChange={set('phone_number_id')} /></div>
            <div className="campo"><label>ID da conta do WhatsApp (WABA)</label><input value={f.waba_id} onChange={set('waba_id')} /></div>
            <div className="campo"><label>Token permanente (usuário do sistema)</label><input type="password" autoComplete="off" value={f.token} onChange={set('token')} /></div>
            <div className="campo"><label>Nome do modelo de lembrete</label><input value={f.modelo} onChange={set('modelo')} /></div>
          </div>
          <div><button className="btn prim" disabled={!f.phone_number_id || !f.waba_id || !f.token || enviando} onClick={async () => { const r = await executar('conectarWhatsAppEmpresa', { empresa_id: empresaId, ...f }, 'Número do cliente conectado'); if (r?.aviso) window.alert(r.aviso); setF({ phone_number_id: '', waba_id: '', token: '', modelo: 'lembrete_mensalidade' }); st.recarregar(); }}>Conectar o número do cliente</button></div>
        </>
      )}
      <DiagnosticoWhatsApp />
    </div>
  );
}

/** Diagnóstico: o que a Meta mandou ao sistema nas últimas notificações. */
const STATUS_WEBHOOK = { OK: 'recebida', ASSINATURA_INVALIDA: 'RECUSADA: assinatura inválida (confira o WHATSAPP_APP_SECRET no Render: precisa ser a chave secreta do mesmo app da Meta)', WHATSAPP_NAO_CONFIGURADO: 'RECUSADA: WhatsApp da Acorly não configurado no servidor' };
function DiagnosticoWhatsApp() {
  const { executar } = useExecutar();
  const [d, setD] = useState(null);
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div><button className="btn sm" onClick={async () => setD(await executar('diagnosticoWhatsApp', {}))}>Diagnóstico: últimas notificações da Meta</button></div>
      {d && (d.itens.length ? (
        <table className="small"><tbody>{d.itens.map((x, i) => (
          <tr key={i}><td>{dataHora(x.em)}</td><td>Número: {x.numero_de}{x.numero ? ` (${x.numero})` : ''}</td><td>{x.mensagens ? `mensagem de …${x.de_final}` : x.status_entrega ? 'status de entrega' : '—'}</td><td>{STATUS_WEBHOOK[x.status] || x.status}</td></tr>
        ))}</tbody></table>
      ) : <div className="aviso small">Nenhuma notificação da Meta desde a última publicação do sistema. Mande uma mensagem e clique de novo. Se continuar vazio, a Meta não está enviando: confira no app da Meta → WhatsApp → Configuração → Webhook a URL https://acorly.com.br/webhooks/whatsapp e o campo "messages" assinado.</div>)}
    </div>
  );
}

/** Agente de IA de cobrança no número do cliente: liga/desliga, nome e informações extras. */
function AgenteDoCliente({ empresaId, agente, onFeito }) {
  const { executar, enviando } = useExecutar();
  const [f, setF] = useState({ nome: agente?.nome || '', instrucoes: agente?.instrucoes || '' });
  const salvar = async (extra, msg) => { await executar('configurarAgenteCliente', { empresa_id: empresaId, nome: f.nome, instrucoes: f.instrucoes, ...extra }, msg); onFeito(); };
  return (
    <div className="card stack" style={{ padding: 12 }}>
      <strong>Agente de IA de cobrança</strong>
      {!agente?.ia_configurada && <div className="aviso alerta small">A chave da IA (ANTHROPIC_API_KEY) não está configurada no servidor: o agente não responde até ela ser cadastrada no Render.</div>}
      <p className="small">{agente?.ativo ? 'Ligado: responde os devedores deste cliente no número dele, manda o link de pagamento ou de negociação (só as condições autorizadas), registra promessas e chama a equipe quando precisa.' : 'Desligado: as mensagens dos devedores ficam para a equipe em Conversas de cobrança.'}</p>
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

function DetalheEmpresa({ empresa: e, onClose, onFeito }) {
  const { executar } = useExecutar();
  const confirmar = useConfirm();
  const usuarios = useApi('listarUsuarios', { empresa_id: e.id, pageSize: 50 });
  const contratos = useApi('listarContratos', { filtros: { empresa_id: e.id } });
  const ass = useApi('minhaAssinatura', { empresa_id: e.id });
  const mudar = async (status) => {
    const r = await confirmar({ titulo: `Alterar empresa para ${rotulo(status)}`, pedirMotivo: true, perigo: status !== 'ATIVA', mensagem: status === 'ATIVA' ? 'A empresa poderá encaminhar cobranças ao Acorly.' : 'Os usuários da empresa terão o acesso limitado.' });
    if (r) { await executar('alterarStatusEmpresa', { empresa_id: e.id, status, motivo: r.motivo }, 'Status atualizado'); onFeito(); onClose(); }
  };
  const alternarAcompanhamento = async () => {
    const ok = await confirmar(e.somente_acorly
      ? { titulo: 'Voltar à plataforma completa', mensagem: 'A empresa volta a ter as ferramentas de cobrança própria e passa a precisar de assinatura (ou do teste grátis, se ainda estiver no prazo).' }
      : { titulo: 'Tornar conta só de acompanhamento', mensagem: 'A empresa deixa de pagar mensalidade e perde as ferramentas de cobrança própria: só acompanha a cobrança da Acorly, aprova propostas e confirma pagamentos. A Acorly ganha pela comissão do contrato.' });
    if (ok) { await executar('definirContaAcompanhamento', { empresa_id: e.id, ativo: !e.somente_acorly }, 'Atualizado'); onFeito(); onClose(); }
  };
  const marcarTeste = async () => {
    const ok = await confirmar({ titulo: e.conta_teste ? 'Voltar a contar esta empresa' : 'Marcar como conta de teste', mensagem: e.conta_teste ? 'A empresa volta a entrar nos indicadores do negócio, nos resultados da cobrança e no DRE.' : 'Use para contas internas ou criadas para testar o sistema. A empresa sai dos indicadores do negócio, dos resultados da cobrança e do DRE. Nada é apagado.' });
    if (ok) { await executar('marcarContaTeste', { empresa_id: e.id, conta_teste: !e.conta_teste }, e.conta_teste ? 'A empresa volta a contar nos indicadores' : 'Marcada como conta de teste'); onFeito(); onClose(); }
  };
  return (
    <Modal titulo={e.razao_social} onClose={onClose} grande rodape={<>
      <button className="btn" onClick={alternarAcompanhamento}><Ic i={Eye} /> {e.somente_acorly ? 'Voltar à plataforma completa' : 'Só acompanhamento (sem mensalidade)'}</button>
      <button className="btn" onClick={marcarTeste}>{e.conta_teste ? 'Voltar a contar nos indicadores' : 'Marcar como conta de teste'}</button>
      {e.status !== 'ATIVA' && <button className="btn ok" onClick={() => mudar('ATIVA')}>Validar e ativar</button>}
      {e.status === 'ATIVA' && <button className="btn perigo" onClick={() => mudar('SUSPENSA')}>Suspender</button>}
      {e.status !== 'CANCELADA' && <button className="btn perigo" onClick={() => mudar('CANCELADA')}>Cancelar</button>}
    </>}>
      <div className="stack">
        <div className="aviso info small">Acesso administrativo: consultas a dados desta empresa ficam registradas na auditoria.</div>
        <Dl itens={[['Nome fantasia', e.nome_fantasia], ['CPF/CNPJ', mascaraDoc(e.cnpj)], ['E-mail', e.email], ['Telefone', e.telefone], ['Endereço', e.endereco], ['Responsável legal', e.responsavel_legal], ['Contato', [e.contato_nome, e.contato_telefone, e.contato_email].filter(Boolean).join(' · ') || '—'], ['Serviço', rotulo(e.modalidade_servico)], ['Cadastro', dataHora(e.data_cadastro)], ['Status', <Badge key="s" status={e.status} />], ['Último motivo', e.motivo_status || '—'], ['Pix automático', pixDaEmpresa(e)], ['Nos indicadores', e.conta_teste ? 'Não (conta de teste)' : 'Sim'], ['Tipo de conta', e.somente_acorly ? 'Só acompanhamento da cobrança Acorly (sem mensalidade)' : 'Plataforma']]} />
        <h3>Usuários</h3>
        <table><tbody>{(usuarios.data?.itens || []).map((u) => <tr key={u.id}><td>{u.nome}</td><td>{u.email}</td><td>{rotulo(u.perfil)}</td><td><Badge status={u.status} /></td></tr>)}</tbody></table>
        <h3>Assinatura</h3>
        <p>{ass.data?.atual ? `${ass.data.plano?.nome} · ${brl(ass.data.atual.valor_contratado_centavos)} · vence ${data(ass.data.atual.data_vencimento)}` : 'Sem assinatura ativa'}</p>
        <WhatsAppDoCliente empresaId={e.id} />
        <h3>Contratos de cobrança</h3>
        {(contratos.data?.itens || []).length ? <table><tbody>{contratos.data.itens.map((c) => <tr key={c.id}><td>{rotulo(c.modalidade)}</td><td>{brl(c.valor_contratado_centavos)}</td><td><Badge status={c.status} /></td></tr>)}</tbody></table> : <p className="muted">Nenhum</p>}
      </div>
    </Modal>
  );
}

export function Empresas() {
  const s = useSessao();
  const [sel, setSel] = useState(null);
  const [r, setR] = useState(0);
  const [novo, setNovo] = useState(false);
  const [criado, setCriado] = useState(null);
  return (
    <div className="stack">
      <Cabecalho titulo="Empresas" sub="Todas as empresas cadastradas. Valide cadastros novos e gerencie a situação de cada uma.">
        {s.pode('empresa.gerenciar_todas') && <button className="btn prim" onClick={() => setNovo(true)}><Ic i={UserPlus} /> Cadastrar cliente (só acompanhamento)</button>}
      </Cabecalho>
      <Tabela acao="listarEmpresas" recarregar={r} filtros={[{ nome: 'status', rotulo: 'Status', opcoes: STATUS_EMPRESA }, { nome: 'modalidade_servico', rotulo: 'Serviço', opcoes: ['PLATAFORMA', 'HS_GERENCIADA', 'AMBOS'] }]} colunas={[
        { titulo: 'Razão social', render: (e) => <><button className="btn link" onClick={() => setSel(e)}>{e.razao_social}</button>{e.conta_teste && <> <Badge status="info">teste</Badge></>}{e.somente_acorly && <> <Badge status="ATIVA">só acompanhamento</Badge></>}</> },
        { titulo: 'CPF/CNPJ', render: (e) => mascaraDoc(e.cnpj) }, { titulo: 'Serviço', render: (e) => rotulo(e.modalidade_servico) },
        { titulo: 'Cadastro', render: (e) => data(e.data_cadastro) }, { titulo: 'Status', render: (e) => <Badge status={e.status} /> },
        { titulo: 'Pix automático', render: (e) => (e.pix_chave ? <Badge status="ATIVA">ativo</Badge> : <span className="small muted">não cadastrado</span>) },
      ]} vazio={<Vazio titulo="Nenhuma empresa cadastrada" />} />
      {sel && <DetalheEmpresa empresa={sel} onClose={() => setSel(null)} onFeito={() => setR(r + 1)} />}
      {novo && <FormModal titulo="Cadastrar cliente (só acompanhamento)" grande botao="Cadastrar e gerar acesso" onClose={() => setNovo(false)} campos={[
        { nome: 'razao_social', rotulo: 'Razão social (ou nome do profissional)', obrigatorio: true, full: true },
        { nome: 'nome_fantasia', rotulo: 'Nome fantasia' },
        { nome: 'cnpj', rotulo: 'CNPJ ou CPF', tipo: 'documento', obrigatorio: true },
        { nome: 'email', rotulo: 'E-mail da empresa', tipo: 'email', obrigatorio: true },
        { nome: 'telefone', rotulo: 'Telefone / WhatsApp', tipo: 'telefone', obrigatorio: true },
        { nome: 'endereco', rotulo: 'Endereço', obrigatorio: true, full: true },
        { nome: 'responsavel_legal', rotulo: 'Responsável legal', obrigatorio: true },
        { nome: 'admin_nome', rotulo: 'Nome de quem vai acessar', obrigatorio: true },
        { nome: 'admin_email', rotulo: 'E-mail de acesso', tipo: 'email', obrigatorio: true, ajuda: 'Recebe o link para criar a senha.' },
      ]} aviso={<div className="aviso info">O cliente <strong>não paga mensalidade</strong> e <strong>não tem as ferramentas de cobrança própria</strong>: acompanha a cobrança da Acorly (casos, propostas, acordos e pagamentos), aprova propostas, confirma pagamentos e encaminha dívidas. A Acorly ganha a <strong>comissão do contrato</strong> (tabela padrão por faixa de atraso, só sobre o que for recebido). O contrato vai como proposta e o cliente aceita no primeiro acesso.</div>}
        onSubmit={async (v) => { const x = await hs('cadastrarClienteAcompanhamento', v); setCriado(x); setR(r + 1); }} />}
      {criado && <AcessoCriado c={criado} onClose={() => setCriado(null)} />}
    </div>
  );
}

/** Depois do cadastro: link de acesso e mensagem pronta para mandar ao cliente. */
function AcessoCriado({ c, onClose }) {
  const toast = useToast();
  const copiar = async (t, msg) => { try { await navigator.clipboard.writeText(t); toast.ok(msg); } catch { window.prompt('Copie:', t); } };
  const fone = String(c.empresa.telefone || '').replace(/\D/g, '');
  const wa = fone.length >= 10 ? `https://wa.me/${fone.length <= 11 ? `55${fone}` : fone}?text=${encodeURIComponent(c.mensagem)}` : null;
  return (
    <Modal titulo={`Acesso criado: ${c.empresa.nome_fantasia || c.empresa.razao_social}`} onClose={onClose} rodape={<button className="btn" onClick={onClose}>Fechar</button>}>
      <div className="stack">
        <div className="aviso ok small">Empresa ativa, administrador <strong>{c.usuario.email}</strong> criado e contrato enviado como proposta.{c.enviado_por_email ? ' O link de acesso também foi enviado por e-mail.' : ''}</div>
        {c.convite_link && <div className="row" style={{ gap: 6 }}><input readOnly value={c.convite_link} onFocus={(e) => e.target.select()} style={{ flex: 1 }} /><button className="btn" onClick={() => copiar(c.convite_link, 'Link copiado')}><Ic i={Copy} /> Copiar link</button></div>}
        <div className="campo"><label>Mensagem pronta</label><textarea readOnly rows={8} value={c.mensagem} /></div>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {wa && <a className="btn prim" href={wa} target="_blank" rel="noreferrer"><Ic i={MessageCircle} /> Enviar pelo WhatsApp</a>}
          <button className="btn" onClick={() => copiar(c.mensagem, 'Mensagem copiada')}><Ic i={Copy} /> Copiar mensagem</button>
        </div>
        <p className="small muted" style={{ margin: 0 }}>O link de primeiro acesso expira{c.convite_expira_em ? ` em ${dataHora(c.convite_expira_em)}` : ''}. Se vencer, gere outro na empresa (Usuários).</p>
      </div>
    </Modal>
  );
}

export function EmpresasAtendidas() {
  return (
    <div className="stack">
      <Cabecalho titulo="Empresas atendidas" sub="Empresas com contrato de cobrança gerenciada ativo." />
      <Tabela acao="listarEmpresasAtendidas" busca={false} colunas={[{ titulo: 'Empresa', render: (e) => e.nome_fantasia || e.razao_social }, { titulo: 'Contratos ativos', num: true, campo: 'contratos' }, { titulo: 'Status', render: (e) => <Badge status={e.status} /> }]} vazio={<Vazio titulo="Nenhuma empresa com contrato ativo" />} />
    </div>
  );
}

export function CarteirasRecebidas() {
  return (
    <div className="stack">
      <Cabecalho titulo="Carteiras recebidas" sub="Lotes encaminhados pelas empresas para cobrança gerenciada." />
      <Tabela acao="listarCarteirasRecebidas" colunas={[
        { titulo: 'Credor', campo: 'credor' }, { titulo: 'Carteira', campo: 'nome' }, { titulo: 'Dívidas', num: true, campo: 'quantidade_dividas' },
        { titulo: 'Valor total', num: true, render: (c) => brl(c.valor_total_centavos) }, { titulo: 'Recebida em', render: (c) => dataHora(c.updated_date || c.data_criacao) }, { titulo: 'Status', render: (c) => <Badge status={c.status} /> },
      ]} vazio={<Vazio titulo="Nenhuma carteira recebida" />} />
    </div>
  );
}

export function Validacao() {
  const [sel, setSel] = useState([]);
  const [r, setR] = useState(0);
  const confirmar = useConfirm();
  const toast = useToast();
  const decidir = async (aprovado) => {
    const ok = await confirmar(aprovado
      ? { titulo: `Aprovar ${sel.length} caso(s)`, mensagem: 'O sistema revalida dados, documentos e autorização. Aprovados entram na fila de distribuição.' }
      : { titulo: `Devolver ${sel.length} caso(s)`, pedirMotivo: true, perigo: true, botao: 'Devolver ao credor', mensagem: 'O credor será notificado para corrigir as informações.' });
    if (!ok) return;
    try {
      const x = await hs('validarCaso', { caso_ids: sel, aprovado, motivo: ok.motivo });
      toast.ok(`${x.aprovados} aprovado(s), ${x.reprovados} devolvido(s)`);
      x.erros.forEach((e) => toast.erro(new Error(e.erro)));
      setSel([]); setR(r + 1);
    } catch (e) { toast.erro(e); }
  };
  return (
    <div className="stack">
      <Cabecalho titulo="Aguardando validação" sub="Nenhum caso entra na fila sem validação e autorização.">
        <button className="btn ok" disabled={!sel.length} onClick={() => decidir(true)}>Aprovar selecionados</button>
        <button className="btn perigo" disabled={!sel.length} onClick={() => decidir(false)}>Devolver selecionados</button>
      </Cabecalho>
      <Tabela acao="listarCasos" payload={{ escopo: 'validacao' }} busca={false} recarregar={r} colunas={colunasCaso({ credor: true, selecao: { sel, set: setSel } })} vazio={<Vazio titulo="Nada aguardando validação" />} />
    </div>
  );
}

export function Distribuicao() {
  const toast = useToast();
  const [r, setR] = useState(0);
  const { executar } = useExecutar();
  const ops = useApi('listarOperadores', {}, [r]);
  const ativos = (ops.data || []).filter((o) => o.status === 'ATIVO');
  return (
    <div className="stack">
      <Cabecalho titulo="Aguardando distribuição" sub="Cada carteira (empresa) fica com um único operador: a distribuição automática manda os casos novos para quem já cuida daquela empresa, e carteira nova vai para o operador com menos carga. Também dá para atribuir manualmente.">
        <button className="btn prim" onClick={async () => { const x = await executar('distribuirAutomatico', {}); toast.ok(`${x.atribuidos} caso(s) distribuído(s); ${x.restantes_na_fila} na fila`); setR(r + 1); }}>Distribuir automaticamente</button>
      </Cabecalho>
      <div className="grid g4">{ativos.map((o) => <Stat key={o.id} rotulo={o.nome} valor={`${o.carga_atual}/${o.capacidade_casos}`} tom={o.carga_atual >= o.capacidade_casos ? 'critico' : ''} ajuda="casos ativos / capacidade" />)}</div>
      <Tabela acao="listarCasos" payload={{ escopo: 'fila' }} busca={false} recarregar={r} colunas={[...colunasCaso({ credor: true }), { titulo: 'Atribuir', render: (c) => (
        <select style={{ width: 'auto' }} value="" aria-label="Atribuir a operador" onChange={async (e) => { if (!e.target.value) return; const o = ativos.find((x) => x.id === e.target.value); await executar('atribuirCaso', { caso_id: c.id, operador_id: o.id, forcar: o.carga_atual >= o.capacidade_casos }, `Atribuído a ${o.nome}`); setR(r + 1); }}>
          <option value="">Escolher…</option>{ativos.map((o) => <option key={o.id} value={o.id}>{o.nome} ({o.carga_atual}/{o.capacidade_casos})</option>)}
        </select>
      ) }]} vazio={<Vazio titulo="Fila vazia" />} />
    </div>
  );
}

export function MeusCasos() {
  const s = useSessao();
  const toast = useToast();
  const nav = useNavigate();
  const { executar } = useExecutar();
  return (
    <ListaCasos titulo="Meus casos" sub="Sua fila de trabalho. Priorize próximas tarefas vencidas e casos de prioridade alta." payload={{ escopo: s.pode('caso.ler_atribuidos') ? 'todos' : 'meus', ordenarPor: 'proxima_atividade', ordem: 'asc' }} credor
      acoes={s.pode('caso.puxar_fila') && <button className="btn prim" onClick={async () => { const r = await executar('puxarProximoCaso', {}); if (r.caso) nav(`/casos/${r.caso.id}`); else toast.info('A fila está vazia no momento.'); }}>Pegar próximo caso da fila</button>} />
  );
}

export function TodosCasos() {
  const ops = useApi('listarOperadores', {});
  const emp = useApi('listarEmpresasAtendidas', {});
  return <ListaCasos titulo="Todos os casos autorizados" sub="Casos de cobrança gerenciada de todas as empresas atendidas." credor filtrosExtra={[
    { nome: 'operador_id', rotulo: 'Operador', opcoes: (ops.data || []).map((o) => ({ valor: o.id, rotulo: o.nome })) },
    { nome: 'empresa_id', rotulo: 'Empresa', opcoes: (emp.data || []).map((e) => ({ valor: e.id, rotulo: e.nome_fantasia || e.razao_social })) },
  ]} />;
}

export function Interacoes() {
  return (
    <div className="stack">
      <Cabecalho titulo="Interações" sub="Contatos e respostas registrados nos casos que você pode acessar." />
      <Tabela acao="listarInteracoes" busca={false} colunas={[
        { titulo: 'Data', render: (i) => dataHora(i.data_hora) }, { titulo: 'Credor', campo: 'credor' }, { titulo: 'Devedor', render: (i) => <Link to={`/casos/${i.caso_id}`}>{i.devedor_nome}</Link> },
        { titulo: 'Canal', render: (i) => rotulo(i.canal) }, { titulo: 'Tipo', render: (i) => rotulo(i.tipo_interacao) }, { titulo: 'Resultado', render: (i) => rotulo(i.resultado) },
        { titulo: 'Mensagem', render: (i) => <span className="small">{(i.mensagem || i.resposta || '').slice(0, 90)}</span> },
      ]} vazio={<Vazio titulo="Nenhuma interação" />} />
    </div>
  );
}

export function Tarefas() {
  const [st, setSt] = useState('PENDENTE');
  const [r, setR] = useState(0);
  const { executar } = useExecutar();
  return (
    <div className="stack">
      <Cabecalho titulo="Tarefas" sub="Retornos e acompanhamentos agendados.">
        <select style={{ width: 'auto' }} value={st} onChange={(e) => setSt(e.target.value)} aria-label="Status"><option value="PENDENTE">Pendentes</option><option value="CONCLUIDA">Concluídas</option><option value="CANCELADA">Canceladas</option></select>
      </Cabecalho>
      <Tabela key={st} acao="listarTarefas" payload={{ status: st }} busca={false} recarregar={r} colunas={[
        { titulo: 'Prazo', render: (t) => <span style={{ color: t.status === 'PENDENTE' && t.data_prazo < hojeISO() ? 'var(--critico)' : undefined, fontWeight: 600 }}>{data(t.data_prazo)}</span> },
        { titulo: 'Devedor', render: (t) => <Link to={`/casos/${t.caso_id}`}>{t.devedor_nome}</Link> }, { titulo: 'Credor', campo: 'credor' },
        { titulo: 'Descrição', campo: 'descricao' }, { titulo: 'Prioridade', render: (t) => rotulo(t.prioridade) },
        { titulo: '', render: (t) => t.status === 'PENDENTE' && <button className="btn sm" onClick={async () => { await executar('concluirTarefa', { tarefa_id: t.id }, 'Tarefa concluída'); setR(r + 1); }}>Concluir</button> },
      ]} vazio={<Vazio titulo="Nenhuma tarefa" />} />
    </div>
  );
}

export function Operadores() {
  const s = useSessao();
  const [editar, setEditar] = useState(null);
  const { data: ops, recarregar } = useApi('listarOperadores', {});
  return (
    <div className="stack">
      <Cabecalho titulo="Operadores" sub="Carga atual, capacidade e produtividade no mês.">{s.pode('usuario.gerenciar_interno') && <Link className="btn" to="/hs/equipe">Gerenciar equipe</Link>}</Cabecalho>
      <div className="card p0"><div className="tabela-wrap"><table>
        <thead><tr><th>Operador</th><th>E-mail</th><th className="num">Casos ativos</th><th className="num">Capacidade</th><th className="num">Interações no mês</th><th>Status</th><th></th></tr></thead>
        <tbody>{(ops || []).map((o) => <tr key={o.id}><td>{o.nome}</td><td>{o.email}</td><td className="num">{o.carga_atual}</td><td className="num">{o.capacidade_casos}</td><td className="num">{o.interacoes_mes}</td><td><Badge status={o.status} /></td>
          <td className="right">{s.pode('operador.gerenciar') && <button className="btn sm" onClick={() => setEditar(o)}>Capacidade</button>}</td></tr>)}</tbody>
      </table>{!ops?.length && <Vazio titulo="Nenhum operador" />}</div></div>
      {editar && <FormModal titulo={`Capacidade de ${editar.nome}`} inicial={editar} onClose={() => setEditar(null)} campos={[{ nome: 'capacidade_casos', rotulo: 'Casos simultâneos', tipo: 'numero', min: 1, max: 1000, obrigatorio: true }, { nome: 'alcada_desconto_bps', rotulo: 'Alçada individual de desconto', tipo: 'percentual' }]}
        onSubmit={async (v) => { await hs('alterarUsuario', { usuario_id: editar.id, ...v }); recarregar(); }} />}
    </div>
  );
}

function ComissaoContrato({ inicial, padrao, onChange }) {
  const [propria, setPropria] = useState(!!inicial);
  const [faixas, setFaixas] = useState(inicial || padrao.map(({ ate_dias, bps }) => ({ ate_dias, bps })));
  useEffect(() => { onChange(propria ? faixas : null); }, [propria, faixas]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="stack">
      <h3 style={{ margin: 0 }}>Comissão do Acorly sobre valores recebidos</h3>
      <label className="check"><input type="checkbox" checked={propria} onChange={(e) => setPropria(e.target.checked)} />Usar tabela própria neste contrato</label>
      {propria ? <EditorFaixas faixas={faixas} onChange={setFaixas} /> : <><p className="small muted" style={{ margin: 0 }}>Sem tabela própria, o contrato usa a tabela padrão vigente (abaixo). No Piloto Sem Risco, a comissão é de 10% sobre o que for pago durante os 30 dias; pagamentos depois do fim do piloto seguem a tabela padrão.</p><TabelaComissao faixas={padrao} /></>}
    </div>
  );
}

export function ContratosHS() {
  const [editar, setEditar] = useState(null);
  const [faixasContrato, setFaixasContrato] = useState(null);
  const tabela = useApi('obterTabelaComissao', {});
  const [verContrato, setVerContrato] = useState(null);
  const [r, setR] = useState(0);
  const confirmar = useConfirm();
  const { executar } = useExecutar();
  const empresas = useApi('listarEmpresas', { pageSize: 200 });
  const nomes = new Map((empresas.data?.itens || []).map((e) => [e.id, e.nome_fantasia || e.razao_social]));
  const campos = [
    { nome: 'empresa_id', rotulo: 'Empresa', tipo: 'select', obrigatorio: true, full: true, opcoes: (empresas.data?.itens || []).map((e) => ({ valor: e.id, rotulo: `${e.razao_social} · ${mascaraDoc(e.cnpj)}` })) },
    { nome: 'modalidade', rotulo: 'Modalidade', tipo: 'select', obrigatorio: true, opcoes: ['PILOTO', 'PACOTE_CASOS', 'CARTEIRA_ESPECIFICA', 'CARTEIRA_COMPLETA', 'PERSONALIZADA'], ajuda: 'Piloto Sem Risco: até 20 devedores, 30 dias, 10% só sobre o recuperado e sem mensalidade. Prazo, limite e comissão são preenchidos sozinhos.' },
    { nome: 'quantidade_casos_contratada', rotulo: 'Quantidade de casos', tipo: 'numero', min: 1, max: 1000000, mostrarSe: (v) => v.modalidade === 'PACOTE_CASOS' || v.modalidade === 'PILOTO', ajuda: 'No piloto, no máximo 20 (vazio = 20).' },
    { nome: 'valor_contratado_centavos', rotulo: 'Preço do serviço', tipo: 'dinheiro', permitirZero: true, obrigatorio: true, mostrarSe: (v) => v.modalidade !== 'PILOTO' },
    { nome: 'forma_cobranca_servico', rotulo: 'Forma de cobrança do serviço', padrao: 'Mensal', mostrarSe: (v) => v.modalidade !== 'PILOTO' },
    { nome: 'data_inicio', rotulo: 'Início da vigência', tipo: 'data', obrigatorio: true, padrao: hojeISO() }, { nome: 'data_fim', rotulo: 'Fim da vigência (opcional)', tipo: 'data', mostrarSe: (v) => v.modalidade !== 'PILOTO', ajuda: 'Deixe em branco: o contrato é por prazo indeterminado. Com data, o encaminhamento de dívidas para depois dela.' },
    { nome: 'escopo', rotulo: 'Escopo', tipo: 'textarea' }, { nome: 'limites', rotulo: 'Limites', tipo: 'textarea' },
  ];
  return (
    <div className="stack">
      <Cabecalho titulo="Contratos de cobrança" sub="Propostas e contratos ativos. O faturamento do serviço é separado da assinatura e dos valores das dívidas."><button className="btn prim" onClick={() => setEditar({})}>Nova proposta</button></Cabecalho>
      <Tabela acao="listarContratos" busca={false} recarregar={r} filtros={[{ nome: 'status', rotulo: 'Status', opcoes: ['SOLICITADO', 'PROPOSTO', 'ATIVO', 'ENCERRADO'] }]} colunas={[
        { titulo: 'Empresa', render: (c) => nomes.get(c.empresa_id) || '—' }, { titulo: 'Modalidade', render: (c) => rotulo(c.modalidade) },
        { titulo: 'Preço', num: true, render: (c) => brl(c.valor_contratado_centavos) }, { titulo: 'Casos', num: true, render: (c) => c.quantidade_casos_contratada || '—' },
        { titulo: 'Vigência', render: (c) => (c.data_inicio ? `${data(c.data_inicio)} a ${c.data_fim ? data(c.data_fim) : 'indeterminado'}` : '—') }, { titulo: 'Status', render: (c) => <Badge status={c.status} /> },
        { titulo: '', render: (c) => <div className="row" style={{ justifyContent: 'flex-end' }}>
          {['SOLICITADO', 'PROPOSTO'].includes(c.status) && <button className="btn sm" onClick={() => setEditar(c)}>{c.status === 'SOLICITADO' ? 'Elaborar proposta' : 'Editar proposta'}</button>}
          {!['SOLICITADO'].includes(c.status) && <button className="btn sm" onClick={() => setVerContrato(c)}>{c.texto_aceito ? 'Ver contrato' : 'Ver minuta'}</button>}
          {c.status === 'ATIVO' && <button className="btn sm perigo" onClick={async () => { const ok = await confirmar({ titulo: 'Encerrar contrato', perigo: true, pedirMotivo: true, mensagem: 'Casos em andamento serão suspensos.' }); if (ok) { await executar('encerrarContrato', { contrato_id: c.id, motivo: ok.motivo }, 'Contrato encerrado'); setR(r + 1); } }}>Encerrar</button>}
        </div> },
      ]} vazio={<Vazio titulo="Nenhum contrato" />} />
      {editar && <FormModal grande titulo={editar.id ? 'Proposta de contrato' : 'Nova proposta'} inicial={editar} onClose={() => { setEditar(null); setFaixasContrato(null); }} campos={campos} botao="Enviar proposta à empresa"
        onSubmit={async (v) => { await hs('salvarContrato', { ...v, id: editar.id, comissao_faixas: faixasContrato || undefined }); setR(r + 1); }}>
        {tabela.data && <ComissaoContrato inicial={editar.comissao_faixas && editar.status !== 'SOLICITADO' ? editar.comissao_faixas : null} padrao={tabela.data.padrao} onChange={setFaixasContrato} />}
      </FormModal>}
      {verContrato && <JanelaContrato contrato={verContrato} onClose={() => setVerContrato(null)} />}
    </div>
  );
}

export function Planos() {
  const [editar, setEditar] = useState(null);
  const [assinar, setAssinar] = useState(false);
  const { executar } = useExecutar();
  const { data: planos, recarregar } = useApi('listarPlanos', {});
  const empresas = useApi('listarEmpresas', { pageSize: 200 });
  return (
    <div className="stack">
      <Cabecalho titulo="Planos e assinaturas" sub="Limites e recursos configuráveis. A cobrança da assinatura é separada dos valores recuperados.">
        {!planos?.length && <button className="btn" onClick={async () => { await executar('seedPlanos', {}, 'Planos padrão criados'); recarregar(); }}>Criar planos padrão</button>}
        <button className="btn" onClick={() => setAssinar(true)}>Registrar assinatura</button>
        <button className="btn prim" onClick={() => setEditar({})}>Novo plano</button>
      </Cabecalho>
      <div className="grid g3">{(planos || []).map((p) => (
        <div key={p.id} className="card stack">
          <div className="row between"><h2 style={{ margin: 0 }}>{p.nome}</h2><Badge status={p.status} /></div>
          <div style={{ fontSize: 22, fontWeight: 700 }}>{brl(p.preco_mensal_centavos)}<span className="small muted">/mês</span></div>
          <div className="small">{p.limite_devedores || '∞'} devedores · {p.limite_usuarios || '∞'} usuários</div>
          <div className="small muted">{(p.funcionalidades || []).map(rotulo).join(', ')}</div>
          <div><button className="btn sm" onClick={() => setEditar({ ...p, funcionalidades: (p.funcionalidades || []).join(', ') })}>Editar</button></div>
        </div>
      ))}</div>
      {editar && <FormModal titulo={editar.id ? 'Editar plano' : 'Novo plano'} inicial={editar} onClose={() => setEditar(null)} campos={[
        { nome: 'nome', rotulo: 'Nome', obrigatorio: true }, { nome: 'preco_mensal_centavos', rotulo: 'Preço mensal', tipo: 'dinheiro', obrigatorio: true },
        { nome: 'limite_devedores', rotulo: 'Limite de devedores (vazio = ilimitado)', tipo: 'numero', min: 1, max: 10000000 }, { nome: 'limite_usuarios', rotulo: 'Limite de usuários', tipo: 'numero', min: 1, max: 100000 },
        { nome: 'funcionalidades', rotulo: 'Recursos (separados por vírgula)', full: true }, { nome: 'ordem', rotulo: 'Ordem de exibição', tipo: 'numero', min: 0, max: 99 },
        { nome: 'status', rotulo: 'Status', tipo: 'select', opcoes: ['ATIVO', 'INATIVO'], padrao: 'ATIVO', semVazio: true },
      ]} onSubmit={async (v) => { await hs('salvarPlano', { ...v, id: editar.id, funcionalidades: String(v.funcionalidades || '').split(',').map((x) => x.trim()).filter(Boolean) }); recarregar(); }} />}
      {assinar && <FormModal titulo="Registrar assinatura" onClose={() => setAssinar(false)} campos={[
        { nome: 'empresa_id', rotulo: 'Empresa', tipo: 'select', obrigatorio: true, full: true, opcoes: (empresas.data?.itens || []).map((e) => ({ valor: e.id, rotulo: e.razao_social })) },
        { nome: 'plano_id', rotulo: 'Plano', tipo: 'select', obrigatorio: true, opcoes: (planos || []).map((p) => ({ valor: p.id, rotulo: `${p.nome} · ${brl(p.preco_mensal_centavos)}` })) },
        { nome: 'valor_contratado_centavos', rotulo: 'Valor contratado (vazio = preço do plano)', tipo: 'dinheiro', permitirZero: true },
        { nome: 'data_inicio', rotulo: 'Início', tipo: 'data', obrigatorio: true, padrao: hojeISO() }, { nome: 'data_vencimento', rotulo: 'Vencimento', tipo: 'data', obrigatorio: true },
        { nome: 'status', rotulo: 'Status', tipo: 'select', opcoes: ['ATIVA', 'TRIAL', 'INADIMPLENTE', 'CANCELADA'], padrao: 'ATIVA', semVazio: true },
      ]} aviso={<div className="aviso info">Registro manual. A integração com gateway de pagamento fica para uma etapa posterior.</div>} onSubmit={async (v) => { await hs('salvarAssinatura', v); }} />}
    </div>
  );
}

export function Auditoria() {
  const [ver, setVer] = useState(null);
  const empresas = useApi('listarEmpresas', { pageSize: 200 });
  return (
    <div className="stack">
      <Cabecalho titulo="Auditoria" sub="Toda criação, alteração, exportação e acesso administrativo fica registrado." />
      <Tabela acao="listarAuditoria" busca={false} pageSize={50} filtros={[
        { nome: 'empresa_id', rotulo: 'Empresa', opcoes: (empresas.data?.itens || []).map((e) => ({ valor: e.id, rotulo: e.razao_social })) },
        { nome: 'acao', rotulo: 'Ação', opcoes: ['ACESSO_ADMINISTRATIVO', 'CONFIRMAR_PAGAMENTO', 'REJEITAR_PAGAMENTO', 'DECIDIR_NEGOCIACAO', 'CONCEDER_AUTORIZACAO', 'REVOGAR_AUTORIZACAO', 'ALTERAR_MODALIDADE', 'ATRIBUIR_CASO', 'EXPORTAR_DADOS', 'ANONIMIZAR_TITULAR', 'ALTERAR_USUARIO', 'ALTERAR_STATUS_EMPRESA', 'ACESSO_DOCUMENTO'] },
        { nome: 'entidade', rotulo: 'Entidade', opcoes: ['Empresa', 'UsuarioPlataforma', 'Devedor', 'Divida', 'CasoCobranca', 'Negociacao', 'Acordo', 'Pagamento', 'AutorizacaoCobranca', 'ContratoServico', 'DocumentoDivida'] },
      ]} colunas={[
        { titulo: 'Data', render: (a) => dataHora(a.data_hora) }, { titulo: 'Usuário', render: (a) => <>{a.usuario_email}<div className="small muted">{rotulo(a.perfil)}</div></> },
        { titulo: 'Ação', render: (a) => rotulo(a.acao) }, { titulo: 'Entidade', campo: 'entidade' }, { titulo: 'Registro', render: (a) => <span className="small muted">{a.registro_id || '—'}</span> },
        { titulo: '', render: (a) => (a.dados_anteriores || a.dados_novos) && <button className="btn sm" onClick={() => setVer(a)}>Detalhes</button> },
      ]} />
      {ver && <Modal titulo={rotulo(ver.acao)} grande onClose={() => setVer(null)}><div className="grid g2">
        <div><h3>Antes</h3><pre className="small" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{ver.dados_anteriores ? JSON.stringify(JSON.parse(ver.dados_anteriores), null, 2) : '—'}</pre></div>
        <div><h3>Depois</h3><pre className="small" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{ver.dados_novos ? JSON.stringify(JSON.parse(ver.dados_novos), null, 2) : '—'}</pre></div>
      </div></Modal>}
    </div>
  );
}


export function TriagemWhatsApp() {
  const [r, setR] = useState(0);
  const [vincular, setVincular] = useState(null);
  const { executar } = useExecutar();
  const casos = useApi('listarCasos', { pageSize: 200 });
  const ativos = (casos.data?.itens || []).filter((c) => !['RECUPERADO_INTEGRALMENTE', 'SEM_SUCESSO'].includes(c.status_operacional));
  return (
    <div className="stack">
      <Cabecalho titulo="WhatsApp sem caso" sub="Mensagens recebidas pelo WhatsApp Business que não puderam ser associadas automaticamente a um caso." />
      <Tabela acao="listarMensagensSemCaso" busca={false} recarregar={r} colunas={[
        { titulo: 'Recebida em', render: (m) => dataHora(m.recebido_em) }, { titulo: 'Número', render: (m) => `+${m.de}` },
        { titulo: 'Mensagem', render: (m) => <span style={{ whiteSpace: 'pre-wrap' }}>{m.texto}</span> },
        { titulo: '', render: (m) => <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button className="btn sm prim" onClick={() => setVincular(m)}>Vincular a um caso</button>
          <button className="btn sm" onClick={async () => { await executar('vincularMensagem', { log_id: m.id, descartar: true }, 'Mensagem descartada'); setR(r + 1); }}>Descartar</button>
        </div> },
      ]} vazio={<Vazio titulo="Nenhuma mensagem pendente">Quando a integração do WhatsApp Business estiver ativa, respostas sem caso identificado aparecem aqui.</Vazio>} />
      {vincular && <FormModal titulo="Vincular mensagem" onClose={() => setVincular(null)} botao="Vincular" campos={[
        { nome: 'caso_id', rotulo: 'Caso', tipo: 'select', obrigatorio: true, full: true, opcoes: ativos.map((c) => ({ valor: c.id, rotulo: `${c.devedor_nome} · ${c.credor} · ${rotulo(c.status_operacional)}` })) },
      ]} aviso={<div className="aviso info">Confira se o número +{vincular.de} pertence ao devedor do caso antes de vincular.</div>}
        onSubmit={async (v) => { await hs('vincularMensagem', { log_id: vincular.id, caso_id: v.caso_id }); setR(r + 1); }} />}
    </div>
  );
}
