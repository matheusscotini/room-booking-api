# API de reservas de salas

API em Node.js e TypeScript para cadastrar salas, consultar a agenda, reservar um período e cancelar uma reserva. Uma sala pode ter reuniões consecutivas. Se duas pessoas disputarem horários sobrepostos, o PostgreSQL impede que as duas reservas sejam confirmadas.

## Execução local

Para subir a API, use Docker com Compose v2, porta 3000 disponível e acesso à internet no primeiro build. O Compose usa credenciais de demonstração e publica a API apenas na máquina local. Não exige Node.js nem PostgreSQL instalados no host.

Na raiz do projeto, execute

```sh
docker compose up -d --build
docker compose ps
```

O Compose inicia o PostgreSQL 18, aplica as migrations em um processo separado e inicia a API quando elas terminam. Aguarde até que a API apareça como `healthy` em `docker compose ps`. Para diagnosticar falhas, use `docker compose logs migrations api`. A saída do serviço `migrations` com código zero é esperada.

- [Swagger UI](http://localhost:3000/docs) permite experimentar os endpoints.
- [OpenAPI](http://localhost:3000/docs-json) fornece os contratos em JSON.
- [Liveness](http://localhost:3000/health/live) verifica o processo. [Readiness](http://localhost:3000/health/ready) consulta o banco e retorna 503 se a tabela de reservas estiver inacessível.

Para encerrar, use `docker compose down`. O volume preserva os registros entre execuções. Se a porta estiver ocupada, copie `.env.example` para `.env`, altere `PORT` e ajuste a porta nos exemplos. O Compose configura a conexão interna automaticamente.

## Fluxo de uso

Os exemplos usam Bash, curl e jq. O Swagger permite realizar o mesmo fluxo sem esses utilitários. Execute os blocos no mesmo terminal. Cada execução cria uma sala com um nome diferente e termina com uma reserva ativa. Assim é possível repetir o exemplo sem apagar dados.

```bash
api=http://localhost:3000/api/v1

name="Sala Executiva $(date +%s)-$RANDOM"
room=$(curl -fsS "$api/rooms" -H 'Content-Type: application/json' \
  -d "$(jq -n --arg name "$name" '{name: $name}')" | jq -er .id)
curl -sS "$api/rooms/$room"

payload=$(jq -n --arg id "$room" '{
  roomId: $id,
  responsibleName: "Ana",
  startAt: "2030-04-15T10:00:00-03:00",
  endAt: "2030-04-15T11:00:00-03:00"
}')

reserve() {
  curl -sS "$api/reservations" -H 'Content-Type: application/json' -d "$payload"
}

reservation=$(reserve | jq -er .id)
curl -sS "$api/reservations/$reservation"

# A segunda tentativa encontra o horário ocupado e retorna 409.
reserve | jq

# O cancelamento retorna 204. Repetir mantém o primeiro cancelledAt.
curl -i -X PATCH "$api/reservations/$reservation" \
  -H 'Content-Type: application/merge-patch+json' \
  -d '{"status":"CANCELLED"}'

# O mesmo horário volta a ficar livre. A agenda mostra ambos os registros.
reserve | jq
curl -sS "$api/reservations?roomId=$room" | jq
```

## Contratos

Todos os caminhos abaixo usam o prefixo `/api/v1`. As criações retornam o registro e o endereço do recurso em `Location`.

| Método e recurso | Comportamento | Sucesso |
|---|---|---|
| POST /rooms | Cadastra a sala com nome obrigatório | 201 |
| GET /rooms | Ordena por nome e ID | 200 |
| GET /rooms/{id} | Consulta uma sala | 200 |
| POST /reservations | Reserva o período informado | 201 |
| GET /reservations | Ordena por início e ID, incluindo o histórico | 200 |
| GET /reservations/{id} | Consulta uma reserva, inclusive cancelada | 200 |
| PATCH /reservations/{id} | Aceita apenas a alteração para CANCELLED | 204 |

POST recebe `application/json`. PATCH aceita `application/merge-patch+json` ou `application/json`. O limite do corpo é 32 KiB.

As listas retornam `data` e `pagination` com `page`, `limit` e `hasNext`. Informe `page` e `limit` como inteiros decimais positivos. A primeira página é 1. O limite padrão é 20, com máximo de 100. Uma consulta sem resultados retorna 200 com lista vazia.

Em reservas, combine `roomId`, `status` (ACTIVE ou CANCELLED), `from` e `to`. Uma reunião das 9h às 12h aparece em uma consulta das 10h às 11h. Com apenas `from`, o fim deve ser posterior ao limite. Com apenas `to`, o início deve ser anterior ao limite.

```bash
curl -sSG "$api/reservations" \
  --data-urlencode "roomId=$room" --data-urlencode 'status=ACTIVE' \
  --data-urlencode 'from=2030-04-15T13:00:00Z' \
  --data-urlencode 'to=2030-04-15T14:00:00Z' | jq
```

Erros usam `application/problem+json`. O campo `code` permite tratar falhas sem interpretar mensagens. O `requestId` também acompanha a resposta em `X-Request-Id` e identifica a requisição nos logs.

| HTTP | Motivo |
|---|---|
| 400 | Campo ausente, desconhecido, formato inválido ou JSON malformado |
| 404 | Sala ou reserva individual inexistente |
| 409 | Nome de sala em uso (`ROOM_NAME_CONFLICT`) |
| 409 | Período ocupado (`RESERVATION_TIME_CONFLICT`) |
| 413 / 415 | Corpo acima do limite ou tipo de conteúdo incompatível |
| 422 | Início maior ou igual ao fim, ou mudança de status proibida |
| 500 / 503 | Erro inesperado ou indisponibilidade temporária |

## Premissas

- Considerei um único escritório. O nome da sala é único sem diferenciar caixa e com espaços normalizados, de 1 a 100 caracteres. O nome do responsável é obrigatório e aceita até 150 caracteres. Ambos os nomes rejeitam o caractere nulo. Um organizador pode reservar salas diferentes no mesmo período.
- As datas incluem segundos e fuso explícito (Z ou offset), com precisão de até milissegundos. A API devolve UTC e armazena os instantes em `timestamptz(3)`. O offset original não é preservado.
- Como o enunciado não define duração máxima, antecedência ou horário comercial, a API aceita períodos passados e reservas que atravessam dias.
- ACTIVE significa que o registro não foi cancelado, independentemente da data. O cancelamento administrativo mantém o período original e registra o primeiro instante de cancelamento. Não há exclusão física nem reativação.

## Decisões técnicas

Escolhi Node.js com TypeScript pela familiaridade com o ecossistema e pela possibilidade de verificar os contratos entre as camadas durante a compilação. O NestJS organiza as rotas, a validação e a injeção de dependências.

Cada módulo agrupa as operações de aplicação em uma classe TypeScript com um contrato de persistência. Os controllers tratam HTTP. O domínio valida o período e o responsável. O Drizzle permite escrever consultas tipadas e manter as regras específicas do PostgreSQL nas migrations SQL. Essa separação permite testar as regras sem carregar o framework.

### Como a aplicação evita reservas sobrepostas

Uma consulta de disponibilidade seguida por uma gravação deixa uma janela em que dois clientes podem observar o mesmo horário livre. A criação faz um INSERT com RETURNING.

A constraint parcial `ex_room_period` combina igualdade da sala via btree_gist e interseção de intervalos via GiST para registros ACTIVE. O intervalo inclui o início e exclui o fim, de modo que 10h–11h e 11h–12h podem coexistir. A garantia vale também para processos distintos que escrevam no mesmo banco.

A API traduz a violação 23P01 dessa constraint em 409. Deadlock e falha de serialização permitem repetir a instrução abortada até três tentativas totais, com espera progressiva e variação aleatória. Uma falha de rede com resultado desconhecido não dispara repetição automática.

O cancelamento faz UPDATE apenas se o estado ainda for ACTIVE. Quando nenhuma linha muda, uma leitura distingue um ID inexistente de uma repetição. Isso pressupõe que cancelamento é terminal e que registros não são apagados. Uma futura reativação exigiria rever essa decisão.

### Evolução do banco

O PostgreSQL 18 gera UUID v7. A migration SQL em `migrations/` é a referência da estrutura física, inclusive constraints e índices. Para novas alterações, use migrations SQL versionadas (`npx drizzle-kit generate --custom --name=nome`) e revise o SQL. O schema TypeScript serve ao mapeamento das consultas. Não use push automático para recriar o banco.

## Testes

No host, use Node.js 24, npm e Docker em execução com acesso a containers Linux. O Testcontainers cria bancos descartáveis e aplica a migration do projeto. Não é necessário subir a API do Compose antes dos testes.

```sh
npm ci
npm run verify
```

| Comando | Cobertura |
|---|---|
| npm run test:unit | Jest com testes do domínio, aplicação, validação HTTP, erros e OpenAPI, sem Docker |
| npm run test:integration | Jest com PostgreSQL real, constraints, fronteiras, commit e rollback |
| npm run test:e2e | Supertest contra a aplicação NestJS, incluindo duas instâncias com pools independentes |
| npm run test:concurrency | Seleciona os cenários concorrentes das duas suítes Jest |
| npm run verify | Formatação, lint, tipos, build e todas as suítes Jest |

O teste de disputa entre conexões mantém uma escrita em aberto e usa uma terceira sessão para observar o bloqueio por `pg_blocking_pids` antes de confirmar ou desfazer a transação. O teste HTTP dispara 50 requisições para o mesmo horário em duas instâncias e confere tanto as respostas quanto o estado final no banco.

### Execução sem Compose

Para rodar sem Compose, use um banco PostgreSQL 18 próprio com permissão para instalar btree_gist. Exporte `DATABASE_URL` no ambiente, seguindo `.env.example`, e execute `npm run build`, `npm run migrate` e `npm start` após a instalação.

## Limitações e prioridades

- A exclusão de intervalos depende do PostgreSQL. Uma troca de banco exigiria outra estratégia e a repetição dos testes concorrentes.
- Uma criação confirmada cuja resposta se perdeu pode resultar em 409 quando repetida. Priorizaria chaves de idempotência caso os clientes precisem recuperar a resposta original.
- A paginação busca um registro adicional para calcular hasNext. Com muitas páginas ou escritas frequentes, avaliaria paginação por cursor e os planos de execução com dados representativos.
- A execução é local e não possui autenticação. Antes de expor a API, seria preciso definir autorização de cancelamento e acesso aos nomes dos responsáveis.
