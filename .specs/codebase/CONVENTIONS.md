# Convenções de Desenvolvimento e Padrões de Código

Este guia unifica a formatação e as regras estilísticas para que o código seja limpo, autoexplicativo e padronizado entre as linguagens do ecossistema.

## TypeScript / Node.js (Servidor)
- **Estrutura de Módulos:** Utilizar caminhos absolutos definidos via caminhos de mapeamento (paths) no `tsconfig.json` (Ex: `import { FFmpegService } from "@services/ffmpeg"`).
- **Tratamento de Erros:** Proibido o uso de blocos `catch` vazios. Todo erro capturado deve ser enriquecido com contexto e logado no console usando o padrão estruturado: `[TIMESTAMP] [NOME_DO_SERVIÇO] [ERRO] -> Detalhes`.
- **Tipagem:** Definição estrita de interfaces para todas as payloads de requisições e respostas de rotas da API. O uso do tipo `any` é estritamente proibido.
- **Gerenciamento Assíncrono:** Preferir o uso de sintaxe `async/await` sobre Promises encadeadas (`.then()`) para manter a legibilidade linear do código.

## Python (TV Agent)
- **Estilo:** Seguir rigorosamente as recomendações da **PEP 8**.
- **Variáveis Globais:** Devem ser mantidas ao mínimo e escritas em caixa alta caso atuem como configurações estáticas do cliente (Ex: `MQTT_BROKER`, `TV_ID`).
- **Resiliência de Conexão:** Toda comunicação com o Broker MQTT deve incluir cláusulas de tentativa e recuo exponencial (*exponential backoff*) caso a rede sofra oscilações temporárias.

## Git e Controle de Versão
- **Commits Atômicos:** Cada commit deve representar uma alteração lógica única e funcional. commits gigantes que misturam refatorações de backend com ajustes de estilo no frontend serão rejeitados.
- **Padrão de Mensagens:** Utilizar o padrão de commits semânticos (Conventional Commits):
  - `feat: ...` para novas funcionalidades.
  - `fix: ...` para correções de bugs.
  - `docs: ...` para alterações em documentações ou especificações.
  - `refactor: ...` para melhorias de código que não alteram comportamento.