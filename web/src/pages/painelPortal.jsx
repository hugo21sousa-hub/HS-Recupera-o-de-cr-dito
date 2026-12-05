// Painel do superadmin: uso do portal do devedor (link enviado pela equipe e acesso pelo site /negociar).
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Cabecalho, useApi, Carregando, ErroCarga, Vazio, Stat, Badge } from '../ui.jsx';
import { brl, dataHora, pct } from '../format.js';

const PERIODOS = [[7, '7 dias'], [30, '30 dias'], [90, '90 dias'], [365, '12 meses']];
const STATUS = { ATIVO: ['PENDENTE', 'Em dia / aguardando'], CUMPRIDO: ['ATIVA', 'Cumprido'], ROMPIDO: ['REJEITADO', 'Rompido'], CANCELADO: ['CANCELADA', 'Cancelado'] };
const COR_ACESSO = '#6f95ff';
const COR_ACORDO = '#16a34a';
const diaCurto = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

function Grafico({ serie }) {
  const max = Math.max(1, ...serie.map((d) => d.acessos));
  const passo = serie.length > 60 ? 30 : serie.length > 14 ? 7 : 1;
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: serie.length > 60 ? 1 : 3, height: 140, borderBottom: '1px solid var(--borda)' }} role="img" aria-label="Acessos e acordos por dia">
        {serie.map((d) => (
          <div key={d.dia} title={`${diaCurto(d.dia)}: ${d.acessos} acesso(s), ${d.acordos} acordo(s)`} style={{ flex: 1, display: 'flex', alignItems: 'flex-end', gap: 1, height: '100%' }}>
            <div style={{ flex: 1, height: `${(d.acessos / max) * 100}%`, minHeight: d.acessos ? 3 : 0, background: COR_ACESSO, borderRadius: '3px 3px 0 0' }} />
            <div style={{ flex: 1, height: `${(d.acordos / max) * 100}%`, minHeight: d.acordos ? 3 : 0, background: COR_ACORDO, borderRadius: '3px 3px 0 0' }} />
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: serie.length > 60 ? 1 : 3 }} className="small muted">
        {serie.map((d, i) => <div key={d.dia} style={{ flex: 1, textAlign: 'center', whiteSpace: 'nowrap', overflow: 'visible' }}>{(serie.length - 1 - i) % passo === 0 ? diaCurto(d.dia) : ''}</div>)}
      </div>
      <div className="small muted" style={{ display: 'flex', gap: 16, marginTop: 8 }}>
        <span><span style={{ display: 'inline-block', width: 10, height: 10, background: COR_ACESSO, borderRadius: 2, marginRight: 6 }} />Acessos ao portal</span>
        <span><span style={{ display: 'inline-block', width: 10, height: 10, background: COR_ACORDO, borderRadius: 2, marginRight: 6 }} />Acordos fechados</span>
      </div>
    </div>
  );
}

export function PainelPortal() {
  const [dias, setDias] = useState(30);
  const { data: d, carregando, erro, recarregar } = useApi('painelPortal', { dias }, [dias]);
  if (erro) return <ErroCarga erro={erro} onRetry={recarregar} />;
  if (!d) return <Carregando linhas={8} />;
  const funil = [
    ['Links enviados pela equipe', d.links_gerados],
    ['Consultas no site (/negociar)', d.buscas_site, d.buscas_site ? `${d.buscas_encontradas} encontraram débito` : null],
    ['Devedores que entraram no portal', d.devedores_acessaram, `${d.acessos_link} pelo link · ${d.acessos_site} pelo site`],
    ['Acordos fechados sozinhos', d.acordos, d.acordos ? `${d.acordos_site} vieram do site` : null],
  ];
  const maxFunil = Math.max(1, ...funil.map((f) => f[1]));
  return (
    <div className="stack">
      <Cabecalho titulo="Portal do devedor" sub={`Uso do autoatendimento em todas as empresas: link enviado pela equipe e acesso pelo site (acorly.com.br/negociar). Atualizado em ${dataHora(d.gerado_em)}.`}>
        <select aria-label="Período" value={dias} onChange={(e) => setDias(Number(e.target.value))} style={{ width: 'auto' }}>
          {PERIODOS.map(([v, r]) => <option key={v} value={v}>Últimos {r}</option>)}
        </select>
        <button className="btn" onClick={recarregar} disabled={carregando}>Atualizar</button>
        <a className="btn" href="/negociar" target="_blank" rel="noreferrer">Abrir página do site</a>
      </Cabecalho>

      <div className="grid g4">
        <Stat rotulo="Acordos pelo portal" valor={d.acordos} ajuda={d.participacao_bps == null ? 'Nenhum acordo no período' : `${pct(d.participacao_bps)} de todos os ${d.acordos_total_periodo} acordos do período`} tom={d.acordos ? 'ok' : undefined} />
        <Stat rotulo="Valor acordado" valor={brl(d.valor_acordado_centavos)} ajuda={d.ticket_medio_centavos ? `Ticket médio ${brl(d.ticket_medio_centavos)}` : 'Soma dos acordos fechados pelo devedor'} />
        <Stat rotulo="Já recebido" valor={brl(d.recebido_centavos)} ajuda="Pagamentos desses acordos confirmados pelo credor" tom={d.recebido_centavos ? 'ok' : undefined} />
        <Stat rotulo="Conversão" valor={d.conversao_bps == null ? '—' : pct(d.conversao_bps)} ajuda={`De ${d.devedores_acessaram} devedor(es) que entraram, quantos fecharam`} />
      </div>

      <div className="grid g2">
        <div className="card stack">
          <h2>Funil</h2>
          {funil.map(([r, v, extra]) => (
            <div key={r}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><span>{r}</span><strong>{v}</strong></div>
              <div style={{ height: 8, background: 'var(--fundo, #f1f4fa)', borderRadius: 4, marginTop: 4 }}><div style={{ height: '100%', width: `${(v / maxFunil) * 100}%`, background: 'var(--azul, #0043ff)', borderRadius: 4 }} /></div>
              {extra && <div className="small muted" style={{ marginTop: 2 }}>{extra}</div>}
            </div>
          ))}
          {d.buscas_site > d.buscas_encontradas && <p className="small muted" style={{ margin: 0 }}>{d.buscas_site - d.buscas_encontradas} consulta(s) no site sem resultado: CPF/celular digitado errado, devedor sem cobrança aberta ou empresa com o portal desligado.</p>}
        </div>
        <div className="card stack">
          <h2>Por dia</h2>
          <Grafico serie={d.serie} />
        </div>
      </div>

      <div className="card">
        <h2>Por empresa</h2>
        {d.por_empresa.length ? (
          <div style={{ overflowX: 'auto' }}><table>
            <thead><tr><th>Empresa</th><th>Portal</th><th className="num">Links enviados</th><th className="num">Acessos</th><th className="num">Acordos</th><th className="num">Valor acordado</th><th className="num">Recebido</th></tr></thead>
            <tbody>{d.por_empresa.map((e) => (
              <tr key={e.empresa_id}><td>{e.empresa}</td><td>{e.portal_ativo ? <Badge status="ATIVA">Ligado</Badge> : <Badge status="CANCELADA">Desligado</Badge>}</td>
                <td className="num">{e.links}</td><td className="num">{e.acessos}</td><td className="num">{e.acordos}</td><td className="num">{brl(e.valor_centavos)}</td><td className="num">{brl(e.recebido_centavos)}</td></tr>
            ))}</tbody>
          </table></div>
        ) : <Vazio titulo="Nenhum uso do portal no período">Envie o link pelo botão "Portal do devedor" no caso ou divulgue acorly.com.br/negociar.</Vazio>}
        {d.portal_desligado.length > 0 && <p className="small muted" style={{ marginBottom: 0 }}>Portal desligado em: {d.portal_desligado.join(', ')}.</p>}
      </div>

      <div className="card">
        <h2>Últimos acordos fechados pelo devedor</h2>
        {d.ultimos.length ? (
          <div style={{ overflowX: 'auto' }}><table>
            <thead><tr><th>Quando</th><th>Empresa</th><th>Devedor</th><th>Como chegou</th><th className="num">Pagamentos</th><th className="num">Valor</th><th className="num">Recebido</th><th>Situação</th><th /></tr></thead>
            <tbody>{d.ultimos.map((a) => (
              <tr key={a.acordo_id}>
                <td>{dataHora(a.quando)}</td><td>{a.empresa}</td><td>{a.devedor}</td>
                <td>{a.origem === 'SITE' ? <Badge status="info">Site</Badge> : <Badge status="ATIVA">Link</Badge>}</td>
                <td className="num">{a.pagamentos === 1 ? 'À vista' : `${a.pagamentos}x`}</td><td className="num">{brl(a.valor_centavos)}</td><td className="num">{brl(a.recebido_centavos)}</td>
                <td><Badge status={(STATUS[a.status] || ['PENDENTE'])[0]}>{(STATUS[a.status] || [null, a.status])[1]}</Badge></td>
                <td className="right">{a.modalidade === 'HS_GERENCIADA' && <Link className="btn sm" to={`/casos/${a.caso_id}`}>Abrir caso</Link>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : <Vazio titulo="Nenhum acordo pelo portal no período" />}
      </div>
    </div>
  );
}
