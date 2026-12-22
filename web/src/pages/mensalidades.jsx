// Mensalidades: a escola cadastra os clientes e o que cada um paga; o sistema lembra antes do vencimento,
// controla quem pagou e passa os atrasos para a cobrança da Acorly.
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { hs } from '../api.js';
import { useSessao } from '../sessao.jsx';
import { Tabela, Badge, Cabecalho, FormModal, useApi, useToast, useConfirm, Carregando, ErroCarga, Abas, Stat, Spinner, useExecutar } from '../ui.jsx';
import { brl, data, dataHora, reaisParaCentavos, centavosParaTexto } from '../format.js';
import { lerPlanilha, planilhaParaCSV } from '../planilha.js';
import { WhatsAppOficial } from '../whatsappCliente.jsx';
import { RecebimentoPix } from './gestao.jsx';

const SITUACAO = { A_VENCER: 'A vencer', PAGA: 'Paga', ATRASADA: 'Atrasada', COM_ACORLY: 'Com a Acorly', CANCELADA: 'Cancelada' };
const TOM = { A_VENCER: 'EM_ABERTO', PAGA: 'PAGA', ATRASADA: 'REJEITADA', COM_ACORLY: 'AGUARDANDO_OPERADOR', CANCELADA: 'CANCELADA' };
const CANAL = { WHATSAPP_EMPRESA: 'WhatsApp (seu número oficial)', EMAIL: 'E-mail' };

const CAMPOS_CLIENTE = [
  { nome: 'nome', rotulo: 'Responsável financeiro', obrigatorio: true, full: true, ajuda: 'Quem paga (pai, mãe, aluno maior de idade).' },
  { nome: 'cpf_cnpj', rotulo: 'CPF do responsável', tipo: 'documento', ajuda: 'Necessário para gerar o boleto/Pix pelo Asaas (baixa automática).' },
  { nome: 'whatsapp', rotulo: 'WhatsApp', tipo: 'telefone', obrigatorio: true },
  { nome: 'email', rotulo: 'E-mail', tipo: 'email' },
  { nome: 'descricao', rotulo: 'Descrição', full: true, placeholder: 'Ex.: Mensalidade - Ana (5º ano)', padrao: 'Mensalidade', ajuda: 'Aparece na mensagem para o cliente. Não escreva procedimentos de saúde: nesses casos o lembrete mostra só "Parcela do tratamento".' },
  { nome: 'valor_centavos', rotulo: 'Valor', tipo: 'dinheiro', obrigatorio: true },
  { nome: 'tipo', rotulo: 'Cobrança', tipo: 'select', opcoes: [{ valor: 'RECORRENTE', rotulo: 'Todo mês' }, { valor: 'TRIMESTRAL', rotulo: 'A cada 3 meses (trimestral)' }, { valor: 'SEMESTRAL', rotulo: 'A cada 6 meses (semestral)' }, { valor: 'ANUAL', rotulo: 'Uma vez por ano (anual)' }, { valor: 'AVULSA', rotulo: 'Uma vez só' }], padrao: 'RECORRENTE', semVazio: true },
  { nome: 'dia_vencimento', rotulo: 'Dia do vencimento (1 a 31)', tipo: 'numero', mostrarSe: (v) => v.tipo !== 'AVULSA', ajuda: 'Em meses mais curtos, vence no último dia do mês.' },
  { nome: 'num_parcelas', rotulo: 'Número de parcelas (opcional)', tipo: 'numero', mostrarSe: (v) => v.tipo !== 'AVULSA', ajuda: 'Ex.: 18 para um tratamento em 18x. A mensagem mostra "parcela 3/18" e a cobrança para sozinha no fim. Deixe vazio para cobrar sem data para acabar.' },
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
          <PrimeirosPassos p={painel.data} irPara={setAba} />
          <Avisos p={painel.data} irPara={setAba} aoMudar={atualizar} />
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

/** Lista do que falta para começar a receber; some quando tudo está pronto. */
function PrimeirosPassos({ p, irPara }) {
  const c = p.configuracao;
  const emTeste = useSessao().acesso?.modo === 'TESTE';
  const passos = [
    { ok: p.clientes_cadastrados > 0, t: 'Cadastre ou importe seus clientes', acao: () => irPara('clientes'), b: 'Cadastrar' },
    { ok: c.pix_chave || !!c.asaas, t: 'Cadastre a chave Pix ou conecte o Asaas (o lembrete leva o link de pagamento)', acao: () => irPara('config'), b: 'Configurar' },
    emTeste
      ? { ok: p.lembretes_manuais_enviados > 0 || !!c.whatsapp_proprio, t: 'Envie um lembrete pelo seu WhatsApp, com um clique (no teste é assim; depois da assinatura a Acorly implanta o WhatsApp oficial em até 7 dias)', acao: () => irPara('painel'), b: 'Ver lembretes' }
      : { ok: !!c.whatsapp_proprio, t: 'WhatsApp oficial: a equipe Acorly implanta em até 7 dias após a assinatura (você não precisa fazer nada)', acao: () => irPara('config'), b: 'Ver situação' },
    { ok: c.ativo, t: 'Ligue os lembretes automáticos', acao: () => irPara('config'), b: 'Ligar' },
    { ok: p.contrato_cobranca, t: 'Aceite o contrato de cobrança para a Acorly cobrar quem atrasar', link: '/contratos', b: 'Ver contrato' },
  ];
  const feitos = passos.filter((x) => x.ok).length;
  if (feitos === passos.length) return null;
  return (
    <div className="card stack" style={{ gap: 8 }}>
      <strong>Primeiros passos ({feitos} de {passos.length})</strong>
      {passos.map((x) => (
        <div key={x.t} className="row" style={{ justifyContent: 'space-between', gap: 8, flexWrap: 'nowrap' }}>
          <span className="small" style={{ textDecoration: x.ok ? 'line-through' : 'none', color: x.ok ? 'var(--texto-2)' : undefined }}>{x.ok ? '✓' : '○'} {x.t}</span>
          {!x.ok && (x.link ? <Link className="btn sm" to={x.link}>{x.b}</Link> : <button className="btn sm" onClick={x.acao}>{x.b}</button>)}
        </div>
      ))}
    </div>
  );
}

/** Pergunta se a empresa quer enviar para a equipe Acorly cobrar quem já está em atraso. */
function usePerguntarAtrasadas(aoMudar) {
  const confirmar = useConfirm();
  const toast = useToast();
  const navegar = useNavigate();
  const { executar } = useExecutar();
  return async (qtd, centavos = null) => {
    if (!qtd) return;
    const ok = await confirmar({
      titulo: `${qtd} cliente(s) já está(ão) em atraso`, botao: 'Enviar para a Acorly cobrar',
      mensagem: `${centavos ? `São ${brl(centavos)} vencidos. ` : ''}Quem já está devendo não recebe lembrete: a equipe Acorly cobra em nome da sua empresa, de forma cordial, e o pagamento cai direto na sua conta. Você só paga sobre o que for recuperado.`,
    });
    if (!ok) return;
    try {
      let r;
      try { r = await hs('enviarAtrasadasAcorly', {}); } catch (e) {
        if (e.details?.codigo === 'SEM_CONTRATO' || /contrato de cobrança online/.test(e.message)) {
          if (await confirmar({ titulo: 'Falta aceitar o contrato de cobrança', botao: 'Contratar online', mensagem: 'Para a equipe Acorly cobrar, aceite o contrato online (1 minuto): sem valor fixo, a comissão é só sobre o que for recuperado. Depois é só enviar de novo.' })) navegar('/contratos?contratar=1');
          return;
        }
        toast.erro(e); return;
      }
      toast.ok(`${r.enviadas} mensalidade(s) passaram para a cobrança da Acorly.${r.pagas ? ` ${r.pagas} já constavam como pagas.` : ''}${r.falhas?.length ? ` Algumas não puderam ser enviadas: ${r.falhas.join('; ')}` : ''}`);
    } finally { aoMudar(); }
  };
}

/** Sem o WhatsApp oficial (teste grátis): o cliente manda cada lembrete pelo próprio WhatsApp, com o texto e o link de pagamento prontos. */
function LembretesManuais({ p, aoMudar }) {
  const toast = useToast();
  const [feitos, setFeitos] = useState({});
  const lista = p.lembretes_manuais || [];
  if (p.configuracao.whatsapp_proprio || !lista.length) return null;
  const enviar = async (m) => {
    const janela = window.open('', '_blank'); // abre já no clique, para o navegador não bloquear
    try {
      const r = await hs('lembreteManualMensalidade', { mensalidade_id: m.id });
      if (janela) janela.location.href = r.url; else window.location.href = r.url;
      setFeitos((x) => ({ ...x, [m.id]: true }));
    } catch (e) { janela?.close(); toast.erro(e); }
  };
  return (
    <div className="card stack" style={{ gap: 8 }}>
      <strong>Lembretes para enviar pelo seu WhatsApp ({lista.length})</strong>
      <p className="small muted" style={{ margin: 0 }}>Toque em "Enviar" e o WhatsApp abre com a mensagem e o link de pagamento prontos: é só apertar enviar. Depois da assinatura, a equipe Acorly implanta o WhatsApp oficial da sua empresa em até 7 dias e estes lembretes passam a sair sozinhos.</p>
      {lista.map((m) => (
        <div key={m.id} className="row" style={{ justifyContent: 'space-between', gap: 8, flexWrap: 'nowrap' }}>
          <span className="small">{feitos[m.id] ? '✓ ' : ''}<strong>{m.nome}</strong> · {m.cobrancas > 1 ? `${m.cobrancas} cobranças, ` : ''}{brl(m.valor_centavos)} · {m.status === 'ATRASADA' ? `venceu em ${data(m.vencimento)}` : `vence em ${data(m.vencimento)}`}</span>
          <button className={`btn sm ${feitos[m.id] ? '' : 'prim'}`} onClick={() => enviar(m)}>{feitos[m.id] ? 'Enviar de novo' : 'Enviar'}</button>
        </div>
      ))}
      {Object.keys(feitos).length > 0 && <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn sm" onClick={aoMudar}>Atualizar a lista</button></div>}
    </div>
  );
}

function Avisos({ p, irPara, aoMudar }) {
  const perguntar = usePerguntarAtrasadas(aoMudar);
  const c = p.configuracao;
  const emTeste = useSessao().acesso?.modo === 'TESTE';
  return (
    <>
      {!c.ativo && <div className="aviso alerta">Os lembretes automáticos estão <strong>desligados</strong>. <button className="btn sm" onClick={() => irPara('config')}>Ligar em Configurar</button></div>}
      {c.ativo && !c.asaas && <div className="aviso">Os pagamentos pelo Pix com a sua chave caem direto no seu banco. Para dar baixa, envie o extrato do banco em <button className="btn sm" onClick={() => irPara('extrato')}>Baixa pelo extrato</button> (o sistema reconhece quem pagou), ou conecte o Asaas para a baixa ser automática.</div>}
      {!c.whatsapp_proprio && <div className="aviso">{emTeste ? 'No teste grátis, os lembretes saem pelo WhatsApp da sua empresa com um clique (veja a lista abaixo) e, para quem tem e-mail, também por e-mail. Depois da assinatura, a equipe Acorly implanta o WhatsApp oficial em até 7 dias e eles passam a sair sozinhos, com o agente de IA respondendo.' : 'O WhatsApp oficial da sua empresa ainda não foi conectado: enquanto isso, envie os lembretes pelo seu WhatsApp com um clique (lista abaixo). A equipe Acorly implanta o WhatsApp oficial da sua empresa em até 7 dias após a assinatura; você não precisa configurar nada.'}</div>}
      <LembretesManuais p={p} aoMudar={aoMudar} />
      {p.atrasadas_fora?.qtd > 0 && <div className="aviso alerta"><strong>{p.atrasadas_fora.qtd} mensalidade(s) em atraso</strong> ({brl(p.atrasadas_fora.centavos)}) ainda não estão com a equipe Acorly. <button className="btn sm prim" onClick={() => perguntar(p.atrasadas_fora.qtd, p.atrasadas_fora.centavos)}>Enviar para a Acorly cobrar</button></div>}
      {p.lembretes_com_falha > 0 && <div className="aviso alerta">{p.lembretes_com_falha} lembrete(s) não puderam ser enviados. Veja a coluna "Lembrete".</div>}
    </>
  );
}

function Lista({ rec, aoMudar }) {
  const { executar } = useExecutar();
  const confirmar = useConfirm();
  const s = useSessao();
  const navegar = useNavigate();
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
          { titulo: 'Valor', num: true, render: (m) => <>{brl(m.valor_centavos)}{m.valor_atualizado_centavos > m.valor_centavos && <div className="small muted" title="Com multa e juros até hoje">hoje {brl(m.valor_atualizado_centavos)}</div>}</> },
          { titulo: 'Situação', render: (m) => <><Badge status={TOM[m.status]}>{SITUACAO[m.status]}</Badge>{m.segurar && <div className="small muted">Segurada</div>}{m.status === 'PAGA' && <div className="small muted">{m.baixa === 'ASAAS' ? 'Baixa automática' : 'Baixa manual'}</div>}{m.passagem_falha && <div className="small" title={m.passagem_falha}>Não passou para a Acorly</div>}</> },
          { titulo: 'Lembrete', render: (m) => (m.lembrete_falha ? <span className="small" title={m.lembrete_falha}>Falhou: {m.lembrete_falha.slice(0, 60)}</span> : m.lembrete_canal === 'MANUAL' ? <span className="small">{dataHora(m.lembrete_em)}<br />Pelo seu WhatsApp</span> : m.lembrete_em ? <span className="small">{dataHora(m.lembrete_em)}<br /><span className="muted">{CANAL[m.lembrete_canal] || ''}</span></span> : <span className="small muted">Ainda não</span>) },
          { titulo: '', render: (m) => {
            const aberta = ['A_VENCER', 'ATRASADA'].includes(m.status);
            const opcoes = [
              m.link_pagamento && ['link', 'Abrir link de pagamento'],
              aberta && pode('interacao.registrar') && ['lembrar', 'Lembrar agora'],
              aberta && pode('pagamento.confirmar') && ['segurar', m.segurar ? 'Liberar para a cobrança' : 'Segurar (não cobrar)'],
              aberta && pode('devedor.editar') && ['cancelar', 'Cancelar mensalidade'],
              m.divida_id && ['divida', 'Ver a dívida'],
            ].filter(Boolean);
            const fazer = async (op) => {
              if (op === 'link') window.open(m.link_pagamento, '_blank', 'noopener');
              if (op === 'lembrar') await acao(executar, 'enviarLembreteMensalidade', { mensalidade_id: m.id }, 'Lembrete enviado');
              if (op === 'segurar') await acao(executar, 'segurarMensalidade', { mensalidade_id: m.id, segurar: !m.segurar }, m.segurar ? 'Liberada' : 'Segurada');
              if (op === 'cancelar') { const r = await confirmar({ titulo: 'Cancelar mensalidade', perigo: true, pedirMotivo: true, botao: 'Cancelar mensalidade', mensagem: `${m.devedor_nome}: ${m.descricao}. Ex.: bolsa, aluno saiu, valor errado.` }); if (r) await acao(executar, 'cancelarMensalidade', { mensalidade_id: m.id, motivo: r.motivo }, 'Mensalidade cancelada'); }
              if (op === 'divida') navegar(`/dividas/${m.divida_id}`);
            };
            return (
              <div className="row" style={{ gap: 6, flexWrap: 'nowrap', justifyContent: 'flex-end' }}>
                {['A_VENCER', 'ATRASADA', 'COM_ACORLY'].includes(m.status) && pode('pagamento.confirmar') && <button className="btn sm prim" onClick={() => setPagar(m)}>Pagou</button>}
                {opcoes.length > 0 && <select aria-label="Mais ações" value="" style={{ width: 'auto', minWidth: 90 }} onChange={(ev) => { const op = ev.target.value; ev.target.value = ''; fazer(op); }}><option value="">Mais…</option>{opcoes.map(([v, r]) => <option key={v} value={v}>{r}</option>)}</select>}
              </div>
            );
          } },
        ]} />
      {pagar && (
        <FormModal titulo={`Dar baixa: ${pagar.devedor_nome}`} campos={[{ nome: 'valor_centavos', rotulo: 'Valor pago', tipo: 'dinheiro', obrigatorio: true }]} inicial={{ valor_centavos: centavosParaTexto(pagar.valor_atualizado_centavos || pagar.valor_centavos) }}
          aviso={pagar.status === 'COM_ACORLY' ? 'Esta mensalidade já está com a Acorly: a equipe será avisada para registrar o pagamento no caso.' : null}
          onClose={() => setPagar(null)} botao="Confirmar pagamento"
          onSubmit={async (v) => { await executar('marcarMensalidadePaga', { mensalidade_id: pagar.id, valor_centavos: v.valor_centavos }, 'Baixa registrada'); setPagar(null); aoMudar(); }} />
      )}
    </>
  );
}

// ---------- Clientes ----------
const PERIODO = { RECORRENTE: 1, TRIMESTRAL: 3, SEMESTRAL: 6, ANUAL: 12 };
const NOME_PERIODO = { 1: 'todo mês', 2: 'a cada 2 meses', 3: 'a cada 3 meses', 6: 'a cada 6 meses', 12: 'uma vez por ano' };
function periodoDaPlanilha(v) {
  const t = String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (!t) return 1;
  if (/^\d+$/.test(t)) return Number(t);
  if (/trimes/.test(t)) return 3; if (/semes/.test(t)) return 6; if (/anu/.test(t)) return 12; if (/bimes/.test(t)) return 2;
  return 1;
}
const ALIAS = {
  nome: ['nome', 'responsavel', 'responsavel_financeiro', 'cliente', 'pagador', 'nome_do_responsavel'],
  cpf_cnpj: ['cpf', 'cpf_cnpj', 'cpf_do_responsavel', 'documento', 'cnpj'],
  whatsapp: ['whatsapp', 'celular', 'telefone', 'fone', 'tel', 'whatsapp_do_responsavel'],
  email: ['email', 'e_mail'],
  descricao: ['descricao', 'aluno', 'nome_do_aluno', 'curso', 'turma', 'referencia'],
  valor: ['valor', 'valor_da_mensalidade', 'mensalidade', 'valor_mensal', 'preco'],
  dia_vencimento: ['dia_vencimento', 'dia_do_vencimento', 'dia', 'vence_dia'],
  vencimento: ['vencimento', 'data_vencimento', 'data_de_vencimento'],
  periodicidade: ['periodicidade', 'frequencia', 'plano_periodo', 'recorrencia'],
  parcelas: ['parcelas', 'num_parcelas', 'numero_de_parcelas', 'qtd_parcelas', 'quantidade_de_parcelas'],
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
      ...(dia ? { dia_vencimento: Number(dia), periodicidade_meses: periodoDaPlanilha(achar(l, 'periodicidade')), ...(/^\d+$/.test(achar(l, 'parcelas')) ? { num_parcelas: Number(achar(l, 'parcelas')) } : {}) } : venc ? { vencimento: dataISO(venc) } : {}),
    };
  });
}

function Clientes({ rec, aoMudar }) {
  const toast = useToast();
  const perguntar = usePerguntarAtrasadas(aoMudar);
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
      setResultado(r); toast.ok(`${r.importadas} cobrança(s) importada(s)${r.ja_existiam ? `; ${r.ja_existiam} já estavam cadastradas e não foram duplicadas` : ''}`); aoMudar(); await perguntar(r.em_atraso, r.em_atraso_centavos);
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
        <p className="small muted">Colunas reconhecidas: responsável, CPF, WhatsApp (ou celular), e-mail, aluno/descrição, valor, dia do vencimento (cobrança recorrente) ou data de vencimento (uma vez só) e, se quiser, periodicidade (mensal, trimestral, semestral ou anual) e número de parcelas. Pode enviar a mesma planilha de novo: o que já está cadastrado não é duplicado. Cada cliente conta no limite de clientes cadastrados do seu plano.</p>
        {resultado && <div className={`aviso ${resultado.erros.length || resultado.limite ? 'alerta' : 'ok'}`}>{resultado.importadas} importado(s).{resultado.ja_existiam ? ` ${resultado.ja_existiam} já existiam (não duplicadas).` : ''}{resultado.limite && <> {resultado.limite}</>}{resultado.erros.length > 0 && <> {resultado.erros.length} com erro: {resultado.erros.slice(0, 5).map((e) => `linha ${e.linha}: ${e.erro}`).join(' · ')}{resultado.erros.length > 5 ? '…' : ''}</>}</div>}
      </div>
      <Tabela acao="listarContratosMensalidade" recarregar={rec}
        vazio={<div className="vazio"><p>Nenhum cliente com mensalidade todo mês ainda.</p></div>}
        colunas={[
          { titulo: 'Responsável', render: (k) => <><div>{k.devedor_nome}</div><div className="small muted">{k.descricao}</div></> },
          { titulo: 'Valor', num: true, render: (k) => brl(k.valor_centavos) },
          { titulo: 'Vencimento', render: (k) => `dia ${k.dia_vencimento}, ${NOME_PERIODO[k.periodicidade_meses || 1] || 'todo mês'}${k.total_parcelas ? ` · ${k.total_parcelas} parcelas` : ''}` },
          { titulo: 'Situação', render: (k) => <Badge status={k.status === 'ATIVO' ? 'ATIVA' : 'CANCELADA'}>{k.status === 'ATIVO' ? 'Ativa' : 'Encerrada'}</Badge> },
          { titulo: '', render: (k) => k.status === 'ATIVO' && <button className="btn sm" onClick={async () => { if (await confirmar({ titulo: 'Encerrar mensalidade?', mensagem: `${k.devedor_nome}: as próximas mensalidades deixam de ser geradas. As já vencidas continuam.` })) { await executar('encerrarContratoMensalidade', { contrato_id: k.id }, 'Mensalidade encerrada'); aoMudar(); } }}>Encerrar</button> },
        ]} />
      {novo && (
        <FormModal titulo="Cadastrar cliente" grande campos={CAMPOS_CLIENTE} inicial={{ tipo: 'RECORRENTE', descricao: 'Mensalidade', dia_vencimento: '10' }} onClose={() => setNovo(false)}
          onSubmit={async (v) => {
            const { tipo, ...d } = v;
            if (tipo === 'AVULSA') { delete d.dia_vencimento; delete d.num_parcelas; } else { delete d.vencimento; d.periodicidade_meses = PERIODO[tipo] || 1; if (d.num_parcelas === '' || d.num_parcelas === undefined || d.num_parcelas === null) delete d.num_parcelas; else d.num_parcelas = Number(d.num_parcelas); }
            const r = await executar('salvarClienteMensalidade', d, 'Cliente cadastrado'); setNovo(false); aoMudar(); await perguntar(r.em_atraso, r.mensalidade?.valor_centavos);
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
              {l.outras?.length > 0 && <select defaultValue="" onChange={async (ev) => { if (!ev.target.value) return; await executar('confirmarExtrato', { lancamento_id: l.id, mensalidade_id: ev.target.value }, 'Baixa registrada'); feito(); }}><option value="">Outra mensalidade de {brl(l.valor_centavos)}…</option>{l.outras.map((o) => <option key={o.id} value={o.id}>{o.nome} · venc. {data(o.vencimento)}</option>)}</select>}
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
  const pct = (bps) => (bps ? String(bps / 100).replace('.', ',') : '');
  const bps = (t) => { const v = Number(String(t || '0').replace(',', '.')); return Number.isFinite(v) ? Math.round(v * 100) : NaN; };
  const [enc, setEnc] = useState({ multa: pct(c.multa_bps), juros: pct(c.juros_mes_bps) });
  const [asaas, setAsaas] = useState({ chave: '', ambiente: 'producao' });
  const salvar = async (payload, msg) => { await executar('configurarMensalidades', payload, msg); aoMudar(); };
  return (
    <div className="stack">
      <div className="card stack">
        <h2>Lembrete automático</h2>
        <label className="check"><input type="checkbox" checked={c.ativo} onChange={(e) => salvar({ ativo: e.target.checked }, e.target.checked ? 'Lembretes ligados' : 'Lembretes desligados')} /> <span><strong>Mandar o lembrete com o link de pagamento</strong> pelo WhatsApp (ou e-mail, para quem não tem WhatsApp).</span></label>
        <label className="check"><input type="checkbox" checked={!!c.descricao_generica} onChange={(e) => salvar({ descricao_generica: e.target.checked }, e.target.checked ? 'O lembrete não vai mostrar a descrição' : 'O lembrete volta a mostrar a descrição')} /> <span><strong>Não mostrar a descrição no lembrete</strong> (recomendado para clínicas e áreas de saúde): a mensagem diz só "Parcela do tratamento". Termos de saúde já são escondidos automaticamente.</span></label>
        <div className="grid g2">
          <div className="campo"><label>Dias antes do vencimento</label><input type="number" min="0" max="10" value={dias.antes} onChange={(e) => setDias((d) => ({ ...d, antes: e.target.value }))} /></div>
          <div className="campo"><label>Dias de atraso para virar cobrança</label><input type="number" min="1" max="90" value={dias.acorly} onChange={(e) => setDias((d) => ({ ...d, acorly: e.target.value }))} /></div>
        </div>
        <div><button className="btn" disabled={enviando} onClick={() => salvar({ dias_antes: Number(dias.antes), dias_acorly: Number(dias.acorly) }, 'Prazos salvos')}>Salvar prazos</button></div>
        {c.pix_chave
          ? <p className="small muted">Pagamento por Pix com a chave da sua empresa: chave cadastrada (para trocar, vá em <Link to="/configuracoes">Configurações</Link>).</p>
          : !c.asaas && <div className="card stack" style={{ padding: 14 }}><strong>Chave Pix da empresa (o lembrete leva o link de pagamento)</strong><RecebimentoPix onSalvo={aoMudar} /></div>}
      </div>

      <div className="card stack">
        <h2>Multa e juros por atraso</h2>
        <p className="small muted">Desligados quando vazios. Com eles, a mensalidade vencida aparece com o valor atualizado na página de pagamento, no Pix, no lembrete e na passagem para a cobrança (a diferença entra como encargos da dívida). Condomínio e relação de consumo: multa de até 2%. Juros de até 1% ao mês, calculados por dia de atraso.</p>
        <div className="grid g2">
          <div className="campo"><label>Multa (%)</label><input inputMode="decimal" placeholder="ex.: 2" value={enc.multa} onChange={(e) => setEnc((d) => ({ ...d, multa: e.target.value }))} /></div>
          <div className="campo"><label>Juros ao mês (%)</label><input inputMode="decimal" placeholder="ex.: 1" value={enc.juros} onChange={(e) => setEnc((d) => ({ ...d, juros: e.target.value }))} /></div>
        </div>
        {(c.multa_bps > 0 || c.juros_mes_bps > 0) && <p className="small">Exemplo: {brl(62000)} com 30 dias de atraso fica {brl(62000 + Math.round(62000 * (c.multa_bps || 0) / 10000) + Math.round(62000 * (c.juros_mes_bps || 0) * 30 / 300000))}.</p>}
        <div><button className="btn" disabled={enviando} onClick={() => salvar({ multa_bps: bps(enc.multa), juros_mes_bps: bps(enc.juros) }, 'Multa e juros salvos')}>Salvar multa e juros</button></div>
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
        <WhatsAppOficial />
      </div>
    </div>
  );
}

export default Mensalidades;
