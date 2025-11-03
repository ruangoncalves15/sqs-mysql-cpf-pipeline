# Guia de Deploy

## Deploy Local (Desenvolvimento)

### Pré-requisitos
- Docker & Docker Compose
- Node.js 20+
- npm ou yarn

### Passos

```bash
# 1. Clone o repositório
git clone <repo-url>
cd labSqs

# 2. Instale dependências
npm install

# 3. Configure variáveis de ambiente
cp .env.example .env

# 4. Inicie infraestrutura
npm run docker:up

# Aguarde ~30 segundos

# 5. Execute migrações (assim que o PostgreSQL estiver pronto)
# Opção A: Via psql
PGPASSWORD=postgres psql -h localhost -U labsqs -d labsqs < src/db/migrations/20241201000001_create_files_table.sql
PGPASSWORD=postgres psql -h localhost -U labsqs -d labsqs < src/db/migrations/20241201000002_create_batches_table.sql
PGPASSWORD=postgres psql -h localhost -U labsqs -d labsqs < src/db/migrations/20241201000003_create_updated_at_trigger.sql

# Opção B: Via Docker
docker exec -i labsqs-postgres psql -U labsqs -d labsqs < src/db/migrations/20241201000001_create_files_table.sql

# 6. Inicie serviços em terminais separados
npm run dev:ingest    # Terminal 1: API de Ingestão
npm run dev:worker    # Terminal 2: Worker de Processamento

# 7. Teste o sistema
curl -X POST http://localhost:3000/ingest/file -F "file=@test.csv"
```

### Verificar Status

```bash
# Health check
curl http://localhost:3000/health

# Status do arquivo
curl http://localhost:3000/ingest/file/{FILE_ID}

# Ver logs
docker logs -f labsqs-postgres
docker logs -f labsqs-localstack
docker logs -f labsqs-ingest
docker logs -f labsqs-worker
```

### Parar Ambiente

```bash
npm run docker:down
```

## Deploy AWS com Terraform

### Pré-requisitos
- Terraform 1.0+
- AWS CLI configurado
- Conta AWS com permissões IAM adequadas

### Passos

```bash
# 1. Configure AWS credentials
aws configure

# 2. Navegue para terraform/
cd terraform

# 3. Copie e edite variáveis
cp terraform.tfvars.example terraform.tfvars
# Edite db_password, ecr_repository, etc.

# 4. Inicialize Terraform
terraform init

# 5. Veja o plano de deploy
terraform plan

# 6. Aplique
terraform apply

# Aguarde ~15-20 minutos para criação completa
```

### Outputs Importantes

Após `terraform apply`, você receberá:
- `sqs_queue_url`: URL da fila principal
- `sqs_dlq_url`: URL da DLQ
- `database_endpoint`: Endpoint do RDS
- `s3_bucket_name`: Nome do bucket S3

### Aplicar Migrações no RDS

```bash
# Obtenha o endpoint do RDS
terraform output database_endpoint

# Execute migrações
PGPASSWORD=<password> psql -h <database_endpoint> -U labsqs -d labsqs < ../src/db/migrations/20241201000001_create_files_table.sql
PGPASSWORD=<password> psql -h <database_endpoint> -U labsqs -d labsqs < ../src/db/migrations/20241201000002_create_batches_table.sql
PGPASSWORD=<password> psql -h <database_endpoint> -U labsqs -d labsqs < ../src/db/migrations/20241201000003_create_updated_at_trigger.sql
```

### Deploy de Código

```bash
# 1. Build Docker image
docker build -t lab-sqs:latest .

# 2. Tag e push para ECR
aws ecr get-login-password --region us-east-1 | docker login --username AWS --password-stdin <account>.dkr.ecr.us-east-1.amazonaws.com

docker tag lab-sqs:latest <ecr-repository>:latest
docker push <ecr-repository>:latest

# 3. Atualize task definition no ECS
aws ecs update-service --cluster <cluster-name> --service lab-sqs-worker --force-new-deployment
```

## Deploy Manual AWS (Sem Terraform)

### 1. Criar S3 Bucket

```bash
aws s3 mb s3://lab-sqs-files --region us-east-1
aws s3api put-bucket-versioning \
  --bucket lab-sqs-files \
  --versioning-configuration Status=Enabled
```

### 2. Criar SQS FIFO Queues

```bash
# DLQ
aws sqs create-queue \
  --queue-name lab-sqs-dlq.fifo \
  --attributes FifoQueue=true

# Main Queue
aws sqs create-queue \
  --queue-name lab-sqs-batches.fifo \
  --attributes \
    FifoQueue=true,ContentBasedDeduplication=false,\
    VisibilityTimeout=300,ReceiveMessageWaitTimeSeconds=20

# Configurar Redrive Policy
aws sqs set-queue-attributes \
  --queue-url <main-queue-url> \
  --attributes RedrivePolicy='{"deadLetterTargetArn":"<dlq-arn>","maxReceiveCount":5}'
```

### 3. Criar RDS PostgreSQL

```bash
aws rds create-db-instance \
  --db-instance-identifier lab-sqs-db \
  --db-instance-class db.t3.micro \
  --engine postgres \
  --master-username labsqs \
  --master-user-password CHANGE_THIS_PASSWORD \
  --allocated-storage 20 \
  --no-publicly-accessible \
  --storage-encrypted
```

### 4. Executar em ECS Fargate

Crie task definition com:
- Image: seu ECR repository
- Environment variables: configuração
- IAM role: permissões SQS/S3

### 5. Configurar Secrets

```bash
# AWS Systems Manager Parameter Store
aws ssm put-parameter \
  --name /lab-sqs/db-password \
  --value "your-password" \
  --type SecureString

aws ssm put-parameter \
  --name /lab-sqs/database-url \
  --value "postgresql://..." \
  --type SecureString
```

## Monitoramento e Alertas

### CloudWatch Alarms

```bash
# DLQ não vazia
aws cloudwatch put-metric-alarm \
  --alarm-name lab-sqs-dlq-not-empty \
  --metric-name ApproximateNumberOfMessagesVisible \
  --namespace AWS/SQS \
  --dimensions Name=QueueName,Value=lab-sqs-dlq.fifo \
  --statistic Average \
  --period 300 \
  --evaluation-periods 1 \
  --threshold 1 \
  --comparison-operator GreaterThanThreshold

# Queue muito cheia
aws cloudwatch put-metric-alarm \
  --alarm-name lab-sqs-queue-high-lag \
  --metric-name ApproximateNumberOfMessagesVisible \
  --namespace AWS/SQS \
  --dimensions Name=QueueName,Value=lab-sqs-batches.fifo \
  --statistic Average \
  --period 300 \
  --evaluation-periods 2 \
  --threshold 1000 \
  --comparison-operator GreaterThanThreshold
```

## Rollback

### Código
```bash
# Voltar para versão anterior
docker pull <ecr-repo>:<previous-tag>
aws ecs update-service --cluster <cluster> --service <service> --force-new-deployment
```

### Infraestrutura
```bash
cd terraform
terraform destroy  # CUIDADO: deleta tudo
```

## Troubleshooting

### Problema: "Cannot connect to database"
- Verifique security groups do RDS
- Confirme credentials
- Teste conectividade de VPC

### Problema: "Messages not being processed"
- Verifique CloudWatch logs do worker
- Confirme SQS queue permissions
- Veja se workers estão rodando

### Problema: "DLQ filling up"
- Analise error logs
- Verifique configuração de maxReceiveCount
- Use reprocessor service

### Problema: "High memory usage"
- Reduza BATCH_SIZE
- Aumente WORKER_CONCURRENCY (adiciona workers)
- Verifique vazamentos de memória

## Escala Horizontal

```bash
# Aumentar workers
aws ecs update-service \
  --cluster <cluster> \
  --service lab-sqs-worker \
  --desired-count 10

# Auto-scaling baseado em CPU
aws application-autoscaling register-scalable-target \
  --service-namespace ecs \
  --resource-id service/<cluster>/lab-sqs-worker \
  --scalable-dimension ecs:service:DesiredCount \
  --min-capacity 2 \
  --max-capacity 20
```

