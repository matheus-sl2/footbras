# Footbras Online

Clone web multiplayer do **Brasfoot**, construído para você e seus amigos gerenciarem seus clubes **simultaneamente no navegador**, sem precisar de Parsec nem revezar o mouse.

## Funcionalidades (Marcos 1 e 2)

- **112 clubes (80 brasileiros + 32 sul-americanos) + 8 Seleções Sul-Americanas:**
  - **Estaduais & Regionais** (Paulistão, Carioca, Mineiro, Gaúcho, Paranaense, Catarinense, Copa do Nordeste e Copa Verde) no início da temporada.
  - **Brasileirão Séries A, B, C e D** (38 rodadas, acesso/rebaixamento de 4 clubes) + **Copa do Brasil** (64 clubes).
  - **Copa Libertadores** (32 clubes em 8 grupos + mata-mata) e **Copa Sul-Americana** (16 clubes em 4 grupos + mata-mata).
  - **Data FIFA — Copa América** com 8 seleções, convocação de 23 atletas (sem tirar o jogador do clube) e comando paralelo ao seu clube.
- **Carreira do Técnico:** confiança da diretoria com demissão automática (gerando 3 propostas imediatas para continuar jogando), convites de clubes maiores e convites de Seleção.
- **Multiplayer em tempo real:** criação de sala por código + proteção por PIN de 4 dígitos, gerenciamento simultâneo entre rodadas, botão **Pronto** e placar ao vivo minuto a minuto sincronizado via WebSocket.
- **Substituições e tática ao vivo:** pause o jogo para mexer no time ou no intervalo (45').
- **Auto-save persistente:** salva automaticamente a cada rodada e negociação fechada (SQLite embutido localmente e PostgreSQL na nuvem).
- **Resolução completa de conflitos multiplayer:**
  - **C1 (Disputa pelo mesmo jogador da IA ou livre):** propostas fechadas com bloqueio de saldo (`reservedFunds`). Na virada de rodada vence a maior oferta (ou maior salário em empate ≤ 5%, depois divisão/reputação). Perdedores recebem estorno automático e notícia.
  - **C2 (Negociação entre amigos):** aceitar uma proposta cancela automaticamente todas as outras ofertas pendentes pelo mesmo jogador e estorna os demais compradores.
  - **C3 (Lobby):** trava atômica impedindo dois técnicos de escolherem o mesmo clube.
  - **C4 (Pausa e velocidade ao vivo):** jogo só retoma quando todos que pausaram clicam em retomar (ou o criador força retomada); velocidade efetiva = menor escolhida entre os técnicos conectados.
  - **C5 (Substituições ao vivo):** validação atômica no servidor (máximo 5, jogador em campo não expulso, reserva válido).
  - **C6 (Disputa por vaga de clube ou Seleção):** se dois amigos aceitarem proposta do mesmo time/seleção na mesma rodada, vence o técnico com maior prestígio (depois mais títulos, depois sorteio determinístico).
  - **C7 (Alerta de Pronto):** receber proposta humana ou vender titular desmarca automaticamente seu "Pronto".
  - **C8 (Sessão segura):** PIN protege contra acesso indevido e reconexão substitui a aba anterior suavemente.

## Como rodar localmente (Windows)

Requer **Node.js 24+** (que já traz `node:sqlite` embutido).

No PowerShell (use `npm.cmd` se `npm.ps1` estiver bloqueado pela política de execução):

```powershell
npm.cmd install
npm.cmd run dev
```

Depois abra no navegador:
- Frontend: `http://localhost:5173`
- API / WebSocket: `http://localhost:3001`

## Como jogar online grátis via GitHub

Você pode subir este repositório no **GitHub** e publicar gratuitamente sem deixar seu PC ligado:

1. Crie um banco **PostgreSQL gratuito** no [Neon](https://neon.tech) e copie a `DATABASE_URL`.
2. Crie um **Web Service gratuito** no [Render](https://render.com) conectado ao seu repositório do GitHub (ele detecta automaticamente o arquivo `render.yaml`, compila servidor + interface web com `npm install --include=dev && npm run build` e serve tudo em um link único `https://seu-app.onrender.com`).
3. Configure a variável de ambiente `DATABASE_URL` no painel do Render com a URL do Neon.
4. *(Opcional)* Se preferir hospedar o frontend separado na Vercel/GitHub Pages, defina `VITE_API_URL=https://seu-app.onrender.com` no build do `apps/web`.

## Documentação e Scripts

- Documento completo de arquitetura e decisões: [`docs/DESIGN.md`](docs/DESIGN.md)
- Rodar testes automatizados: `npm.cmd test`
- Verificar tipagem TypeScript: `npm.cmd run typecheck`
- Gerar build de produção: `npm.cmd run build`
