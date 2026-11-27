let myNodeName = 'desconocido';
let ws = null;
let peerConnection = null;
let dataChannel = null;

// Constantes para fragmentación y control de flujo (Backpressure)
const CHUNK_SIZE = 16 * 1024; // 16 KB por paquete SCTP
const MAX_BUFFERED_AMOUNT = 256 * 1024; // Pausa envío si cola > 256 KB
const LOW_BUFFERED_THRESHOLD = 64 * 1024; // Reanuda envío cuando cola <= 64 KB

// Estado de transferencia activa (para detectar cortes a mitad de envío/recepción)
let isSendingFile = false;
let incomingFile = null;

const nodeNameEl = document.getElementById('node-name');
const p2pStatusEl = document.getElementById('p2p-status');
const errorBannerEl = document.getElementById('error-banner');
const btnConnect = document.getElementById('btn-connect');
const messagesEl = document.getElementById('messages');
const chatForm = document.getElementById('chat-form');
const chatInput = document.getElementById('chat-input');

const fileInput = document.getElementById('file-input');
const btnSendFile = document.getElementById('btn-send-file');
const fileProgressEl = document.getElementById('file-progress');
const fileStatusEl = document.getElementById('file-status');

const rtcConfig = {
  iceServers: [
    { urls: `stun:${window.location.hostname}:3478` }
  ]
};

function showError(text) {
  errorBannerEl.textContent = text;
  errorBannerEl.style.display = 'block';
}

function clearError() {
  errorBannerEl.style.display = 'none';
  errorBannerEl.textContent = '';
}

function formatBytes(bytes) {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function computeSHA256(arrayBuffer) {
  const hashBuffer = await crypto.subtle.digest('SHA-256', arrayBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

function appendMessage(sender, text, isMine) {
  const div = document.createElement('div');
  div.className = `msg ${isMine ? 'mine' : 'peer'}`;

  const header = document.createElement('small');
  header.textContent = sender;

  const body = document.createElement('span');
  body.textContent = text;

  div.appendChild(header);
  div.appendChild(body);
  messagesEl.appendChild(div);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function appendMediaMessage(sender, fileName, fileSize, mimeType, blobUrl, sha256, isMine) {
  const div = document.createElement('div');
  div.className = `msg ${isMine ? 'mine' : 'peer'}`;

  const header = document.createElement('small');
  header.textContent = `${sender} • Archivo (${formatBytes(fileSize)})`;
  div.appendChild(header);

  const title = document.createElement('div');
  title.textContent = `${fileName} [SHA-256 OK: ${sha256.slice(0, 12)}...]`;
  div.appendChild(title);

  if (mimeType.startsWith('video/')) {
    const video = document.createElement('video');
    video.src = blobUrl;
    video.controls = true;
    div.appendChild(video);
  } else if (mimeType.startsWith('audio/')) {
    const audio = document.createElement('audio');
    audio.src = blobUrl;
    audio.controls = true;
    div.appendChild(audio);
  } else if (mimeType.startsWith('image/')) {
    const img = document.createElement('img');
    img.src = blobUrl;
    img.alt = fileName;
    div.appendChild(img);
  }

  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = fileName;
  link.className = 'dl-link';
  link.textContent = `Descargar ${fileName}`;
  div.appendChild(link);

  messagesEl.appendChild(div);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function setPeerConnectedUI(connected, reason = '') {
  if (connected) {
    clearError();
    p2pStatusEl.textContent = 'Otro extremo: Conectado';
    p2pStatusEl.className = 'badge';
    btnConnect.disabled = true;
    btnSendFile.disabled = false;
  } else {
    p2pStatusEl.textContent = 'Otro extremo: Desconectado';
    p2pStatusEl.className = reason ? 'badge err' : 'badge warn';
    btnConnect.disabled = false;
    btnSendFile.disabled = true;
    if (reason) showError(reason);
  }
}

function initSignaling() {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${protocol}//${window.location.host}`);

  ws.onmessage = async (event) => {
    const msg = JSON.parse(event.data);

    if (msg.type === 'offer') {
      await handleOffer(msg.payload);
    } else if (msg.type === 'answer') {
      await handleAnswer(msg.payload);
    } else if (msg.type === 'ice-candidate') {
      if (peerConnection && msg.payload) {
        await peerConnection.addIceCandidate(new RTCIceCandidate(msg.payload));
      }
    } else if (msg.type === 'peer-bye') {
      handleRemoteDisconnect('El otro extremo cerró la sesión o se desconectó.');
    }
  };
}

function sendSignal(type, payload = {}) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({
      type,
      from: myNodeName,
      timestamp: new Date().toISOString(),
      payload
    }));
  }
}

function handleRemoteDisconnect(baseMessage) {
  let finalMessage = baseMessage;

  // Si había una transferencia de archivo en progreso, reportar el corte explícitamente
  if (isSendingFile || incomingFile !== null) {
    finalMessage = 'Transferencia de archivo interrumpida: el otro extremo se desconectó antes de completar el envío.';
    isSendingFile = false;
    incomingFile = null;
    fileProgressEl.value = 0;
    fileStatusEl.textContent = 'Transferencia abortada por desconexión.';
  }

  if (dataChannel) {
    dataChannel.close();
    dataChannel = null;
  }
  if (peerConnection) {
    peerConnection.close();
    peerConnection = null;
  }
  setPeerConnectedUI(false, finalMessage);
}

function createPeerConnection() {
  if (peerConnection) {
    peerConnection.close();
  }
  peerConnection = new RTCPeerConnection(rtcConfig);

  peerConnection.onicecandidate = (event) => {
    if (event.candidate) {
      sendSignal('ice-candidate', event.candidate);
    }
  };

  peerConnection.onconnectionstatechange = () => {
    const state = peerConnection.connectionState;
    if (state === 'disconnected' || state === 'failed' || state === 'closed') {
      handleRemoteDisconnect('Se perdió la conexión P2P: el otro extremo se desconectó.');
    }
  };

  peerConnection.ondatachannel = (event) => {
    setupDataChannel(event.channel);
  };
}

function setupDataChannel(channel) {
  dataChannel = channel;
  dataChannel.binaryType = 'arraybuffer';
  dataChannel.bufferedAmountLowThreshold = LOW_BUFFERED_THRESHOLD;

  dataChannel.onopen = () => {
    setPeerConnectedUI(true);
  };

  dataChannel.onclose = () => {
    handleRemoteDisconnect('El canal de datos se cerró porque el otro extremo se desconectó.');
  };

  dataChannel.onmessage = async (event) => {
    // 1. Tramas de control o chat (JSON string)
    if (typeof event.data === 'string') {
      const data = JSON.parse(event.data);

      if (data.type === 'chat') {
        appendMessage(data.from, data.text, false);
      } else if (data.type === 'file-meta') {
        // Inicia recepción de un nuevo archivo
        incomingFile = {
          from: data.from,
          name: data.name,
          size: data.size,
          mime: data.mime || 'application/octet-stream',
          expectedHash: data.sha256,
          receivedBytes: 0,
          chunks: []
        };
        fileProgressEl.value = 0;
        fileStatusEl.textContent = `Recibiendo "${data.name}" (${formatBytes(data.size)})... 0%`;
      } else if (data.type === 'file-end') {
        if (!incomingFile) return;

        const completed = incomingFile;
        incomingFile = null;

        // Reconstruir Blob en memoria y verificar integridad SHA-256
        const blob = new Blob(completed.chunks, { type: completed.mime });
        const fullBuffer = await blob.arrayBuffer();
        const actualHash = await computeSHA256(fullBuffer);

        if (actualHash !== completed.expectedHash) {
          showError(`Archivo corrupto: el hash SHA-256 de "${completed.name}" no coincide.`);
          fileStatusEl.textContent = 'Error de integridad SHA-256.';
          return;
        }

        const blobUrl = URL.createObjectURL(blob);
        fileProgressEl.value = 100;
        fileStatusEl.textContent = `Recibido "${completed.name}" (100% - SHA-256 verificado).`;

        appendMediaMessage(
          completed.from,
          completed.name,
          completed.size,
          completed.mime,
          blobUrl,
          actualHash,
          false
        );
      }
      return;
    }

    // 2. Tramas binarias puras (ArrayBuffer de 16 KB)
    if (incomingFile && event.data instanceof ArrayBuffer) {
      incomingFile.chunks.push(event.data);
      incomingFile.receivedBytes += event.data.byteLength;
      const pct = Math.min(100, Math.round((incomingFile.receivedBytes / incomingFile.size) * 100));
      fileProgressEl.value = pct;
      fileStatusEl.textContent = `Recibiendo "${incomingFile.name}"... ${pct}% (${formatBytes(incomingFile.receivedBytes)} /${formatBytes(incomingFile.size)})`;
    }
  };
}

// Espera a que el búfer de salida SCTP baje antes de seguir enviando chunks
function waitForBufferDrain() {
  return new Promise((resolve) => {
    if (!dataChannel || dataChannel.bufferedAmount <= MAX_BUFFERED_AMOUNT) {
      resolve();
      return;
    }
    const onLow = () => {
      dataChannel.removeEventListener('bufferedamountlow', onLow);
      resolve();
    };
    dataChannel.addEventListener('bufferedamountlow', onLow);
  });
}

btnSendFile.addEventListener('click', async () => {
  const file = fileInput.files[0];
  if (!file) {
    showError('Selecciona primero un archivo para enviar.');
    return;
  }
  if (!dataChannel || dataChannel.readyState !== 'open') {
    showError('No se puede enviar el archivo: el otro extremo no está conectado.');
    return;
  }
  if (isSendingFile) {
    showError('Ya hay una transferencia en curso. Espera a que termine.');
    return;
  }

  clearError();
  isSendingFile = true;
  btnSendFile.disabled = true;
  fileProgressEl.value = 0;
  fileStatusEl.textContent = `Calculando SHA-256 de "${file.name}"...`;

  try {
    const fullBuffer = await file.arrayBuffer();
    const sha256 = await computeSHA256(fullBuffer);

    dataChannel.send(JSON.stringify({
      type: 'file-meta',
      from: myNodeName,
      name: file.name,
      size: file.size,
      mime: file.type || 'application/octet-stream',
      sha256
    }));

    let offset = 0;
    while (offset < file.size) {
      if (!dataChannel || dataChannel.readyState !== 'open') {
        throw new Error('Canal cerrado durante el envío.');
      }

      if (dataChannel.bufferedAmount > MAX_BUFFERED_AMOUNT) {
        await waitForBufferDrain();
      }

      const slice = fullBuffer.slice(offset, offset + CHUNK_SIZE);
      dataChannel.send(slice);
      offset += slice.byteLength;

      const pct = Math.min(100, Math.round((offset / file.size) * 100));
      fileProgressEl.value = pct;
      fileStatusEl.textContent = `Enviando "${file.name}"... ${pct}% (${formatBytes(offset)} / ${formatBytes(file.size)})`;
    }

    dataChannel.send(JSON.stringify({ type: 'file-end' }));

    const localBlobUrl = URL.createObjectURL(file);
    fileStatusEl.textContent = `Enviado "${file.name}" (100% - SHA-256 verificado).`;
    appendMediaMessage(
      myNodeName,
      file.name,
      file.size,
      file.type || 'application/octet-stream',
      localBlobUrl,
      sha256,
      true
    );
    fileInput.value = '';
  } catch (err) {
    if (isSendingFile) {
      showError(`Transferencia de archivo interrumpida: ${err.message}`);
      fileStatusEl.textContent = 'Transferencia interrumpida.';
    }
  } finally {
    isSendingFile = false;
    if (dataChannel && dataChannel.readyState === 'open') {
      btnSendFile.disabled = false;
    }
  }
});

btnConnect.addEventListener('click', async () => {
  clearError();
  createPeerConnection();
  const channel = peerConnection.createDataChannel('mensajero-p2p', { ordered: true });
  setupDataChannel(channel);

  const offer = await peerConnection.createOffer();
  await peerConnection.setLocalDescription(offer);
  sendSignal('offer', offer);
});

async function handleOffer(offer) {
  clearError();
  createPeerConnection();
  await peerConnection.setRemoteDescription(new RTCSessionDescription(offer));
  const answer = await peerConnection.createAnswer();
  await peerConnection.setLocalDescription(answer);
  sendSignal('answer', answer);
}

async function handleAnswer(answer) {
  await peerConnection.setRemoteDescription(new RTCSessionDescription(answer));
}

chatForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = chatInput.value.trim();
  if (!text) return;

  if (!dataChannel || dataChannel.readyState !== 'open') {
    showError('No se puede enviar el mensaje: el otro extremo no está conectado.');
    return;
  }

  dataChannel.send(JSON.stringify({
    type: 'chat',
    from: myNodeName,
    text
  }));

  appendMessage(myNodeName, text, true);
  chatInput.value = '';
});

window.addEventListener('beforeunload', () => {
  sendSignal('peer-bye');
});

fetch('/api/info')
  .then((res) => res.json())
  .then((info) => {
    myNodeName = info.node;
    nodeNameEl.textContent = myNodeName;
    initSignaling();
  })
  .catch(() => {
    showError('Error al conectar con el servidor del nodo.');
  });