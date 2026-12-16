import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { aplicarSeo, paginaPublica } from '../src/server/seo.js';
import { SEGMENTOS_SITE } from '../src/core/segmentos.js';
import { criarApp } from '../src/server/app.js';
import { envBanco } from './helpers.js';

const INDEX = '<!doctype html><html><head><title>Acorly | Recuperação de crédito</title>'
  + '<meta name="description" content="x" /><link rel="canonical" href="https://acorly.com.br/" />'
  + '<meta property="og:title" content="x" /><meta property="og:description" content="x" /><meta property="og:url" content="https://acorly.com.br/" />'
  + '</head><body><div id="root"></div></body></html>';

test('páginas de segmento: título, descrição, canonical e texto dentro de #root', () => {
  for (const s of SEGMENTOS_SITE) {
    const h = aplicarSeo(INDEX, `/${s.slug}`);
    assert.ok(h.includes(`<title>${s.titulo}</title>`), s.slug);
    assert.ok(h.includes(`<link rel="canonical" href="https://acorly.com.br/${s.slug}" />`), s.slug);
    assert.ok(h.includes(`<meta property="og:url" content="https://acorly.com.br/${s.slug}" />`), s.slug);
    assert.match(h, /<div id="root"><main>.*<h1>.+<\/h1>.*<\/main><\/div>/s);
    assert.ok(h.includes(`/diagnostico?segmento=${s.segmento}`), s.slug);
    assert.ok(s.titulo.length <= 70 && s.descricao.length <= 170, `${s.slug}: título ou descrição longos demais para o Google`);
  }
});

test('home e diagnóstico ganham texto; páginas sem conteúdo próprio ficam iguais', () => {
  assert.match(aplicarSeo(INDEX, '/'), /<h1>Recupere o que é seu/);
  assert.ok(aplicarSeo(INDEX, '/').includes('href="/escolas"'));
  assert.match(aplicarSeo(INDEX, '/diagnostico/'), /<h1>Diagnóstico gratuito/);
  for (const c of ['/entrar', '/painel', '/pagar/abc', '/escolasx']) assert.equal(aplicarSeo(INDEX, c), INDEX, c);
  assert.equal(paginaPublica('/hs'), null);
});

test('texto com caracteres especiais é escapado e "$" não vira padrão de substituição', () => {
  const h = aplicarSeo(INDEX.replace('content="x" /><link', 'content="R$ 1" /><link'), '/escolas');
  assert.ok(!h.includes('<script'));
  assert.ok(!/\$[12&`']/.test(h.replace(/R\$ /g, '')));
});

let app, base, dir;
before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'hs-seo-'));
  mkdirSync(join(dir, 'web'));
  writeFileSync(join(dir, 'web', 'index.html'), INDEX);
  app = criarApp({ dataDir: dir, urlBase: 'http://teste', webDir: join(dir, 'web'), env: envBanco() });
  await new Promise((ok) => app.server.listen(0, ok));
  base = `http://127.0.0.1:${app.server.address().port}`;
});
after(async () => { app.server.close(); await app.banco.fechar(); rmSync(dir, { recursive: true, force: true }); });

test('o servidor entrega a página de segmento com o HTML pronto', async () => {
  const r = await fetch(`${base}/condominios`);
  assert.equal(r.status, 200);
  const h = await r.text();
  assert.ok(h.includes('<title>Cobrança de taxa condominial em atraso | Acorly</title>'));
  assert.match(h, /<h1>Menos inadimplência no condomínio/);
  assert.equal(await (await fetch(`${base}/entrar`)).text(), INDEX);
});
