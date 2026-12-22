// Gera a proposta de fechamento em PDF (16:9). Uso: node docs/apresentacao/gerar-fechamento.cjs
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const d = __dirname; const b = await chromium.launch(); const p = await b.newPage();
  await p.goto('file://' + path.join(d, 'fechamento.html'), { waitUntil: 'load' }); await p.waitForTimeout(700);
  await p.pdf({ path: path.join(d, 'Proposta-Acorly.pdf'), width: '297mm', height: '167mm', printBackground: true, margin: { top: 0, bottom: 0, left: 0, right: 0 } });
  await b.close();
})();
