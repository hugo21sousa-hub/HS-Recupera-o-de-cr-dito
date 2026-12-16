// Mensalidades: a escola cadastra os clientes e o que cada um paga; o sistema lembra antes do vencimento,
// controla quem pagou e passa os atrasos para a cobrança da Acorly.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { hs } from '../api.js';
import { useSessao } from '../sessao.jsx';
import { Tabela, Badge, Cabecalho, FormModal, useApi, useToast, useConfirm, Carregando, ErroCarga, Abas, Stat, Spinner, useExecutar } from '../ui.jsx';
import { brl, data, dataHora, reaisParaCentavos, centavosParaTexto } from '../format.js';
import { lerPlanilha, planilhaParaCSV } from '../planilha.js';

const SITUACAO = { A_VENCER: 'A vencer', PAGA: 'Paga', ATRASADA: 'Atrasada', COM_ACORLY: 'Com a Acorly', CANCELADA: 'Cancelada' };
const TOM = { A_VENCER: 'EM_ABERTO', PAGA: 'PAGA', ATRASADA: 'REJEITADA', COM_ACORLY: 'AGUARDANDO_OPERADOR', CANCELADA: 'CANCELADA' };
const CANAL = { WHATSAPP_ACORLY: 'WhatsApp (número da Acorly)', WHATSAPP_EMPRESA: 'WhatsApp (seu número)', EMAIL: 'E-mail' };

const CAMPOS_CLIENTE = [
  { nome: 'nome', rotulo: 'Responsável financeiro', obrigatorio: true, full: true, ajuda: 'Quem paga (pai, mãe, aluno maior de idade).' },
  { nome: 'cpf_cnpj', rotulo: 'CPF do responsável', tipo: 'documento', ajuda: 'Necessário para gerar o boleto/Pix pelo Asaas (baixa automática).' },
  { nome: 'whatsapp', rotulo: 'WhatsApp', tipo: 'telefone', obrigatorio: true },
  { nome: 'email', rotulo: 'E-mail', tipo: 'email' },
  { nome: 'descricao', rotulo: 'Descrição', full: true, placeholder: 'Ex.: Mensalidade - Ana (5º ano)', padrao: 'Mensalidade' },
  { nome: 'valor_centavos', rotulo: 'Valor', tipo: 'dinheiro', obrigatorio: true },
  { nome: 'tipo', rotulo: 'Cobrança', tipo: 'select', opcoes: [{ valor: 'RECORRENTE', rotulo: 'Todo mês' }, { valor: 'AVULSA', rotulo: 'Uma vez só' }], padrao: 'RECORRENTE', semVazio: true },
  { nome: 'dia_vencimento', rotulo: 'Dia do vencimento (1 a 28)', tipo: 'numero', mostrarSe: (v) => v.tipo !== 'AVULSA' },
  { nome: 'vencimento', rotulo: 'Vencimento', tipo: 'data', mostrarSe: (v) => v.tipo === 'AVULSA' },
];

export function Mensalidades() {
  const [aba, setAba] = useState('lista');
  const painel = useApi('painelMensalidades');
  const [rec, setRec] = useState(0);
  const atualizar = () => { setRec((x) => x + 1); painel.recarregar(); };
  return (
    <div className="stack">
      <Cabecalho titulo="Mensalidades" sub="Cadastre seus clientes uma vez. A Acorly lembra cada um pelo WhatsApp antes do vencimento, mostra quem pagou e cobra quem atrasar." />
      {painel.carregando && !painel.data ? <Carregando /> : painel.erro ? <ErroCarga erro={painel.erro} onRetry={painel.recarregar} /> : (
        <>
          <Avisos p={painel.data} irPara={setAba} />
          <div className="grid g4">
            <Stat rotulo="A vencer neste mês" valor={brl(painel.data.mes.a_vencer.centavos)} ajuda={`${painel.data.mes.a_vencer.qtd} mensalidade(s)`} />
            <Stat rotulo="Pagas neste mês" valor={brl(painel.data.mes.pagas.centavos)} tom="ok" ajuda={`${painel.data.mes.pagas.qtd} mensalidade(s)`} />
            <Stat rotulo="Atrasadas" valor={brl(painel.data.mes.atrasadas.centavos)} tom={painel.data.mes.atrasadas.qtd ? 'critico' : ''} ajuda={`${painel.data.mes.atrasadas.qtd} mensalidade(s)`} />
            <Stat rotulo="Com a Acorly cobrando" valor={brl(painel.data.mes.com_acorly.centavos)} ajuda={`${painel.data.mes.com_acorly.qtd} mensalidade(s)`} />
          </div>
        </>
      )}
      <Abas abas={[{ id: 'lista', rotulo: 'Mensalidades' }, { id: 'clientes', rotulo: 'Clientes e valores' }, { id: 'extrato', rotulo: 'Baixa pelo extrato' }, { id: 'config', rotulo: 'Configurar' }]} ativa={aba} onChange={setAba} />
      {aba === 'lista' && <Lista rec={rec} aoMudar={atualizar} />}
      {aba === 'clientes' && <Clientes rec={rec} aoMudar={atualizar} />}
      {aba === 'extrato' && <Extrato rec={rec} aoMudar={atualizar} />}
      {aba === 'config' && painel.data && <Configurar p={painel.data} aoMudar={atualizar} />}
    </div>
  );
}

function Avisos({ p, irPara }) {
  const c = p.configuracao;
  if (!c.ativo) return <div className="aviso alerta">Os lembretes automáticos estão <strong>desligados</strong>. <button className="btn sm" onClick={() => irPara('config')}>Ligar em Configurar</button></div>;
  return (
    <>
      {!c.asaas && <div className="aviso">Os pagamentos pelo Pix com a sua chave caem direto no seu banco. Para dar baixa, envie o extrato do banco em <button className="btn sm" onClick={() => irPara('extrato')}>Baixa pelo extrato</button> (o sistema reconhece quem pagou), ou conecte o Asaas para a baixa ser automática.</div>}
      {!c.whatsapp_proprio && !c.whatsapp_acorly && <div className="aviso alerta">Nenhum WhatsApp oficial disponível: os lembretes vão só por e-mail.</div>}
      {p.lembretes_com_falha > 0 && <div className="aviso alerta">{p.lembretes_com_falha} lembrete(s) não puderam ser enviados. Veja a coluna "Lembrete".</div>}
    </>
  );
}

function Lista({ rec, aoMudar }) {
  const { executar } = useExecutar();
  const confirmar = useConfirm();
  const s = useSessao();
  const pode = (p) => (s?.pode ? s.pode(p) : true);
  const [pagar, setPagar] = useState(null);
  const acao = async (fn, ...a) => { await fn(...a); aoMudar(); };
  return (
    <>
      <Tabela acao="listarMensalidades" recarregar={rec}
        filtros={[{ nome: 'status', rotulo: 'Situação', opcoes: Object.entries(SITUACAO).map(([valor, r]) => ({ valor, rotulo: r })) }]}
        vazio={<div className="vazio"><p>Nenhuma mensalidade ainda. Cadastre os clientes em "Clientes e valores".</p></div>}
        colunas={[
          { titulo: 'Vencimento', render: (m) => data(m.vencimento) },
          { titulo: 'Responsável', render: (m) => <><div>{m.devedor_nome}</div><div className="small muted">{m.descricao}</div></> },
          { titulo: 'Valor', num: true, render: (m) => brl(m.valor_centavos) },
          { titulo: 'Situação', render: (m) => <><Badge status={TOM[m.status]}>{SITUACAO[m.status]}</Badge>{m.segurar && <div className="small muted">Segurada</div>}{m.status === 'PAGA' && <div className="small muted">{m.baixa === 'ASAAS' ? 'Baixa automática' : 'Baixa manual'}</div>}{m.passagem_falha && <div className="small" title={m.passagem_falha}>Não passou para a Acorly</div>}</> },
          { titulo: 'Lembrete', render: (m) => (m.lembrete_falha ? <span className="small" title={m.lembrete_falha}>Falhou: {m.lembrete_falha.slice(0, 60)}</span> : m.lembrete_em ? <span className="small">{dataHora(m.lembrete_em)}<br /><span className="muted">{CANAL[m.lembrete_canal] || ''}</span></span> : <span className="small muted">Ainda não</span>) },
          { titulo: '', render: (m) => (
            <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
              {m.link_pagamento && <a className="btn sm" href={m.link_pagamento} target="_blank" rel="noreferrer">Link</a>}
              {['A_VENCER', 'ATRASADA', 'COM_ACORLY'].includes(m.status) && pode('pagamento.confirmar') && <button className="btn sm prim" onClick={() => setPagar(m)}>Pagou</button>}
              {['A_VENCER', 'ATRASADA'].includes(m.status) && pode('interacao.registrar') && <button className="btn sm" onClick={() => acao(executar, 'enviarLembreteMensalidade', { mensalidade_id: m.id }, 'Lembrete enviado')}>Lembrar agora</button>}
              {['A_VENCER', 'ATRASADA'].includes(m.status) && pode('pagamento.confirmar') && <button className="btn sm" title="Segurar: não passar para a cobrança (ex.: negociando direto)" onClick={() => acao(executar, 'segurarMensalidade', { mensalidade_id: m.id, segurar: !m.segurar }, m.segurar ? 'Liberada' : 'Segurada')}>{m.segurar ? 'Liberar' : 'Segurar'}</button>}
              {['A_VENCER', 'ATRASADA'].includes(m.status) && pode('devedor.editar') && <button className="btn sm" onClick={async () => { const r = await confirmar({ titulo: 'Cancelar mensalidade', perigo: true, pedirMotivo: true, botao: 'Cancelar mensalidade', mensagem: `${m.devedor_nome}: ${m.descricao}. Ex.: bolsa, aluno saiu, valor errado.` }); if (r) await acao(executar, 'cancelarMensalidade', { mensalidade_id: m.id, motivo: r.motivo }, 'Mensalidade cancelada'); }}>Cancelar</button>}
              {m.divida_id && <Link className="btn sm" to={`/dividas/${m.divida_id}`}>Dívida</Link>}
            </div>
          ) },
        ]} />
      {pagar && (
        <FormModal titulo={`Dar baixa: ${pagar.devedor_nome}`} campos={[{ nome: 'valor_centavos', rotulo: 'Valor pago', tipo: 'dinheiro', obrigatorio: true }]} inicial={{ valor_centavos: centavosParaTexto(pagar.valor_centavos) }}
          aviso={pagar.status === 'COM_ACORLY' ? 'Esta mensalidade já está com a Acorly: a equipe será avisada para registrar o pagamento no caso.' : null}
          onClose={() => setPagar(null)} botao="Confirmar pagamento"
          onSubmit={async (v) => { await executar('marcarMensalidadePaga', { mensalidade_id: pagar.id, valor_centavos: v.valor_centavos }, 'Baixa registrada'); setPagar(null); aoMudar(); }} />
      )}
    </>
  );
}

// ---------- Clientes ----------
const ALIAS = {
  nome: ['nome', 'responsavel', 'responsavel_financeiro', 'cliente', 'pagador', 'nome_do_responsavel'],
  cpf_cnpj: ['cpf', 'cpf_cnpj', 'cpf_do_responsavel', 'documento', 'cnpj'],
  whatsapp: ['whatsapp', 'celular', 'telefone', 'fone', 'tel', 'whatsapp_do_responsavel'],
  email: ['email', 'e_mail'],
  descricao: ['descricao', 'aluno', 'nome_do_aluno', 'curso', 'turma', 'referencia'],
  valor: ['valor', 'valor_da_mensalidade', 'mensalidade', 'valor_mensal', 'preco'],
  dia_vencimento: ['dia_vencimento', 'dia_do_vencimento', 'dia', 'vence_dia'],
  vencimento: ['vencimento', 'data_vencimento', 'data_de_vencimento'],
};
const achar = (l, campo) => { for (const k of ALIAS[campo]) if (l[k] !== undefined && String(l[k]).trim() !== '') return String(l[k]).trim(); return ''; };
function dataISO(v) {
  if (!v) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
  const m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  if (/^\d{5}$/.test(v)) return new Date(Date.UTC(1899, 11, 30) + Number(v) * 864e5).toISOString().slice(0, 10); // data do Excel
  return v;
}
export function linhasMensalidades(linhas) {
  return linhas.map((l, i) => {
    const valor = reaisParaCentavos(achar(l, 'valor'));
    const dia = achar(l, 'dia_vencimento');
    const venc = achar(l, 'vencimento');
    let descricao = achar(l, 'descricao');
    if (descricao && !/mensalidade|curso|matr[ií]cula/i.test(descricao) && l.aluno) descricao = `Mensalidade - ${descricao}`;
    return {
      linha: i + 2, nome: achar(l, 'nome'), cpf_cnpj: achar(l, 'cpf_cnpj'), whatsapp: achar(l, 'whatsapp'), email: achar(l, 'email'), descricao: descricao || 'Mensalidade',
      valor_centavos: Number.isFinite(valor) ? valor : null,
      ...(dia ? { dia_vencimento: Number(dia) } : venc ? { vencimento: dataISO(venc) } : {}),
    };
  });
}

function Clientes({ rec, aoMudar }) {
  const toast = useToast();
  const { executar } = useExecutar();
  const confirmar = useConfirm();
  const [novo, setNovo] = useState(false);
  const [importando, setImportando] = useState(false);
  const [resultado, setResultado] = useState(null);
  const importar = async (file) => {
    if (!file) return;
    setImportando(true); setResultado(null);
    try {
      const linhas = linhasMensalidades(await lerPlanilha(file)).filter((l) => l.nome || l.whatsapp);
      if (!linhas.length) throw new Error('Não encontrei linhas com responsável e WhatsApp. Confira o cabeçalho da planilha.');
      const r = await hs('importarMensalidades', { linhas });
      setResultado(r); toast.ok(`${r.importadas} cliente(s) importado(s)`); aoMudar();
    } catch (e) { toast.erro(e); } finally { setImportando(false); }
  };
  return (
    <div className="stack">
      <div className="card stack">
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <button className="btn prim" onClick={() => setNovo(true)}>Cadastrar cliente</button>
          <label className="btn">Importar planilha<input type="file" hidden accept=".xlsx,.csv,text/csv" onChange={(e) => importar(e.target.files[0])} /></label>
          <a className="btn" href={`data:text/csv;charset=utf-8,${encodeURIComponent('responsavel;cpf;whatsapp;email;aluno;valor;dia_vencimento\nMaria Souza;123.456.789-09;(71) 98888-7777;maria@email.com;Ana Souza - 5º ano;850,00;10\n')}`} download="modelo-mensalidades-acorly.csv">Baixar modelo</a>
          {importando && <Spinner />}
        </div>
        <p className="small muted">Colunas reconhecidas: responsável, CPF, WhatsApp (ou celular), e-mail, aluno/descrição, valor e dia do vencimento (todo mês) ou data de vencimento (uma vez só). Cada cliente conta no limite de devedores do seu plano.</p>
        {resultado && <div className={`aviso ${resultado.erros.length || resultado.limite ? 'alerta' : 'ok'}`}>{resultado.importadas} importado(s).{resultado.limite && <> {resultado.limite}</>}{resultado.erros.length > 0 && <> {resultado.erros.length} com erro: {resultado.erros.slice(0, 5).map((e) => `linha ${e.linha}: ${e.erro}`).join(' · ')}{resultado.erros.length > 5 ? '…' : ''}</>}</div>}
      </div>
      <Tabela acao="listarContratosMensalidade" recarregar={rec}
        vazio={<div className="vazio"><p>Nenhum cliente com mensalidade todo mês ainda.</p></div>}
        colunas={[
          { titulo: 'Responsável', render: (k) => <><div>{k.devedor_nome}</div><div className="small muted">{k.descricao}</div></> },
          { titulo: 'Valor', num: true, render: (k) => brl(k.valor_centavos) },
          { titulo: 'Vence todo dia', render: (k) => k.dia_vencimento },
          { titulo: 'Situação', render: (k) => <Badge status={k.status === 'ATIVO' ? 'ATIVA' : 'CANCELADA'}>{k.status === 'ATIVO' ? 'Ativa' : 'Encerrada'}</Badge> },
          { titulo: '', render: (k) => k.status === 'ATIVO' && <button className="btn sm" onClick={async () => { if (await confirmar({ titulo: 'Encerrar mensalidade?', mensagem: `${k.devedor_nome}: as próximas mensalidades deixam de ser geradas. As já vencidas continuam.` })) { await executar('encerrarContratoMensalidade', { contrato_id: k.id }, 'Mensalidade encerrada'); aoMudar(); } }}>Encerrar</button> },
        ]} />
      {novo && (
        <FormModal titulo="Cadastrar cliente" grande campos={CAMPOS_CLIENTE} inicial={{ tipo: 'RECORRENTE', descricao: 'Mensalidade', dia_vencimento: '10' }} onClose={() => setNovo(false)}
          onSubmit={async (v) => {
            const { tipo, ...d } = v;
            if (tipo === 'AVULSA') delete d.dia_vencimento; else delete d.vencimento;
            await executar('salvarClienteMensalidade', d, 'Cliente cadastrado'); setNovo(false); aoMudar();
          }} />
      )}
    </div>
  );
}

// ---------- Configurar ----------
/** Lê o arquivo do banco como texto: OFX/CSV em UTF-8 ou no padrão antigo dos bancos (Windows-1252); Excel vira CSV. */
async function textoDoExtrato(file) {
  if (/\.xlsx$/i.test(file.name)) return planilhaParaCSV(file);
  const buf = await file.arrayBuffer();
  const utf8 = new TextDecoder('utf-8').decode(buf);
  return utf8.includes('\uFFFD') ? new TextDecoder('windows-1252').decode(buf) : utf8;
}

function Extrato({ rec, aoMudar }) {
  const toast = useToast();
  const { executar } = useExecutar();
  const [enviando, setEnviando] = useState(false);
  const [r, setR] = useState(null);
  const [rec2, setRec2] = useState(0);
  const enviar = async (file) => {
    if (!file) return;
    setEnviando(true); setR(null);
    try {
      const conteudo = await textoDoExtrato(file);
      setR(await hs('importarExtrato', { conteudo, nome_arquivo: file.name }));
      setRec2((x) => x + 1); aoMudar();
    } catch (e) { toast.erro(e); } finally { setEnviando(false); }
  };
  const feito = () => { setRec2((x) => x + 1); aoMudar(); };
  return (
    <div className="stack">
      <div className="card stack">
        <h2>Dar baixa com o extrato do seu banco</h2>
        <p className="small">Funciona com <strong>qualquer banco</strong>. No internet banking, exporte o extrato do período (de preferência em <strong>OFX</strong>, também chamado "Money" ou "Quicken"; ou em CSV/Excel) e envie aqui. O sistema lê só os créditos e reconhece as mensalidades pagas pelo valor e pelo nome de quem pagou. Quando houver dúvida, você confirma com um clique. Pode enviar o mesmo período de novo: nada é baixado duas vezes.</p>
        <div className="row">
          <label className="btn prim">Enviar extrato<input type="file" hidden accept=".ofx,.csv,.txt,.xlsx" onChange={(e) => { enviar(e.target.files[0]); e.target.value = ''; }} /></label>
          {enviando && <Spinner />}
        </div>
        {r && (
          <div className="stack">
            <div className="grid g4">
              <Stat rotulo="Créditos no extrato" valor={r.creditos} ajuda={r.repetidos ? `${r.repetidos} já enviados antes` : null} />
              <Stat rotulo="Baixas automáticas" valor={r.baixados.length} tom="ok" />
              <Stat rotulo="Para você confirmar" valor={r.sugestoes} tom={r.sugestoes ? 'alerta' : ''} />
              <Stat rotulo="Não são mensalidade" valor={r.sem_par} ajuda="Outras entradas: não mexemos" />
            </div>
            {r.baixados.length > 0 && <div className="aviso ok">Baixadas: {r.baixados.slice(0, 8).map((b) => `${b.nome} (${brl(b.valor_centavos)})`).join(', ')}{r.baixados.length > 8 ? ` e mais ${r.baixados.length - 8}` : ''}.</div>}
          </div>
        )}
      </div>
      <h2>Para confirmar</h2>
      <Tabela acao="conferenciaExtrato" recarregar={rec + rec2} busca={false}
        vazio={<div className="vazio"><p>Nada para confirmar.</p></div>}
        colunas={[
          { titulo: 'Data', render: (l) => data(l.data) },
          { titulo: 'No extrato', render: (l) => <span className="small">{l.descricao || '—'}</span> },
          { titulo: 'Valor', num: true, render: (l) => brl(l.valor_centavos) },
          { titulo: 'É a mensalidade de…', render: (l) => (
            <div className="stack" style={{ gap: 4 }}>
              {l.opcoes.map((o) => <button key={o.id} className="btn sm" onClick={async () => { await executar('confirmarExtrato', { lancamento_id: l.id, mensalidade_id: o.id }, `Baixa: ${o.nome}`); feito(); }}>{o.nome} · venc. {data(o.vencimento)}</button>)}
              <button className="btn sm" onClick={async () => { await executar('ignorarExtrato', { lancamento_id: l.id }, 'Ignorado'); feito(); }}>Não é mensalidade</button>
            </div>
          ) },
        ]} />
    </div>
  );
}

function Configurar({ p, aoMudar }) {
  const c = p.configuracao;
  const { executar, enviando } = useExecutar();
  const confirmar = useConfirm();
  const [dias, setDias] = useState({ antes: c.dias_antes, acorly: c.dias_acorly });
  const [aceite, setAceite] = useState(false);
  const [asaas, setAsaas] = useState({ chave: '', ambiente: 'producao' });
  const [zap, setZap] = useState({ phone_number_id: '', waba_id: '', token: '', modelo: 'lembrete_mensalidade' });
  const [modelo, setModelo] = useState(null);
  const salvar = async (payload, msg) => { await executar('configurarMensalidades', payload, msg); aoMudar(); };
  return (
    <div className="stack">
      <div className="card stack">
        <h2>Lembrete automático</h2>
        <label className="check"><input type="checkbox" checked={c.ativo} onChange={(e) => salvar({ ativo: e.target.checked }, e.target.checked ? 'Lembretes ligados' : 'Lembretes desligados')} /> <span><strong>Mandar o lembrete com o link de pagamento</strong> pelo WhatsApp (ou e-mail, para quem não tem WhatsApp).</span></label>
        <div className="grid g2">
          <div className="campo"><label>Dias antes do vencimento</label><input type="number" min="0" max="10" value={dias.antes} onChange={(e) => setDias((d) => ({ ...d, antes: e.target.value }))} /></div>
          <div className="campo"><label>Dias de atraso para virar cobrança</label><input type="number" min="1" max="90" value={dias.acorly} onChange={(e) => setDias((d) => ({ ...d, acorly: e.target.value }))} /></div>
        </div>
        <div><button className="btn" disabled={enviando} onClick={() => salvar({ dias_antes: Number(dias.antes), dias_acorly: Number(dias.acorly) }, 'Prazos salvos')}>Salvar prazos</button></div>
        <p className="small muted">Pagamento por Pix com a chave da sua empresa: {c.pix_chave ? 'chave cadastrada.' : <>cadastre a chave em <Link to="/configuracoes">Configurações</Link>.</>}</p>
      </div>

      <div className="card stack">
        <h2>Passar os atrasos para a cobrança da Acorly</h2>
        {c.passar_auto ? (
          <>
            <div className="aviso ok">Ligado{c.passar_aceite_nome ? ` por ${c.passar_aceite_nome}` : ''}{c.passar_aceite_em ? ` em ${dataHora(c.passar_aceite_em)}` : ''}. Mensalidades com {c.dias_acorly} dias de atraso passam sozinhas para a equipe Acorly, que cobra em nome da sua empresa.</div>
            <div><button className="btn" onClick={async () => { if (await confirmar({ titulo: 'Desligar a passagem automática?', mensagem: 'Os atrasos continuam virando dívida, mas a Acorly só cobra o que você encaminhar.' })) salvar({ passar_auto: false }, 'Passagem automática desligada'); }}>Desligar</button></div>
          </>
        ) : (
          <>
            <p className="small">{c.texto_passagem}</p>
            <label className="check small"><input type="checkbox" checked={aceite} onChange={(e) => setAceite(e.target.checked)} /> Li e autorizo.</label>
            <div><button className="btn prim" disabled={!aceite || enviando} onClick={() => salvar({ passar_auto: true, aceite: true }, 'Passagem automática ligada')}>Ligar a passagem automática</button></div>
            <p className="small muted">É preciso ter o contrato de cobrança gerenciada aceito em <Link to="/contratos">Contratos</Link> (sem mensalidade: a comissão é só sobre o que for recuperado).</p>
          </>
        )}
      </div>

      <div className="card stack">
        <h2>Baixa automática com o Asaas</h2>
        {c.asaas ? (
          <>
            <div className="aviso ok">Conectado{c.asaas.conta ? `: ${c.asaas.conta}` : ''} ({c.asaas.ambiente === 'producao' ? 'produção' : 'teste'}) desde {dataHora(c.asaas.conectado_em)}. Cada lembrete leva a fatura do Asaas (Pix, boleto ou cartão) e o pagamento cai na sua conta Asaas. Quando a família paga, a baixa é automática.</div>
            <div><button className="btn" onClick={async () => { if (await confirmar({ titulo: 'Desconectar o Asaas?', mensagem: 'Os próximos lembretes usam o Pix com a sua chave, e a baixa volta a ser manual.' })) { await executar('desconectarAsaasEmpresa', {}, 'Asaas desconectado'); aoMudar(); } }}>Desconectar</button></div>
          </>
        ) : (
          <>
            <p className="small">Abra uma conta no Asaas em nome da sua empresa, gere a chave de API em <strong>Integrações → Chaves de API</strong> e cole abaixo. A Acorly guarda a chave cifrada e configura sozinha o aviso de pagamento. O Asaas cobra uma tarifa por cobrança paga (confira a tabela dele).</p>
            <div className="grid g2">
              <div className="campo"><label>Chave de API do Asaas</label><input type="password" autoComplete="off" value={asaas.chave} onChange={(e) => setAsaas((a) => ({ ...a, chave: e.target.value }))} placeholder="$aact_..." /></div>
              <div className="campo"><label>Ambiente</label><select value={asaas.ambiente} onChange={(e) => setAsaas((a) => ({ ...a, ambiente: e.target.value }))}><option value="producao">Produção</option><option value="sandbox">Teste (sandbox)</option></select></div>
            </div>
            <div><button className="btn prim" disabled={!asaas.chave || enviando} onClick={async () => { await executar('conectarAsaasEmpresa', asaas, 'Asaas conectado'); setAsaas({ chave: '', ambiente: 'producao' }); aoMudar(); }}>Conectar o Asaas</button></div>
          </>
        )}
      </div>

      <div className="card stack">
        <h2>WhatsApp oficial da sua escola</h2>
        {c.whatsapp_proprio ? (
          <>
            <div className="aviso ok">Os lembretes saem do seu número {c.whatsapp_proprio.numero}{c.whatsapp_proprio.nome ? ` (${c.whatsapp_proprio.nome})` : ''}, com o modelo "{c.whatsapp_proprio.modelo}". Os custos das mensagens são cobrados pela Meta no seu cartão.</div>
            <div className="row">
              <button className="btn" onClick={async () => setModelo(await executar('modeloLembreteMeta', {}))}>Ver situação do modelo</button>
              <button className="btn" onClick={async () => setModelo(await executar('modeloLembreteMeta', { criar: true }, 'Modelo enviado para aprovação da Meta'))}>Criar o modelo na Meta</button>
              <button className="btn" onClick={async () => { if (await confirmar({ titulo: 'Desconectar o seu número?', mensagem: 'Os lembretes passam a sair pelo número da Acorly, em nome da sua escola.' })) { await executar('desconectarWhatsAppEmpresa', {}, 'Número desconectado'); aoMudar(); } }}>Desconectar</button>
            </div>
            {modelo && <div className="aviso">Modelo "{modelo.nome}": {modelo.status === 'APPROVED' ? 'aprovado pela Meta' : modelo.status === 'NAO_CRIADO' ? 'ainda não criado' : modelo.status === 'REJECTED' ? 'recusado pela Meta' : 'em análise pela Meta'}.</div>}
          </>
        ) : (
          <>
            <p className="small">Enquanto o seu número não estiver conectado, os lembretes saem pelo <strong>número oficial da Acorly</strong>, sempre em nome da sua escola. Para usar o seu próprio número (a Meta cobra as mensagens direto no seu cartão, cerca de R$ 0,05 por lembrete), crie a conta do WhatsApp Business Platform da escola no Gerenciador de Negócios da Meta e preencha:</p>
            <div className="grid g2">
              <div className="campo"><label>ID do número de telefone</label><input value={zap.phone_number_id} onChange={(e) => setZap((z) => ({ ...z, phone_number_id: e.target.value }))} /></div>
              <div className="campo"><label>ID da conta do WhatsApp (WABA)</label><input value={zap.waba_id} onChange={(e) => setZap((z) => ({ ...z, waba_id: e.target.value }))} /></div>
              <div className="campo"><label>Token permanente (usuário do sistema)</label><input type="password" autoComplete="off" value={zap.token} onChange={(e) => setZap((z) => ({ ...z, token: e.target.value }))} /></div>
              <div className="campo"><label>Nome do modelo de lembrete</label><input value={zap.modelo} onChange={(e) => setZap((z) => ({ ...z, modelo: e.target.value }))} /></div>
            </div>
            <div><button className="btn prim" disabled={!zap.phone_number_id || !zap.waba_id || !zap.token || enviando} onClick={async () => { await executar('conectarWhatsAppEmpresa', zap, 'Número conectado'); setZap({ phone_number_id: '', waba_id: '', token: '', modelo: 'lembrete_mensalidade' }); aoMudar(); }}>Conectar o número</button></div>
            <p className="small muted">Texto do lembrete (modelo de Utilidade que a Meta aprova): "{c.corpo_modelo}"</p>
          </>
        )}
      </div>
    </div>
  );
}

export default Mensalidades;
