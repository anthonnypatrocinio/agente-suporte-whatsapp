# Máquina de Estados de Atendimento (n8n + Evolution API)

Agente de **suporte via WhatsApp** feito em **n8n** (versão 3.5.6, Docker) com **Evolution API v2** e **Google Gemini** (plano gratuito). Ele recepciona o usuário, coleta nome, e-mail e celular (por texto ou áudio), recebe o relato da ocorrência (texto, áudio ou imagem), confirma a transcrição, abre um chamado com protocolo, busca uma solução em base pública (Stack Overflow, via API do Stack Exchange) e pergunta se ficou compreendido. O estado de cada conversa fica numa **Data table** do n8n.

* Arquitetura e diagrama: [`docs/ARQUITETURA.md`](docs/ARQUITETURA.md)
* O e-mail do desafio, item a item, e onde cada requisito é atendido: [`docs/REQUISITOS.md`](docs/REQUISITOS.md)
* Testes automatizados dos nós de código: `node tests/run.js` (não precisa de n8n, Docker nem chaves)

## Pré-requisitos

* [Docker](https://docker.com) e Docker Compose instalados.
* Chave de API do [Google AI Studio (Gemini)](https://google.com).

## 1. Configuração e Subida do Ambiente

1. Crie o arquivo `.env` na raiz do projeto a partir do modelo `.env.example`:
   ```bash
   cp .env.example .env
   ```

2. Preencha o `.env` com o fuso horário de São Paulo (`-03:00`), a chave da Evolution API e as credenciais do PostgreSQL:
   ```env
   GENERIC_TIMEZONE=America/Sao_Paulo
   TZ=America/Sao_Paulo
   N8N_SECURE_COOKIE=false
   AUTHENTICATION_API_KEY=sua_chave_secreta_aqui
   POSTGRES_USER=evolution
   POSTGRES_PASSWORD=evolution_pass
   POSTGRES_DB=evolution
   ```

3. Suba os containers do **n8n** e da **Evolution API**:
   ```bash
   docker compose up -d
   docker compose -f docker-compose.evolution.yml up -d
   ```

4. Acesse **`http://localhost:5678`** no navegador e conclua o cadastro local inicial do n8n.

---

## 2. Configurar a Evolution API (Obrigatório antes de rodar o fluxo)

1. Acesse o Manager da Evolution API em **`http://localhost:8080/manager`** e faça login utilizando o valor definido em `AUTHENTICATION_API_KEY`.
2. Crie uma nova instância usando o canal **Baileys** com o nome exato **`suporte`** (os nós de envio e download de mídia apontam para `/suporte`).
3. Gere o QR Code e conecte um número de WhatsApp (*Aparelhos conectados > Conectar um aparelho*).
4. Dentro da instância **`suporte`**, acesse **Events > Webhook**, ative o webhook e configure:
   * **URL:** `http://host.docker.internal:5678/webhook/atendimento`
   * **Webhook by Events:** Desativado (`false`).
   * **Events:** Marque apenas **`MESSAGES_UPSERT`** e salve.

---

## 3. Criar as Data Tables (obrigatório antes de importar)

O JSON do workflow referencia as tabelas pelo ID interno (`conversas`: `J0GKoUppbfg3aNYU`; `chamados`: `KIlKlgpXkXLFDMY9`). Como cada n8n gera IDs próprios, **crie as duas tabelas antes de importar** e, depois, selecione-as no dropdown dos nós de Data table:

1. Na tela inicial (**Overview**) do n8n, abra a aba **Data tables** > **Create Data table** > **From scratch**.
2. Crie as tabelas abaixo com **exatamente** estes nomes de tabela e colunas.

#### Tabela `conversas` (estado de cada conversa, uma linha por telefone)

| Coluna | Tipo | Descrição |
| :--- | :--- | :--- |
| `telefone` | `String` | Chave da conversa (somente dígitos). |
| `etapa` | `String` | `coletando_dados`, `descrevendo_ocorrencia`, `confirmando`, `avaliando_resposta` ou `finalizado`. |
| `nome` | `String` | Nome informado. |
| `email` | `String` | E-mail informado. |
| `celular` | `String` | Celular informado (10 a 13 dígitos). |
| `descricao` | `String` | Descrição da ocorrência (aguardando ou já confirmada). |
| `tentativas` | `Number` | Respostas inválidas na confirmação, ou novas buscas feitas na avaliação. |
| `protocolo` | `String` | Protocolo do chamado aberto nesta conversa. |
| `atualizado_em` | `Date` | Última atualização. |

#### Tabela `chamados` (um registro por chamado aberto)

| Coluna | Tipo | Descrição |
| :--- | :--- | :--- |
| `protocolo` | `String` | Identificador único (ex.: `CH-20261222-A9F2`). |
| `telefone` | `String` | Telefone do solicitante. |
| `nome` | `String` | Nome do solicitante. |
| `email` | `String` | E-mail do solicitante. |
| `celular` | `String` | Celular de contato. |
| `descricao` | `String` | Descrição confirmada da ocorrência. |
| `origem_midia` | `String` | `texto`, `audio` ou `imagem`, conforme a mensagem de confirmação. |
| `status` | `String` | Status do chamado (`aberto`). |
| `criado_em` | `Date` | Data e hora de abertura. |

---

## 4. Configurar credenciais e importar o workflow

1. **Credencial do Gemini:** em **Credentials**, crie uma credencial **Google Gemini(PaLM) Api** com sua chave do Google AI Studio.
2. **Credencial da Evolution API:** crie uma credencial **Header Auth** (`Header Auth account`) com **Name:** `apikey` e **Value:** o mesmo valor de `AUTHENTICATION_API_KEY` do seu `.env`.
3. **Importar:** em **Workflows**, menu **`...`** > **Import from File...** > `workflows/suporte-whatsapp-estados.json`.
4. **Vincular tabelas e credenciais:**
   * Nós de **Data table** (`Buscar conversa`, `Registrar chamado`, `Salvar dados do cadastro`, `Apagar conversa` e variantes): selecione `conversas` ou `chamados` no dropdown conforme o nó.
   * Nós do Gemini (`Gemini: extração de dados`, `Gemini: consulta de busca`, `Gemini: resumo dos resultados` e `Transcrever áudio (Gemini)`): vincule a credencial do Gemini.
   * Nós HTTP que falam com a Evolution (`Enviar resposta (WhatsApp)`, `Avisar chamado registrado (WhatsApp)` e `Baixar áudio (Evolution)`): vincule a **Header Auth**. O `Buscar no Stack Exchange` não usa credencial.
5. Salve e ative (**Active / Publish**).

---

## 5. Fluxo implementado

Detalhes e diagrama em [`docs/ARQUITETURA.md`](docs/ARQUITETURA.md). Resumo:

1. **Normalização e filtros (`Normalizar mensagem`):** padroniza payloads da Evolution e do Postman; ignora mensagens próprias, grupos, listas de transmissão e canais.
2. **Áudio (`É áudio?` > `Transcrever áudio (Gemini)`):** baixa a mídia em Base64 pela Evolution e transcreve em português com o Gemini; `Definir texto final` remove chaves e símbolos residuais.
3. **Coleta (`coletando_dados`):** extrai nome, e-mail e celular com o Gemini, valida por regex, mostra o resumo e aceita o comando `CORRIGIR DADOS`. A orientação ao usuário cita texto, áudio e imagem.
4. **Descrição (`descrevendo_ocorrencia`):** exige pelo menos 10 caracteres. Para **imagem**, confirma o recebimento, avisa que ainda não a analisa e sinaliza no chamado.
5. **Confirmação (`confirmando`):** a transcrição está correta? **SIM** abre o chamado (protocolo `CH-AAAAMMDD-XXXX`, registro em `chamados`, aviso de atendimento humano). **NÃO** volta para a descrição. Após 3 respostas inválidas, recomeça a descrição.
6. **Busca e avaliação (`avaliando_resposta`):** o Gemini converte o problema em palavras-chave em inglês e escolhe a base conforme a dúvida (Stack Overflow para programação, Super User para o resto: impressora, Windows, Office, rede), consulta a Stack Exchange API e resume em português com até 3 links reais. Pergunta "Ficou compreendido?". **SIM** finaliza com o protocolo. **NÃO** faz nova busca com termos diferentes (até 2 vezes) e depois encaminha a um atendente humano.
7. **Finalizado:** novas mensagens recebem o protocolo e a orientação de enviar `reiniciar`. O comando `reiniciar` apaga a conversa (os chamados permanecem).

---

## 6. Limitações e boas práticas

* **Privacidade em testes (plano gratuito):** textos e áudios passam pela API gratuita do Gemini. Use somente dados fictícios.
* **Imagens:** o agente reconhece e sinaliza a imagem recebida, mas **não analisa seu conteúdo** (melhoria futura: análise multimodal).
* **Nomes e e-mails por voz:** nomes incomuns e e-mails complexos podem sofrer variações fonéticas. Existe correção por texto.
* **Base de busca:** Stack Overflow (código e desenvolvimento) ou Super User (usuário e equipamentos), escolhida pelo modelo; se ele não indicar a base, usa Stack Overflow. Sem chave, a API do Stack Exchange tem limite diário por IP; em caso de falha ou ausência de resultado, o agente avisa e segue o fluxo.
* **Conexão não oficial:** a Evolution com Baileys usa o WhatsApp Web e não é suportada oficialmente; há risco de bloqueio do número. Use um número secundário e poucas mensagens. Em produção, prefira a API oficial (WhatsApp Cloud API).
* **Segurança:** a porta 5678 do n8n fica exposta na rede local e todo o `.env` é repassado ao container do n8n. Em produção, restrinja a `127.0.0.1` e passe só as variáveis necessárias. Troque a senha de exemplo do Postgres.

---

## 7. Como testar

* **Testes automatizados (sem infraestrutura):** `node tests/run.js` executa a lógica dos nós de código com entradas simuladas.
* **Testes ao vivo automatizados (sem WhatsApp):** `node tests/live/run.js` dispara o webhook com telefones fictícios e lê a resposta do agente nas execuções do n8n pela API pública. Precisa de `N8N_API_KEY` no `.env` (n8n > Settings > n8n API) e do workflow publicado. `node tests/live/run.js --list` mostra os cenários e o custo estimado em chamadas ao Gemini.
* **Teste com WhatsApp real (opcional, 1 mensagem por vez):** `node tests/live/whatsapp-teste.js --confirmo-envio-real "texto"` simula uma mensagem do **número de teste** (`TEST_WHATSAPP_NUMBER` no `.env`) e o agente responde somente a esse número. Sem o número configurado e sem a flag, nada é enviado.
* **Claude Code:** o `CLAUDE.md` define as regras do projeto e `docs/claude-code-settings.json` traz as permissões sugeridas (copie para `.claude/settings.json`).
* **Via WhatsApp:** envie texto, áudio ou imagem de outro número para o WhatsApp conectado na instância `suporte`.
* **Via Postman:** `POST http://localhost:5678/webhook/atendimento` com o corpo abaixo. Não envia nada ao WhatsApp, e o webhook responde só "Workflow was started": a resposta do agente aparece na aba **Executions** do n8n, no nó `Montar resposta final`:
  ```json
  {
    "telefone": "5563999990001",
    "mensagem": "Oi, sou Ana Souza, ana@email.com"
  }
  ```

### Roteiro de validação
1. **Cadastro (texto ou voz):** dados parciais ou completos > completa `nome`, `email` e `celular`, mostra o resumo e passa a `descrevendo_ocorrencia`.
2. **Descrição curta:** `"ajuda"` > pede mais detalhes.
3. **Descrição válida:** grava `descricao`, vai a `confirmando` e repete o texto ou a transcrição.
4. **Confirmação NÃO:** volta a `descrevendo_ocorrencia`.
5. **Confirmação SIM:** gera protocolo, grava em `chamados`, avisa do atendente humano e traz a solução da busca com "Ficou compreendido?".
6. **Avaliação NÃO (até 2 vezes):** nova busca com termos diferentes; na terceira, encaminha a atendente humano.
7. **Avaliação SIM:** finaliza com o protocolo.
8. **Imagem:** o agente confirma o recebimento e pede o relato em texto ou áudio.
9. **Depois de finalizado:** responde com o protocolo. `reiniciar` apaga a conversa.
