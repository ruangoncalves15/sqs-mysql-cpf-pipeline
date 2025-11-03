# Guia de Uso

## Casos de Uso Comuns

### 1. Upload de Arquivo CSV

```bash
# Gerar arquivo de teste (1000 CPFs)
node examples/sample-csv-generator.js 1000 > test.csv

# Fazer upload
curl -X POST http://localhost:3000/ingest/file \
  -F "file=@test.csv" \
  -H "Content-Type: multipart/form-data"

# Resposta:
# {
#   "fileId": "uuid",
#   "status": "accepted",
#   "message": "File is being processed"
# }
```

### 2. Verificar Status do Arquivo

```bash
curl http://localhost:3000/ingest/file/{FILE_ID}
```

**Estados possíveis**:
- `received`: Upload recebido
- `splitting`: Particionando em lotes
- `enqueuing`: Publicando na fila
- `processing`: Workers processando
- `done`: Concluído com sucesso
- `done_with_issues`: Concluído mas com deadletters
- `failed`: Falhou durante processamento

### 3. Monitorar Processamento

```bash
# Ver logs do worker
docker logs -f labsqs-worker

# Ver logs da ingest API
docker logs -f labsqs-ingest

# Ver métricas do SQS (AWS)
aws sqs get-queue-attributes \
  --queue-url <queue-url> \
  --attribute-names All
```

### 4. Listar Batches por Status

```typescript
import { ReprocessorService } from './src/services/reprocessor.service.js';
import { BatchStatus } from './src/types/index.js';

const reprocessor = new ReprocessorService();

// Listar deadletters
await reprocessor.listBatchesByStatus(BatchStatus.DEADLETTER);

// Listar falhados
await reprocessor.listBatchesByStatus(BatchStatus.FAILED);
```

### 5. Reprocessar Deadletters

```typescript
import { ReprocessorService } from './src/services/reprocessor.service.js';

const reprocessor = new ReprocessorService();

// Reprocessar todos
await reprocessor.reprocessDeadletter();

// Reprocessar batch específico
await reprocessor.reprocessFailedBatch('batch-id');
```

### 6. Consultar Métricas

```sql
-- Total de arquivos por status
SELECT status, COUNT(*) 
FROM files 
GROUP BY status;

-- Batches por arquivo
SELECT file_id, status, COUNT(*) 
FROM batches 
GROUP BY file_id, status;

-- Taxa de erro
SELECT 
  COUNT(*) FILTER (WHERE status = 'failed' OR status = 'deadletter') * 100.0 / COUNT(*) as error_rate
FROM batches;

-- Tempo médio de processamento
SELECT 
  AVG((metrics->>'durationMs')::numeric) as avg_duration_ms
FROM batches
WHERE status = 'done' AND metrics IS NOT NULL;

-- Top arquivos por número de registros
SELECT 
  id, total_records, total_batches, status, created_at
FROM files
ORDER BY total_records DESC
LIMIT 10;
```

### 7. Verificar Resultados

```bash
# Resultados estão em S3
aws s3 ls s3://lab-sqs-files/processed/
aws s3 ls s3://lab-sqs-files/processed/{file-id}/

# Baixar resultado de um lote
aws s3 cp s3://lab-sqs-files/processed/{file-id}/batch-1.json ./result.json
```

## Troubleshooting

### Problema: "File stuck in 'splitting' status"

**Possíveis causas**:
- Partitioner falhou silenciosamente
- CSV inválido
- Memória insuficiente

**Solução**:
```bash
# Ver logs
docker logs labsqs-ingest | grep "fileId"

# Verificar batches criados
psql -c "SELECT * FROM batches WHERE file_id = 'xxx' LIMIT 10"
```

### Problema: "Batches enqueued but not processing"

**Possíveis causas**:
- Workers não estão rodando
- Fila vazia mas não mostrando
- Conexão SQS problema

**Solução**:
```bash
# Verificar workers
docker ps | grep worker

# Ver logs worker
docker logs -f labsqs-worker

# Verificar SQS
aws sqs get-queue-attributes --queue-url <url> --attribute-names ApproximateNumberOfMessages
```

### Problema: "High error rate"

**Possíveis causas**:
- S3 inacessível
- DB timeout
- Memory limit

**Solução**:
```bash
# Ver erros recentes
psql -c "SELECT file_id, part_number, error_reason FROM batches WHERE error_reason IS NOT NULL ORDER BY updated_at DESC LIMIT 10"

# Verificar recursos
docker stats labsqs-worker
```

### Problema: "Duplicação de processamento"

**Causa**: VisibilityTimeout muito baixo

**Solução**: Aumentar `SQS_VISIBILITY_TIMEOUT` no .env

## Exemplos Avançados

### Processar Batch de Testes Grandes

```bash
# Gerar arquivo de 10k CPFs
node examples/sample-csv-generator.js 10000 > large-test.csv

# Upload
curl -X POST http://localhost:3000/ingest/file -F "file=@large-test.csv"

# Monitorar (terminal separado)
watch -n 5 "curl -s http://localhost:3000/ingest/file/{FILE_ID} | jq"
```

### Reproduzir Problema

```bash
# Criar CSV com CPFs inválidos (para testar validação)
echo "cpf,name" > invalid-test.csv
echo "12345678901,Invalid 1" >> invalid-test.csv
echo "00000000000,Invalid 2" >> invalid-test.csv
echo "11144477735,Valid" >> invalid-test.csv

# Upload e ver quantos foram rejeitados
curl -X POST http://localhost:3000/ingest/file -F "file=@invalid-test.csv"
```

### Performance Test

```bash
# Script de carga
for i in {1..10}; do
  node examples/sample-csv-generator.js 1000 > test-$i.csv
  curl -X POST http://localhost:3000/ingest/file -F "file=@test-$i.csv" &
done

# Aguardar
wait

# Ver resultados
psql -c "SELECT status, COUNT(*) FROM files GROUP BY status"
```

## Integração com Outros Sistemas

### Webhook de Status

Adicione ao worker para enviar webhook quando arquivo completar:

```typescript
async function checkFileCompletion(fileId: string) {
  // ... código existente ...
  
  if (stats.done === stats.total) {
    // Enviar webhook
    await fetch(webhookUrl, {
      method: 'POST',
      body: JSON.stringify({ fileId, status: 'done' }),
    });
  }
}
```

### Exportar Resultados para S3 Parquet

Processar resultados para formato Parquet:

```python
import pandas as pd
import pyarrow.parquet as pq

# Ler resultados JSON do S3
results = []
for batch in s3.list_objects(Bucket='lab-sqs-files', Prefix='processed/file-id/'):
    data = json.loads(s3.get_object(Bucket, batch['Key'])['Body'].read())
    results.extend(data)

# Converter para Parquet
df = pd.DataFrame(results)
df.to_parquet('s3://output-bucket/results.parquet')
```

## Boas Práticas

1. **Sempre validar CSV** antes do upload
2. **Monitorar deadletters** diariamente
3. **Manter VisibilityTimeout** 2x o tempo médio
4. **Aumentar workers** conforme volume
5. **Usar compressão** para arquivos grandes
6. **Implementar retry** com backoff exponencial
7. **Logar tudo** com traceId
8. **Alertar** em métricas anômalas

## Referências

- [README.md](README.md) - Visão geral
- [ARCHITECTURE.md](ARCHITECTURE.md) - Decisões técnicas
- [DEPLOY.md](DEPLOY.md) - Instruções de deploy

