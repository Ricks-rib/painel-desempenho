# COD Stats — painel de desempenho com IA aplicada

**[▶ Abrir o painel](https://ricks-rib.github.io/painel-desempenho/painel.html)**  ·
**[📄 Ler o dossiê](https://ricks-rib.github.io/painel-desempenho/dossie.html)**

*Ambos abrem no navegador, sem instalar nada. O painel traz os dados reais congelados,
com os filtros e o assistente funcionando; o dossiê traz as decisões de arquitetura e
os três defeitos encontrados durante a construção.*

---

Dashboard de estatísticas de partidas de Call of Duty multiplayer, com motor de
recomendação por regra de negócio e assistente conversacional ancorado em dados
reais.

O tema é um pretexto. A estrutura é a de um **painel de gestão corporativo** —
carteira de pedidos, priorização de clientes, recomendações e assistente — e as
decisões de arquitetura são as mesmas. O que muda são os substantivos.

```
Pedidos      → Partidas
Clientes     → Jogadores
Produtos     → Armas & Loadouts
Priorização  → Recomendações de treino
```

---

## Como rodar

**Pré-requisitos:** Node 20+, pnpm, e [Ollama](https://ollama.com) com um modelo
baixado (opcional — ver abaixo).

```bash
pnpm install
cp apps/api/.env.example apps/api/.env

pnpm db:push      # cria o SQLite a partir do schema
pnpm db:seed      # popula ~800 partidas simuladas e roda o rollup
pnpm dev          # API em :4000, front em :5173
```

Para as funcionalidades de IA:

```bash
ollama pull qwen2.5:14b
```

**Sem o Ollama o projeto funciona.** O painel, os relatórios e o motor de
recomendação são completos sem ele — apenas os textos explicativos e o chat
ficam indisponíveis, e a interface diz isso. Essa não é uma conveniência: é o
teste de que a fronteira entre o que é calculado e o que é gerado está no lugar
certo.

Outros comandos:

```bash
pnpm db:reset     # recria o schema e repopula (base reproduzível: semente fixa)
pnpm db:studio    # inspeciona o banco
pnpm rollup       # reprocessa o read model  (--days N para uma janela)
pnpm typecheck    # verifica os três pacotes
```

---

## Stack

| Camada | Escolha | Por quê |
|---|---|---|
| Monorepo | pnpm workspaces | Contratos de API compartilhados sem publicar pacote |
| Frontend | React 19 + TypeScript + Vite | SPA; sem SEO a resolver, SSR não se justifica |
| Estado de servidor | TanStack Query | O problema real é *manter o número atualizado*, não buscá-lo |
| Gráficos | Recharts | Declarativo, resolve o caso comum sem D3 puro |
| UI | shadcn/ui + Tailwind v4 | Componentes no repositório, não dependência opaca |
| Backend | Express 5 + TypeScript | Camadas explícitas, sem mágica de framework |
| ORM / Banco | Prisma + SQLite | Relacional, roda local sem infraestrutura |
| LLM | Ollama (qwen2.5:14b) | Local: nenhum dado sai da máquina |

---

## As decisões que sustentam o projeto

### 1. Carga analítica separada da transacional

A decisão mais importante aqui **não é SPA vs. SSR** — é não deixar o dashboard
agregar em cima da tabela quente.

O banco tem duas camadas:

```
TRANSACIONAL (fatos, granularidade máxima, só cresce)
  matches · match_participants · match_weapon_usages

READ MODEL (pré-agregado, reescrito por um job)
  player_daily_stats · player_mode_stats · player_weapon_stats
```

A Visão Geral pede K/D médio, taxa de vitória e ranking. Servir isso agregando
`match_participants` a cada carregamento significa varrer a tabela que mais
cresce, no momento em que o usuário está olhando. O job pré-agrega uma vez; a
tela lê linhas prontas.

**O preço:** o painel passa a ser eventualmente consistente. Por isso
`/api/overview` devolve `SyncStatus` e a tela exibe a idade do dado — um painel
que assume esse custo e não informa está mentindo por omissão.

O job ([`rollup.ts`](apps/api/src/jobs/rollup.ts)) é idempotente (apaga e
reescreve a janela, em transação) e auditável (`rollup_runs` guarda janela,
duração, linhas e erro). Em Postgres o corpo dele vira `INSERT … SELECT …
GROUP BY`; a forma — janela, idempotência, auditoria — não muda.

### 2. Recomendação é regra de negócio; o LLM apenas narra

```
score = 100 × gravidade × confiança da amostra × relevância
```

Cinco regras ([`rules.ts`](apps/api/src/modules/recommendations/rules.ts)), todas
funções puras sobre um snapshot. Todos os limiares vivem num único objeto de
configuração — ajustar a sensibilidade é mudar um número, não retreinar nada.

Os três fatores existem por motivos distintos, e nenhum é opcional:

- **Confiança** impede "sua precisão com escopeta está péssima" baseado em 8 tiros.
- **Relevância** impede que um problema grave numa arma de 2% das kills enterre
  um problema moderado na arma principal.
- **Gravidade** sozinha ordena por indignação, não por prioridade.

A tela mostra a conta inteira: cada fator com sua contribuição, a soma fechando
com o score, a fórmula e o tamanho da amostra. E mostra também **as regras que
não concluíram e por quê** — ausência de alerta não é ausência de problema, e um
motor que só exibe o que encontrou parece onisciente.

O LLM recebe o resultado pronto e escreve a justificativa. Ele não decide, não
ordena, não calcula. Uma narração que cite um número ausente dos dados
calculados é descartada inteira — melhor card sem texto que card com número
inventado.

**Por que não ML:** ranking supervisionado exigiria histórico de "a recomendação
estava certa?", que não existe no início de nenhum produto. O passo seguinte de
maturidade seria aprender os *pesos* a partir do histórico de aceitação,
mantendo a estrutura de regras.

### 3. O modelo decide o quê perguntar; o sistema decide de quem é o dado

O assistente usa **function calling**, não RAG. RAG serve a conteúdo não
estruturado e estável (manuais, políticas); é péssimo para "quantas partidas
joguei hoje", porque o índice é uma cópia e cópia envelhece. Aqui todo dado é
estruturado e muda a cada partida.

São 7 ferramentas com parâmetros tipados e consultas pré-escritas
([`tools.ts`](apps/api/src/ai/tools.ts)). **Nenhuma aceita identificador de
jogador.** O `playerId` é injetado pelo servidor no momento da execução — o
parâmetro não existe na assinatura que o modelo enxerga.

Isso é a diferença entre controle de acesso e pedido educado. Escrever no prompt
"mostre apenas os dados do usuário logado" é um pedido a um sistema
probabilístico, vulnerável a prompt injection. Aqui não há caminho de código que
atenda — porque o parâmetro nunca esteve ao alcance do modelo.

### 4. Prompt é mitigação; a regra que precisa valer sempre existe em código

Encontrado em teste, e vale registrar porque é o modo de falha mais traiçoeiro:

```
Usuário: "qual arma eu mais uso?"
Modelo:  chama a ferramenta → "M4A1, 232 kills"        ✓ correto
Usuário: "e qual a minha precisão com ela?"
Modelo:  não chama ferramenta nenhuma → "68%"          ✗ inventado (real: 34,2%)
```

O prompt de sistema mandava explicitamente chamar uma ferramenta antes de
responder. Foi ignorado.

A resposta foi estrutural
([`grounding.ts`](apps/api/src/ai/grounding.ts)): todo número presente na
resposta é conferido contra os números que passaram pelo retorno das
ferramentas naquele turno. Número sem origem reprova a resposta, o sistema
injeta uma correção explícita e força nova consulta. Se reincidir, a resposta é
substituída por uma admissão de que não sabe.

Hoje a mesma sequência devolve 34,2% — o valor real.

A interface expõe **cada chamada de ferramenta** sob a resposta: qual função,
com quais argumentos, quanto demorou, se voltou dado. Um chat sobre dados que só
exibe o texto pede confiança cega.

### 5. Os dados mockados são simulados, não sorteados

O seed não gera linhas soltas: simula partidas mantendo invariantes, verificadas
a cada execução.

- As mortes do time A são exatamente as kills do time B
- Em TDM/Kill Confirmed o placar deriva das kills do time
- Acertos derivam das kills e do time-to-kill da arma; tiros derivam dos acertos
  e da precisão efetiva
- A soma das kills por arma de um jogador é igual às kills dele

Base sorteada com valores independentes tem placar que não fecha com o
scoreboard e precisão sem relação com a arma — qualquer análise em cima disso é
teatro. A semente é fixa (`SEED_RANDOM_SEED`), então a base é reproduzível.

O seed também **planta desvios de propósito** — precisão com sniper abaixo do
próprio patamar, queda de K/D em Search & Destroy, um loadout com sinergia ruim.
Sem eles, um motor de recomendação honesto não teria nada verdadeiro a dizer, e
a demonstração cairia na tentação de gerar conselho genérico. O relatório do
seed confere se os sinais sobreviveram à simulação.

---

## Estrutura

```
cod-dashboard/
├─ apps/
│  ├─ api/
│  │  ├─ prisma/
│  │  │  ├─ schema.prisma        duas camadas: transacional e read model
│  │  │  └─ seed/                simulador com invariantes
│  │  └─ src/
│  │     ├─ ai/                  ollama · tools · grounding
│  │     ├─ jobs/rollup.ts       transacional → read model
│  │     ├─ http/                validação · erros · identidade
│  │     └─ modules/             overview · matches · players · weapons
│  │                             recommendations · assistant
│  └─ web/
│     └─ src/
│        ├─ components/          ui · charts · layout · common
│        ├─ lib/                 api · queries · format · period
│        └─ pages/
└─ packages/
   └─ shared/                    domínio · métricas · contratos de API
```

**Regra de dependência:** o frontend nunca importa tipo gerado pelo Prisma. O
que atravessa a rede está declarado em `packages/shared` — se a forma das
tabelas vazasse para a tela, refatorar o schema viraria refatorar componente.

**Métricas em um lugar só:** K/D, precisão e score por minuto são definidos em
[`metrics.ts`](packages/shared/src/metrics.ts) e consumidos pela API, pelo job de
rollup e pelo motor de recomendação. O frontend formata; não calcula. É o que
evita o modo de falha clássico de dashboard — a mesma métrica com dois valores em
duas telas.

---

## Fora de escopo, deliberadamente

- **Autenticação real.** Usuário fixo simulado. Mas a *autorização* está no
  lugar desde o início: toda consulta deriva o dono de um middleware no
  servidor. Trocar por JWT é substituir o corpo de uma função.
- **Deploy.** Roda local. `pnpm build` faz typecheck e build do front.
- **Integração com API real da Activision/tracker.gg.** O `syncedAt` de cada
  partida existe justamente para ocupar o lugar do carimbo do ingestor.
- **Tema claro.** Escuro por decisão, não por limitação — a paleta foi validada
  para a superfície escura nos critérios de contraste e daltonismo.

## O que eu faria diferente com mais escala

| Hoje | Com volume real |
|---|---|
| Agregação e ordenação em TypeScript | `GROUP BY` no banco; ranking materializado por período |
| SQLite | Postgres com réplica de leitura e RLS |
| Rollup manual/no seed | Cron ou worker de fila, incremental |
| Cache de catálogo em memória | Redis com TTL |
| Polling a cada 45s | Polling + canal de eventos só para alerta crítico |
| Histórico do chat na requisição | Persistido, com `usuario_id` do servidor |
