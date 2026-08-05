# Skill — Convenções TypeScript (server/)

Padrões obrigatórios para o backend deste projeto.

---

## Regras gerais

- Não usar `any`.
- Usar `unknown` quando o tipo não for conhecido e fazer narrowing explícito.
- Utilizar apenas ES modules com `import` e `export`.
- Usar `async/await`; não usar callbacks como padrão de fluxo assíncrono.
- Tratar erros com log e resposta consistente; nunca silenciar exceções.
- Capturar `error` e `close` em processos externos.
- Evitar valores mágicos; centralizar constantes do projeto.
- Preferir `const` e estruturas imutáveis sempre que possível.

---

## Organização por camadas

O backend deve seguir separação clara de responsabilidades.

- **Routes**: recebem a requisição, validam a entrada, chamam serviços e devolvem a resposta HTTP.
- **Services**: concentram a regra de negócio e orquestram o fluxo da aplicação.
- **Repositories**: concentram acesso a banco, cache ou qualquer persistência.
- **Middlewares**: tratam responsabilidades transversais, como autenticação, autorização, validação e erro.

Fluxo esperado de dependência:

- `routes -> services -> repositories`

Regras obrigatórias:

- Route não implementa regra de negócio.
- Route não acessa banco diretamente.
- Service não conhece `Request` nem `Response`.
- Repository não conhece HTTP nem Express.

---

## Estrutura do projeto

A estrutura deve refletir as responsabilidades da aplicação.

Pastas recomendadas:

- `routes/` para endpoints.
- `services/` para regras de negócio.
- `repositories/` para persistência.
- `middleware/` para validação, autenticação e tratamento de erro.
- `schemas/` para validação de entrada.
- `types/` para contratos compartilhados.
- `utils/` para helpers realmente reutilizáveis.

A estrutura deve permanecer simples, previsível e consistente ao longo do projeto.

---

## Tipagem

Toda tipagem compartilhada deve ser centralizada.

- Tipos globais e contratos de domínio devem ficar em `src/types/index.ts`.
- Usar `interface` para contratos de objetos.
- Usar `type` para unions, aliases e composições.
- Não fazer cast de payload sem validação prévia.
- Preferir contratos explícitos em parâmetros e retornos.
- Usar `readonly` em payloads e estruturas que não devem ser mutadas.

A tipagem deve tornar o comportamento do sistema mais previsível, não apenas satisfazer o compilador.

---

## Validação

Toda entrada externa deve ser validada antes de entrar na regra de negócio.

Isso inclui:

- corpo da requisição
- parâmetros de rota
- query string
- variáveis de ambiente
- payloads vindos de integrações externas

A validação deve acontecer na borda da aplicação, preferencialmente via schema e middleware.

Não é permitido confiar em cast manual como estratégia de validação.

---

## Tratamento de erros

O projeto deve ter um padrão único para falhas.

- Erros de domínio devem ser modelados explicitamente.
- Erros devem carregar contexto suficiente para diagnóstico.
- O formato de resposta de erro deve ser consistente em toda a API.
- O tratamento final deve ser centralizado em middleware.
- Nunca usar `catch` vazio.
- Nunca lançar string em vez de objeto de erro.

Erros esperados de negócio devem ser tratados como parte do design da aplicação, não como exceção improvisada.

---

## Convenções para routes

Routes devem ser curtas e objetivas.

Responsabilidades permitidas:

- receber request
- acionar validação
- chamar service
- devolver status e payload HTTP
- encaminhar falhas para o middleware de erro

Responsabilidades proibidas:

- implementar regra de negócio
- acessar banco diretamente
- manter lógica extensa
- normalizar manualmente erro em cada endpoint

---

## Convenções para services

Services representam o núcleo da aplicação.

Responsabilidades esperadas:

- aplicar regras de negócio
- coordenar repositories e integrações
- validar invariantes de domínio
- lançar erros de domínio quando necessário
- emitir eventos apenas quando houver ganho real de desacoplamento

Services devem ser independentes de transporte. A mesma regra deve poder ser reutilizada fora do HTTP.

---

## Convenções para repositories

Repositories existem para abstrair persistência.

- Toda lógica de acesso a dados deve ficar nessa camada.
- SQL, ORM e detalhes de driver não devem vazar para services.
- Repository não deve conter regra de negócio complexa.
- Repository deve expor operações claras e previsíveis.

Quando a aplicação crescer, a troca de mecanismo de persistência deve impactar o mínimo possível fora dessa camada.

---

## Logs

Logs devem ser estruturados e úteis.

- Todo log deve ter contexto.
- Logs devem ajudar diagnóstico, auditoria e observabilidade.
- Não registrar credenciais, tokens ou dados sensíveis.
- Evitar logs genéricos sem informação de origem.
- Em produção, preferir logger estruturado em vez de `console.log` espalhado.

Log sem contexto é ruído.

---

## Processos externos e integrações

Toda integração externa deve ser tratada como ponto de falha.

- Capturar falhas de execução.
- Monitorar encerramento do processo.
- Registrar saída relevante para diagnóstico.
- Nunca assumir sucesso implícito.
- Garantir liberação de recursos quando necessário.

Integrações instáveis devem ser isoladas e observáveis.

---

## Inicialização da aplicação

O bootstrap da aplicação deve ficar concentrado em um único ponto de entrada.

- Carregar configuração logo no início.
- Registrar middlewares antes das rotas quando apropriado.
- Registrar o middleware de erro por último.
- Encerrar o processo em falhas fatais de inicialização.
- Manter a inicialização simples e previsível.

---

## Configuração TypeScript

O projeto deve operar em modo estrito.

Diretrizes obrigatórias:

- `strict` habilitado.
- checagens adicionais para índices e retornos implícitos habilitadas.
- propriedades opcionais tratadas com rigor.
- compilação configurada para Node moderno com ES modules.

A configuração do TypeScript deve forçar segurança e consistência, não conveniência temporária.

---

## Scripts do projeto

O projeto deve ter scripts mínimos e previsíveis para:

- desenvolvimento
- build
- execução em produção
- checagem de tipos
- lint

Esses scripts devem ser padronizados entre serviços do mesmo ecossistema sempre que possível.

---

## Nomenclatura

Nomes devem ser claros, específicos e consistentes.

- Tipos e interfaces em `PascalCase`.
- Variáveis e funções em `camelCase`.
- Classes de erro com sufixo `Error`.
- Schemas com sufixo `Schema`.
- Eventos com padrão `dominio:acao`.
- Evitar nomes genéricos como `data`, `obj`, `info`, `handler` e `process`.

Nome ruim aumenta acoplamento cognitivo.

---

## Anti-padrões proibidos

- usar `any`
- lógica de negócio em route
- acesso a banco fora de repository
- cast sem validação
- erro silencioso
- `catch` vazio
- logs sem contexto
- formatos diferentes de erro por endpoint
- funções grandes com múltiplas responsabilidades
- imports circulares
- helpers genéricos sem responsabilidade clara

---

## Checklist de revisão

Antes de considerar um arquivo pronto, validar:

- a responsabilidade do arquivo está clara
- os tipos estão explícitos
- a entrada externa está validada
- o tratamento de erro está consistente
- a lógica de negócio não vazou para a borda HTTP
- o acesso a dados está isolado
- os logs têm contexto
- os nomes estão claros
- o arquivo está pequeno o suficiente para ser compreendido rapidamente

---

## Regra-mãe

**Route é borda HTTP. Service é negócio. Repository é dados.**
EOF && wc -l output/convenções-typescript-backend-orientação.md | awk '{print $1}'
