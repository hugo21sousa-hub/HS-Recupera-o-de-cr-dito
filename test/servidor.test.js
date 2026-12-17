import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { criarApp } from '../src/server/app.js';
import { cnpj, envBanco } from './helpers.js';

let app, base, dir;
before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'hs-srv-'));
  app = criarApp({ dataDir: dir, urlBase: 'http://teste', webDir: join(dir, 'web'), env: envBanco() });
  await new Promise((ok) => app.server.listen(0, ok));
  base = `http://127.0.0.1:${app.server.address().port}`;
});
after(async () => { app.server.close(); await app.banco.fechar(); rmSync(dir, { recursive: true, force: true }); });

function cliente() {
  let cookie = '';
  const req = async (method, path, body, headers = {}) => {
    const r = await fetch(base + path, {
      method, headers: { 'X-HS': '1', ...(body !== undefined && !(body instanceof Uint8Array) ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers },
      body: body === undefined ? undefined : body instanceof Uint8Array ? body : JSON.stringify(body),
    });
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0].endsWith('=') ? '' : sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    return { status: r.status, body: ct.includes('json') ? await r.json() : await r.text(), headers: r.headers };
  };
  return { req, rpc: (action, payload) => req('POST', '/api/rpc', { action, payload }), get cookie() { return cookie; } };
}

test('cadastro, login, sessão, CSRF e bloqueio por tentativas', async () => {
  const c = cliente();
  assert.equal((await c.req('POST', '/api/auth/cadastro', { email: 'dono@empresa.com', senha: 'curta' })).status, 422);
  const r = await c.req('POST', '/api/auth/cadastro', { email: 'Dono@Empresa.com', senha: 'senhaForte1', nome: 'Dono' });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
  const perfil = await c.rpc('meuPerfil');
  assert.equal(perfil.body.data.precisa_onboarding, true);
  // sem cabeçalho anti-CSRF é recusado
  const semHeader = await fetch(base + '/api/rpc', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: c.cookie }, body: '{"action":"meuPerfil"}' });
  assert.equal(semHeader.status, 403);
  // onboarding cria a empresa
  const emp = await c.rpc('registrarEmpresa', { razao_social: 'Empresa Teste', cnpj: cnpj(9), email: 'a@b.com', telefone: '1133334444', endereco: 'Rua 1', responsavel_legal: 'X', aceite_termos: true, aceite_privacidade: true });
  assert.equal(emp.status, 200, JSON.stringify(emp.body));
  await c.req('POST', '/api/auth/logout', {});
  assert.equal((await c.rpc('meuPerfil')).status, 401);
  assert.equal((await c.req('POST', '/api/auth/login', { email: 'dono@empresa.com', senha: 'errada123' })).status, 401);
  assert.equal((await c.req('POST', '/api/auth/login', { email: 'dono@empresa.com', senha: 'senhaForte1' })).status, 200);
  assert.equal((await c.rpc('meuPerfil')).body.data.usuario.perfil, 'ADMIN_EMPRESA');
  const x = cliente();
  for (let i = 0; i < 5; i++) await x.req('POST', '/api/auth/login', { email: 'dono@empresa.com', senha: 'errada' + i });
  assert.match((await x.req('POST', '/api/auth/login', { email: 'dono@empresa.com', senha: 'senhaForte1' })).body.error, /Muitas tentativas/);
});

test('convite por link define senha; e-mail convidado não pode ser tomado por cadastro público', async () => {
  const admin = cliente();
  await admin.req('POST', '/api/auth/cadastro', { email: 'adm2@empresa.com', senha: 'senhaForte1' });
  await admin.rpc('registrarEmpresa', { razao_social: 'Outra', cnpj: cnpj(10), email: 'o@b.com', telefone: '1133334444', endereco: 'Rua 1', responsavel_legal: 'X', aceite_termos: true, aceite_privacidade: true });
  const conv = await admin.rpc('convidarUsuario', { nome: 'Fin', email: 'fin@empresa.com', perfil: 'FINANCEIRO_EMPRESA' });
  assert.match(conv.body.data.convite_link, /^http:\/\/teste\/convite\//);
  const token = conv.body.data.convite_link.split('/').pop();
  const intruso = cliente();
  assert.equal((await intruso.req('POST', '/api/auth/cadastro', { email: 'fin@empresa.com', senha: 'senhaForte1' })).status, 422);
  const fin = cliente();
  assert.equal((await fin.req('GET', `/api/auth/convite/${token}`)).body.data.email, 'fin@empresa.com');
  assert.equal((await fin.req('POST', '/api/auth/convite', { token, senha: 'outraSenha9' })).status, 200);
  assert.equal((await fin.rpc('meuPerfil')).body.data.usuario.perfil, 'FINANCEIRO_EMPRESA');
  assert.equal((await fin.req('POST', '/api/auth/convite', { token, senha: 'outraSenha9' })).status, 422, 'convite é de uso único');
});

test('upload privado, vínculo ao documento e link assinado temporário', async () => {
  const c = cliente();
  await c.req('POST', '/api/auth/login', { email: 'adm2@empresa.com', senha: 'senhaForte1' });
  await app.exclusivo(async () => { const e = (await app.db.Empresa.filter({ razao_social: 'Outra' }))[0]; await app.db.Empresa.update(e.id, { status: 'ATIVA' }); });
  const dev = await c.rpc('salvarDevedor', { nome: 'Fulano', tipo_pessoa: 'PF', cpf_cnpj: '52998224725', whatsapp: '11999990000' });
  const div = await c.rpc('salvarDivida', { devedor_id: dev.body.data.id, valor_original_centavos: 1000, data_vencimento: '2026-01-10' });
  const falso = await c.req('POST', '/api/upload', new TextEncoder().encode('não sou pdf'), { 'Content-Type': 'application/pdf', 'X-Filename': 'x.pdf' });
  assert.equal(falso.status, 422);
  const up = await c.req('POST', '/api/upload', new TextEncoder().encode('%PDF-1.4 teste'), { 'Content-Type': 'application/pdf', 'X-Filename': encodeURIComponent('nota fiscal.pdf') });
  assert.equal(up.status, 200);
  const file_uri = up.body.data.file_uri;
  const anexo = await c.rpc('anexarDocumento', { divida_id: div.body.data.id, file_uri, nome_arquivo: 'nf.pdf' });
  assert.equal(anexo.status, 200);
  assert.equal((await c.rpc('anexarDocumento', { divida_id: div.body.data.id, file_uri })).status, 422, 'arquivo não pode ser reutilizado');
  const url = (await c.rpc('urlDocumento', { documento_id: anexo.body.data.id })).body.data.url;
  const arq = await fetch(base + url);
  assert.equal(arq.status, 200);
  assert.equal(await arq.text(), '%PDF-1.4 teste');
  assert.match(arq.headers.get('content-security-policy'), /sandbox/);
  const adulterado = await fetch(base + url.replace(/sig=(.)/, (_, c) => `sig=${c === 'A' ? 'B' : 'A'}`));
  assert.equal(adulterado.status, 404);
  // anônimo não envia arquivos
  assert.equal((await cliente().req('POST', '/api/upload', new TextEncoder().encode('%PDF-'), { 'Content-Type': 'application/pdf' })).status, 401);
});

test('falha numa ação desfaz todas as gravações dela (transação)', async () => {
  const antes = await app.exclusivo(() => app.db.HistoricoAuditoria.filter({}));
  const r = await app.exclusivo(async () => {
    await app.db.HistoricoAuditoria.create({ acao: 'TESTE', data_hora: 'x' });
    return { status: 422, __rollback: true };
  });
  assert.equal(r.status, 422);
  const depois = await app.exclusivo(() => app.db.HistoricoAuditoria.filter({}));
  assert.equal(depois.length, antes.length);
  await assert.rejects(app.exclusivo(async () => { await app.db.Notificacao.create({ usuario_id: 'u', titulo: 't' }); throw new Error('boom'); }));
  assert.equal((await app.exclusivo(() => app.db.Notificacao.filter({ usuario_id: 'u' }))).length, 0);
});

test('atrás do proxy, o limite de tentativas é por IP real do cliente', async () => {
  const d = mkdtempSync(join(tmpdir(), 'hs-px-'));
  const a = criarApp({ dataDir: d, webDir: join(d, 'web'), confiarProxy: true, env: envBanco() });
  await new Promise((ok) => a.server.listen(0, ok));
  const url = `http://127.0.0.1:${a.server.address().port}/api/auth/login`;
  const tentar = (ip) => fetch(url, { method: 'POST', headers: { 'X-HS': '1', 'Content-Type': 'application/json', 'X-Forwarded-For': ip }, body: '{"email":"x@x.com","senha":"errada1"}' });
  for (let i = 0; i < 21; i++) await tentar('203.0.113.7');
  assert.equal((await tentar('203.0.113.7')).status, 429);
  assert.equal((await tentar('198.51.100.9')).status, 401, 'outro cliente não é bloqueado');
  a.server.close(); await a.banco.fechar(); rmSync(d, { recursive: true, force: true });
});

test('site público: planos ativos sem login e sem dados internos', async () => {
  await app.exclusivo(async () => { if (!(await app.db.Plano.filter({})).length) await app.db.Plano.create({ nome: 'HS ESSENCIAL', preco_mensal_centavos: 4990, status: 'ATIVO', ordem: 1, limite_devedores: 200, funcionalidades: ['devedores'] }); await app.db.Plano.create({ nome: 'OCULTO', preco_mensal_centavos: 1, status: 'INATIVO' }); });
  const r = await fetch(base + '/api/publico');
  const j = await r.json();
  assert.equal(r.status, 200);
  assert.ok(j.data.planos.some((p) => p.nome === 'HS ESSENCIAL'));
  assert.ok(!j.data.planos.some((p) => p.nome === 'OCULTO'));
  assert.equal(j.data.planos[0].id, undefined, 'não expõe ids');
});

test('primeiro acesso: links gerados em reinícios seguidos continuam válidos até um ser usado', async () => {
  const d = mkdtempSync(join(tmpdir(), 'hs-pa-'));
  const env = { ...envBanco(), SUPERADMIN_EMAIL: 'boot@hs.com' };
  const a = criarApp({ dataDir: d, webDir: join(d, 'web'), env });
  const l1 = await a.primeiroAcesso();
  const l2 = await a.primeiroAcesso(); // simula reinício
  const l3 = await a.primeiroAcesso();
  assert.ok(l1 && l2 && l3 && l1 !== l2);
  await new Promise((ok) => a.server.listen(0, ok));
  const b = `http://127.0.0.1:${a.server.address().port}`;
  const tok = (l) => l.split('/').pop();
  assert.equal((await fetch(`${b}/api/auth/convite/${tok(l1)}`)).status, 200, 'o link mais antigo ainda vale');
  const r = await fetch(`${b}/api/auth/convite`, { method: 'POST', headers: { 'X-HS': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ token: tok(l2), senha: 'SenhaForte1' }) });
  assert.equal(r.status, 200);
  assert.equal((await fetch(`${b}/api/auth/convite/${tok(l1)}`)).status, 404, 'após usar um, os outros deixam de valer');
  assert.equal((await fetch(`${b}/api/auth/convite/${tok(l3)}`)).status, 404);
  assert.equal(await a.primeiroAcesso(), null, 'com senha criada, não gera mais links');
  a.server.close(); await a.banco.fechar(); rmSync(d, { recursive: true, force: true });
});

test('primeiro acesso com código escolhido no ambiente (PRIMEIRO_ACESSO_CODIGO)', async () => {
  const d = mkdtempSync(join(tmpdir(), 'hs-pc-'));
  const a = criarApp({ dataDir: d, webDir: join(d, 'web'), env: { ...envBanco(), SUPERADMIN_EMAIL: 'dono@hs.com', PRIMEIRO_ACESSO_CODIGO: 'MeuCodigoSecreto2026xyz' } });
  await a.primeiroAcesso(); await a.primeiroAcesso(); // reinícios não duplicam nem invalidam
  await new Promise((ok) => a.server.listen(0, ok));
  const b = `http://127.0.0.1:${a.server.address().port}`;
  const ver = await fetch(`${b}/api/auth/convite/MeuCodigoSecreto2026xyz`);
  assert.equal(ver.status, 200);
  assert.equal((await ver.json()).data.email, 'dono@hs.com');
  const r = await fetch(`${b}/api/auth/convite`, { method: 'POST', headers: { 'X-HS': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ token: 'MeuCodigoSecreto2026xyz', senha: 'SenhaForte1' }) });
  assert.equal(r.status, 200);
  assert.equal(await a.primeiroAcesso(), null, 'depois de criar a senha o código não reabre o acesso');
  assert.equal((await fetch(`${b}/api/auth/convite/MeuCodigoSecreto2026xyz`)).status, 404);
  a.server.close(); await a.banco.fechar(); rmSync(d, { recursive: true, force: true });
});

test('planos padrão: nomes antigos viram Acorly/Escala; valores padrão antigos não editados vão para a tabela nova; planos editados ficam como estão', async () => {
  const d = mkdtempSync(join(tmpdir(), 'hs-pl-'));
  const a = criarApp({ dataDir: d, webDir: join(d, 'web'), env: { ...envBanco(), SUPERADMIN_EMAIL: 'planos@hs.com' } });
  await a.exclusivo(async () => {
    await a.db.Plano.create({ nome: 'HS ESSENCIAL', preco_mensal_centavos: 4990, limite_devedores: 200, limite_usuarios: 2, status: 'ATIVO', ordem: 1 });
    await a.db.Plano.create({ nome: 'HS PROFISSIONAL', preco_mensal_centavos: 9990, limite_devedores: 1000, limite_usuarios: 5, status: 'ATIVO', ordem: 2, funcionalidades: ['devedores', 'api_futura'] });
    await a.db.Plano.create({ nome: 'ACORLY EMPRESARIAL', preco_mensal_centavos: 15990, limite_devedores: 1000, limite_usuarios: 15, status: 'ATIVO', ordem: 3, funcionalidades: ['devedores'] });
    await a.db.Plano.create({ nome: 'ACORLY ILIMITADO', preco_mensal_centavos: 25990, limite_devedores: null, limite_usuarios: null, status: 'ATIVO', ordem: 4 });
  });
  await a.primeiroAcesso(); await a.primeiroAcesso();
  const planos = await a.exclusivo(() => a.db.Plano.filter({}));
  const por = (n) => planos.filter((p) => p.nome === n);
  const campos = (n) => [por(n)[0].preco_mensal_centavos, por(n)[0].limite_devedores, por(n)[0].limite_usuarios];
  assert.equal(por('ACORLY ESSENCIAL').length, 1);
  assert.deepEqual(campos('ACORLY ESSENCIAL'), [15900, 100, 3], 'valor padrão antigo vai para a tabela nova');
  assert.ok(por('ACORLY ESSENCIAL')[0].funcionalidades.includes('importacao'), 'todos os recursos');
  assert.deepEqual([por('ACORLY PROFISSIONAL')[0].preco_mensal_centavos, por('ACORLY PROFISSIONAL')[0].limite_devedores], [9990, 1000], 'plano editado não muda');
  assert.deepEqual(por('ACORLY PROFISSIONAL')[0].funcionalidades, ['devedores'], 'API (futura) removida');
  assert.deepEqual(campos('ACORLY EMPRESARIAL'), [49900, 700, 10]);
  assert.equal(por('ACORLY ILIMITADO').length, 0, 'Ilimitado virou Escala');
  assert.deepEqual(campos('ACORLY ESCALA'), [84900, 1500, 20]);
  assert.equal(planos.length, 4);
  await a.banco.fechar(); rmSync(d, { recursive: true, force: true });
});

test('domínio oficial: páginas pelo www ou pelo Render vão para acorly.com.br; API e webhooks não', async () => {
  const d = mkdtempSync(join(tmpdir(), 'hs-dom-'));
  const a = criarApp({ dataDir: d, webDir: join(d, 'web'), env: envBanco(), urlBase: 'https://acorly.com.br' });
  await new Promise((ok) => a.server.listen(0, ok));
  const porta = a.server.address().port;
  const { request } = await import('node:http');
  const pedir = (caminho, host, method = 'GET') => new Promise((ok, falha) => {
    const q = request({ host: '127.0.0.1', port: porta, path: caminho, method, headers: { Host: host, 'Content-Length': 0 } }, (r) => { r.resume(); ok({ status: r.statusCode, location: r.headers.location }); });
    q.on('error', falha); q.end();
  });
  try {
    let r = await pedir('/entrar?x=1', 'www.acorly.com.br');
    assert.equal(r.status, 301);
    assert.equal(r.location, 'https://acorly.com.br/entrar?x=1');
    r = await pedir('/', 'hs-recuperacao.onrender.com');
    assert.equal(r.location, 'https://acorly.com.br/');
    assert.notEqual((await pedir('/api/saude', 'hs-recuperacao.onrender.com')).status, 301, 'monitoramento continua no Render');
    assert.notEqual((await pedir('/webhooks/asaas', 'hs-recuperacao.onrender.com', 'POST')).status, 301);
    assert.notEqual((await pedir('/', 'acorly.com.br')).status, 301, 'endereço oficial não redireciona');
  } finally {
    a.server.closeAllConnections?.(); a.server.close(); await a.banco.fechar(); rmSync(d, { recursive: true, force: true });
  }
});

test('demonstração pública em /demonstracao e vídeo com suporte a Range', async () => {
  const d = mkdtempSync(join(tmpdir(), 'hs-demo-'));
  const web = join(d, 'web');
  mkdirSync(join(web, 'video'), { recursive: true });
  writeFileSync(join(web, 'index.html'), '<!doctype html><title>site</title>');
  writeFileSync(join(web, 'demonstracao.html'), '<!doctype html><title>demo</title><script>1</script>');
  writeFileSync(join(web, 'video', 'v.mp4'), Buffer.alloc(5000, 7));
  const a = criarApp({ dataDir: d, webDir: web, env: envBanco() });
  await new Promise((ok) => a.server.listen(0, ok));
  const b = `http://127.0.0.1:${a.server.address().port}`;
  try {
    const r = await fetch(`${b}/demonstracao`);
    assert.equal(r.status, 200);
    assert.match(await r.text(), /<title>demo/);
    assert.match(r.headers.get('content-security-policy'), /script-src 'self' 'unsafe-inline'/);
    const site = await fetch(`${b}/`);
    assert.doesNotMatch(site.headers.get('content-security-policy'), /unsafe-inline'; connect/, 'o resto do site continua sem script inline');
    const parte = await fetch(`${b}/video/v.mp4`, { headers: { Range: 'bytes=100-199' } });
    assert.equal(parte.status, 206);
    assert.equal(parte.headers.get('content-range'), 'bytes 100-199/5000');
    assert.equal((await parte.arrayBuffer()).byteLength, 100);
  } finally {
    a.server.close(); await a.banco.fechar(); rmSync(d, { recursive: true, force: true });
  }
});

test('Webhook do app da Meta de cada cliente: verificação, assinatura e só o número da empresa', async () => {
  const { createHmac } = await import('node:crypto');
  const secret = 'b'.repeat(32);
  await app.exclusivo(() => app.db.ConfiguracaoEmpresa.create({ empresa_id: 'emp_cli', zap_phone_id: '7770001112', zap_conectado_em: '2026-11-01T00:00:00Z', zap_app_secret_cifrado: app.cofre.cifrar(secret), zap_verify_cifrado: app.cofre.cifrar('verifica123') }));
  const url = `${base}/webhooks/whatsapp/empresa/emp_cli`;
  assert.equal(await (await fetch(`${url}?hub.mode=subscribe&hub.verify_token=verifica123&hub.challenge=42`)).text(), '42');
  assert.equal((await fetch(`${url}?hub.mode=subscribe&hub.verify_token=errado&hub.challenge=42`)).status, 403);
  const corpo = JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: '7770001112' }, messages: [{ id: 'w1', from: '5571999990000', type: 'text', text: { body: 'oi' } }] } }] }] });
  const enviar = (assinatura) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': assinatura }, body: corpo });
  assert.equal((await enviar('sha256=' + createHmac('sha256', 'c'.repeat(32)).update(corpo).digest('hex'))).status, 401);
  assert.equal((await enviar('sha256=' + createHmac('sha256', secret).update(corpo).digest('hex'))).status, 200);
  const cfg = await app.exclusivo(async () => (await app.db.ConfiguracaoEmpresa.filter({ empresa_id: 'emp_cli' }))[0]);
  assert.ok(cfg.zap_webhook_em, 'registrou a última notificação');
  assert.equal((await fetch(`${base}/webhooks/whatsapp/empresa/outra`, { method: 'POST', body: corpo })).status, 401);
});
