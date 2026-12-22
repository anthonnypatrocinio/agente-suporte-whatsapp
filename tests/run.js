const { run, t, eq, resultados } = require('./harness');

const ev=(o)=>({input:{body:o}});
const evo=(over={})=>({data:{key:{remoteJid:'556399990001@s.whatsapp.net',fromMe:false,id:'ABC',...(over.key||{})},messageType:over.messageType||'conversation',message:over.message||{conversation:'oi'}}});
// Normalizar entrada
t('Postman: telefone e mensagem',()=>{const r=run('Normalizar mensagem',ev({telefone:'+55 (63) 99999-0001',mensagem:' Oi '}));return eq(r.telefone,'5563999990001')&&eq(r.texto,'Oi')&&eq(r.origem,'postman')});
t('Postman sem telefone é ignorado',()=>eq(run('Normalizar mensagem',ev({mensagem:'x'})).ignorar,true));
t('Evolution texto',()=>{const r=run('Normalizar mensagem',ev(evo()));return eq(r.tipo,'texto')&&eq(r.origem,'evolution')&&eq(r.telefone,'556399990001')});
t('Evolution fromMe ignorado',()=>eq(run('Normalizar mensagem',ev(evo({key:{fromMe:true}}))).ignorar,true));
t('Evolution grupo ignorado',()=>eq(run('Normalizar mensagem',ev(evo({key:{remoteJid:'1203@g.us'}}))).ignorar,true));
t('Evolution status@broadcast ignorado',()=>eq(run('Normalizar mensagem',ev(evo({key:{remoteJid:'status@broadcast'}}))).ignorar,true));
t('Evolution @lid usa remoteJidAlt',()=>{const r=run('Normalizar mensagem',ev(evo({key:{remoteJid:'999@lid',remoteJidAlt:'556399990001@s.whatsapp.net'}})));return eq(r.telefone,'556399990001')});
t('Evolution áudio',()=>{const r=run('Normalizar mensagem',ev(evo({messageType:'audioMessage',message:{audioMessage:{mimetype:'audio/ogg'}}})));return eq(r.tipo,'audio')&&eq(r.media.messageId,'ABC')});
t('Evolution imagem detectada (com legenda)',()=>{const r=run('Normalizar mensagem',ev(evo({messageType:'imageMessage',message:{imageMessage:{caption:'tela azul',mimetype:'image/jpeg'}}})));return eq(r.tipo,'imagem')&&eq(r.texto,'tela azul')});
// Texto final
t('Texto final remove chaves da transcrição',()=>{const r=run('Definir texto final',{nodes:{'Normalizar mensagem':[{tipo:'audio',telefone:'1',origem:'evolution',jid_resposta:'x'}]},input:{content:{parts:[{text:'meu pc { dois pontos } não liga'}]}}});return eq(r.texto,'meu pc dois pontos não liga')});
t('Texto final junta várias partes',()=>{const r=run('Definir texto final',{nodes:{'Normalizar mensagem':[{tipo:'audio',telefone:'1'}]},input:{content:{parts:[{text:'a '},{text:'b'}]}}});return eq(r.texto,'a b')});
t('Texto final texto passa direto',()=>eq(run('Definir texto final',{nodes:{'Normalizar mensagem':[{tipo:'texto',texto:'olá',telefone:'1'}]},input:{}}).texto,'olá'));
// Etapa Descrição
const reg=(o={})=>({telefone:'1',nome:'Ana',email:'a@b.com',celular:'63999999999',descricao:'',tentativas:0,...o});
const desc=(texto,tipo='texto',r={})=>run('Etapa: receber descrição',{nodes:{'Roteador por etapa':[reg(r)],'Definir texto final':[{texto,tipo}]}});
t('Descrição curta é rejeitada',()=>eq(desc('ajuda').etapa,'descrevendo_ocorrencia'));
t('Descrição válida vai a confirmando',()=>{const r=desc('meu computador não liga desde ontem');return eq(r.etapa,'confirmando')&&eq(r.descricao,'meu computador não liga desde ontem')});
t('Palavra "errado" dentro da descrição não dispara correção',()=>eq(desc('o sistema mostra um valor errado na tela').etapa,'confirmando'));
t('"corrigir dados" volta à coleta',()=>eq(desc('Corrigir dados').etapa,'coletando_dados'));
t('Descrição por áudio usa prefixo de transcrição',()=>eq(desc('a impressora não imprime nada','audio').resposta.startsWith('Transcrição'),true));
// Etapa Confirmar
const conf=(texto,r={})=>run('Etapa: confirmar transcrição',{nodes:{'Roteador por etapa':[reg({descricao:'pc não liga',...r})],'Definir texto final':[{texto,tipo:'texto'}]}});
t('SIM abre chamado com protocolo CH-AAAAMMDD-XXXX',()=>{const r=conf('Sim!');return eq(r.acao,'abrir_chamado')&&eq(/^CH-\d{8}-[A-Z0-9]{4}$/.test(r.protocolo),true)&&eq(r.etapa,'avaliando_resposta')});
t('SIM aceita variações (ok, isso mesmo)',()=>eq(conf('isso mesmo').acao,'abrir_chamado')&&eq(conf('OK').acao,'abrir_chamado'));
t('NÃO volta a descrever',()=>{const r=conf('não');return eq(r.etapa,'descrevendo_ocorrencia')&&eq(r.descricao,'')});
t('Resposta ambígua incrementa tentativas',()=>{const r=conf('talvez');return eq(r.tentativas,1)&&eq(r.etapa,'confirmando')});
t('3ª resposta inválida reinicia descrição',()=>eq(conf('talvez',{tentativas:2}).etapa,'descrevendo_ocorrencia'));
t('Protocolo registra origem áudio',()=>{const r=run('Etapa: confirmar transcrição',{nodes:{'Roteador por etapa':[reg({descricao:'x'})],'Definir texto final':[{texto:'sim',tipo:'audio'}]}});return eq(r.origem_midia,'audio')});
// Etapa Avaliar
const av=(texto,r={})=>run('Etapa: avaliar se compreendeu',{nodes:{'Roteador por etapa':[reg({protocolo:'CH-20261222-ABCD',descricao:'pc não liga',tentativas:0,...r})],'Definir texto final':[{texto}]}});
t('Avaliar SIM finaliza com protocolo',()=>{const r=av('sim');return eq(r.acao,'finalizar')&&eq(r.resposta.includes('CH-20261222-ABCD'),true)&&eq(r.etapa,'finalizado')});
t('Avaliar NÃO #1 faz nova busca (tentativaBusca=1)',()=>{const r=av('não');return eq(r.acao,'nova_busca')&&eq(r.tentativaBusca,1)});
t('Avaliar NÃO #2 faz nova busca (tentativaBusca=2)',()=>{const r=av('não',{tentativas:1});return eq(r.acao,'nova_busca')&&eq(r.tentativaBusca,2)});
t('Avaliar NÃO #3 encaminha ao humano e finaliza',()=>{const r=av('não',{tentativas:2});return eq(r.acao,'humano')&&eq(r.etapa,'finalizado')});
t('Avaliar resposta fora de sim/não repete a pergunta sem gastar tentativa',()=>{const r=av('o que?',{tentativas:1});return eq(r.acao,'repetir_pergunta')&&eq(r.tentativas,1)});
t('Avaliar "não entendi" conta como NÃO',()=>eq(av('não entendi').acao,'nova_busca'));
// Filtrar / Resultado
t('Filtrar resultados limita a 3',()=>{const items=[1,2,3,4,5].map(i=>({title:'t'+i,link:'l'+i,is_answered:true,tags:['a']}));const r=run('Filtrar 3 melhores resultados',{input:{items}});return eq(r.resultados.length,3)&&eq(r.encontrou,true)});
t('Filtrar sem items => encontrou=false (API falhou)',()=>eq(run('Filtrar 3 melhores resultados',{input:{}}).encontrou,false));
t('Resultado Busca: fallback com pergunta quando vazio',()=>{const r=run('Montar resposta da busca',{nodes:{'Filtrar 3 melhores resultados':[{encontrou:false}]},input:{}});return eq(r.resposta.includes('SIM')&&r.resposta.includes('NÃO'),true)});
t('Resultado Busca: SEM_RESULTADOS cai no fallback',()=>eq(run('Montar resposta da busca',{nodes:{'Filtrar 3 melhores resultados':[{encontrou:true}]},input:{text:'SEM_RESULTADOS'}}).resposta.includes('Responda SIM'),true));
t('Resultado Busca: resumo termina com "Ficou compreendido?"',()=>eq(run('Montar resposta da busca',{nodes:{'Filtrar 3 melhores resultados':[{encontrou:true}]},input:{text:'Tente reiniciar.'}}).resposta.includes('Ficou compreendido?'),true));
// Valida e Responde
const val=(extr,tabela,primeira=true)=>run('Validar cadastro e responder',{nodes:{'Buscar conversa':primeira?[{}]:[tabela],'Criar conversa (coletando dados)':[tabela||{telefone:'1'}],'Normalizar mensagem':[{telefone:'1'}]},input:{text:JSON.stringify(extr)}});
t('Coleta completa conclui cadastro',()=>{const r=val({nome:'ana silva',email:'ANA@x.com',celular:'(63) 99999-9999'},{telefone:'1'});return eq(r.completo,true)&&eq(r.nome,'Ana Silva')&&eq(r.email,'ana@x.com')});
t('Coleta parcial pede o que falta',()=>{const r=val({nome:'Ana',email:null,celular:null},{telefone:'1'});return eq(r.completo,false)&&eq(r.mensagemResposta.includes('e-mail'),true)});
t('E-mail inválido é descartado',()=>eq(val({nome:'Ana',email:'ana@',celular:'63999999999'},{telefone:'1'}).completo,false));
t('Celular curto é descartado',()=>eq(val({nome:'Ana',email:'a@b.co',celular:'123'},{telefone:'1'}).completo,false));
t('JSON inválido do LLM não quebra',()=>eq(run('Validar cadastro e responder',{nodes:{'Buscar conversa':[{}],'Criar conversa (coletando dados)':[{telefone:'1'}],'Normalizar mensagem':[{telefone:'1'}]},input:{text:'lixo não json'}}).completo,false));
t('Nome em partículas (da/de) em minúsculas',()=>eq(val({nome:'MARIA DA SILVA',email:'m@x.com',celular:'63999999999'},{telefone:'1'}).nome,'Maria da Silva'));
// Montar Resposta
t('Montar resposta final: finalizado orienta "reiniciar"',()=>{const r=run('Montar resposta final',{nodes:{'Roteador por etapa':[{etapa:'finalizado',protocolo:'CH-1'}]}});return eq(r.resposta.includes('reiniciar'),true)});
t('Montar resposta final: usa Code: Reiniciado quando executado',()=>eq(run('Montar resposta final',{nodes:{'Mensagem de reinício':[{resposta:'ok reinício'}]}}).resposta,'ok reinício'));

// --- imagens


t('Imagem sem legenda: reconhece e pede relato',()=>{const r=run('Etapa: receber descrição',{nodes:{'Roteador por etapa':[{telefone:'1',descricao:''}],'Definir texto final':[{texto:'',tipo:'imagem'}]}});return eq(r.etapa,'descrevendo_ocorrencia')&&eq(r.resposta.includes('Recebi sua imagem'),true)});
t('Imagem com legenda longa avança e sinaliza na descrição',()=>{const r=run('Etapa: receber descrição',{nodes:{'Roteador por etapa':[{telefone:'1',descricao:''}],'Definir texto final':[{texto:'tela azul ao ligar o pc',tipo:'imagem'}]}});return eq(r.etapa,'confirmando')&&eq(r.descricao.endsWith('[imagem enviada pelo usuário]'),true)});
t('Coleta: imagem recebida é reconhecida',()=>{const r=run('Validar cadastro e responder',{nodes:{'Buscar conversa':[{}],'Criar conversa (coletando dados)':[{telefone:'1'}],'Normalizar mensagem':[{telefone:'1'}],'Definir texto final':[{tipo:'imagem'}]},input:{text:'{"nome":null,"email":null,"celular":null}'}});return eq(r.mensagemResposta.includes('Recebi sua imagem'),true)});
t('Coleta completa orienta texto, áudio ou imagem',()=>{const r=run('Validar cadastro e responder',{nodes:{'Buscar conversa':[{}],'Criar conversa (coletando dados)':[{telefone:'1'}],'Normalizar mensagem':[{telefone:'1'}],'Definir texto final':[{tipo:'texto'}]},input:{text:'{"nome":"Ana","email":"a@b.co","celular":"63999999999"}'}});return eq(r.mensagemResposta.includes('áudio ou uma imagem'),true)});

// --- busca: escolha da base (expressões do nó HTTP Request3)
const wf = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', 'workflows', 'suporte-whatsapp-estados.json'), 'utf8'));
const paramsBusca = wf.nodes.find((n) => n.name === 'Buscar no Stack Exchange').parameters.queryParameters.parameters;
const avaliar = (nome, json) => {
  const expr = paramsBusca.find((q) => q.name === nome).value.replace(/^=\{\{/, '').replace(/\}\}\s*$/, '');
  const $ = () => ({ isExecuted: false, first: () => ({ json: { descricao: 'fallback' } }) });
  return new Function('$json', '$', `return (${expr});`)(json, $);
};
t('Busca: "superuser | ..." usa o site superuser', () => eq(avaliar('site', { text: 'superuser | printer not printing windows' }), 'superuser'));
t('Busca: "stackoverflow | ..." usa o site stackoverflow', () => eq(avaliar('site', { text: 'stackoverflow | python modulenotfounderror pip' }), 'stackoverflow'));
t('Busca: sem prefixo cai em stackoverflow', () => eq(avaliar('site', { text: 'printer not printing' }), 'stackoverflow'));
t('Busca: prefixo é removido da consulta', () => eq(avaliar('q', { text: 'superuser | printer not printing windows' }), 'printer not printing windows'));
t('Busca: aspas e apóstrofos saem da consulta', () => eq(avaliar('q', { text: `stackoverflow | "won't start" boot` }), 'wont start boot'));
t('Busca: sem prefixo mantém o texto', () => eq(avaliar('q', { text: 'windows boot problem' }), 'windows boot problem'));

const ok = resultados.filter((r) => r[0] === 'PASS').length;
const falhas = resultados.filter((r) => r[0] === 'FAIL');
console.log(resultados.map((r) => r.join(' | ')).join('\n'));
console.log(`\nTOTAL: ${ok} passaram, ${falhas.length} falharam`);
process.exit(falhas.length ? 1 : 0);
