# Lab SQS - Pipeline de Processamento de CPFs

Pipeline de processamento de grandes lotes de CPFs usando **Node.js**, **Express**, **MySQL** e **Amazon SQS FIFO**, com foco em escalabilidade, idempotência, rastreabilidade e observabilidade.

## 📋 Visão Geral

Este sistema processa arquivos CSV contendo ~500.000 CPFs de forma distribuída e confiável:

1. **Ingestão**: Recebe CSVs via API ou SFTP
2. **Particionamento**: Divide em lotes de 1.000 registros
3. **Enfileiramento**: Publica em SQS FIFO com deduplicação
4. **Processamento**: Workers paralelos processam lotes com idempotência
5. **Finalização**: Agrega resultados e atualiza status

### Características Principais

- ✅ **SQS FIFO** com `MessageGroupId` para manter ordem por arquivo
- ✅ **Deduplicação explícita** via `MessageDeduplicationId` (content-based desligado)
- ✅ **Tabela intermediária** como fonte de verdade do estado
- ✅ **Idempotência** completa no processamento
- ✅ **Observabilidade** com logs estruturados e métricas
- ✅ **DLQ configurada** para deadletters
- ✅ **Validão de CPF** com algoritmo completo
- ✅ **Escalabilidade** horizontal (múltiplos workers)

## 🏗️ Arquitetura

```
┌─────────────────┐
│  CSV Source     │ (API, SFTP, S3)
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│   Ingest API    │ → Upload → S3
└────────┬────────┘
         │
         ▼
┌─────────────────┐      ┌──────────────┐
│  Partitioner    │─────→│ MySQL        │
│  (1K chunks)    │      │  batches     │
└────────┬────────┘      └──────────────┘
         │
         ▼
┌─────────────────┐
│   Publisher     │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│  SQS FIFO       │ ← MessageGroupId: file_id
│  Queues         │ ← DedupId: file_id:part:hash
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│  Workers (N)    │ → Process CPFs
│  Concurrency    │ → Idempotency Check
└────────┬────────┘
         │
         ▼
┌─────────────────┐      ┌──────────────┐
│  S3 Output      │      │ MySQL        │
│  Results        │◄─────│  files       │
└─────────────────┘      └──────────────┘
```

### Fluxo Detalhado

1. **Ingestão**
   - Upload via API (`POST /ingest/file`)
   - Hash SHA-256 calculado
   - Arquivo salvo em S3
   - Registro criado em `files` (status: `received`)

2. **Particionamento**
   - Stream do CSV em chunks de 1.000 CPFs
   - Validação e deduplicação de CPFs
   - Registros criados em `batches` (status: `queued`)
   - `file.status` → `splitting`

3. **Publicação**
   - Cada lote publicado na SQS FIFO:
     - `MessageGroupId` = `file_id` (ordem por arquivo)
     - `MessageDeduplicationId` = `file_id:part_number:hash`
   - `batch.status` → `enqueued`
   - `file.status` → `processing`

4. **Processamento**
   - Worker recebe mensagem (long polling 20s)
   - Verifica idempotência (se `batch.status = done`, ack e sai)
   - Transição atômica: `enqueued` → `processing`
   - Download range do CSV do S3
   - Processa CPFs e gera output JSON
   - Upload resultado para S3
   - `batch.status` → `done`

5. **Finalização**
   - Quando todos os batches de um arquivo estiverem `done`:
     - `file.status` → `done`
   - Se houver `deadletter`:
     - `file.status` → `done_with_issues`

6. **DLQ**
   - Após 5 tentativas, mensagem vai para DLQ
   - `batch.status` → `deadletter`
   - Script de reprocessamento manual disponível

## 🚀 Início Rápido

### Pré-requisitos

- Node.js 20+ LTS
- Docker e Docker Compose
- AWS CLI (opcional, para deploy)

### Execução Local

```bash
# 1. Clone e instale dependências
npm install

# 2. Configure variáveis de ambiente
cp .env.example .env
# Edite .env conforme necessário

# 3. Inicie infraestrutura local
npm run docker:up

# Aguarde ~10 segundos para inicialização

# 4. (Opcional) Execute migrações manualmente
mysql -h localhost -u labsqs -plabsqs labsqs < src/db/migrations/20241201000001_create_files_table.sql
mysql -h localhost -u labsqs -plabsqs labsqs < src/db/migrations/20241201000002_create_batches_table.sql

# 5. Execute em terminais separados:

# Terminal 1 - Ingest API
npm run dev:ingest

# Terminal 2 - Worker
npm run dev:worker
```

### Testar Upload

```bash
# Crie um CSV de teste
echo "cpf,name" > test.csv
echo "11144477735,Teste 1" >> test.csv
echo "98765432100,Teste 2" >> test.csv

# Faça upload
curl -X POST http://localhost:3000/ingest/file \
  -F "file=@test.csv"

# Verifique status
curl http://localhost:3000/ingest/file/{FILE_ID}
```

## 📊 Modelo de Dados

### Tabela `files`

Rastreamento de arquivos CSV processados.

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `id` | UUID | ID único |
| `source_uri` | TEXT | URI origem (S3) |
| `origin` | ENUM | API, SFTP, S3 |
| `status` | ENUM | received, splitting, enqueuing, processing, done, failed, done_with_issues |
| `total_records` | INT | Total de registros válidos |
| `total_batches` | INT | Total de lotes criados |
| `hash` | VARCHAR(64) | SHA-256 do arquivo |
| `s3_bucket` | VARCHAR(255) | Bucket S3 |
| `s3_key` | VARCHAR(1024) | Chave S3 |
| `metadata` | JSONB | Metadados adicionais |
| `error_reason` | TEXT | Motivo de falha (se aplicável) |
| `created_at` | TIMESTAMP | Data de criação |
| `updated_at` | TIMESTAMP | Data de atualização |

### Tabela `batches`

Orquestração, rastreabilidade e idempotência de lotes.

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `id` | UUID | ID único |
| `file_id` | UUID | FK → files |
| `part_number` | INT | Número sequencial (1, 2, 3...) |
| `range_start` | BIGINT | Byte offset início |
| `range_end` | BIGINT | Byte offset fim |
| `records_count` | INT | Quantidade de registros |
| `status` | ENUM | queued, publishing, enqueued, processing, done, failed, deadletter |
| `message_group_id` | VARCHAR(255) | SQS MessageGroupId |
| `message_dedup_id` | VARCHAR(512) | SQS MessageDeduplicationId |
| `attempt_count` | INT | Contador de tentativas |
| `error_reason` | TEXT | Erro (se aplicável) |
| `output_uri` | TEXT | URI do resultado (S3) |
| `metrics` | JSONB | Métricas de processamento |
| `created_at` | TIMESTAMP | Data de criação |
| `updated_at` | TIMESTAMP | Data de atualização |

### Índices

- `files`: `status`, `origin`, `hash`, `created_at`
- `batches`: `file_id`, `status`, `message_dedup_id`, `message_group_id`, `(file_id, status)`

## 🔧 Configuração

### Variáveis de Ambiente

Ver `.env.example` para referência completa.

**Principais:**

```bash
# Database
DATABASE_URL=postgresql://user:pass@host:5432/db

# AWS
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=...
AWS_SECRET_ACCESS_KEY=...
S3_BUCKET=lab-sqs-files

# SQS
SQS_QUEUE_URL=https://sqs.region.amazonaws.com/account/queue.fifo
SQS_DLQ_URL=https://sqs.region.amazonaws.com/account/dlq.fifo
SQS_VISIBILITY_TIMEOUT=300
SQS_MAX_RECEIVE_COUNT=5

# Processing
BATCH_SIZE=1000
WORKER_CONCURRENCY=5
```

### SQS FIFO - Parâmetros

| Parâmetro | Valor | Descrição |
|-----------|-------|-----------|
| `FifoQueue` | true | Fila FIFO |
| `ContentBasedDeduplication` | false | Usar dedup IDs explícitos |
| `VisibilityTimeout` | 300s | 2x tempo médio processamento |
| `ReceiveMessageWaitTimeSeconds` | 20 | Long polling |
| `RedrivePolicy.maxReceiveCount` | 5 | Tentativas antes de DLQ |
| `MessageGroupId` | file_id | Manter ordem por arquivo |
| `MessageDeduplicationId` | file_id:part:hash | Evitar duplicação |

## 📈 Observabilidade

### Logs Estruturados (JSON)

```json
{
  "level": "info",
  "fileId": "uuid",
  "partNumber": 1,
  "duration": 1234,
  "throughput": 811.23,
  "timestamp": "2024-12-01T10:00:00Z"
}
```

### Métricas Recomendadas

- `batches_processed_total`: Total processados
- `batches_failed_total`: Total falhados
- `processing_seconds`: Tempo médio
- `sqs_lag`: Mensagens na fila
- `messages_in_dlq`: Deadletters
- `file_done_total`: Arquivos completos

### Dashboard

Exemplo de queries Prometheus/CloudWatch:

```promql
# Throughput médio
rate(batches_processed_total[5m])

# Taxa de erro
rate(batches_failed_total[5m]) / rate(batches_processed_total[5m])

# Lag na fila
sqs_approximate_number_of_messages
```

### Alertas

- Idade média de mensagem > 5 minutos
- DLQ > 0 (revisão necessária)
- Taxa de erro > 5%/minuto

## 🧪 Testes

```bash
# Unitários
npm test

# Watch mode
npm run test:watch

# Coverage
npm test -- --coverage
```

## 🚢 Deploy AWS

### Via Terraform

```bash
cd terraform
cp terraform.tfvars.example terraform.tfvars
# Edite terraform.tfvars

terraform init
terraform plan
terraform apply
```

### Via Docker (ECS/Fargate)

```bash
# 1. Build
docker build -t lab-sqs:latest .

# 2. Tag and push to ECR
aws ecr get-login-password --region us-east-1 | docker login --username AWS --password-stdin ACCOUNT.dkr.ecr.us-east-1.amazonaws.com
docker tag lab-sqs:latest ACCOUNT.dkr.ecr.us-east-1.amazonaws.com/lab-sqs:latest
docker push ACCOUNT.dkr.ecr.us-east-1.amazonaws.com/lab-sqs:latest

# 3. Deploy task definition
aws ecs update-service --cluster YOUR_CLUSTER --service lab-sqs-worker --force-new-deployment
```

## 💰 Estimativa de Custos

Para processar **500.000 CPFs** (500 lotes de 1.000):

| Serviço | Quantidade | Custo Unitário | Total |
|---------|-----------|----------------|-------|
| S3 Storage | 1GB | $0.023/GB-mês | $0.023 |
| S3 Requests | 500 puts + 500 gets | $0.005/1K | ~$0.005 |
| SQS FIFO | 500 mensagens | $0.025/1M | ~$0.01 |
| RDS MySQL | db.t3.micro/30 dias | $0.017/hora | $12.24 |
| ECS Fargate | 1 vCPU/2GB × N horas | $0.04/vCPU-h + $0.004/GB-h | ~$1-5 |
| **TOTAL** | | | **~$13-18** |

### Otimizações de Custo

- **Compressão GZIP** no CSV reduz S3 storage
- **Backoff exponencial** reduz chamadas desnecessárias
- **Spot Instances** para workers (ECS SPOT)
- **Reserved Instances** para RDS (1 ano)
- **Deduplicação eficiente** evita reprocessamento

## 🔒 Segurança

- **IAM**: Least privilege (apenas SQS, S3 necessários)
- **Secrets**: SSM Parameter Store ou Secrets Manager
- **Encryption**: S3 at-rest (AES-256), in-transit (TLS)
- **VPC**: RDS em subnet privada
- **Network**: Security groups restritivos

### IAM Policy Exemplo

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "sqs:SendMessage",
        "sqs:ReceiveMessage",
        "sqs:DeleteMessage"
      ],
      "Resource": ["arn:aws:sqs:*:*:lab-sqs-*.fifo"]
    },
    {
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:PutObject"],
      "Resource": ["arn:aws:s3:::lab-sqs-files/*"]
    }
  ]
}
```

## 🛠️ Operações

### Reprocessar Deadletters

```typescript
import { ReprocessorService } from './src/services/reprocessor.service.js';

const reprocessor = new ReprocessorService();
await reprocessor.reprocessDeadletter();
```

### Listar Batches por Status

```typescript
await reprocessor.listBatchesByStatus(BatchStatus.DEADLETTER);
```

### Monitorar Queue

```typescript
import { SQSService } from './src/services/sqs.service.js';

const sqs = new SQSService();
const attrs = await sqs.getQueueAttributes();
console.log('Messages in queue:', attrs.approximateNumberOfMessages);
```

## 📚 Decisões de Design

### Por que SQS FIFO?

- **Ordem**: Garante ordem de processamento por arquivo
- **Deduplicação**: Evita reprocessamento de lotes
- **Throughput**: Até 3.000 mensagens/seg com batching
- **DLQ**: Tratamento automático de falhas

### Por que Tabela Intermediária?

- **Fonte de verdade**: Estado final não depende da fila
- **Observabilidade**: Query direta no MySQL
- **Idempotência**: Verificação antes do processamento
- **Reconciliação**: Pode refletir estado manualmente

### Por que MySQL?

- **ACID**: Transações garantem consistência
- **JSON**: Armazena métricas/contexto flexível
- **Índices**: Performance em queries complexas
- **Custo**: RDS t3.micro (~$12/mês)
- **Simplicidade**: Widely adopted, fácil de operar

### Trade-offs

| Aspecto | Decisão | Trade-off |
|---------|---------|-----------|
| Workers paralelos | Sim | Pode violar limite I/O externo |
| Streaming CSV | Sim | Complexidade vs memória |
| Dedup hash por lote | Sim | CPU vs duplicação |
| VisibilityTimeout 2x | Sim | Latência vs reprocessamento |
| Long polling 20s | Sim | Throughput vs latência |

## 📝 Roadmap

- [ ] SFTP watcher integrado
- [ ] Agregação automática de resultados
- [ ] X-Ray tracing
- [ ] Expoertar métricas Prometheus
- [ ] UI de monitoramento (React)
- [ ] Suporte a múltiplos formatos de saída

## 📄 Licença

MIT

## 🤝 Contribuindo

Pull requests são bem-vindos!

---

**Desenvolvido com ❤️ usando Node.js, TypeScript, Express, MySQL e AWS**

