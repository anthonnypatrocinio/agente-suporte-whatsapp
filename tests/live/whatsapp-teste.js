#!/usr/bin/env node
// Envia UMA mensagem de texto ao webhook do n8n no formato da Evolution, como se viesse do NÚMERO DE TESTE.
// O agente responde, pela Evolution, SOMENTE para esse número. É o único teste que gera mensagem real no WhatsApp.
//
// Segurança (todas obrigatórias):
//  - TEST_WHATSAPP_NUMBER (somente dígitos, DDI+DDD+número, ex.: 5563XXXXXXXXX) vem do ambiente ou do .env. Sem ele, não envia.
//  - O número NUNCA é aceito por argumento: só o que está em TEST_WHATSAPP_NUMBER.
//  - Exige a flag --confirmo-envio-real. Uma mensagem por execução.
// Uso: node tests/live/whatsapp-teste.js --confirmo-envio-real "texto da mensagem"
const fs = require('fs');
const path = require('path');

function carregarNumero() {
  if (process.env.TEST_WHATSAPP_NUMBER) return process.env.TEST_WHATSAPP_NUMBER.trim();
  try {
    const env = fs.readFileSync(path.join(__dirname, '..', '..', '.env'), 'utf8');
    const m = env.match(/^TEST_WHATSAPP_NUMBER=(.*)$/m);
    if (m) return m[1].trim().replace(/^['"]|['"]$/g, '');
  } catch (e) { /* sem .env */ }
  return '';
}

(async () => {
  const args = process.argv.slice(2);
  const confirmou = args.includes('--confirmo-envio-real');
  const texto = args.filter((a) => !a.startsWith('--')).join(' ').trim();
  const numero = carregarNumero().replace(/\D/g, '');

  if (!numero) { console.error('Recusado: defina TEST_WHATSAPP_NUMBER (número de teste, só dígitos) no .env. Nada foi enviado.'); process.exit(2); }
  if (!/^\d{12,13}$/.test(numero)) { console.error('Recusado: TEST_WHATSAPP_NUMBER deve ter 12 ou 13 dígitos (DDI+DDD+número). Nada foi enviado.'); process.exit(2); }
  if (!confirmou) { console.error('Recusado: este comando envia mensagem REAL ao WhatsApp do número de teste. Repita com --confirmo-envio-real (e só depois de o responsável pelo projeto autorizar). Nada foi enviado.'); process.exit(2); }
  if (!texto) { console.error('Recusado: informe o texto da mensagem. Nada foi enviado.'); process.exit(2); }
  if (texto.length > 500) { console.error('Recusado: mensagem longa demais (máx. 500 caracteres).'); process.exit(2); }

  const url = `${(process.env.N8N_URL || 'http://localhost:5678').replace(/\/$/, '')}/webhook/atendimento`;
  const payload = {
    event: 'messages.upsert',
    instance: 'suporte',
    data: {
      key: { remoteJid: `${numero}@s.whatsapp.net`, fromMe: false, id: `TESTE${Date.now()}` },
      pushName: 'Teste automatizado',
      messageType: 'conversation',
      message: { conversation: texto },
    },
  };
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  console.log(`Enviado ao webhook (HTTP ${r.status}) como se viesse do número de teste ***${numero.slice(-4)}. A resposta do agente irá somente para esse número.`);
  process.exit(r.ok ? 0 : 1);
})().catch((e) => { console.error('Erro:', e.message); process.exit(2); });
