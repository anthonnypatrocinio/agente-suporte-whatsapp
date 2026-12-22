# Máquina de Estados de Atendimento (n8n + Evolution API)

Workflow em **n8n** que implementa uma máquina de estados para atendimento via **WhatsApp (Evolution API v2)** e **Webhook (Postman)** com transcrição de áudio e extração de entidades via **Google Gemini**, utilizando uma **Data table** nativa como memória persistente por telefone.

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

## 3. Criar a Data Table (Obrigatório antes de importar)

O arquivo JSON do workflow referencia internamente a Data table **`conversas`** pelo ID **`J0GKoUppbfg3aNYU`**. Como cada instância do n8n gera um ID próprio ao criar uma tabela, **você precisa criar a tabela `conversas` antes de importar o workflow**:

1. Na tela inicial (**Overview**) do n8n, abra a aba **Data tables**.
2. Clique em **Create Data table** > **From scratch**.
3. Nomeie a tabela exatamente como **`conversas`**.
4. Adicione as colunas abaixo respeitando os nomes e tipos:

#### Tabela `conversas` (Adicionar coluna)

| Coluna | Tipo | Descrição |
| :--- | :--- | :--- |
| `protocolo` | `String` | Protocolo do chamado aberto vinculado à conversa atual. |

#### Tabela `chamados` (Criar nova)

| Coluna | Tipo | Descrição |
| :--- | :--- | :--- |
| `protocolo` | `String` | Identificador único do chamado (ex: `CH-20261222-A9F2`). |
| `telefone` | `String` | Telefone do solicitante. |
| `nome` | `String` | Nome do solicitante. |
| `email` | `String` | E-mail do solicitante. |
| `celular` | `String` | Celular de contato. |
| `descricao` | `String` | Descrição confirmada da ocorrência. |
| `origem_midia` | `String` | Indica se o relato foi enviado por `texto` ou `audio`. |
| `status` | `String` | Status atual do chamado (`aberto`). |
| `criado_em` | `Date` | Data e hora de abertura do chamado. |


---

## 4. Configurar Credenciais e Importar o Workflow

1. **Credencial do Gemini:** No menu **Credentials** do n8n, crie uma credencial do tipo **Google Gemini(PaLM) Api** e informe sua API Key.
2. **Credencial da Evolution API:** Crie uma credencial do tipo **Header Auth** (nome sugerido: `Header Auth account`):
   * **Name:** `apikey`
   * **Value:** O mesmo valor definido em `AUTHENTICATION_API_KEY` no seu `.env`.
3. **Importar JSON:** Na aba **Workflows**, crie um novo workflow, clique no menu superior direito (**`...`**) > **Import from File...** e selecione o arquivo desejado dentro de `workflows/`.
4. **Vincular tabela e credenciais:**
   * Abra os nós de **Data table** e selecione a tabela **`conversas`** recém-criada no dropdown (substituindo a referência ao ID `J0GKoUppbfg3aNYU`).
   * Abra o sub-nó **Google Gemini Chat Model** e o nó **Google Gemini (Analyze Audio)** e vincule a credencial do Gemini.
   * Abra os nós **HTTP Request** (envio de mensagem e download de mídia) e vincule a credencial **Header Auth**.
5. Salve o workflow e ative-o (**Active / Publish**).

---

## 5. Fluxo de Etapas Implementado

1. **Normalização e Filtros (`Normalizar entrada`):** Padroniza payloads do WhatsApp (Evolution API) e Postman para o formato `{ origem, telefone, jid_resposta, tipo, texto, media }`, ignorando mensagens próprias (`fromMe`), grupos (`@g.us`), listas de transmissão (`@broadcast`) e canais (`@newsletter`).
2. **Transcrição de Áudio (`audio?` -> `Analyze Audio`):** Quando `tipo === 'audio'`, busca o Base64 da mídia via `POST /chat/getBase64FromMediaMessage/suporte`, converte para `audio.ogg` e transcreve em português com o **Google Gemini**, entregando o texto unificado no nó `Code: Texto final` antes da máquina de estados.
3. **Coleta de Dados (`coletando_dados`):** Extrai `nome`, `email` e `celular` via Gemini (por texto ou voz, inclusive na 1ª mensagem), formata o nome em *Title Case*, valida formatos sem sobrescrever dados já salvos e exibe um resumo dos dados registrados ao concluir.
4. **Descrição da Ocorrência (`descrevendo_ocorrencia`):** Valida se o relato possui detalhes suficientes (mínimo de 10 caracteres), grava em `descricao` e solicita confirmação ao usuário.
5. **Confirmação (`confirmando`):** Reconhece respostas normalizadas de **SIM** (avança para `buscando_solucao`) ou **NÃO** (limpa `descricao` e retorna para `descrevendo_ocorrencia`), controlando tentativas inválidas para evitar loops.

---

## 6. Limitações e Boas Práticas

* **Privacidade em Testes (Plano Gratuito):** Os áudios e textos enviados passam pela API gratuita do Google Gemini. Utilize apenas dados fictícios e chamados simulados durante testes e demonstrações.
* **Nomes e E-mails por Voz:** Embora o prompt trate soletração e pontuação ditada, nomes próprios incomuns ou e-mails complexos enviados por áudio podem sofrer variações fonéticas.

---

## 7. Como Testar

* **Via WhatsApp:** Envie mensagens de texto ou áudios de outro número para o WhatsApp conectado na instância `suporte`.
* **Via Postman:** Envie requisições `POST` para `http://localhost:5678/webhook/atendimento`:
  ```json
  {
    "telefone": "5563999990001",
    "mensagem": "Oi, sou Ana Souza, ana@email.com"
  }
  ```

### Roteiro de Validação
1. **Cadastro (Texto ou Voz):** Envie dados parciais ou completos → completa `nome`, `email` e `celular`, exibe o resumo cadastrado e avança para `descrevendo_ocorrencia`.
2. **Descrição curta:** Envie `"ajuda"` (ou áudio vazio) → solicita mais detalhes e mantém na mesma etapa.
3. **Descrição válida (Texto ou Voz):** Envie o relato do problema → grava `descricao`, muda para `confirmando` e repete o texto/transcrição pedindo `SIM` ou `NÃO`.
4. **Confirmação:** Envie `"talvez"` (incrementa `tentativas`), `"não"` (volta para `descrevendo_ocorrencia`) ou `"sim"` (avança para `buscando_solucao`).
