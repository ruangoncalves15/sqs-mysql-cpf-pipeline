# Migração de PostgreSQL/Fastify para MySQL/Express

## ✅ Mudanças Realizadas

### 1. Dependências (package.json)

**Removido**:
- `fastify` → Substituído por Express
- `@fastify/multipart` → Substituído por multer
- `pg` → Substituído por MySQL2

**Adicionado**:
- `express` ^4.18.2
- `multer` ^1.4.5-lts.1
- `mysql2` ^3.6.5
- `@types/express` ^4.17.21

### 2. Banco de Dados

#### Migrações SQL

**PostgreSQL → MySQL**:
- `UUID PRIMARY KEY DEFAULT uuid_generate_v4()` → `VARCHAR(36) PRIMARY KEY DEFAULT (UUID())`
- `TEXT` → `TEXT` (mantido)
- `INTEGER` → `INT`
- `JSONB` → `JSON`
- `TIMESTAMP WITH TIME ZONE DEFAULT NOW()` → `TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`
- `CHECK constraints` → Sintaxe similar mas MySQL 8.0+ suporta
- `FILTER clauses` → `SUM(CASE WHEN ... THEN 1 ELSE 0 END)`
- Comentários `COMMENT ON` → Removidos (não suportados em MySQL da mesma forma)
- Extensions `CREATE EXTENSION` → Removido (MySQL tem UUID() nativo)

#### Cliente de Banco (src/db/client.ts)

**Mudanças**:
```typescript
// PostgreSQL
import pg from 'pg';
const pool = new Pool({ connectionString });

// MySQL
import mysql from 'mysql2/promise';
const pool = mysql.createPool({ host, port, user, password, database });
```

**Queries**:
```sql
-- PostgreSQL
SELECT * FROM table WHERE id = $1

-- MySQL  
SELECT * FROM table WHERE id = ?
```

**Resultados**:
```typescript
// PostgreSQL
const result = await db.query(query, params);
return result.rows[0];

// MySQL
const [rows] = await db.query(query, params);
return rows[0];
```

### 3. API de Ingestão (src/services/ingest/index.ts)

#### Fastify → Express

**Diferenças Principais**:

```typescript
// Fastify
const app = Fastify();
app.register(multipart, { limits: { fileSize: 100MB } });
const data = await request.file();

// Express + Multer
const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 100MB } });
app.post('/ingest/file', upload.single('file'), (req, res) => {
  const file = req.file;
});
```

**Respostas**:
```typescript
// Fastify
reply.status(202).send({ data });

// Express
res.status(202).json({ data });
```

**Parâmetros de rota**:
```typescript
// Fastify
const { fileId } = request.params as { fileId: string };

// Express
const { fileId } = req.params;
```

### 4. Docker Compose (docker-compose.yml)

```yaml
# PostgreSQL
services:
  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_DB: labsqs
      POSTGRES_USER: labsqs
      POSTGRES_PASSWORD: postgres
    ports:
      - "5432:5432"

# MySQL
services:
  mysql:
    image: mysql:8.0
    environment:
      MYSQL_ROOT_PASSWORD: root
      MYSQL_DATABASE: labsqs
      MYSQL_USER: labsqs
      MYSQL_PASSWORD: labsqs
    ports:
      - "3306:3306"
    command: --character-set-server=utf8mb4 --collation-server=utf8mb4_unicode_ci
```

### 5. Variáveis de Ambiente (.env.example)

```bash
# PostgreSQL
POSTGRES_HOST=localhost
POSTGRES_PORT=5432
POSTGRES_DB=labsqs
POSTGRES_USER=labsqs
POSTGRES_PASSWORD=postgres
DATABASE_URL=postgresql://labsqs:postgres@localhost:5432/labsqs

# MySQL
MYSQL_HOST=localhost
MYSQL_PORT=3306
MYSQL_DATABASE=labsqs
MYSQL_USER=labsqs
MYSQL_PASSWORD=labsqs
DATABASE_URL=mysql://labsqs:labsqs@localhost:3306/labsqs
```

### 6. Repositórios (src/repositories/)

#### Principais Mudanças:

1. **Placeholders**: `$1, $2` → `?, ?, ?`
2. **Resultados**: `result.rows[0]` → `[rows][0]`
3. **COUNT FILTER**: Convertido para `SUM(CASE WHEN...)`
4. **Transações**: Sintaxe similar mas com `affectedRows`
5. **UUIDs**: Gerados nativamente no MySQL 8.0+

## 🚀 Como Executar Após Migração

```bash
# 1. Instalar novas dependências
npm install

# 2. Atualizar arquivo de ambiente
cp .env.example .env
# Edite MYSQL_* conforme necessário

# 3. Iniciar Docker Compose (agora com MySQL)
npm run docker:up

# 4. Executar migrações manualmente
mysql -h localhost -u labsqs -plabsqs labsqs < src/db/migrations/20241201000001_create_files_table.sql
mysql -h localhost -u labsqs -plabsqs labsqs < src/db/migrations/20241201000002_create_batches_table.sql

# 5. Iniciar serviços
npm run dev:ingest
npm run dev:worker

# 6. Testar
curl -X POST http://localhost:3000/ingest/file -F "file=@test.csv"
```

## ⚠️ Diferenças Importantes PostgreSQL vs MySQL

| Aspecto | PostgreSQL | MySQL |
|---------|-----------|-------|
| **UUID** | Extension `uuid-ossp` | Função nativa `UUID()` |
| **JSON** | `JSONB` (binário) | `JSON` (texto) |
| **Placeholders** | `$1, $2` | `?, ?, ?` |
| **Case sensitivity** | Case sensitive | Case insensitive (tabelas) |
| **Transactions** | Nested transactions | Flat transactions |
| **Returning** | `RETURNING *` | Não suporta em UPDATE |
| **Filter clauses** | Suportado | Não suportado (usar CASE) |

## ✅ Funcionalidades Mantidas

- ✅ SQS FIFO com MessageGroupId e DedupId
- ✅ Particionamento de CSV em lotes
- ✅ Validação de CPF
- ✅ Workers paralelos
- ✅ Idempotência
- ✅ DLQ configurada
- ✅ Logs estruturados
- ✅ Observabilidade

## 📝 Notas

1. **UUID**: MySQL 8.0+ tem função `UUID()` nativa, não precisa extension
2. **Trigger**: MySQL tem `ON UPDATE CURRENT_TIMESTAMP` nativo, não precisa trigger separado
3. **JSON**: MySQL usa JSON como texto, mas funciona bem para queries simples
4. **Case sensitivity**: MySQL é case-insensitive para nomes de tabelas por padrão
5. **RETURNING**: Não existe em UPDATE/DELETE do MySQL, precisa query separada

## 🔍 Verificação

Após instalar dependências (`npm install`), execute:

```bash
# Verificar conexão MySQL
mysql -h localhost -u labsqs -plabsqs -e "SELECT 1"

# Verificar tabelas criadas
mysql -h localhost -u labsqs -plabsqs -e "SHOW TABLES;" labsqs

# Verificar estrutura
mysql -h localhost -u labsqs -plabsqs -e "DESCRIBE files;" labsqs
mysql -h localhost -u labsqs -plabsqs -e "DESCRIBE batches;" labsqs
```

## 🎯 Status

- ✅ Package.json atualizado
- ✅ Migrações SQL convertidas
- ✅ Cliente DB convertido para MySQL2
- ✅ API convertida para Express
- ✅ Docker Compose configurado para MySQL
- ✅ .env.example atualizado
- ✅ Repositórios ajustados
- ⏳ Aguardando `npm install` para testar

## 🔄 Rollback (se necessário)

Para voltar ao PostgreSQL/Fastify:

```bash
git checkout HEAD~1 -- package.json src/db/ src/repositories/ src/services/ingest/ docker-compose.yml .env.example
npm install
```

