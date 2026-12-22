# Arquitetura

## Visão geral

```mermaid
flowchart LR
  U[Usuário no WhatsApp] --> EV[Evolution API v2<br/>Baileys, instância suporte]
  PM[Postman] --> WH
  EV -- "webhook MESSAGES_UPSERT" --> WH[n8n: Webhook /atendimento]
  WH --> NO[Normalizar mensagem<br/>filtra grupos e mensagens próprias]
  NO --> AU{áudio?}
  AU -- sim --> TR[Baixa mídia na Evolution<br/>Gemini transcreve]
  AU -- não --> TF
  TR --> TF[Definir texto final]
  TF --> ST[(Data table conversas<br/>estado por telefone)]
  ST --> SW{Etapa}
  SW --> MR[Montar resposta final]
  MR --> OUT[Envia pela Evolution<br/>sendText]
  OUT --> U
  SW -. "SIM na confirmação" .-> CH[(Data table chamados)]
  SW -. "busca" .-> SE[Gemini gera consulta<br/>Stack Exchange API<br/>Gemini resume em PT]
```

## Máquina de estados

```mermaid
stateDiagram-v2
  [*] --> coletando_dados: 1ª mensagem
  coletando_dados --> coletando_dados: faltam dados
  coletando_dados --> descrevendo_ocorrencia: nome, e-mail e celular válidos
  descrevendo_ocorrencia --> descrevendo_ocorrencia: descrição curta ou imagem sem legenda
  descrevendo_ocorrencia --> coletando_dados: CORRIGIR DADOS
  descrevendo_ocorrencia --> confirmando: descrição válida (texto, áudio ou imagem com legenda)
  confirmando --> descrevendo_ocorrencia: NÃO ou 3 respostas inválidas
  confirmando --> avaliando_resposta: SIM, abre chamado e busca solução
  avaliando_resposta --> avaliando_resposta: NÃO, nova busca (até 2 vezes)
  avaliando_resposta --> finalizado: SIM, ou 3º NÃO (atendente humano)
  finalizado --> [*]
```

O comando `reiniciar`, em qualquer etapa, apaga a conversa (os chamados permanecem).

## Mapa dos nós (n8n)

| Bloco | Nós |
| :--- | :--- |
| Entrada | `Receber mensagem (Webhook)` > `Normalizar mensagem` > `Mensagem válida?` |
| Áudio | `É áudio?` > `Baixar áudio (Evolution)` > `Converter áudio em arquivo` > `Transcrever áudio (Gemini)` |
| Texto e comandos | `Definir texto final` > `Comando reiniciar?` (`Apagar conversa` > `Mensagem de reinício`) |
| Estado da conversa | `Buscar conversa` > `Conversa já existe?` (`Criar conversa (coletando dados)`) > `Roteador por etapa` |
| Etapa 1: cadastro | `Extrair nome, e-mail e celular (IA)` > `Validar cadastro e responder` > `Salvar dados do cadastro` > `Cadastro completo?` > `Avançar para descrição` |
| Etapa 2: descrição | `Etapa: receber descrição` > `Avançar para confirmação` |
| Etapa 3: confirmação | `Etapa: confirmar transcrição` > `Usuário confirmou?` (SIM: `Registrar chamado` > `Salvar protocolo na conversa` > `Origem é WhatsApp? (aviso de chamado)` > `Avisar chamado registrado (WhatsApp)`; NÃO: `Salvar resposta à confirmação`) |
| Etapa 4: busca | `Gerar consulta de busca (IA)` > `Buscar no Stack Exchange` > `Filtrar 3 melhores resultados` > `Resumir resultados em português (IA)` > `Montar resposta da busca` |
| Etapa 4: avaliação | `Etapa: avaliar se compreendeu` > `Salvar avaliação` > `Nova busca?` (SIM volta à busca) |
| Saída | `Montar resposta final` > `Origem é WhatsApp? (resposta)` > `Enviar resposta (WhatsApp)` |

## Decisões de arquitetura

| Decisão | Motivo |
| :--- | :--- |
| Máquina de estados numa Data table, uma linha por telefone | Memória persistente e simples de inspecionar, sem banco externo. Cada mensagem é um evento independente. |
| Regras (SIM/NÃO, validações, protocolo) em nós **Code** determinísticos; o LLM só extrai dados e resume | Comportamento previsível e testável. O LLM não decide o fluxo. |
| Entrada unificada (`Normalizar mensagem`) para Evolution e Postman | Permite testar o fluxo sem WhatsApp. |
| Evolution API (Baileys) no lugar da WhatsApp Cloud API | A Cloud API aceitou os envios, mas não entregou as mensagens de teste (bloqueio de segurança na conta Meta). A Evolution funciona só com um número secundário. Em produção, o caminho correto é a API oficial. |
| O webhook responde na hora ("Workflow was started") e o envio da resposta acontece depois, pelo nó HTTP da Evolution | A Evolution recebe a confirmação imediata e não reenvia o evento enquanto os nós de LLM e a busca processam. Pelo Postman, a resposta do agente aparece nos dados da execução no n8n (não no corpo da requisição). |
| Busca no Stack Exchange (Stack Overflow ou Super User) | Bases públicas, gratuitas e sem chave. O modelo escolhe a base: código vai ao Stack Overflow e problemas de usuário e equipamentos ao Super User. |
| `onError: continueRegularOutput` nos nós de LLM, busca e envio | Falha de API vira mensagem de fallback em vez de silêncio. |
| Dados fictícios e plano gratuito do Gemini | Privacidade e custo zero nos testes. |

## Stacks

n8n 3.5.6 (Docker) · Evolution API v2.3.8 (Baileys) com PostgreSQL 15 e Redis 7 · Google Gemini (Flash-Lite, texto e áudio) · Stack Exchange API · Postman · Git/GitHub.
