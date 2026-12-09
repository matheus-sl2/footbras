# Footbras — Documento de Design e Arquitetura

## 1. Resumo do Entendimento

- **O que é:** **Footbras**, um clone web multiplayer do **Brasfoot** que roda diretamente no navegador (desktop e celular), permitindo que amigos joguem juntos em tempo real sem depender de streaming de tela (Parsec).
- **Por que existe:** O Brasfoot original não possui suporte nativo a multiplayer online, exigindo compartilhamento de tela e revezamento de mouse. O Footbras permite que cada técnico gerencie seu clube **simultaneamente** no próprio navegador e acompanhe a rodada ao vivo sincronizada.
- **Público-alvo:** Grupos de amigos (2 a 8 técnicos humanos por sala na mesma liga).
- **Escopo do Brasfoot completo (organizado em 3 marcos):**
  - **Marco 1 (Núcleo Jogável Online):** Lobby com código + PIN, gerenciamento simultâneo, Brasileirão Séries A/B/C/D (acesso e rebaixamento), Copa do Brasil, escalação e tática, mercado de transferências (IA, livres e entre amigos), finanças básicas, placar ao vivo minuto a minuto com pausas para substituições, resolução completa de conflitos multiplayer e auto-save persistente.
  - **Marco 2 (Competições & Carreira):** Estaduais, Libertadores, Sul-Americana, Seleção, demissões e propostas de outros clubes/seleções.
  - **Marco 3 (Gestão Completa, Editor & Deploy):** Estádio (capacidade/reformas/preço dinâmico), patrocinadores, categorias de base completas, empréstimos, Editor/Importador JSON no navegador e pipeline completo de deploy gratuito via GitHub.
- **Não-objetivos explícitos:** Sem renderização 2D/3D de jogadores em campo (o foco é a simulação rápida com placar ao vivo e narração em texto clássica), sem monetização/microtransações e sem matchmaking público aberto com desconhecidos.

---

## 2. Premissas e Requisitos Não-Funcionais

1. **Acesso simples sem burocracia:** Entrada por **código da sala** (ex.: `FOOT-4821`) + **nome do técnico** + **PIN de 4 dígitos** (hash no servidor), dispensando cadastro com e-mail/senha.
2. **Escala:** 2 a 8 técnicos humanos por sala + ~80 clubes simulados no mundo (cabendo confortavelmente em planos gratuitos).
3. **Desempenho:** Simulação da rodada inteira em milissegundos no servidor e transmissão minuto a minuto via WebSocket com reconexão automática.
4. **Confiabilidade e hibernação (*cold start*):** Auto-save no banco após cada rodada e negociação aceita; caso um plano gratuito (ex.: Render) hiberne por inatividade ou um jogador feche a aba, basta reabrir com código + PIN para retomar do ponto exato.
5. **Responsividade e Acessibilidade:** Interface inspirada na agilidade do Brasfoot clássico (cores do clube no topo, tabelas densas e claras, narração ao vivo + tabela lado a lado), utilizável tanto em PC quanto em celular.

---

## 3. Registro de Decisões (Decision Log)

| Decisão | Alternativas Consideradas | Motivo da Escolha |
| :--- | :--- | :--- |
| **Monorepo TypeScript (`shared` + `engine` + `server` + `web`)** | Cloudflare Workers + Durable Objects; Next.js + Supabase Realtime | Linguagem única ponta a ponta; motor 100% puro permite testar temporadas inteiras em ms; servidor Node/WS dá controle total do relógio ao vivo e pausas sem lock-in de provedor. |
| **Deploy integrado ao GitHub (Vercel/Pages + Render + Neon Postgres; SQLite local)** | Apenas GitHub Pages (estático); Docker pago | GitHub Pages não roda WebSocket nem banco; conectando o mesmo repositório GitHub ao Render (grátis) + Neon Postgres (grátis) + Vercel/Pages (grátis), o jogo fica acessível por link público sem deixar o PC ligado. Localmente usa `node:sqlite` embutido do Node 24 sem setup extra. |
| **Modelo de dados completo desde o Dia 1 com entrega em 3 marcos** | Construir apenas Série A sem preparar estruturas de estádio/seleção/carreira | Evita refatorações grandes no banco e nos contratos ao evoluir para Estaduais, Continentais, Seleção e Base. |
| **Visual moderno inspirado no Brasfoot clássico** | Cópia retrô exata de janelas Win32; UI pesada estilo Football Manager | Preserva a velocidade de clique e clareza das listas e placar ao vivo do Brasfoot com ergonomia responsiva no navegador. |

---

## 4. Arquitetura e Modelo de Dados

```text
c:\FOOTBRAS
├── packages/shared   # Contratos de tipos, protocolo WebSocket e schema de pacotes JSON
├── packages/engine   # Motor puro de simulação (regras, partidas, mercado, calendário, finanças)
├── apps/server       # Servidor Fastify + WebSocket autoritativo + persistência (SQLite / Postgres)
├── apps/web          # Interface React + Vite + Tailwind CSS
└── data/default-pack # Base inicial realista de 80 clubes brasileiros (Séries A, B, C, D)
```

### Principais Entidades (`WorldState`)
- **`Club`:** `id`, `name`, `shortName`, `state`, `division` (`A|B|C|D`), `primaryColor`, `secondaryColor`, `reputation`, `boardConfidence`, `cash`, `reservedFunds`, `stadiumName`, `stadiumCapacity`, `ticketPrice`, `lineup` (11 IDs), `bench` (até 7 IDs), `tactics` (`formation`, `style`, `marking`).
- **`Player`:** `id`, `name`, `clubId` (`null` se livre), `position` (`GOL|LAT|ZAG|MEI|ATA`), `age`, `strength` (1–99), `traits` (até 2 características especiais), `energy`, `morale`, `salary`, `marketValue`, `yellowCards`, `redCards`, `suspendedMatches`, `injuredMatches`, `listedForSale`, `goalsSeason`, `assistsSeason`.
- **`Manager`:** `id`, `name`, `pinHash`, `clubId`, `isHost`, `connected`, `ready`, `aiTakeover`, `preferredSpeed`, `prestige`.
- **`Competition` / `Fixture`:** Séries A, B, C e D (38 rodadas, turno e returno) e Copa do Brasil (64 clubes em fases eliminatórias com disputa de pênaltis em caso de empate).
- **`TransferOffer`:** `id`, `playerId`, `fromClubId`, `toClubId` (`null` se livre), `targetType` (`AI_CLUB|FREE_AGENT|HUMAN_CLUB`), `amount`, `offeredSalary`, `status` (`PENDING|ACCEPTED|REJECTED|CANCELLED`), `createdRound`.

---

## 5. Matriz de Resolução de Conflitos Multiplayer

| Cenário de Conflito | Regra de Resolução |
| :--- | :--- |
| **C1 — Dois ou mais amigos tentam comprar o mesmo jogador da IA ou livre na mesma rodada** | **Proposta fechada + bloqueio de saldo (`reservedFunds`) + leilão determinístico na virada da rodada.** Nenhum técnico vê propostas pendentes dos amigos à IA antes da virada. Ao enviar proposta, `amount` é bloqueado em `reservedFunds` (evitando gastar o mesmo dinheiro duas vezes). Na virada de rodada, ofertas aceitas pelo clube vendedor/atleta são ranqueadas por: **(1)** maior valor de transferência (se diferença > 5%); **(2)** empate técnico (≤ 5% ou livre): maior salário oferecido; **(3)** maior divisão (`A > B > C > D`) e reputação do clube; **(4)** PRNG determinístico. Perdedores têm `reservedFunds` estornado e recebem notícia detalhando quem venceu e os valores. |
| **C2 — Negociação direta entre amigos / múltiplas ofertas pelo jogador de um amigo** | Estado explícito (`PENDING`, `ACCEPTED`, `REJECTED`, `CANCELLED`) com reserva de saldo do comprador. Quando o técnico dono aceita uma proposta, todas as outras propostas `PENDING` pelo mesmo `playerId` são **canceladas automaticamente**, com estorno imediato de `reservedFunds` e notificação aos demais ofertantes. |
| **C3 — Escolha do mesmo clube no Lobby** | Lock atômico no servidor por `clubId`. O segundo técnico recebe erro imediato se o clube já estiver ocupado. |
| **C4 — Pausa simultânea e divergência de velocidade no Placar Ao Vivo** | Conjunto `pausedBy: Set<managerId>`. O relógio só retoma quando todos que pausaram clicarem em retomar (ou o host usar **Forçar retomada**). A velocidade efetiva da rodada é a **menor velocidade** selecionada entre os técnicos conectados. |
| **C5 — Substituição ou tática no limite do minuto (race condition)** | O servidor valida atomicamente antes de aplicar: partida em andamento (`!finished`), minuto `< 90`, jogador saindo em campo e não expulso, reserva válido e não usado, máximo de **5 substituições** por partida. |
| **C6 — Disputa por vaga de clube da IA ou Seleção** | Se dois técnicos aceitarem propostas para o mesmo clube/seleção na mesma rodada, a oferta fica `ACCEPTED_PENDING` e resolve na virada por: **(1)** maior `prestige`, **(2)** maior `titlesWon`, **(3)** PRNG determinístico. |
| **C7 — Receber oferta humana ou perder titular após marcar "Pronto"** | O servidor desmarca automaticamente `ready = false` do técnico afetado e envia alerta visual, evitando iniciar a rodada com elenco desfalcado ou sem ver a proposta recebida. |
| **C8 — Múltiplas abas ou acesso ao time de outro amigo** | Autenticação obrigatória por **PIN de 4 dígitos** (hash no servidor) + `sessionToken`. Nova conexão autenticada do mesmo técnico substitui suavemente a aba anterior sem corromper o estado. |

---

## 6. Roadmap dos Marcos

1. **Marco 1 (Concluído):** Monorepo, motor de Séries A/B/C/D + Copa do Brasil, multiplayer em tempo real, conflitos C1–C5/C7–C8 e auto-save SQLite/Postgres.
2. **Marco 2 (Concluído):** Temporada unificada de 75 rodadas (Estaduais/Regionais, Séries A–D, Copa do Brasil, Libertadores com 32 clubes, Sul-Americana com 16 clubes e Copa América com 8 Seleções), clubes estrangeiros com elencos reais, demissões automáticas, propostas de carreira, gestão completa de Seleção e Conflito C6.
3. **Marco 3 (Concluído):** Reforma/expansão de estádio com obras por rodada e projeção dinâmica de ingresso, contratos de patrocínio (luvas, fixo por rodada, bônus por vitória e rescisão), categorias de base interativas (evolução do CT, peneiras, promoção e dispensa), empréstimos com divisão salarial, vencimento automático e devolução antecipada, além do Editor/Importador de pacotes JSON direto no navegador.
