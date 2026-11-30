// Iconografia da Acorly: ícones flat de traço (Lucide), na cor do texto ou nas cores da marca.
// Use <Ic i={Phone} /> dentro de botões e textos, e <IconeChip i={Handshake} /> em títulos de grupos.
export function Ic({ i: Icone, size = 16, cor, className = '', titulo, ...resto }) {
  return <Icone size={size} strokeWidth={1.85} className={`ic ${className}`} style={cor ? { color: cor } : undefined} aria-hidden={titulo ? undefined : true} aria-label={titulo} role={titulo ? 'img' : undefined} {...resto} />;
}

/** Ícone num quadrado arredondado com fundo claro (títulos de grupo, etapas do funil). tom: azul | ok | alerta | critico | neutro */
export function IconeChip({ i, tom = 'azul', size = 15 }) {
  return <span className={`ic-chip ic-chip-${tom}`} aria-hidden="true"><Ic i={i} size={size} /></span>;
}

/** Ponto de destaque (ex.: está na lista de hoje). */
export const Ponto = ({ cor = 'var(--critico)', titulo }) => <span className="ic-ponto" style={{ background: cor }} title={titulo} role={titulo ? 'img' : undefined} aria-label={titulo} />;
