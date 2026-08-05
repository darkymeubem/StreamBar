# Spec — Controle Individual por TV

## Problema

O botão "Parar" no painel encerra o FFmpeg globalmente, derrubando o stream para todas as TVs ao mesmo tempo. Se apenas uma TV apresenta problema, o operador não tem como pará-la sem afetar as demais.

## Solução

Permitir que o operador pare ou reinicie o `mpv` em uma TV específica via MQTT, sem interromper o stream global para as outras.

## User Stories

**US-1** — Como operador, quero parar uma TV específica sem afetar as demais, para que problemas em um aparelho não interrompam o bar inteiro.

**US-2** — Como operador, quero religar uma TV específica enquanto o stream continua para as outras, sem precisar reiniciar tudo.

**US-3** — Quando inicio um novo stream global, todas as TVs (inclusive as que estavam paradas manualmente) devem religar automaticamente.

## Critérios de aceite

- Botões ▶/■ visíveis diretamente no `TVCard` para TVs online
- Ação por TV não afeta outras TVs
- Novo stream global via `POST /api/source` envia `start` para todas as TVs conhecidas
- Estado reflete na UI automaticamente via Socket.io (sem polling)
- TV offline: botões desabilitados
