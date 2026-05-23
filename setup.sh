#!/bin/bash
set -e

echo ""
echo "📡 AdaptCall Setup"
echo "=========================="

# Check Node
if ! command -v node &> /dev/null; then
  echo "❌ Node.js not found. Install from https://nodejs.org"
  exit 1
fi

echo "✅ Node.js $(node -v)"

# Install server deps
echo ""
echo "📦 Installing server dependencies..."
cd server && npm install && cd ..

# Install client deps
echo ""
echo "📦 Installing client dependencies..."
cd client && npm install && cd ..

# Create .env if missing
if [ ! -f server/.env ]; then
  cp .env.example server/.env
  echo ""
  echo "⚠️  Created server/.env — add your ANTHROPIC_API_KEY for AI features"
fi

echo ""
echo "✅ Setup complete!"
echo ""
echo "To start AdaptCall:"
echo "  Terminal 1: cd server && node server.js"
echo "  Terminal 2: cd client && npm run dev"
echo ""
echo "Or with Docker:"
echo "  docker-compose up"
echo ""
