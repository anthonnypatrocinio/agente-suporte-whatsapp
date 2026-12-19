# Máquina de Estados de Atendimento (n8n)

Workflow em **n8n** que implementa uma máquina de estados para atendimento via webhook com extração de entidades via **Google Gemini**, utilizando uma **Data table** nativa como memória persistente por telefone.

## Pré-requisitos

* [Docker](https://docker.com) e Docker Compose instalados.
* Chave de API do [Google AI Studio (Gemini)](https://google.com).

## 1. Configuração e Subida do Ambiente

1. Crie o arquivo `.env` na raiz do projeto a partir do modelo `.env.example`:
   ```bash
   cp .env.example .env
   ```

2. Preencha o `.env` com as configurações de fuso horário de São Paulo (`-03:00`) e cookie local:
   ```env
   GENERIC_TIMEZONE=America/Sao_Paulo
   TZ=America/Sao_Paulo
   N8N_SECURE_COOKIE=false
   ```

3. Suba o container do n8n:
   ```bash
   docker compose up -d
   ```

4. Acesse **`http://localhost:5678`** no navegador e conclua o cadastro local inicial.

---

## 2. Criar a Data Table (Obrigatório antes de importar)

O arquivo JSON do workflow referencia internamente a Data table **`conversas`** pelo ID **`J0GKoUppbfg3aNYU`**. Como cada instância do n8n gera um ID próprio ao criar uma tabela, **você precisa criar a tabela `conversas` antes de importar o workflow**:

1. Na tela inicial (**Overview**) do n8n, abra a aba **Data tables**.
2. Clique em **Create Data table** > **From scratch**.
3. Nomeie a tabela exatamente como **`conversas`**.
4. Adicione as colunas abaixo respeitando os nomes e tipos:

| Coluna | Tipo | Descrição |
| :--- | :--- | :--- |
| `telefone` | `String` | Chave única da conversa (uma linha por contato). |
| `etapa` | `String` | Estado atual (`coletando_dados`, `descrevendo_ocorrencia`, `confirmando`, `buscando_solucao`, `avaliando_resposta`, `finalizado`). |
| `nome` | `String` | Nome coletado do usuário. |
| `email` | `String` | E-mail coletado do usuário. |
| `celular` | `String` | Telefone de contato informado. |
| `descricao` | `String` | Descrição do problema ou solicitação. |
| `tentativas` | `Number` | Contador de tentativas de validação. |
| `atualizado_em` | `Date` | Data e hora da última interação. |

---

## 3. Configurar Credencial e Importar o Workflow

1. **Credencial do Gemini:** No menu **Credentials**, crie uma credencial do tipo **Google Gemini(PaLM) Api** e informe sua API Key.
2. **Importar JSON:** Na aba **Workflows**, crie um novo workflow, clique no menu superior direito (**`...`**) > **Import from File...** e selecione o arquivo dentro de `workflows/`.
3. **Vincular tabela e credencial:**
   * Abra os nós de **Data table** e selecione a tabela **`conversas`** recém-criada no dropdown (substituindo a referência ao ID `J0GKoUppbfg3aNYU` da instância original).
   * Abra o sub-nó **Google Gemini Chat Model** e vincule a credencial criada no passo 1.
4. Salve o workflow e ative-o (ou clique em **Execute workflow** para usar a URL de teste).

---

## 4. Como Testar

Envie requisições `POST` para a URL do Webhook (`http://localhost:5678/webhook-test/atendimento` ou `/webhook/atendimento`):

```json
{
  "telefone": "5563999990001",
  "mensagem": "Oi, sou Ana Souza, ana@email.com"
}
```

* **1ª mensagem (novo telefone):** Cria a linha na tabela já na etapa `coletando_dados`, processa imediatamente o conteúdo enviado pela IA e retorna a saudação solicitando apenas os dados que ainda faltarem (ou avançando direto se os três dados já tiverem sido informados).
* **Mensagens seguintes:** O modelo extrai os dados informados de forma incremental, valida os formatos sem sobrescrever o que já foi salvo e avança automaticamente para `descrevendo_ocorrencia` quando `nome`, `email` e `celular` estiverem completos.