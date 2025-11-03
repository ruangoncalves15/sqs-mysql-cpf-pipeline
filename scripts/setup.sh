#!/bin/bash

set -e

echo "🚀 Lab SQS - Setup Script"
echo ""

# Check Node.js
if ! command -v node &> /dev/null; then
    echo "❌ Node.js não encontrado. Instale Node.js 20+ LTS."
    exit 1
fi

NODE_VERSION=$(node -v | cut -d'v' -f2 | cut -d'.' -f1)
if [ "$NODE_VERSION" -lt 20 ]; then
    echo "❌ Node.js versão $NODE_VERSION detectada. Node.js 20+ LTS é necessário."
    exit 1
fi

echo "✅ Node.js $(node -v) detectado"

# Check Docker
if ! command -v docker &> /dev/null; then
    echo "❌ Docker não encontrado. Instale Docker."
    exit 1
fi

echo "✅ Docker $(docker --version) detectado"

# Install dependencies
echo ""
echo "📦 Instalando dependências..."
npm install

# Copy .env
if [ ! -f .env ]; then
    echo ""
    echo "📝 Criando .env..."
    cp .env.example .env
    echo "✅ Arquivo .env criado. Edite conforme necessário."
else
    echo "✅ Arquivo .env já existe"
fi

# Build
echo ""
echo "🔨 Compilando TypeScript..."
npm run build

# Docker Compose up
echo ""
echo "🐳 Iniciando Docker Compose..."
docker-compose up -d

echo ""
echo "⏳ Aguardando serviços iniciarem (30 segundos)..."
sleep 30

# Check services
echo ""
echo "🔍 Verificando serviços..."

if docker ps | grep -q labsqs-postgres; then
    echo "✅ PostgreSQL rodando"
else
    echo "❌ PostgreSQL não está rodando"
fi

if docker ps | grep -q labsqs-localstack; then
    echo "✅ LocalStack rodando"
else
    echo "❌ LocalStack não está rodando"
fi

# Run migrations
echo ""
echo "🗄️  Executando migrações..."

docker exec -i labsqs-postgres psql -U labsqs -d labsqs < src/db/migrations/20241201000001_create_files_table.sql || true
docker exec -i labsqs-postgres psql -U labsqs -d labsqs < src/db/migrations/20241201000002_create_batches_table.sql || true
docker exec -i labsqs-postgres psql -U labsqs -d labsqs < src/db/migrations/20241201000003_create_updated_at_trigger.sql || true

echo "✅ Migrações concluídas"

echo ""
echo "✅ Setup completo!"
echo ""
echo "📚 Próximos passos:"
echo "  1. Inicie os serviços em terminais separados:"
echo "     npm run dev:ingest    # Terminal 1"
echo "     npm run dev:worker    # Terminal 2"
echo ""
echo "  2. Teste o sistema:"
echo "     curl -X POST http://localhost:3000/ingest/file -F \"file=@test.csv\""
echo ""
echo "📖 Documentação:"
echo "   - README.md: Visão geral e arquitetura"
echo "   - DEPLOY.md: Instruções de deploy"
echo "   - ARCHITECTURE.md: Detalhes técnicos"
echo ""

