#!/bin/bash

# AdaptCall — Quick Start Script
# Run this from the adaptcall/ root folder

echo ""
echo "📡 AdaptCall — Starting..."
echo ""

# Check node
if ! command -v node &> /dev/null; then
  echo "❌ Node.js not found. Install from https://nodejs.org"
  exit 1
fi

# Install server deps if needed
if [ ! -d "server/node_modules" ]; then
  echo "📦 Installing server dependencies..."
  cd server && npm install && cd ..
fi

# Install client deps if needed
if [ ! -d "client/node_modules" ]; then
  echo "📦 Installing client dependencies..."
  cd client && npm install && cd ..
fi

echo ""
echo "✅ Starting signaling server on :5000"
echo "✅ Starting React client on :3000"
echo ""
echo "Open: http://localhost:3000"
echo "Open TWO tabs with the same room code to test!"
echo ""
echo "Press Ctrl+C to stop."
echo ""

# Start both in parallel
(cd server && npm run dev) &
SERVER_PID=$!

sleep 1

(cd client && npm run dev) &
CLIENT_PID=$!

# Wait for Ctrl+C
trap "kill $SERVER_PID $CLIENT_PID 2>/dev/null; echo ''; echo 'Stopped.'; exit 0" INT TERM
wait
