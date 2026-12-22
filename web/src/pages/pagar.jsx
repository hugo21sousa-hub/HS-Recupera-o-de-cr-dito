// Página pública de pagamento de uma parcela: Pix (QR Code e copia e cola) gerado com a chave do credor.
// Funciona como um "boleto Pix": pode ser impressa ou salva em PDF. Não mostra dados pessoais do devedor.
import { Ic } from '../icones.jsx';
import { Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { brl, data } from '../format.js';

export function PagarPix() {
  const { token } = useParams();
  const [d, setD] = useState(null);
  const [erro, setErro] = useState(null);
  const [qr, setQr] = useState('');
  const [copiado, setCopiado] = useState(false);
  useEffect(() => {
    fetch(`/api/publico/pagar/${encodeURIComponent(token)}`, { credentials: 'omit' })
      .then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok || !j.ok) throw new Error(j.error || 'Link de pagamento inválido.'); setD(j.data); })
      .catch((e) => setErro(e.message));
  }, [token]);
  useEffect(() => {
    if (d?.pix_copia_cola) QRCode.toDataURL(d.pix_copia_cola, { margin: 1, width: 260, errorCorrectionLevel: 'M', color: { dark: '#001452', light: '#ffffff' } }).then(setQr).catch(() => setQr(''));
  }, [d]);
  const copiar = async () => {
    try { await navigator.clipboard.writeText(d.pix_copia_cola); setCopiado(true); setTimeout(() => setCopiado(false), 2500); } catch { window.prompt('Copie o código Pix:', d.pix_copia_cola); }
  };
  if (erro) return <div className="pagar"><div className="pagar-cartao"><h1>Link de pagamento inválido</h1><p className="muted">Confira se o link está completo ou peça um novo a quem enviou a cobrança.</p></div></div>;
  if (!d) return <div className="pagar"><div className="pagar-cartao"><p className="muted">Carregando…</p></div></div>;
  return (
    <div className="pagar">
      <div className="pagar-cartao">
        <div className="pagar-topo">
          <div><span className="pagar-rotulo">Pagamento para</span><strong className="pagar-credor">{d.credor}</strong>{d.cnpj && <span className="small muted">{d.razao_social} · CNPJ {d.cnpj}</span>}</div>
          <span className="pagar-selo">Pix</span>
        </div>
        <div className="pagar-valores">
          <div><span className="pagar-rotulo">Referente a</span><strong>{d.itens?.length > 1 ? `${d.itens.length} cobranças` : d.descricao}</strong></div>
          <div><span className="pagar-rotulo">Vencimento</span><strong>{data(d.vencimento)}</strong></div>
          <div><span className="pagar-rotulo">{d.multa_centavos || d.juros_centavos ? `Valor para pagar hoje (${data(d.data_calculo)})` : 'Valor'}</span><strong className="pagar-valor">{brl(d.itens?.length > 1 ? d.total_centavos : d.valor_centavos)}</strong></div>
        </div>
        {!(d.itens?.length > 1) && (d.multa_centavos > 0 || d.juros_centavos > 0) && (
          <p className="small muted">Valor original {brl(d.valor_original_centavos)}{d.multa_centavos > 0 ? ` + multa ${brl(d.multa_centavos)}` : ''}{d.juros_centavos > 0 ? ` + juros ${brl(d.juros_centavos)} (${d.dias_atraso} dia${d.dias_atraso > 1 ? 's' : ''} de atraso)` : ''}. O código Pix abaixo já está no valor atualizado de hoje.</p>
        )}
        {d.situacao === 'PAGA' && <div className="aviso ok">Esta parcela já consta como paga. Obrigado!</div>}
        {d.situacao === 'CANCELADA' && <div className="aviso alerta">Esta cobrança não está mais disponível. Fale com {d.credor}.</div>}
        {d.situacao === 'EXPIRADA' && <div className="aviso alerta">O prazo deste link terminou. Peça um novo a {d.credor}{d.contato ? ` (${d.contato})` : ''}.</div>}
        {d.situacao === 'ABERTA' && d.itens?.length > 1 && (
          <div className="stack" style={{ gap: 10 }}>
            <div className="aviso small">São {d.itens.length} cobranças com o mesmo vencimento, total de <strong>{brl(d.total_centavos)}</strong>. Pague cada uma com o seu código Pix (ou link) abaixo.</div>
            {d.itens.map((it, i) => (
              <div key={i} className="pagar-codigo">
                <span className="pagar-rotulo">{it.descricao} · {brl(it.valor_centavos)}{it.valor_centavos > it.valor_original_centavos ? ` (original ${brl(it.valor_original_centavos)} + multa e juros)` : ''}</span>
                {it.pix_copia_cola ? <><code>{it.pix_copia_cola}</code><div className="row pagar-acoes"><button className="btn prim" onClick={async () => { try { await navigator.clipboard.writeText(it.pix_copia_cola); setCopiado(i); setTimeout(() => setCopiado(false), 2500); } catch { window.prompt('Copie o código Pix:', it.pix_copia_cola); } }}>{copiado === i ? 'Código copiado' : 'Copiar código Pix'}</button></div></>
                  : it.link ? <a className="btn prim" href={it.link} target="_blank" rel="noreferrer">Pagar com Pix ou boleto</a> : <span className="small muted">Fale com {d.credor} para pagar.</span>}
              </div>
            ))}
          </div>
        )}
        {d.situacao === 'ABERTA' && !(d.itens?.length > 1) && d.pix_copia_cola && (
          <>
            <div className="pagar-pix">
              {qr && <img src={qr} alt="QR Code do Pix" width="220" height="220" />}
              <ol className="small">
                <li>Abra o aplicativo do seu banco e escolha <strong>Pix</strong>.</li>
                <li>Leia o QR Code ou use <strong>Pix Copia e Cola</strong> com o código abaixo.</li>
                <li>Confira o valor e o recebedor (<strong>{d.credor}</strong>) e confirme.</li>
              </ol>
            </div>
            <div className="pagar-codigo"><code>{d.pix_copia_cola}</code></div>
            <div className="row pagar-acoes">
              <button className="btn prim" onClick={copiar}>{copiado ? <><Ic i={Check} /> Código copiado</> : 'Copiar código Pix'}</button>
              <button className="btn" onClick={() => window.print()}>Imprimir ou salvar em PDF</button>
            </div>
          </>
        )}
        {d.situacao === 'ABERTA' && !d.pix_copia_cola && d.linha_digitavel && <div className="pagar-codigo"><span className="pagar-rotulo">Linha digitável do boleto</span><code>{d.linha_digitavel}</code></div>}
        <p className="small muted pagar-rodape">O pagamento vai direto para a conta de {d.credor}.{d.txid && !(d.itens?.length > 1) ? ` Identificador: ${d.txid}.` : ''} Depois de pagar, se puder, envie o comprovante a quem fez a cobrança.</p>
      </div>
      <p className="small muted pagar-marca">Cobrança organizada pela plataforma Acorly · acorly.com.br</p>
    </div>
  );
}
