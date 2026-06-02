# Especificação de Feature — Core Stream Pipeline

## Contexto e Justificativa
O coração do sistema AV over IP é a capacidade do servidor de receber uma URL externa (IPTV ou YouTube), processá-la eficientemente em segundo plano sem travar a thread principal da aplicação e convertê-la em uma transmissão estável legível por reprodutores de mídia padrão de mercado.

## Histórias de Usuário (User Stories)
- **Como** operador de um estabelecimento comercial,
  **eu quero** inserir o link de uma transmissão ao vivo ou playlist no meu painel e clicar em enviar,
  **para que** todas as TVs mudem instantaneamente e de forma sincronizada para o conteúdo escolhido.
  
- **Como** gerente do estabelecimento,
  **eu quero** poder parar imediatamente qualquer transmissão ativa através de um botão de emergência,
  **para que** as telas fiquem limpas ou em modo de espera caso o evento esportivo termine.

## Escopo Técnico da Feature

### 1. Endpoints da API REST (`/api`)
- `POST /source`: Recebe um corpo JSON contendo `{ type: "youtube" | "iptv", url: "string" }`. Dispara o ciclo de encerramento do stream anterior e inicialização do novo fluxo.
- `POST /stop`: Encerra de forma limpa qualquer subprocesso ativo do FFmpeg ou yt-dlp, liberando os recursos de rede.
- `GET /status`: Retorna o estado atual do pipeline do servidor (Ex: `{ streaming: true, currentSource: "URL", uptime: 120 }`).

### 2. Regras de Negócio e Comportamento do Sistema
- Ao processar uma URL do **YouTube**, o backend deve executar o binário do `yt-dlp` configurado para extrair o melhor stream de vídeo MP4 e injetar sua saída padrão (`stdout`) diretamente na entrada padrão (`stdin`) do processo filho do `FFmpeg`.
- Ao processar uma URL de **IPTV**, o backend deve injetar a URL diretamente nos parâmetros de rede do `FFmpeg`, ativando os sinalizadores de reconexão automática (`-reconnect 1 -reconnect_streamed 1`) para mitigar quedas na ponta da operadora de transmissão.
- O formato de encapsulamento de saída padrão para o sinal gerado via UDP será estritamente **MPEG-TS** (`-f mpegts`), garantindo compatibilidade instantânea com o demuxer de hardware das TV Boxes.

## Critérios de Aceite
1. O envio de uma nova URL válida de YouTube deve resultar na atualização do status do servidor para `streaming: true` em menos de 1.5 segundos.
2. Chamadas repetidas ao endpoint `/source` não podem criar processos zumbis ou duplicados no sistema operacional (verificável via comando `ps aux | grep ffmpeg`).
3. O endpoint `/stop` deve zerar a atividade de rede na porta UDP correspondente imediatamente após sua execução.