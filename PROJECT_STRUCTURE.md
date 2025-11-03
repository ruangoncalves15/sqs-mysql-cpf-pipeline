# Estrutura do Projeto

```
labSqs/
├── src/                                    # Código fonte TypeScript
│   ├── aws/
│   │   └── clients.ts                      # Clientes AWS (S3, SQS)
│   ├── config/
│   │   └── index.ts                        # Configuração centralizada
│   ├── db/
│   │   ├── client.ts                       # Pool de conexões PostgreSQL
│   │   └── migrations/                     # Migrações de schema
│   │       ├── 20241201000001_create_files_table.sql
│   │       ├── 20241201000002_create_batches_table.sql
│   │       └── 20241201000003_create_updated_at_trigger.sql
│   ├── repositories/
│   │   ├── batch.repository.ts             # Acesso a dados de batches
│   │   └── file.repository.ts              # Acesso a dados de files
│   ├── services/
│   │   ├── ingest/
│   │   │   └── index.ts                    # API de ingestão (Fastify)
│   │   ├── worker/
│   │   │   └── index.ts                    # Workers consumidores SQS
│   │   ├── partitioner.service.ts          # Particionamento de CSV
│   │   ├── publisher.service.ts            # Publicação na SQS FIFO
│   │   ├── reprocessor.service.ts          # Reprocessamento de DLQ
│   │   ├── s3.service.ts                   # Operações S3
│   │   └── sqs.service.ts                  # Operações SQS
│   ├── types/
│   │   └── index.ts                        # Tipos TypeScript e Zod schemas
│   ├── utils/
│   │   ├── __tests__/
│   │   │   └── cpf.test.ts                 # Testes de validação CPF
│   │   ├── cpf.ts                          # Utilitários de CPF
│   │   ├── csv-stream.ts                   # Stream de CSV
│   │   ├── hash.ts                         # Cálculo de hash
│   │   ├── logger.ts                       # Logger estruturado (Pino)
│   │   └── visibility-timeout.ts           # Cálculo de timeout
│   └── index.ts                            # Entry point
│
├── examples/
│   └── sample-csv-generator.js             # Gerador de CSV de teste
│
├── scripts/
│   ├── init-localstack.sh                  # Inicialização LocalStack
│   └── setup.sh                            # Script de setup automatizado
│
├── terraform/                              # Infraestrutura como código
│   ├── main.tf                             # Recursos principais
│   ├── variables.tf                        # Variáveis de entrada
│   ├── outputs.tf                          # Outputs do Terraform
│   └── terraform.tfvars.example            # Exemplo de configuração
│
├── .dockerignore                           # Arquivos ignorados no build Docker
├── .eslintrc.json                          # Configuração ESLint
├── .gitignore                              # Arquivos ignorados no Git
├── docker-compose.yml                      # Orquestração local
├── Dockerfile                              # Build da imagem Docker
├── jest.config.js                          # Configuração de testes
├── package.json                            # Dependências e scripts
├── tsconfig.json                           # Configuração TypeScript
│
├── ARCHITECTURE.md                         # Decisões técnicas e trade-offs
├── DEPLOY.md                               # Guia de deploy
├── PROJECT_STRUCTURE.md                    # Este arquivo
├── README.md                               # Documentação principal
├── USAGE.md                                # Guia de uso e exemplos
└── .env.example                            # Exemplo de variáveis de ambiente
```

## Arquivos Principais

### Configuração
- **package.json**: Dependências npm e scripts
- **tsconfig.json**: Configuração TypeScript
- **jest.config.js**: Configuração Jest
- **.env.example**: Variáveis de ambiente

### Docker
- **Dockerfile**: Build da imagem
- **docker-compose.yml**: Serviços locais (PostgreSQL, LocalStack)
- **.dockerignore**: Exclusões do build

### Terraform
- **main.tf**: S3, SQS, RDS, ECS
- **variables.tf**: Variáveis parametrizáveis
- **outputs.tf**: Outputs da infraestrutura

### Código Fonte

#### Services (Orquestração)
1. **ingest/**: API REST para upload de CSV
2. **partitioner**: Divide CSV em lotes
3. **publisher**: Publica na SQS FIFO
4. **worker**: Consome e processa lotes
5. **reprocessor**: Reprocessa deadletters
6. **s3**: Upload/download S3
7. **sqs**: Send/receive SQS

#### Repositories (Dados)
1. **file.repository**: CRUD de arquivos
2. **batch.repository**: CRUD de lotes

#### Utils (Utilitários)
1. **cpf**: Validação de CPF
2. **csv-stream**: Streaming de CSV
3. **hash**: SHA-256
4. **logger**: Logs estruturados
5. **visibility-timeout**: Cálculo de timeout

### Migrações SQL

1. **create_files_table**: Tabela de arquivos
2. **create_batches_table**: Tabela de lotes
3. **create_updated_at_trigger**: Triggers de timestamp

### Documentação

1. **README.md**: Visão geral e início rápido
2. **ARCHITECTURE.md**: Decisões técnicas
3. **DEPLOY.md**: Guia de deploy
4. **USAGE.md**: Exemplos de uso
5. **PROJECT_STRUCTURE.md**: Este arquivo

## Dependências Principais

### Runtime
- **fastify**: Servidor HTTP
- **pg**: Cliente PostgreSQL
- **@aws-sdk/client-s3**: Cliente S3
- **@aws-sdk/client-sqs**: Cliente SQS
- **csv-parse**: Parser CSV
- **pino**: Logger
- **zod**: Validação de schemas
- **uuid**: Geração de UUIDs

### Dev
- **typescript**: Compilador TS
- **jest**: Framework de testes
- **tsx**: Execução TS
- **eslint**: Linting
- **docker**: Containers

## Scripts npm

- `npm run build`: Compila TypeScript
- `npm run dev`: Dev mode com watch
- `npm run dev:ingest`: Inicia ingest API
- `npm run dev:worker`: Inicia workers
- `npm test`: Executa testes
- `npm run docker:up`: Sobe infraestrutura
- `npm run docker:down`: Para infraestrutura

## Fluxo de Dados

```
CSV → ingest API → S3
                   ↓
            partitioner → batches table
                   ↓
             publisher → SQS FIFO
                   ↓
              worker → process → S3 output
                   ↓
         update batch/file status
```

## Próximos Passos

Para começar a desenvolver:

1. `npm install` - Instalar dependências
2. `cp .env.example .env` - Configurar ambiente
3. `npm run docker:up` - Iniciar infraestrutura
4. `npm run migrate` - Executar migrações
5. `npm run dev:ingest` + `npm run dev:worker` - Iniciar serviços
6. Teste com arquivo CSV de exemplo

## Contribuindo

Ao adicionar novos recursos:

1. Crie testes unitários
2. Atualize documentação
3. Adicione tipos TypeScript
4. Execute `npm test`
5. Execute `npm run lint`
6. Faça PR

## Referências

- [README.md](README.md)
- [ARCHITECTURE.md](ARCHITECTURE.md)
- [USAGE.md](USAGE.md)

