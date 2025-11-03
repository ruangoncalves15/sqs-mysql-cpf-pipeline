# Decisões de Arquitetura e Trade-offs

## Visão Geral

Este documento detalha as decisões de design e trade-offs implementados no sistema.

## Por que PostgreSQL?

**Alternativas**: DynamoDB, MongoDB, MySQL

**Escolhido**: MySQL

**Razões**:
- **ACID**: Transações garantem consistência dos dados
- **JSONB**: Armazenamento flexível de métricas e metadata
- **Custo**: RDS t3.micro ~$12/mês
- **Consulta**: SQL permite análises e reports
- **Índices**: Performance em queries complexas

**Trade-off**:
- ✅ Consistência vs. ❌ Escalabilidade horizontal limitada

## Por que SQS FIFO?

**Alternativas**: SQS Standard, Apache Kafka, RabbitMQ

**Escolhido**: SQS FIFO

**Razões**:
- **Ordem**: Garante processamento sequencial por arquivo (MessageGroupId)
- **Deduplicação**: Evita processar mesmo lote duas vezes
- **DLQ**: Dead Letter Queue integrada
- **Simplicidade**: Serviço gerenciado, sem ops
- **Throughput**: ~3.000 msg/s por MessageGroup

**Trade-off**:
- ✅ Ordem + Dedup vs. ❌ Custo ~30% maior que Standard

## Por que Tabela Intermediária?

**Conceito**: `batches` é a fonte de verdade do estado

**Alternativas**: Confiar apenas na SQS

**Razões**:
- **Idempotência**: Verifica antes de processar
- **Observabilidade**: Query direta no PostgreSQL
- **Debugging**: Rastreabilidade completa
- **Reconciliação**: Reparo manual se necessário

**Trade-off**:
- ✅ Rastreabilidade vs. ❌ Complexidade adicional

## Ordem vs. Performance

**Decisão**: Ordem importante dentro de arquivo, não entre arquivos

**Implementação**: `MessageGroupId = file_id`

**Efeito**: 
```
File A/Batch 1 → Worker 1 (bloqueia File A)
File A/Batch 2 → Worker 1 (aguarda)
File B/Batch 1 → Worker 2 (independente, paralelo)
```

**Se ordem fosse necessária globalmente**:
- SQS FIFO com single MessageGroup
- Throughput limitado a ~3 msg/s
- Não escalável

## Validação Precoce de CPF

**Decisão**: Validar CPF durante particionamento

**Razões**:
- Rejeita dados inválidos cedo
- Evita processar lixo
- Melhora qualidade
- Reduz carga em workers

**Trade-off**:
- ✅ Qualidade vs. ❌ Overhead CPU

## Streaming vs. Load Completo

**Decisão**: Processar CSV em chunks via streaming

**Razões**:
- **Memória**: Arquivos de 500k linhas não cabem em RAM
- **Latência**: Começa a processar imediatamente
- **Escalabilidade**: Funciona para qualquer tamanho

**Alternativa**: Carregar todo em memória

**Trade-off**:
- ✅ Memória eficiente vs. ❌ Mais complexo de implementar

## Deduplicação Hash-based

**Implementação**: `MessageDeduplicationId = fileId:partNumber:hash`

**Por que hash do conteúdo?**
- Detecta mudanças mesmo se part_number igual
- Protege contra corrupção
- Idempotência baseada em conteúdo, não ordem

**Alternativa**: Apenas `fileId:partNumber`

**Trade-off**:
- ✅ Detecção de mudanças vs. ❌ Overhead cálculo hash

## VisibilityTimeout Conservador

**Implementação**: 300s = 5 minutos

**Fórmula**: Tempo médio × 2 (safety factor)

**Razões**:
- Margem para variações
- Evita mensagens "fantasma" aparecerem novamente

**Trade-off**:
- ✅ Segurança vs. ❌ Atraso em falhas reais

## Long Polling 20s

**Implementação**: `ReceiveMessageWaitTimeSeconds = 20`

**Efeito**: Workers esperam até 20s antes de retornar vazio

**Economia**: Reduz chamadas SQS vazias em ~95%

**Alternativa**: Short polling (0s)

**Trade-off**:
- ✅ Economia de chamadas vs. ❌ Latência até 20s

## Workers Paralelos vs. Sequenciais

**Decisão**: Múltiplos workers processando em paralelo

**Configuração**: `WORKER_CONCURRENCY = 5` (default)

**Limite**: Throughput da fila e I/O externo

**Trade-off**:
- ✅ Throughput alto vs. ❌ Mais coordenação

## Estados Múltiplos vs. Binário

**Decisão**: Múltiplos estados (queued, enqueued, processing, done, failed, deadletter)

**Alternativa**: Apenas pending/done

**Razões**:
- **Debugging**: Sabe onde está travado
- **Observabilidade**: Métricas por estado
- **Ações**: Reprocessar apenas failed

**Trade-off**:
- ✅ Visibilidade vs. ❌ Mais transições

## Síncrono vs. Assíncrono

**Ingest**: Upload S3 síncrono, particionamento assíncrono

**Razão**: Retorno rápido para cliente (202 Accepted), processamento em background

**Trade-off**:
- ✅ UX vs. ❌ Não sabe se validou

## Logs Estruturados (JSON)

**Decisão**: JSON logs instead of plain text

**Razões**:
- Parse fácil por sistemas (ELK, CloudWatch)
- Filtro/seleção eficiente
- Correlação por context (fileId, partNumber)

**Trade-off**:
- ✅ Parse machine vs. ❌ Menos legível para humanos

## Microservices vs. Monolito

**Decisão**: Serviços separados (ingest, worker) mas mesmo código

**Razão**: 
- Escalabilidade independente
- Deploy isolado
- Fallback de um não afeta outro

**Futuro**: Pode separar em repositórios se necessário

## Sem Cache

**Decisão**: Nenhum cache (Redis, ElastiCache)

**Razão**: Cada lote é processado uma vez, não há reuse

**Se adicionar**: Cache de CPFs já validados → Reduz validação duplicada

## Sem Message Broker Adicional

**Decisão**: SQS direto, sem Kafka/RabbitMQ intermediário

**Razão**: Simplicidade, menos moving parts

**Se precisar**: 
- Tópicos múltiplos
- Fan-out patterns
- → Kafka necessário

## Testing Strategy

**Unit**: Funções puras (CPF validation, hash, etc.)

**Integration**: Testar repositórios, serviços com DB local

**E2E**: Docker Compose com LocalStack

**Pendente**: Load testing com 500k CPFs

## Próximas Otimizações

1. **Compressão**: GZIP CSV no S3 → -70% storage
2. **Spot Instances**: ECS workers em Spot → -70% compute
3. **Reserved Capacity**: RDS 1 ano → -30% database
4. **Connection Pooling**: PgBouncer → Mais conexões
5. **Read Replicas**: RDS read replica para queries

## Referências

- AWS Well-Architected Framework
- Database Idempotency Patterns
- Distributed Systems Best Practices
