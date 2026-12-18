import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { hs, auth } from '../api.js';
import { useSessao } from '../sessao.jsx';
import { Tabela, Badge, Cabecalho, FormModal, Modal, useApi, useToast, useConfirm, Carregando, ErroCarga, Vazio, Dl, Abas, useExecutar, Campos, useFormulario, Spinner } from '../ui.jsx';
import { brl, data, dataHora, rotulo, mascaraDoc, pct } from '../format.js';
import { JanelaContrato } from '../contrato.jsx';
import { CAMPOS_EMPRESA } from './acesso.jsx';
import { Seguranca2FA } from './seguranca.jsx';
import { TabelaComissao, EditorFaixas } from './comissao.jsx';
import { rotuloFaixa } from '../../../src/core/comissao.js';
import QRCode from 'qrcode';

export function LinkAcesso({ link, email, onClose, enviado }) {
  const toast = useToast();
  return (
    <Modal titulo="Link de acesso" onClose={onClose} rodape={<button className="btn prim" onClick={onClose}>Concluir</button>}>
      <div className="stack">
        <p>Envie este link para <strong>{email}</strong> (por e-mail, WhatsApp ou outro canal seguro). Com ele, a pessoa define a própria senha. O link vale por 7 dias e só pode ser usado uma vez.</p>
        <div className="row" style={{ flexWrap: 'nowrap' }}><input readOnly value={link} onFocus={(e) => e.target.select()} /><button className="btn" onClick={() => navigator.clipboard.writeText(link).then(() => toast.ok('Link copiado'))}>Copiar</button></div>
        {enviado ? <div className="aviso ok">O link também foi enviado para o e-mail da pessoa.</div> : <div className="aviso info">O envio automático de e-mails não está configurado, por isso o link aparece aqui.</div>}
      </div>
    </Modal>
  );
}

/** Lista e gestão de usuários (empresa ou equipe Acorly interna). */
export function Usuarios({ internos = false }) {
  const s = useSessao();
  const confirmar = useConfirm();
  const { executar } = useExecutar();
  const [novo, setNovo] = useState(false);
  const [editar, setEditar] = useState(null);
  const [link, setLink] = useState(null);
  const [r, setR] = useState(0);
  const perfis = internos ? ['GESTOR_OPERACOES_HS', 'OPERADOR_HS', 'MARKETING_HS', 'SUPERADMIN_HS'] : ['ADMIN_EMPRESA', 'FINANCEIRO_EMPRESA', 'VISUALIZADOR_EMPRESA'];
  const campos = [
    { nome: 'nome', rotulo: 'Nome', obrigatorio: true }, { nome: 'email', rotulo: 'E-mail', tipo: 'email', obrigatorio: true },
    { nome: 'perfil', rotulo: 'Perfil', tipo: 'select', opcoes: perfis, obrigatorio: true, padrao: perfis[1], semVazio: true },
    ...(internos ? [
      { nome: 'capacidade_casos', rotulo: 'Capacidade de casos (operador)', tipo: 'numero', min: 1, max: 1000, padrao: 50, mostrarSe: (v) => v.perfil === 'OPERADOR_HS' },
      { nome: 'alcada_desconto_bps', rotulo: 'Alçada individual de desconto', tipo: 'percentual', padrao: 1000, mostrarSe: (v) => v.perfil === 'OPERADOR_HS', ajuda: 'Acima disso, a proposta vai ao credor mesmo que esteja no limite dele.' },
    ] : []),
  ];
  const alterarStatus = async (u, status) => {
    const ok = await confirmar({ titulo: status === 'ATIVO' ? 'Reativar usuário' : 'Bloquear usuário', perigo: status !== 'ATIVO', mensagem: status === 'ATIVO' ? `${u.nome} voltará a ter acesso.` : `${u.nome} perde o acesso imediatamente.` });
    if (ok) { await executar('alterarUsuario', { usuario_id: u.id, status }, 'Usuário atualizado'); setR(r + 1); }
  };
  const gerarLink = async (u) => { const x = await executar('gerarLinkAcesso', { usuario_id: u.id }); setLink({ ...x, enviado: x.enviado_por_email }); };
  return (
    <div className="stack">
      <Cabecalho titulo={internos ? 'Equipe interna Acorly' : 'Usuários'} sub={internos ? 'Superadmins, gestores de operações e operadores.' : 'Pessoas da sua empresa com acesso à plataforma.'}>
        <button className="btn prim" onClick={() => setNovo(true)}>Convidar usuário</button>
      </Cabecalho>
      {!internos && <div className="aviso info small">Administrador: acesso completo. Financeiro: dívidas, aprovações e confirmação de pagamentos. Visualizador: somente consulta.</div>}
      <Tabela acao="listarUsuarios" payload={{ internos }} recarregar={r} colunas={[
        { titulo: 'Nome', campo: 'nome' }, { titulo: 'E-mail', campo: 'email' }, { titulo: 'Perfil', render: (u) => rotulo(u.perfil) },
        ...(internos ? [{ titulo: 'Capacidade', num: true, render: (u) => (u.perfil === 'OPERADOR_HS' ? u.capacidade_casos : '—') }] : []),
        { titulo: 'Criado em', render: (u) => dataHora(u.data_criacao) }, { titulo: 'Status', render: (u) => <Badge status={u.status} /> },
        { titulo: '', render: (u) => u.id !== s.usuario.id && <div className="row" style={{ justifyContent: 'flex-end' }}>
          {u.status === 'ATIVO' && <button className="btn sm" onClick={() => gerarLink(u)} title="Para primeiro acesso ou senha esquecida">Link de acesso</button>}
          <button className="btn sm" onClick={() => setEditar(u)}>Editar</button>
          {u.status === 'ATIVO' ? <button className="btn sm perigo" onClick={() => alterarStatus(u, 'BLOQUEADO')}>Bloquear</button> : <button className="btn sm" onClick={() => alterarStatus(u, 'ATIVO')}>Reativar</button>}
        </div> },
      ]} />
      {novo && <FormModal titulo="Convidar usuário" campos={campos} onClose={() => setNovo(false)} botao="Convidar"
        onSubmit={async (v) => { const u = await hs('convidarUsuario', v); setR(r + 1); if (u.convite_link) setLink({ link: u.convite_link, email: u.email, enviado: u.convite_enviado_por_email }); }} />}
      {editar && <FormModal titulo={`Editar ${editar.nome}`} inicial={editar} onClose={() => setEditar(null)} campos={campos.filter((c) => c.nome !== 'email').map((c) => (c.mostrarSe ? { ...c, mostrarSe: () => editar.perfil === 'OPERADOR_HS' } : c))}
        onSubmit={async (v) => { await hs('alterarUsuario', { usuario_id: editar.id, ...v, perfil: v.perfil !== editar.perfil ? v.perfil : undefined }); setR(r + 1); }} />}
      {link && <LinkAcesso link={link.link} email={link.email} enviado={link.enviado} onClose={() => setLink(null)} />}
    </div>
  );
}

export function Contratos() {
  const s = useSessao();
  const confirmar = useConfirm();
  const { executar } = useExecutar();
  const [r, setR] = useState(0);
  const [ver, setVer] = useState(null);
  const [params] = useSearchParams();
  const lista = useApi('listarContratos', { pageSize: 50 }, [r]);
  const temAtivo = (lista.data?.itens || []).some((c) => c.status === 'ATIVO' && c.aceite);
  const contratarOnline = async () => { const c = await executar('proporContratoOnline', {}); setR((x) => x + 1); setVer({ c, aceitar: true }); };
  useEffect(() => { if (params.get('contratar') && lista.data && !temAtivo && s.pode('contrato.contratar')) contratarOnline(); }, [lista.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const encerrar = async (c) => {
    const ok = await confirmar({ titulo: 'Encerrar contrato', perigo: true, pedirMotivo: true, botao: 'Encerrar', mensagem: 'Os casos em andamento neste contrato serão suspensos.' });
    if (ok) { await executar('encerrarContrato', { contrato_id: c.id, motivo: ok.motivo }, 'Contrato encerrado'); setR(r + 1); }
  };
  return (
    <div className="stack">
      <Cabecalho titulo="Contratos" sub="Contrato da cobrança pela equipe Acorly (atrasos e dívidas antigas). A assinatura da plataforma fica em Assinatura." />
      {lista.data && !temAtivo && s.pode('contrato.contratar') && (
        <div className="card stack" style={{ gap: 8, borderColor: 'var(--azul)' }}>
          <strong>Contrate a cobrança da Acorly online, em 1 minuto</strong>
          <ul className="small" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6 }}>
            <li>Sem valor fixo: a comissão é só sobre o que for recuperado, conforme o tempo de atraso (10%, 15%, 20% ou 25%).</li>
            <li>Você escolhe o que enviar e define os limites de desconto e parcelamento. O pagamento cai direto na sua conta.</li>
            <li>Vale por 12 meses e pode ser encerrado quando quiser. A Acorly confere cada caso antes do primeiro contato.</li>
          </ul>
          <div><button className="btn prim" onClick={contratarOnline}>Contratar online</button></div>
        </div>
      )}
      <Tabela acao="listarContratos" busca={false} recarregar={r} colunas={[
        { titulo: 'Modalidade', render: (c) => rotulo(c.modalidade) }, { titulo: 'Escopo', render: (c) => rotulo(c.tipo_carteira) },
        { titulo: 'Valor do serviço', num: true, render: (c) => (c.status === 'SOLICITADO' ? 'Aguardando proposta' : brl(c.valor_contratado_centavos)) },
        { titulo: 'Casos', num: true, render: (c) => c.quantidade_casos_contratada || '—' },
        { titulo: 'Comissão', render: (c) => (c.comissao_faixas?.length ? c.comissao_faixas.map((f) => pct(f.bps)).join(' / ') : 'Tabela padrão') },
        { titulo: 'Vigência', render: (c) => (c.data_inicio ? `${data(c.data_inicio)} a ${c.data_fim ? data(c.data_fim) : 'indeterminado'}` : '—') },
        { titulo: 'Aceite', render: (c) => (c.aceite ? dataHora(c.data_aceite) : '—') }, { titulo: 'Status', render: (c) => <Badge status={c.status} /> },
        { titulo: '', render: (c) => <div className="row" style={{ justifyContent: 'flex-end' }}>
          {c.status === 'PROPOSTO' && s.pode('contrato.contratar') && <button className="btn sm prim" onClick={() => setVer({ c, aceitar: true })}>Ler e aceitar</button>}
          {c.status !== 'SOLICITADO' && c.status !== 'PROPOSTO' && <button className="btn sm" onClick={() => setVer({ c })}>Ver contrato</button>}
          {c.status === 'ATIVO' && s.pode('contrato.contratar') && <button className="btn sm perigo" onClick={() => encerrar(c)}>Encerrar</button>}
        </div> },
      ]} vazio={<Vazio titulo="Nenhum contrato ainda">Use o botão "Contratar online" acima.</Vazio>} />
      {ver && <JanelaContrato contrato={ver.c} aceitar={ver.aceitar && s.pode('contrato.contratar')} onClose={() => setVer(null)} onAceito={() => { setR(r + 1); s.recarregar(); }} />}
    </div>
  );
}

export function Assinatura() {
  const s = useSessao();
  const confirmar = useConfirm();
  const { executar, enviando } = useExecutar();
  const { data: d, carregando, erro, recarregar } = useApi('minhaAssinatura', {});
  const assinar = async (p) => {
    const ok = await confirmar({ titulo: `Assinar ${p.nome}`, botao: 'Gerar fatura', mensagem: `A cobrança de ${brl(p.preco_mensal_centavos)}/mês será feita pelo Asaas (Pix, boleto ou cartão). O plano é ativado assim que o pagamento for confirmado.` });
    if (!ok) return;
    const r = await executar('assinarPlano', { plano_id: p.id }, 'Fatura gerada');
    recarregar();
    if (r.fatura_url) window.open(r.fatura_url, '_blank', 'noopener');
  };
  const planos = useApi('listarPlanos', {});
  if (erro) return <ErroCarga erro={erro} onRetry={recarregar} />;
  if (carregando && !d) return <Carregando />;
  return (
    <div className="stack">
      <Cabecalho titulo="Assinatura" sub="Plano da plataforma: mensalidades, lembretes com as mensagens do WhatsApp inclusas e agente de IA. A comissão existe só sobre o que a equipe Acorly recuperar."><a className="btn" href="/manual-acorly.pdf" target="_blank" rel="noreferrer">Baixar o Manual do Cliente</a></Cabecalho>
      <div className="card">
        {d.atual ? <Dl itens={[['Plano', d.plano?.nome], ['Valor mensal', brl(d.atual.valor_contratado_centavos)], ['Início', data(d.atual.data_inicio)], ['Vencimento', data(d.atual.data_vencimento)], ['Limites', `${d.plano?.limite_devedores || '∞'} devedores · ${d.plano?.limite_usuarios || '∞'} usuários`], ['Status', <Badge key="s" status={d.atual.status} />]]} />
          : d.acesso?.modo === 'TESTE'
            ? <Vazio titulo={`Teste grátis até ${data(d.acesso.teste_ate)}`}>Você está usando o Acorly de graça por {d.acesso.dias_teste} dias, com todos os recursos{d.acesso.limites?.devedores ? ` e até ${d.acesso.limites.devedores} clientes cadastrados` : ''}. Escolha um plano abaixo para continuar depois do teste.</Vazio>
            : <Vazio titulo="Nenhuma assinatura ativa">{d.acesso?.modo === 'SOMENTE_LEITURA' ? 'O teste grátis terminou e o acesso está somente para consulta. Escolha um plano abaixo para voltar a cadastrar e editar.' : 'Escolha um plano abaixo para ativar.'}</Vazio>}
      </div>
      <div className="grid g4">
        {(planos.data || []).map((p) => (
          <div key={p.id} className="card stack" style={d.plano?.id === p.id ? { borderColor: 'var(--azul)', borderWidth: 2 } : undefined}>
            <div className="row between"><h2 style={{ margin: 0 }}>{p.nome}</h2>{d.plano?.id === p.id && <Badge status="ATIVO">Seu plano</Badge>}</div>
            <div style={{ fontSize: 24, fontWeight: 700 }}>{brl(p.preco_mensal_centavos)}<span className="small muted">/mês</span></div>
            <div className="small">{p.limite_devedores ? `Até ${p.limite_devedores} clientes cadastrados` : 'Clientes ilimitados'} · {p.limite_usuarios ? `${p.limite_usuarios} usuários` : 'usuários ilimitados'}</div>
            <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{['Mensalidades, contratos e vencimentos', 'Lembretes no WhatsApp oficial da sua empresa', 'Mensagens do WhatsApp inclusas', 'Agente de IA respondendo seus clientes', 'Baixa pelo Asaas ou pelo extrato do banco', 'Cobrança dos atrasos pela Acorly (comissão só sobre o recuperado)'].map((f) => <li key={f}>{f}</li>)}</ul>
            {d.gateway === 'ASAAS' && s.pode('assinatura.gerenciar_propria') && d.plano?.id !== p.id && <button className="btn prim" disabled={enviando} onClick={() => assinar(p)}>{d.atual ? 'Mudar para este plano' : 'Assinar'}</button>}
          </div>
        ))}
      </div>
      {d.pendente && <div className="aviso alerta row between"><span>Fatura do plano <strong>{d.plano_pendente?.nome}</strong> aguardando pagamento.</span>{d.pendente.fatura_url && <a className="btn sm prim" href={d.pendente.fatura_url} target="_blank" rel="noreferrer">Pagar fatura</a>}</div>}
      {d.atual?.status === 'INADIMPLENTE' && <div className="aviso critico row between"><span>Há uma fatura da assinatura em atraso.</span>{d.atual.fatura_url && <a className="btn sm" href={d.atual.fatura_url} target="_blank" rel="noreferrer">Pagar agora</a>}</div>}
      {d.gateway !== 'ASAAS' && <div className="aviso info">O pagamento online da assinatura não está configurado. Para contratar ou mudar de plano, fale com o Acorly.</div>}
    </div>
  );
}

function DadosEmpresa() {
  const s = useSessao();
  const toast = useToast();
  const f = useFormulario(CAMPOS_EMPRESA.filter((c) => c.nome !== 'cnpj'), s.empresa || {});
  const [enviando, setEnviando] = useState(false);
  const pode = s.pode('empresa.editar');
  const salvar = async (e) => {
    e.preventDefault();
    const d = f.validar();
    if (!d) return;
    setEnviando(true);
    try { await hs('atualizarEmpresa', d); await s.recarregar(); toast.ok('Dados atualizados'); } catch (err) { toast.erro(err); } finally { setEnviando(false); }
  };
  return (
    <form className="stack" onSubmit={salvar}>
      <Dl itens={[['CPF/CNPJ', mascaraDoc(s.empresa?.cnpj)], ['Situação', <Badge key="s" status={s.empresa?.status} />], ['Serviço escolhido', rotulo(s.empresa?.modalidade_servico)], ['Termos aceitos em', dataHora(s.empresa?.aceite_termos_em)]]} />
      <fieldset disabled={!pode} style={{ border: 0, padding: 0, margin: 0 }}><Campos campos={CAMPOS_EMPRESA.filter((c) => c.nome !== 'cnpj')} valores={f.valores} setValores={f.setValores} erros={f.erros} /></fieldset>
      {pode && <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn prim" disabled={enviando}>{enviando && <Spinner />}Salvar</button></div>}
    </form>
  );
}

/** Chave Pix da empresa: o sistema gera o Pix de cada parcela de acordo, com o dinheiro direto na conta dela. */
export function RecebimentoPix({ onSalvo } = {}) {
  const s = useSessao();
  const toast = useToast();
  const e = s.empresa || {};
  const pode = s.pode('empresa.editar');
  const [v, setV] = useState({ chave: e.pix_chave || '', nome: e.pix_nome || e.nome_fantasia || e.razao_social || '', cidade: e.pix_cidade || '' });
  const [teste, setTeste] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const salvar = async (ev) => {
    ev.preventDefault();
    setEnviando(true);
    try {
      const r = await hs('salvarRecebimentoPix', v);
      await s.recarregar();
      onSalvo?.();
      if (r.ativo) {
        setTeste({ codigo: r.teste, qr: await QRCode.toDataURL(r.teste, { margin: 1, width: 180, color: { dark: '#001452', light: '#ffffff' } }) });
        toast.ok(r.parcelas_atualizadas ? `Chave salva. Pix gerado em ${r.parcelas_atualizadas} parcela(s) em aberto.` : 'Chave Pix salva');
      } else { setTeste(null); toast.ok('Chave Pix removida'); }
    } catch (err) { toast.erro(err); } finally { setEnviando(false); }
  };
  const set = (k) => (ev) => setV({ ...v, [k]: ev.target.value });
  return (
    <form className="stack" onSubmit={salvar}>
      <p style={{ margin: 0 }}>Com a chave Pix cadastrada, o sistema gera sozinho o <strong>Pix de cada mensalidade e de cada parcela de acordo</strong>: o código copia e cola, o QR Code e uma página de pagamento que o devedor pode imprimir como um boleto. <strong>O dinheiro cai direto na conta da sua empresa</strong>; a Acorly não recebe valores.</p>
      <div className="aviso info small">Depois do pagamento, dê baixa enviando o extrato do banco em Mensalidades → Baixa pelo extrato (o sistema reconhece quem pagou). O identificador (começa com AC) aparece no Pix e ajuda a localizar o pagamento.</div>
      <fieldset disabled={!pode} style={{ border: 0, padding: 0, margin: 0 }}>
        <div className="form-grid">
          <div className="campo"><label>Chave Pix da empresa</label><input value={v.chave} onChange={set('chave')} placeholder="CNPJ, e-mail, celular ou chave aleatória" /><span className="small muted">Use uma chave da conta da empresa (de preferência o CNPJ). Deixe em branco para desligar.</span></div>
          <div className="campo"><label>Nome do recebedor</label><input value={v.nome} onChange={set('nome')} maxLength={60} /><span className="small muted">Aparece no aplicativo do devedor (até 25 letras).</span></div>
          <div className="campo"><label>Cidade da empresa</label><input value={v.cidade} onChange={set('cidade')} maxLength={60} placeholder="Ex.: Salvador" /></div>
        </div>
      </fieldset>
      {pode && <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn prim" disabled={enviando}>{enviando && <Spinner />}Salvar</button></div>}
      {teste && (
        <div className="card row" style={{ gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
          <img src={teste.qr} alt="QR Code de teste" width="140" height="140" />
          <div className="stack" style={{ gap: 6, flex: 1, minWidth: 240 }}>
            <strong>Faça um teste de R$ 0,01</strong>
            <span className="small muted">Pague este QR Code pelo celular e confira se o valor cai na conta da empresa e se o nome do recebedor aparece certo.</span>
            <code className="small" style={{ wordBreak: 'break-all' }}>{teste.codigo}</code>
          </div>
        </div>
      )}
    </form>
  );
}

function Servico() {
  const s = useSessao();
  const { executar } = useExecutar();
  const [tipo, setTipo] = useState('CARTEIRA_SELECIONADA');
  const pedir = async (modalidade_servico) => { await executar('escolherServico', { modalidade_servico, tipo_carteira: modalidade_servico === 'PLATAFORMA' ? undefined : tipo }, 'Solicitação registrada'); s.recarregar(); };
  return (
    <div className="stack">
      <p>Serviço atual: <strong>{rotulo(s.empresa?.modalidade_servico)}</strong></p>
      {s.pode('empresa.editar') && s.empresa?.modalidade_servico === 'PLATAFORMA' && (
        <div className="card stack">
          <h3>Contratar também a cobrança do Acorly</h3>
          <label className="check"><input type="radio" checked={tipo === 'CARTEIRA_SELECIONADA'} onChange={() => setTipo('CARTEIRA_SELECIONADA')} />Por carteira selecionada</label>
          <label className="check"><input type="radio" checked={tipo === 'TODOS_ELEGIVEIS'} onChange={() => setTipo('TODOS_ELEGIVEIS')} />Todos os devedores elegíveis</label>
          <div><a className="btn prim" href="/contratos?contratar=1">Contratar online</a></div>
        </div>
      )}
      <p className="small muted">Casos já encaminhados ao Acorly seguem as regras do contrato; para retirar uma dívida, use "Retirar do Acorly" na tela da dívida.</p>
    </div>
  );
}

function Privacidade() {
  const toast = useToast();
  const s = useSessao();
  const { data: cfg, carregando } = useApi('obterConfiguracoes', {});
  if (carregando && !cfg) return <Carregando />;
  return <PrivacidadeForm cfg={cfg} pode={s.pode('empresa.editar')} toast={toast} />;
}
function PrivacidadeForm({ cfg, pode, toast }) {
  const campos = [
    { nome: 'retencao_meses_apos_quitacao', rotulo: 'Retenção após quitação (meses)', tipo: 'numero', min: 0, max: 240, obrigatorio: true },
    { nome: 'exigir_documento_hs', tipo: 'checkbox', textoCheck: 'Exigir documento anexado para encaminhar dívidas ao Acorly', full: true },
    { nome: 'encarregado_dpo_nome', rotulo: 'Encarregado de dados (DPO)' }, { nome: 'encarregado_dpo_email', rotulo: 'E-mail do encarregado', tipo: 'email' },
  ];
  const f = useFormulario(campos, cfg);
  const salvar = async () => { const d = f.validar(); if (!d) return; try { await hs('salvarPoliticaRetencao', d); toast.ok('Configurações salvas'); } catch (e) { toast.erro(e); } };
  return (
    <div className="stack">
      <fieldset disabled={!pode} style={{ border: 0, padding: 0, margin: 0 }}><Campos campos={campos} valores={f.valores} setValores={f.setValores} erros={f.erros} /></fieldset>
      {pode && <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn prim" onClick={salvar}>Salvar</button></div>}
    </div>
  );
}

function SolicitacoesTitular() {
  const [nova, setNova] = useState(false);
  const [responder, setResponder] = useState(null);
  const [r, setR] = useState(0);
  const devedores = useApi('listarDevedores', { pageSize: 200 });
  return (
    <div className="stack">
      <div className="row between"><p className="muted" style={{ margin: 0 }}>Pedidos de acesso, correção, eliminação e outros direitos (LGPD, art. 18). Prazo de resposta: 15 dias.</p><button className="btn prim" onClick={() => setNova(true)}>Registrar solicitação</button></div>
      <Tabela acao="listarSolicitacoesTitular" busca={false} recarregar={r} colunas={[
        { titulo: 'Abertura', render: (x) => dataHora(x.data_abertura) }, { titulo: 'Titular', render: (x) => (devedores.data?.itens || []).find((d) => d.id === x.devedor_id)?.nome || '—' },
        { titulo: 'Tipo', render: (x) => rotulo(x.tipo) }, { titulo: 'Prazo', render: (x) => data(x.prazo_resposta) }, { titulo: 'Status', render: (x) => <Badge status={x.status} /> },
        { titulo: '', render: (x) => x.status !== 'CONCLUIDA' && <button className="btn sm" onClick={() => setResponder(x)}>Responder</button> },
      ]} vazio={<Vazio titulo="Nenhuma solicitação registrada" />} />
      {nova && <FormModal titulo="Registrar solicitação do titular" onClose={() => setNova(false)} campos={[
        { nome: 'devedor_id', rotulo: 'Titular', tipo: 'select', obrigatorio: true, full: true, opcoes: (devedores.data?.itens || []).map((d) => ({ valor: d.id, rotulo: `${d.nome} · ${mascaraDoc(d.cpf_cnpj)}` })) },
        { nome: 'tipo', rotulo: 'Tipo', tipo: 'select', obrigatorio: true, opcoes: ['ACESSO', 'CORRECAO', 'ELIMINACAO', 'PORTABILIDADE', 'INFORMACAO_COMPARTILHAMENTO', 'OPOSICAO', 'REVOGACAO_CONSENTIMENTO'] },
        { nome: 'canal', rotulo: 'Recebida por', tipo: 'select', opcoes: ['EMAIL', 'TELEFONE', 'WHATSAPP', 'CARTA', 'PRESENCIAL'], padrao: 'EMAIL', semVazio: true },
        { nome: 'descricao', rotulo: 'Descrição', tipo: 'textarea' },
      ]} onSubmit={async (v) => { await hs('registrarSolicitacaoTitular', v); setR(r + 1); }} />}
      {responder && <FormModal titulo="Responder solicitação" onClose={() => setResponder(null)} campos={[
        { nome: 'status', rotulo: 'Situação', tipo: 'select', opcoes: ['EM_ANALISE', 'CONCLUIDA', 'NEGADA_FUNDAMENTADA'], padrao: 'CONCLUIDA', semVazio: true },
        { nome: 'resposta', rotulo: 'Resposta enviada ao titular', tipo: 'textarea', obrigatorio: true },
      ]} aviso={<div className="aviso info">Exportação, correção e anonimização são feitas na tela do devedor.</div>} onSubmit={async (v) => { await hs('responderSolicitacaoTitular', { solicitacao_id: responder.id, ...v }); setR(r + 1); }} />}
    </div>
  );
}

export function Modelos({ global = false }) {
  const [editar, setEditar] = useState(null);
  const { data: lista, recarregar, carregando } = useApi('listarModelosMensagem', {});
  const s = useSessao();
  const meus = (lista || []).filter((m) => (global ? !m.empresa_id : m.empresa_id === s.usuario?.empresa_id || !m.empresa_id));
  const pode = global ? s.pode('config.sistema') : s.pode('empresa.editar');
  return (
    <div className="stack">
      {global && <Cabecalho titulo="Modelos de mensagem" sub="Modelos globais, disponíveis para todos os casos Acorly." />}
      <div className="row between"><p className="muted small" style={{ margin: 0 }}>Variáveis: {'{{nome}} {{credor}} {{valor}} {{vencimento}}'}. Textos com ameaça ou exposição são recusados.</p>{pode && <button className="btn prim" onClick={() => setEditar({})}>Novo modelo</button>}</div>
      {carregando && !lista ? <Carregando /> : meus.length ? (
        <div className="grid g2">{meus.map((m) => (
          <div key={m.id} className="card stack">
            <div className="row between"><strong>{m.nome}</strong><div className="row">{m.aprovado_meta && <Badge status="ATIVA">Aprovado na Meta</Badge>}<Badge status="info">{rotulo(m.canal)}</Badge>{!m.empresa_id && !global && <Badge status="info">Acorly</Badge>}</div></div>
            {m.canal === 'EMAIL' && m.assunto && <div className="small"><strong>Assunto:</strong> {m.assunto}</div>}
            <div className="small" style={{ whiteSpace: 'pre-wrap' }}>{m.conteudo}</div>
            {pode && (global ? !m.empresa_id : !!m.empresa_id) && <div><button className="btn sm" onClick={() => setEditar(m)}>Editar</button></div>}
          </div>
        ))}</div>
      ) : <Vazio titulo="Nenhum modelo" />}
      {editar && <FormModal titulo={editar.id ? 'Editar modelo' : 'Novo modelo'} inicial={editar} onClose={() => setEditar(null)} campos={[
        { nome: 'nome', rotulo: 'Nome', obrigatorio: true }, { nome: 'canal', rotulo: 'Canal', tipo: 'select', opcoes: ['WHATSAPP', 'EMAIL', 'SMS'], padrao: 'WHATSAPP', semVazio: true },
        { nome: 'assunto', rotulo: 'Assunto do e-mail', full: true, mostrarSe: (v) => v.canal === 'EMAIL', padrao: 'Pendência financeira com {{credor}}' },
        { nome: 'conteudo', rotulo: 'Texto', tipo: 'textarea', obrigatorio: true, padrao: 'Olá, {{nome}}! Aqui é da equipe de relacionamento da {{credor}}. Identificamos um valor em aberto de {{valor}}, vencido em {{vencimento}}. Podemos conversar sobre uma condição para regularizar?' },
        { nome: 'status', rotulo: 'Status', tipo: 'select', opcoes: ['ATIVO', 'INATIVO'], padrao: 'ATIVO', semVazio: true },
        ...(global ? [
          { nome: 'nome_template_meta', rotulo: 'Nome do modelo aprovado na Meta (opcional)', ajuda: 'Preencha só se este texto foi aprovado como modelo no WhatsApp Business. As variáveis viram os parâmetros {{1}}, {{2}}… na ordem em que aparecem.' },
          { nome: 'idioma_template', rotulo: 'Idioma do modelo', padrao: 'pt_BR' },
        ] : []),
      ]} onSubmit={async (v) => { await hs('salvarModeloMensagem', { ...v, id: editar.id }); recarregar(); }} />}
    </div>
  );
}

export function Integracoes() {
  const { data: d, carregando } = useApi('statusIntegracoes', {});
  if (carregando && !d) return <Carregando />;
  const itens = [
    ['WhatsApp Business Platform', d.whatsapp_business_api, 'Envio pela API oficial da Meta (modelos aprovados e respostas em até 24 h) e recebimento automático das respostas nos casos Acorly. Quando inativo, o envio é manual pelo link do WhatsApp.'],
    ['E-mail transacional', d.email_transacional, 'Convites, redefinição de senha e notificações por e-mail. Quando inativo, os links de acesso são copiados pelo administrador.'],
    ['Pagamento da assinatura (Asaas)', d.gateway_assinatura, 'Cobrança mensal da assinatura por Pix, boleto ou cartão. Nunca recebe valores de devedores.'],
    ['Assistente de IA', d.assistente_ia, 'Resumo de histórico e sugestões de mensagem (etapa futura).'],
  ];
  return <div className="grid g2">{itens.map(([n, st, desc]) => <div key={n} className="card stack"><div className="row between"><strong>{n}</strong><Badge status={String(st).startsWith('ATIVA') ? 'ATIVA' : 'INATIVO'}>{String(st).startsWith('ATIVA') ? 'Ativa' : 'Indisponível'}</Badge></div><span className="small muted">{desc}</span></div>)}</div>;
}

function RegrasPortal() {
  const s = useSessao();
  const toast = useToast();
  const { data: r, carregando, recarregar } = useApi('regrasPortal', {});
  const [v, setV] = useState(null);
  const [salvando, setSalvando] = useState(false);
  if (carregando && !r) return <Carregando />;
  const val = v || { ativo: r.ativo, desconto: String(r.desconto_bps / 100).replace('.', ','), max: r.max_pagamentos, entrada: String(r.entrada_min_bps / 100).replace('.', ','), parcela: String(r.parcela_min_centavos / 100).replace('.', ',') };
  const set = (k) => (e) => setV({ ...val, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const num = (t) => Number(String(t).replace(/\./g, '').replace(',', '.')) || 0;
  const podeEditar = s.pode('empresa.editar');
  const salvar = async () => {
    setSalvando(true);
    try { await hs('salvarRegrasPortal', { ativo: val.ativo, desconto_bps: Math.round(num(val.desconto) * 100), max_pagamentos: Number(val.max), entrada_min_bps: Math.round(num(val.entrada) * 100), parcela_min_centavos: Math.round(num(val.parcela) * 100) }); toast.ok('Regras do portal salvas'); setV(null); recarregar(); } catch (e) { toast.erro(e); } finally { setSalvando(false); }
  };
  return (
    <div className="stack">
      <p className="muted" style={{ margin: 0 }}>No <strong>portal do devedor</strong>, o próprio devedor vê o débito, escolhe uma condição e fecha o acordo sozinho, pagando com Pix. Aqui você define até onde ele pode ir sem falar com ninguém. Nas cobranças da Acorly, também valem os limites da sua autorização (o que for mais restrito).</p>
      <label className="check"><input type="checkbox" checked={!!val.ativo} disabled={!podeEditar} onChange={set('ativo')} /> Portal do devedor ativo</label>
      <div className="form-grid">
        <div className="campo"><label>Desconto à vista (%)</label><input inputMode="decimal" value={val.desconto} disabled={!podeEditar} onChange={set('desconto')} /><span className="ajuda">0 = sem desconto à vista</span></div>
        <div className="campo"><label>Máximo de pagamentos</label><select value={val.max} disabled={!podeEditar} onChange={set('max')}>{Array.from({ length: 24 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n === 1 ? 'Só à vista' : `até ${n}x (entrada + ${n - 1})`}</option>)}</select></div>
        <div className="campo"><label>Entrada mínima no parcelado (%)</label><input inputMode="decimal" value={val.entrada} disabled={!podeEditar} onChange={set('entrada')} /></div>
        <div className="campo"><label>Parcela mínima (R$)</label><input inputMode="decimal" value={val.parcela} disabled={!podeEditar} onChange={set('parcela')} /></div>
      </div>
      {r.exemplo?.length > 0 && !v && <div className="aviso info small"><strong>Exemplo para uma dívida de R$ 1.000:</strong><ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{r.exemplo.map((x) => <li key={x}>{x}</li>)}</ul></div>}
      {podeEditar && <div><button className="btn prim" disabled={salvando || !v} onClick={salvar}>Salvar regras</button></div>}
    </div>
  );
}

export function Configuracoes() {
  const s = useSessao();
  const [aba, setAba] = useState('empresa');
  return (
    <div className="stack">
      <Cabecalho titulo="Configurações" />
      <div className="card">
        <Abas ativa={aba} onChange={setAba} abas={[
          { id: 'empresa', rotulo: 'Dados da empresa' }, { id: 'servico', rotulo: 'Serviço' }, { id: 'privacidade', rotulo: 'Privacidade e retenção' },
          ...(s.pode('lgpd.atender') ? [{ id: 'titulares', rotulo: 'Solicitações de titulares' }] : []),
          { id: 'pix', rotulo: 'Recebimento (Pix)' }, { id: 'portal', rotulo: 'Portal do devedor' }, { id: 'modelos', rotulo: 'Modelos de mensagem' }, { id: 'integracoes', rotulo: 'Integrações' },
        ]} />
        {aba === 'pix' && <RecebimentoPix />}
        {aba === 'portal' && <RegrasPortal />}
        {aba === 'empresa' && <DadosEmpresa />}
        {aba === 'servico' && <Servico />}
        {aba === 'privacidade' && <Privacidade />}
        {aba === 'titulares' && <SolicitacoesTitular />}
        {aba === 'modelos' && <Modelos />}
        {aba === 'integracoes' && <Integracoes />}
      </div>
    </div>
  );
}

export function MinhaConta() {
  const s = useSessao();
  const toast = useToast();
  const campos = [
    { nome: 'atual', rotulo: 'Senha atual', tipo: 'senha', obrigatorio: true, autoComplete: 'current-password' },
    { nome: 'nova', rotulo: 'Nova senha', tipo: 'senha', obrigatorio: true, autoComplete: 'new-password', ajuda: 'Mínimo de 8 caracteres, com letras e números.' },
    { nome: 'confirmar', rotulo: 'Confirme a nova senha', tipo: 'senha', obrigatorio: true, validar: (v, all) => (v !== all.nova ? 'As senhas não conferem' : null) },
  ];
  const f = useFormulario(campos);
  const salvar = async (e) => { e.preventDefault(); const d = f.validar(); if (!d) return; try { await auth.trocarSenha(d.atual, d.nova); toast.ok('Senha alterada. Outras sessões foram encerradas.'); f.setValores({ atual: '', nova: '', confirmar: '' }); } catch (err) { toast.erro(err); } };
  return (
    <div className="stack" style={{ maxWidth: 640 }}>
      <Cabecalho titulo="Minha conta" />
      <div className="card"><Dl itens={[['Nome', s.usuario?.nome], ['E-mail', s.usuario?.email], ['Perfil', rotulo(s.usuario?.perfil)]]} /></div>
      <Seguranca2FA />
      <form className="card stack" onSubmit={salvar}><h2>Alterar senha</h2><Campos campos={campos.map((c) => ({ ...c, full: true }))} valores={f.valores} setValores={f.setValores} erros={f.erros} /><div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn prim">Alterar senha</button></div></form>
    </div>
  );
}
