# Máquina de Estados de Atendimento (n8n)

Workflow em **n8n** que implementa uma máquina de estados para atendimento via webhook, utilizando uma **Data table** nativa como memória persistente por telefone.

## Pré-requisitos

* [Docker](https://docker.com) e Docker Compose instalados.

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

O arquivo JSON do workflow referencia internamente o nome e o ID da tabela **`conversas`**. Portanto, **crie a tabela antes de importar o workflow**:

1. Na tela inicial (**Overview**) do n8n, abra a aba **Data tables**.
2. Clique em **Create Data table** > **From scratch**.
3. Nomeie a tabela exatamente como **`conversas`**.
4. Adicione as colunas abaixo respeitando os nomes e tipos:

| Coluna | Tipo | Descrição |
| :--- | :--- | :--- |
| `telefone` | `String` | Chave única da conversa (uma linha por contato). |
| `etapa` | `String` | Estado atual (`inicio`, `coletando_dados`, `confirmando`, `buscando_solucao`, `avaliando_resposta`, `finalizado`). |
| `nome` | `String` | Nome coletado do usuário. |
| `email` | `String` | E-mail coletado do usuário. |
| `celular` | `String` | Telefone de contato informado. |
| `descricao` | `String` | Descrição do problema ou solicitação. |
| `tentativas` | `Number` | Contador de tentativas de validação. |
| `atualizado_em` | `Date` | Data e hora da última interação. |

---

## 3. Importar e Ativar o Workflow

1. Na aba **Workflows**, clique em **Add workflow** (ou abra um workflow em branco).
2. No menu superior direito (**`...`**), selecione **Import from File...** e escolha o arquivo JSON dentro da pasta `workflows/`.
3. **Vincular a tabela:** Abra os nós de **Data table** no fluxo e confirme se a tabela `conversas` está selecionada no dropdown (necessário pois o ID gerado na sua instância local pode diferir do ID salvo no JSON).
4. Salve o workflow e ative-o (ou use **Execute workflow** para testar na URL de teste).

---

## 4. Como Testar

Envie uma requisição `POST` para a URL do Webhook (`http://localhost:5678/webhook-test/atendimento` ou `/webhook/atendimento`):

```json
{
  "telefone": "5563999990001",
  "mensagem": "Olá, preciso de atendimento"
}
```

A cada envio com o mesmo `telefone`, o registro avança sequencialmente pelas etapas na tabela `conversas`.
