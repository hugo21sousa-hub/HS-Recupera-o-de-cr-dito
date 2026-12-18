import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { auth, hs, sair } from '../api.js';
import { useSessao } from '../sessao.jsx';
import { Marca } from '../layout.jsx';
import { VERSAO_TERMOS } from './legal.jsx';
export { Documento } from './legal.jsx';
import { DEMO } from '../api.js';
import { USUARIOS_DEMO, SENHA_DEMO } from '../demo/seed.js';
import { Campos, useFormulario, useToast, Spinner, Carregando, Badge } from '../ui.jsx';
import { registrarVisita } from '../visitas.js';
import { rotulo } from '../format.js';

function TelaAcesso({ children }) {
  return (
    <div className="acesso">
      <div className="lado">
        <Link to="/" aria-label="Ir para o site" style={{ textDecoration: 'none' }}><Marca /></Link>
        <div>
          <h2>Receba em dia, sem correr atrás de ninguém.</h2>
          <ul>
            <li>Cadastre seus clientes e vencimentos uma vez, ou importe a sua planilha.</li>
            <li>Lembrete no WhatsApp oficial da sua empresa e um agente de IA que resolve o pagamento.</li>
            <li>Quem atrasar, a equipe Acorly cobra. O pagamento cai direto na sua conta.</li>
          </ul>
        </div>
        <div className="small">© Acorly · uma plataforma da HS Recuperação de Crédito</div>
      </div>
      <div className="form"><div className="card">{children}</div></div>
    </div>
  );
}

function FormSimples({ campos, botao, onSubmit, rodape }) {
  const f = useFormulario(campos);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState(null);
  const enviar = async (e) => {
    e.preventDefault();
    const d = f.validar();
    if (!d) return;
    setEnviando(true); setErro(null);
    try { await onSubmit(d); } catch (err) { setErro(err.message); } finally { setEnviando(false); }
  };
  return (
    <form onSubmit={enviar} className="stack">
      <Campos campos={campos.map((c) => ({ ...c, full: true }))} valores={f.valores} setValores={f.setValores} erros={f.erros} />
      {erro && <div className="aviso critico" role="alert">{erro}</div>}
      <button className="btn prim" disabled={enviando} style={{ height: 40 }}>{enviando && <Spinner />}{botao}</button>
      {rodape}
    </form>
  );
}

export function Entrar() {
  const s = useSessao();
  const nav = useNavigate();
  const [desafio, setDesafio] = useState(null);
  const entrar = async () => { await s.recarregar(); nav('/'); };
  return (
    <TelaAcesso>
      <div className="stack">
        <Marca escura />
        {!desafio ? (
          <>
            <h1 style={{ marginTop: 12 }}>Entrar</h1>
            {DEMO && (
              <div className="stack">
                <div className="aviso info">Demonstração com dados de exemplo. Escolha um perfil para entrar (senha <strong>{SENHA_DEMO}</strong>).</div>
                <div className="stack" style={{ gap: 6 }}>
                  {USUARIOS_DEMO.map(([email, papel, desc]) => (
                    <button key={email} type="button" className="btn" style={{ height: 'auto', padding: '8px 12px', justifyContent: 'flex-start', textAlign: 'left', whiteSpace: 'normal' }}
                      onClick={async () => { await auth.login(email, SENHA_DEMO); await entrar(); }}>
                      <span><strong>{papel}</strong><br /><span className="small muted">{desc}</span></span>
                    </button>
                  ))}
                </div>
                <p className="small muted" style={{ margin: 0 }}>Ou entre com e-mail e senha:</p>
              </div>
            )}
            <FormSimples botao="Entrar"
              campos={[{ nome: 'email', rotulo: 'E-mail', tipo: 'email', obrigatorio: true, autoComplete: 'username' }, { nome: 'senha', rotulo: 'Senha', tipo: 'senha', obrigatorio: true, autoComplete: 'current-password' }]}
              onSubmit={async (d) => { const r = await auth.login(d.email, d.senha); if (r?.precisa_2fa) setDesafio(r); else await entrar(); }}
              rodape={<p className="small muted"><Link to="/esqueci">Esqueci minha senha</Link> · Empresa nova? <Link to="/cadastro">Crie sua conta</Link></p>} />
          </>
        ) : desafio.metodo === 'email' ? (
          <CodigoPorEmail desafio={desafio} onVoltar={() => setDesafio(null)} onEntrar={entrar} />
        ) : (
          <>
            <h1 style={{ marginTop: 12 }}>Verificação em duas etapas</h1>
            {desafio.aviso && <div className="aviso alerta small">{desafio.aviso}</div>}
            <p className="muted">Digite o código de 6 dígitos do seu aplicativo autenticador. Sem o celular? Use um dos códigos de recuperação.</p>
            <FormSimples botao="Verificar"
              campos={[{ nome: 'codigo', rotulo: 'Código', obrigatorio: true, autoComplete: 'one-time-code', placeholder: '123456' }]}
              onSubmit={async (d) => { await auth.verificar2fa(desafio.desafio, d.codigo); await entrar(); }}
              rodape={<button type="button" className="btn link small" onClick={() => setDesafio(null)}>Voltar</button>} />
          </>
        )}
      </div>
    </TelaAcesso>
  );
}

function CodigoPorEmail({ desafio, onVoltar, onEntrar }) {
  const [espera, setEspera] = useState(60);
  const [aviso, setAviso] = useState(null);
  useEffect(() => { const t = setInterval(() => setEspera((s) => (s > 0 ? s - 1 : 0)), 1000); return () => clearInterval(t); }, []);
  const reenviar = async () => {
    setAviso(null);
    try { await auth.reenviarCodigo(desafio.desafio); setEspera(60); setAviso({ ok: true, msg: 'Enviamos um novo código. O anterior deixou de valer.' }); } catch (e) { setAviso({ ok: false, msg: e.message }); }
  };
  return (
    <>
      <h1 style={{ marginTop: 12 }}>Confirme que é você</h1>
      <p className="muted">Enviamos um código de 6 dígitos para <strong>{desafio.destino}</strong>. Ele vale por 10 minutos. Confira também a caixa de spam.</p>
      <FormSimples botao="Entrar"
        campos={[{ nome: 'codigo', rotulo: 'Código recebido por e-mail', obrigatorio: true, autoComplete: 'one-time-code', placeholder: '123456', validar: (v) => (!/^\s*[A-Za-z0-9-]{6,11}\s*$/.test(v) ? 'Digite os 6 números do e-mail' : null) }]}
        onSubmit={async (d) => { await auth.verificar2fa(desafio.desafio, d.codigo); await onEntrar(); }}
        rodape={<div className="stack" style={{ gap: 6 }}>
          {aviso && <div className={`aviso ${aviso.ok ? 'ok' : 'critico'} small`}>{aviso.msg}</div>}
          <div className="row between small">
            <button type="button" className="btn link" onClick={onVoltar}>Voltar</button>
            <button type="button" className="btn link" disabled={espera > 0} onClick={reenviar}>{espera > 0 ? `Reenviar código em ${espera}s` : 'Reenviar código'}</button>
          </div>
        </div>} />
    </>
  );
}

export function Esqueci() {
  const [r, setR] = useState(null);
  return (
    <TelaAcesso>
      <div className="stack">
        <Marca escura />
        <h1 style={{ marginTop: 12 }}>Esqueci minha senha</h1>
        {!r ? (
          <FormSimples botao="Enviar link"
            campos={[{ nome: 'email', rotulo: 'E-mail cadastrado', tipo: 'email', obrigatorio: true, autoComplete: 'username' }]}
            onSubmit={async (d) => setR(await auth.esqueci(d.email))}
            rodape={<p className="small muted"><Link to="/entrar">Voltar para o login</Link></p>} />
        ) : r.email_disponivel ? (
          <div className="aviso ok">Se o e-mail estiver cadastrado, você receberá um link para criar uma nova senha em instantes. Confira também a caixa de spam.</div>
        ) : (
          <div className="aviso info">O envio de e-mails não está configurado. Peça ao administrador da sua empresa (ou ao Acorly) um novo link de acesso.</div>
        )}
      </div>
    </TelaAcesso>
  );
}

export function Cadastro() {
  const s = useSessao();
  const nav = useNavigate();
  return (
    <TelaAcesso>
      <div className="stack">
        <Marca escura />
        <h1 style={{ marginTop: 12 }}>Criar conta</h1>
        <p className="muted">Crie seu acesso. Em seguida, você cadastra a sua empresa.</p>
        <FormSimples botao="Criar conta"
          campos={[
            { nome: 'nome', rotulo: 'Seu nome', obrigatorio: true, autoComplete: 'name' },
            { nome: 'email', rotulo: 'E-mail', tipo: 'email', obrigatorio: true, autoComplete: 'username' },
            { nome: 'senha', rotulo: 'Senha', tipo: 'senha', obrigatorio: true, autoComplete: 'new-password', ajuda: 'Mínimo de 8 caracteres, com letras e números.' },
          ]}
          onSubmit={async (d) => { await auth.cadastro(d); registrarVisita('CADASTRO', '/cadastro'); await s.recarregar(); nav('/onboarding'); }}
          rodape={<p className="small muted">Já tem conta? <Link to="/entrar">Entrar</Link></p>} />
      </div>
    </TelaAcesso>
  );
}

export function Convite() {
  const { token } = useParams();
  const s = useSessao();
  const nav = useNavigate();
  const [info, setInfo] = useState(undefined);
  useEffect(() => { auth.convite(token).then(setInfo).catch(() => setInfo(null)); }, [token]);
  return (
    <TelaAcesso>
      <div className="stack">
        <Marca escura />
        <h1 style={{ marginTop: 12 }}>Definir senha de acesso</h1>
        {info === undefined ? <Carregando /> : info === null ? <div className="aviso critico">Convite inválido ou expirado. Peça um novo link ao administrador.</div> : (
          <>
            <p className="muted">Acesso para <strong>{info.email}</strong></p>
            <FormSimples botao="Salvar senha e entrar"
              campos={[
                { nome: 'nome', rotulo: 'Seu nome', autoComplete: 'name' },
                { nome: 'senha', rotulo: 'Nova senha', tipo: 'senha', obrigatorio: true, autoComplete: 'new-password', ajuda: 'Mínimo de 8 caracteres, com letras e números.' },
                { nome: 'confirmar', rotulo: 'Confirme a senha', tipo: 'senha', obrigatorio: true, autoComplete: 'new-password', validar: (v, all) => (v !== all.senha ? 'As senhas não conferem' : null) },
              ]}
              onSubmit={async (d) => { await auth.aceitarConvite(token, d.senha, d.nome); await s.recarregar(); nav('/'); }} />
          </>
        )}
      </div>
    </TelaAcesso>
  );
}

const CAMPOS_EMPRESA = [
  { nome: 'razao_social', rotulo: 'Razão social (ou seu nome, se autônomo)', obrigatorio: true },
  { nome: 'nome_fantasia', rotulo: 'Nome fantasia' },
  { nome: 'cnpj', rotulo: 'CNPJ (ou CPF, se você é profissional autônomo)', tipo: 'documento', obrigatorio: true },
  { nome: 'email', rotulo: 'E-mail da empresa', tipo: 'email', obrigatorio: true },
  { nome: 'telefone', rotulo: 'Telefone', tipo: 'telefone', obrigatorio: true },
  { nome: 'responsavel_legal', rotulo: 'Responsável legal', obrigatorio: true },
  { nome: 'endereco', rotulo: 'Endereço completo', obrigatorio: true, full: true },
  { nome: 'contato_nome', rotulo: 'Contato (nome)' },
  { nome: 'contato_telefone', rotulo: 'Contato (telefone)' },
  { nome: 'contato_email', rotulo: 'Contato (e-mail)', tipo: 'email' },
];
export { CAMPOS_EMPRESA };

const CAMPOS_ONB = [...CAMPOS_EMPRESA, { nome: 'admin_nome', rotulo: 'Seu nome (administrador da conta)', obrigatorio: true },
  { nome: 'aceite_termos', tipo: 'checkbox', obrigatorio: true, full: true, textoCheck: <>Li e aceito os <a href="/termos" target="_blank" rel="noreferrer">Termos de Uso</a></> },
  { nome: 'aceite_privacidade', tipo: 'checkbox', obrigatorio: true, full: true, textoCheck: <>Li e aceito a <a href="/privacidade" target="_blank" rel="noreferrer">Política de Privacidade</a></> }];

const SERVICOS = [
  { id: 'PLATAFORMA', titulo: 'A. Quero utilizar a plataforma', texto: 'Sua equipe faz as cobranças pelo sistema. Você paga só a assinatura, sem comissão sobre o que recuperar.' },
  { id: 'HS_GERENCIADA', titulo: 'B. Quero contratar a cobrança do Acorly', texto: 'A equipe Acorly faz contatos e negociações. O devedor paga direto à sua empresa. Exige contrato próprio.' },
  { id: 'AMBOS', titulo: 'Quero os dois', texto: 'Parte das dívidas você cobra; outra parte você encaminha à equipe Acorly.' },
];

export function Onboarding() {
  const s = useSessao();
  const nav = useNavigate();
  const toast = useToast();
  const [servico, setServico] = useState(null);
  const [tipo, setTipo] = useState('CARTEIRA_SELECIONADA');
  const [enviando, setEnviando] = useState(false);
  const f = useFormulario(CAMPOS_ONB, { admin_nome: s.usuario?.nome || s.perfil?.conta?.nome });
  const temEmpresa = !!s.empresa;

  const cadastrar = async (e) => {
    e.preventDefault();
    const d = f.validar();
    if (!d) return;
    setEnviando(true);
    try { await hs('registrarEmpresa', { ...d, versao_termos: VERSAO_TERMOS }); await s.recarregar(); toast.ok('Empresa cadastrada'); } catch (err) { toast.erro(err); } finally { setEnviando(false); }
  };
  const escolher = async () => {
    setEnviando(true);
    try {
      await hs('escolherServico', { modalidade_servico: 'AMBOS', contrato_online: true });
      await s.recarregar();
      toast.ok('Tudo pronto! Comece cadastrando seus clientes.');
      nav('/mensalidades');
    } catch (err) { toast.erro(err); } finally { setEnviando(false); }
  };

  return (
    <div style={{ minHeight: '100%', padding: '32px 16px' }}>
      <div style={{ maxWidth: 860, margin: '0 auto' }} className="stack">
        <div className="row between"><Marca escura /><button className="btn sm" onClick={() => sair()}>Sair</button></div>
        <div className="row small"><Badge status={temEmpresa ? 'CONCLUIDA' : 'PENDENTE'}>1. Empresa</Badge><span className="muted">→</span><Badge status={temEmpresa ? 'PENDENTE' : 'info'}>2. Começar</Badge></div>
        {!temEmpresa ? (
          <form className="card stack" onSubmit={cadastrar}>
            <h1>Cadastro da empresa</h1>
            <p className="muted">Esses dados identificam a sua empresa nas mensagens e nos contratos.</p>
            <Campos campos={CAMPOS_ONB} valores={f.valores} setValores={f.setValores} erros={f.erros} />
            <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn prim" disabled={enviando}>{enviando && <Spinner />}Continuar</button></div>
          </form>
        ) : (
          <div className="card stack">
            <h1>Tudo pronto para começar</h1>
            <p className="muted">No seu teste grátis você usa tudo, com até 100 clientes:</p>
            <ul className="site-check" style={{ margin: 0 }}>
              <li>Clientes, contratos, valores e vencimentos num lugar só (ou importe a sua planilha)</li>
              <li>Lembrete antes do vencimento, com Pix ou boleto: no teste, você envia pelo seu WhatsApp com um clique</li>
              <li>Ao assinar: a equipe Acorly implanta o WhatsApp oficial da sua empresa em até 7 dias, enviando sozinho e com agente de IA respondendo (mensagens inclusas)</li>
              <li>Baixa automática com o Asaas, ou pelo extrato de qualquer banco</li>
              <li>Quem atrasar, a equipe Acorly cobra: você só paga sobre o que for recuperado</li>
            </ul>
            <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn prim" disabled={enviando} onClick={escolher}>{enviando && <Spinner />}Começar</button></div>
            <div className="aviso info small">A Acorly confere os dados da sua empresa antes do primeiro contato de cobrança. Você já pode usar tudo enquanto isso.</div>
          </div>
        )}
      </div>
    </div>
  );
}

