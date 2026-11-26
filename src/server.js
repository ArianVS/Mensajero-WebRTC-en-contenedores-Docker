const http = require('http');
const path = require('path');
const express = require('express');
const { WebSocketServer, WebSocket } = require('ws');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const PORT = process.env.PORT || 3000;
const NODE_NAME = process.env.NODE_NAME || 'nodo-local';
const PEER_URL = process.env.PEER_URL || '';

const server = http.createServer(app);
const wss = new WebSocketServer({ server });

let peerSocket = null;

// Envía un mensaje a todos los navegadores conectados a ESTE contenedor
function broadcastToLocalClients(rawText, excludeWs = null) {
  wss.clients.forEach((client) => {
    if (client !== excludeWs && !client.isPeerNode && client.readyState === WebSocket.OPEN) {
      client.send(rawText);
    }
  });
}

// 1. Conexión saliente hacia el otro contenedor Docker usando DNS interno
function connectToPeer() {
  if (!PEER_URL) return;

  const ws = new WebSocket(PEER_URL);

  ws.on('open', () => {
    peerSocket = ws;
    console.log(`[${NODE_NAME}] Enlace saliente activo con ${PEER_URL}`);
    ws.send(JSON.stringify({ type: 'node-handshake', originNode: NODE_NAME }));
  });

  ws.on('message', (data) => {
    broadcastToLocalClients(data.toString());
  });

  ws.on('close', () => {
    peerSocket = null;
    console.log(`[${NODE_NAME}] Enlace con ${PEER_URL} cerrado. Reintentando en 3s...`);
    setTimeout(connectToPeer, 3000);
  });

  ws.on('error', () => {
    // El evento 'close' gestiona el reintento mientras arranca el otro contenedor
  });
}

// 2. Servidor WebSocket entrante (navegadores y el otro contenedor)
wss.on('connection', (ws) => {
  ws.isPeerNode = false;

  ws.on('message', (rawData) => {
    const text = rawData.toString();
    let msg;
    try {
      msg = JSON.parse(text);
    } catch {
      return;
    }

    if (msg.type === 'node-handshake') {
      ws.isPeerNode = true;
      console.log(`[${NODE_NAME}] Nodo par identificado: ${msg.originNode}`);
      return;
    }

    if (!msg.originNode) {
      msg.originNode = NODE_NAME;
    }
    const enrichedText = JSON.stringify(msg);

    if (ws.isPeerNode) {
      broadcastToLocalClients(enrichedText);
    } else {
      broadcastToLocalClients(enrichedText, ws);
      if (peerSocket && peerSocket.readyState === WebSocket.OPEN) {
        peerSocket.send(enrichedText);
      }
    }
  });
});

app.get('/api/info', (req, res) => {
  res.json({
    node: NODE_NAME,
    peerUrl: PEER_URL,
    peerConnected: Boolean(peerSocket && peerSocket.readyState === WebSocket.OPEN),
    timestamp: new Date().toISOString()
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[${NODE_NAME}] Servidor HTTP y WebSocket activo en 0.0.0.0:${PORT}`);
  connectToPeer();
});