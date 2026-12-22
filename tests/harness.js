// Harness: executa o jsCode dos nós "Code" do workflow em Node, simulando $('Nó'), $input e $now do n8n.
const fs = require('fs');
const path = require('path');

const caminho = path.join(__dirname, '..', 'workflows', 'suporte-whatsapp-estados.json');
const wf = JSON.parse(fs.readFileSync(caminho, 'utf8'));
const code = {};
wf.nodes.forEach((n) => { if (n.type.endsWith('.code')) code[n.name] = n.parameters.jsCode; });

function run(name, { nodes = {}, input = {} } = {}) {
  if (!(name in code)) throw new Error(`Nó Code '${name}' não existe no workflow`);
  const $ = (n) => {
    if (!(n in nodes)) throw new Error(`Node '${n}' hasn't been executed`); // igual ao n8n
    return { first: () => ({ json: nodes[n][0] }), item: { json: nodes[n][0] }, isExecuted: true };
  };
  const $input = { first: () => ({ json: input }) };
  const f = new Function('$', '$input', '$now', code[name]);
  return f($, $input, { toISO: () => new Date().toISOString() })[0].json;
}

const resultados = [];
function t(descricao, fn) {
  try {
    const r = fn();
    if (r === true || r === undefined) resultados.push(['PASS', descricao]);
    else resultados.push(['FAIL', descricao, String(r)]);
  } catch (e) {
    resultados.push(['FAIL', descricao, e.message]);
  }
}
const eq = (a, b) => (a === b ? true : `esperado ${JSON.stringify(b)} obtido ${JSON.stringify(a)}`);

module.exports = { run, t, eq, resultados, code };
