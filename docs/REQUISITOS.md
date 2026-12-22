# Requisitos do desafio e onde são atendidos

| # | Requisito (e-mail do Desafio 1) | Situação | Onde |
| :-- | :--- | :--- | :--- |
| 1 | Usuário inicia a conversa no WhatsApp | Atendido | Evolution API, webhook `/webhook/atendimento`, nó `Normalizar entrada` |
| 2a | Agente recepciona e pede **nome, e-mail e celular** | Atendido | Etapa `coletando_dados`: `Basic LLM Chain` (extrator) e `Code: Valida e Responde` |
| 2b | Dados também por **áudio** | Atendido, com ressalva | `audio?` > `HTTP Request1` > `Analyze audio` > `Code: Texto final`. Nomes por voz podem variar; há correção por texto |
| 2c | Orienta que pode enviar **imagens ou áudio** da ocorrência | Atendido | Mensagem de cadastro concluído: "texto, áudio ou uma imagem com uma breve legenda" |
| 2d | Escuta o áudio, **converte em texto** e envia para confirmação | Atendido | `Analyze audio` e `Code: Etapa Descrição` ("Transcrição do seu áudio: ...") |
| 2e | Imagem da ocorrência | **Parcial** | Reconhecida e sinalizada no chamado (`[imagem enviada pelo usuário]`), **sem análise do conteúdo** |
| 3a | "Transcrição correta?" **NÃO**: volta para corrigir | Atendido | `Code: Etapa Confirmar`: volta a `descrevendo_ocorrencia` |
| 3b | **SIM**: abre o chamado | Atendido | `Abriu chamado?` > `Insert row` (tabela `chamados`, protocolo `CH-AAAAMMDD-XXXX`) |
| 3c | Orientações iniciais para aguardar atendimento humanizado | Atendido | Mensagem "Chamado registrado com sucesso" (`HTTP Request2`) |
| 3d | Conclui a triagem | Atendido | Etapa `avaliando_resposta` |
| 4a | Busca solução em **bases públicas** conforme a dúvida | Atendido, para TI | `Basic LLM Chain1` > `HTTP Request3` (Stack Exchange: Stack Overflow ou Super User) > `Basic LLM Chain2` |
| 4b | "Ficou compreendido?" **NÃO**: nova busca | Atendido | `Code: Etapa Avaliar` > `Nova busca?` (até 2 vezes, com consulta diferente) e depois atendente humano |
| 4c | **SIM**: finaliza | Atendido | `Code: Etapa Avaliar` > etapa `finalizado`, com protocolo |
| 5 | Entregar **código (Git) e documentação** | Atendido | Este repositório: `README.md`, `docs/`, `workflows/`, `tests/` |
| 6 | Apresentar o modelo funcional e as stacks | Atendido | Ver [`ARQUITETURA.md`](ARQUITETURA.md) |

## Extras além do pedido

Comandos `CORRIGIR DADOS` e `reiniciar`; limite de tentativas inválidas; tratamento de falhas de API; filtro de grupos e mensagens próprias; entrada alternativa via Postman; testes automatizados dos nós de código (`node tests/run.js`).
