#!/usr/bin/env node
// Testes AO VIVO do agente: disparam o webhook do n8n (formato Postman, telefones fictícios,
// NADA é enviado ao WhatsApp) e leem a resposta do agente nos dados da execução, via API pública do n8n.
//
// Requisitos: n8n no ar e workflow publicado; N8N_API_KEY (n8n > Settings > n8n API) no ambiente ou no .env.
// Uso:  node tests/live/run.js            (todos)   |   node tests/live/run.js feliz nao-duas   (por nome)
//       node tests/live/run.js --list     (lista cenários e custo estimado em chamadas ao Gemini)
// A chave nunca é impressa. Custo: cada cenário informa as chamadas estimadas ao Gemini (plano gratuito).
const fs = require('fs');
const path = require('path');

const N8N_URL = (process.env.N8N_URL || 'http://localhost:5678').replace(/\/$/, '');
const WEBHOOK = `${N8N_URL}/webhook/atendimento`;
const PAUSA_MS = Number(process.env.PAUSA_MS || 4000); // respeita o limite por minuto do Gemini gratuito
const TIMEOUT_MS = Number(process.env.TIMEOUT_MS || 90000);

function carregarChave() {
  if (process.env.N8N_API_KEY) { ORIGEM_CHAVE = 'variavel de ambiente da sessao'; return process.env.N8N_API_KEY; }
  try {
    const env = fs.readFileSync(path.join(__dirname, '..', '..', '.env'), 'utf8');
    const m = env.match(/^N8N_API_KEY=(.+)$/m);
    if (m) { ORIGEM_CHAVE = '.env'; return m[1].trim().replace(/^['"]|['"]$/g, ''); }
  } catch (e) { /* sem .env */ }
  return '';
}
let ORIGEM_CHAVE = '';
const API_KEY = carregarChave();
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

async function api(caminho) {
  const r = await fetch(`${N8N_URL}/api/v1${caminho}`, { headers: { 'X-N8N-API-KEY': API_KEY } });
  if (!r.ok) throw new Error(`API do n8n respondeu ${r.status} em ${caminho.split('?')[0]} (chave inválida, API desativada ou versão diferente?)`);
  return r.json();
}

// Extrai o que interessa de uma execução: resposta do agente e consultas geradas para a busca.
function extrair(exec) {
  const run = (exec && exec.data && exec.data.resultData && exec.data.resultData.runData) || {};
  const saida = (no) => (run[no] || []).map((x) => (x.data && x.data.main && x.data.main[0] && x.data.main[0][0] && x.data.main[0][0].json) || null).filter(Boolean);
  const resposta = (saida('Montar resposta final')[0] || {}).resposta || '';
  const consulta = (saida('Gerar consulta de busca (IA)')[0] || {}).text || '';
  const nos = Object.keys(run);
  const erro = exec && exec.data && exec.data.resultData && exec.data.resultData.error;
  return { resposta, consulta: String(consulta).trim(), nos, erro: erro ? String(erro.message || erro) : '' };
}

async function enviar(telefone, mensagem) {
  const inicio = Date.now();
  // Registra as execuções que já existem para identificar, sem ambiguidade, a que o disparo criou.
  const antes = new Set(((await api('/executions?limit=20')).data || []).map((e) => String(e.id)));
  const r = await fetch(WEBHOOK, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ telefone, mensagem }) });
  if (!r.ok) throw new Error(`Webhook respondeu ${r.status}. O workflow está publicado?`);
  const limite = Date.now() + TIMEOUT_MS;
  while (Date.now() < limite) {
    await dormir(1500);
    const novas = ((await api('/executions?limit=20')).data || []).filter((e) => !antes.has(String(e.id)));
    const alvo = novas.sort((x, y) => new Date(x.startedAt) - new Date(y.startedAt))[0]; // cenários rodam em série
    if (alvo && (alvo.status === 'success' || alvo.status === 'error' || alvo.finished === true)) {
      const completa = await api(`/executions/${alvo.id}?includeData=true`);
      return { ...extrair(completa), status: alvo.status, ms: Date.now() - inicio };
    }
  }
  throw new Error(`Tempo esgotado (${TIMEOUT_MS / 1000}s) esperando a execução terminar`);
}

// ----- cenários: [mensagem, [textos esperados na resposta (sem acento/maiúsculas)], opções]
const D = 'Meu computador não liga depois da atualização do Windows';
const CAD = [['Oi, sou Ana Souza, ana@email.com', ['celular']], ['63999990001', ['cadastro concluido']]];
const cenarios = [
  { nome: 'feliz', llm: 5, descricao: 'cadastro, descrição, SIM (chamado + busca), SIM final',
    passos: [...CAD, [D, ['esta correto']], ['sim', ['ficou compreendido|responda sim'], { nos: ['Registrar chamado'] }], ['sim', ['finalizado', 'ch-']]] },
  { nome: 'nao-transcricao', llm: 2, descricao: 'NÃO na confirmação volta a pedir a descrição',
    passos: [...CAD, [D, ['esta correto']], ['não', ['envie novamente']], [D, ['esta correto']]] },
  { nome: 'nao-duas-buscas', llm: 9, descricao: 'NÃO duas vezes: consultas diferentes; 3º NÃO vai ao humano',
    passos: [...CAD, [D, ['esta correto']], ['sim', ['ficou compreendido|responda sim']], ['não', []], ['não', []], ['não', ['especialista humano']]], consultasDiferentes: true },
  { nome: 'fora-de-ti', llm: 4, descricao: 'problema fora de TI cai no fallback com pergunta',
    passos: [...CAD, ['meu carro não liga de manhã', ['esta correto']], ['sim', ['responda sim|ficou compreendido'], { nos: ['Registrar chamado'] }]] },
  { nome: 'descricao-curta', llm: 2, descricao: 'descrição curta é rejeitada',
    passos: [...CAD, ['ajuda', ['muito curta']]] },
  { nome: 'confirmacao-ambigua', llm: 2, descricao: '3 respostas inválidas reiniciam a descrição',
    passos: [...CAD, [D, ['esta correto']], ['talvez', ['tentativa 1/3']], ['talvez', ['tentativa 2/3']], ['talvez', ['recomecar']]] },
  { nome: 'pos-finalizado', llm: 5, descricao: 'mensagem após finalizar orienta "reiniciar"',
    passos: [...CAD, [D, ['esta correto']], ['sim', ['ficou compreendido|responda sim']], ['sim', ['finalizado']], ['oi', ['reiniciar']]] },
];

async function rodar(c, idx) {
  const telefone = `556399999${String(1000 + idx).slice(-4)}`.slice(0, 13); // fictício: 556399999XXXX
  const falhas = []; const consultas = []; const linhas = [];
  await enviar(telefone, 'reiniciar').catch((e) => falhas.push(`reiniciar: ${e.message}`));
  await dormir(PAUSA_MS);
  for (const [msg, esperados, extras] of c.passos) {
    let r;
    try { r = await enviar(telefone, msg); } catch (e) { falhas.push(`"${msg}": ${e.message}`); break; }
    if (r.consulta) consultas.push(r.consulta);
    linhas.push(`   > ${msg}\n   < ${r.resposta.replace(/\n/g, ' ⏎ ').slice(0, 160)}${r.consulta ? `\n   · consulta: ${r.consulta}` : ''}`);
    linhas.push(`   · execução: ${r.status}, ${r.nos.length} nós com dados${r.nos.length ? '' : ' (n8n não guardou os dados desta execução: ative "Save successful production executions" em Settings do workflow)'}`);
    if (r.status === 'error' && !r.erro) falhas.push(`"${msg}": execução terminou com erro; abra Executions no n8n e veja o nó em vermelho`);
    if (r.erro) falhas.push(`"${msg}": execução com erro: ${r.erro}`);
    for (const e of esperados) if (!e.split('|').some((alt) => norm(r.resposta).includes(norm(alt)))) falhas.push(`"${msg}": faltou "${e}" na resposta`);
    for (const no of (extras && extras.nos) || []) if (!r.nos.includes(no)) falhas.push(`"${msg}": o nó "${no}" não foi executado`);
    await dormir(PAUSA_MS);
  }
  if (c.consultasDiferentes) {
    const unicas = new Set(consultas.map(norm));
    if (consultas.length < 3 || unicas.size < consultas.length) falhas.push(`consultas de busca repetidas ou insuficientes: ${JSON.stringify(consultas)}`);
  }
  await enviar(telefone, 'reiniciar').catch(() => {});
  return { falhas, linhas };
}

(async () => {
  const args = process.argv.slice(2);
  if (args.includes('--list')) {
    cenarios.forEach((c) => console.log(`${c.nome.padEnd(22)} ~${String(c.llm).padStart(2)} chamadas Gemini  ${c.descricao}`));
    console.log(`TOTAL estimado: ~${cenarios.reduce((s, c) => s + c.llm, 0)} chamadas Gemini`); return;
  }
  if (!API_KEY) { console.error('Falta N8N_API_KEY (n8n > Settings > n8n API; coloque no .env ou no ambiente). Nada foi enviado.'); process.exit(2); }
  try { await api('/workflows?limit=1'); console.log(`Chave da API aceita pelo n8n (origem: ${ORIGEM_CHAVE}).`); }
  catch (e) {
    console.error(`${e.message}\nOrigem da chave usada: ${ORIGEM_CHAVE}.${ORIGEM_CHAVE.startsWith('variavel') ? ' Ela tem prioridade sobre o .env: rode Remove-Item Env:N8N_API_KEY (PowerShell) e tente de novo.' : ''}\nNada foi enviado ao webhook.`);
    process.exit(2);
  }
  const alvo = args.length ? cenarios.filter((c) => args.includes(c.nome)) : cenarios;
  if (!alvo.length) { console.error('Nenhum cenário com esse nome. Use --list.'); process.exit(2); }
  console.log(`Webhook: ${WEBHOOK}\nCenários: ${alvo.map((c) => c.nome).join(', ')} (~${alvo.reduce((s, c) => s + c.llm, 0)} chamadas Gemini)\n`);
  let falhou = 0; const inicio = Date.now();
  for (const c of alvo) {
    const { falhas, linhas } = await rodar(c, cenarios.indexOf(c));
    console.log(`${falhas.length ? 'FALHOU' : 'OK    '} ${c.nome} (${c.descricao})`);
    if (falhas.length || process.env.VERBOSE) console.log(linhas.join('\n'));
    falhas.forEach((f) => console.log(`   ✗ ${f}`));
    if (falhas.length) falhou++;
  }
  console.log(`\n${alvo.length - falhou}/${alvo.length} cenários ok em ${Math.round((Date.now() - inicio) / 1000)}s`);
  process.exit(falhou ? 1 : 0);
})().catch((e) => { console.error('Erro:', e.message); process.exit(2); });
