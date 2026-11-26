let myNodeName = 'desconocido';
let ws = null;
let peerConnection = null;
let dataChannel = null;

const nodeNameEl = document.getElementById('node-name');
const p2pStatusEl = document.getElementById('p2p-status');
const errorBannerEl = document.getElementById('error-banner');
const btnConnect = document.getElementById('btn-connect');
const messagesEl = document.getElementById('messages');
const chatForm = document.getElementById('chat-form');
const chatInput = document.getElementById('chat-input');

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

function appendMessage(sender, text, isMine) {
  const div = document.createElement('div');
  div.className = `msg ${isMine ? 'mine' : 'peer'}`;
  div.innerHTML = `<small>${sender}</small>${text}`;
  messagesEl.appendChild(div);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function setPeerConnectedUI(connected, reason = '') {
  if (connected) {
    clearError();
    p2pStatusEl.textContent = 'Otro extremo: Conectado';
    p2pStatusEl.className = 'badge';
    btnConnect.disabled = true;
  } else {
    p2pStatusEl.textContent = 'Otro extremo: Desconectado';
    p2pStatusEl.className = reason ? 'badge err' : 'badge warn';
    btnConnect.disabled = false;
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

function handleRemoteDisconnect(message) {
  if (dataChannel) {
    dataChannel.close();
    dataChannel = null;
  }
  if (peerConnection) {
    peerConnection.close();
    peerConnection = null;
  }
  setPeerConnectedUI(false, message);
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

  // Detecta cortes de red o cierre abrupto del otro navegador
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

  dataChannel.onopen = () => {
    setPeerConnectedUI(true);
  };

  dataChannel.onclose = () => {
    setPeerConnectedUI(false, 'El canal de datos se cerró porque el otro extremo se desconectó.');
  };

  dataChannel.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.type === 'chat') {
      appendMessage(data.from, data.text, false);
    }
  };
}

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

// Avisa al otro par si el usuario cierra o recarga la pestaña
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