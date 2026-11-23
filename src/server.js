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

// Conexión saliente hacia el nodo par mediante DNS de Docker
function connectToPeer() {
  if (!PEER_URL) return;

  const ws = new WebSocket(PEER_URL);

  ws.on('open', () => {
    peerSocket = ws;
    console.log(`[${NODE_NAME}] Enlace WebSocket establecido con el par: ${PEER_URL}`);
  });

  ws.on('message', (data) => {
    console.log(`[${NODE_NAME}] Mensaje recibido (vía enlace saliente): ${data.toString()}`);
  });

  ws.on('close', () => {
    peerSocket = null;
    console.log(`[${NODE_NAME}] Enlace con ${PEER_URL} cerrado. Reintentando en 3s...`);
    setTimeout(connectToPeer, 3000);
  });

  ws.on('error', () => {
    // El evento 'close' gestiona el reintento silenciosamente mientras arranca el otro contenedor
  });
}

// Servidor WebSocket entrante (recibe conexiones del otro nodo o clientes CLI como wscat)
wss.on('connection', (ws, req) => {
  const remote = req.socket.remoteAddress;
  console.log(`[${NODE_NAME}] Nueva conexión WebSocket entrante desde ${remote}`);

  ws.on('message', (rawData) => {
    const text = rawData.toString();
    console.log(`[${NODE_NAME}] MENSAJE RECIBIDO -> ${text}`);

    // Retransmitir a cualquier cliente local conectado (excepto el emisor)
    wss.clients.forEach((client) => {
      if (client !== ws && client.readyState === WebSocket.OPEN) {
        client.send(text);
      }
    });
  });
});

// Endpoint de estado del nodo
app.get('/api/info', (req, res) => {
  res.json({
    node: NODE_NAME,
    peerUrl: PEER_URL,
    peerConnected: Boolean(peerSocket && peerSocket.readyState === WebSocket.OPEN),
    timestamp: new Date().toISOString()
  });
});

// Endpoint para enviar mensajes de texto al nodo par desde consola (curl)
app.post('/api/send', (req, res) => {
  const message = req.body?.message;
  if (!message) {
    return res.status(400).json({ error: 'Debes enviar el campo JSON "message"' });
  }

  if (!peerSocket || peerSocket.readyState !== WebSocket.OPEN) {
    return res.status(503).json({
      error: `El par (${PEER_URL}) no está conectado aún`
    });
  }

  const payload = JSON.stringify({
    from: NODE_NAME,
    type: 'text',
    message,
    timestamp: new Date().toISOString()
  });

  peerSocket.send(payload);
  console.log(`[${NODE_NAME}] MENSAJE ENVIADO -> ${payload}`);

  return res.json({ status: 'enviado', payload: JSON.parse(payload) });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[${NODE_NAME}] Servidor HTTP y WebSocket activo en 0.0.0.0:${PORT}`);
  connectToPeer();
});