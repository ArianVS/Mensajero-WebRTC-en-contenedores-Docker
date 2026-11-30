# Bitácora de Desarrollo - Mensajero Distribuido WebRTC

> **Declaración de Uso de Inteligencia Artificial:** Durante el desarrollo de este proyecto se emplearon herramientas de IA generativa como apoyo en la redacción, estructuración y revisión de la documentación técnica (informe, bitácora y comentarios), así como asistencia en la construcción y estilizado de la interfaz web (frontend en HTML/CSS/JS). Las decisiones de arquitectura distribuida, configuración de redes Docker y lógica de señalización fueron diseñadas, validadas y comprendidas por el autor.

---

## 2026-11-17 — Fase 1: Investigación, Arquitectura y UML
- **Avance:** Se completó la investigación técnica sobre contenedores Docker, redes bridge con DNS interno, señalización vía WebSockets, negociación SDP/ICE y transferencia fragmentada por `RTCDataChannel`.
- **Artefactos generados:** Informe de investigación en PDF (`docs/Informe_Investigacion_WebRTC.pdf`), bosquejo de interfaz y diagramas UML de componentes, despliegue y secuencia en PlantUML (`docs/uml/`).
- **Decisiones:** Se eligió Docker + Docker Compose por bajo consumo de recursos, Caddy como proxy inverso con TLS local automático para habilitar `getUserMedia()`, Node.js + `ws` en backend y Vanilla JS en frontend.
- **Uso de IA en esta fase:** Apoyo en redacción, síntesis de conceptos técnicos y corrección de sintaxis en los scripts de PlantUML.
- **Próximo paso:** Iniciar Fase 2 construyendo las imágenes Docker, la red bridge y el enlace de señalización entre `nodo-a` y `nodo-b`.

## 2026-11-20 — Fase 2 (Sesión 2.1): Estructura base, Dockerfile y servidor HTTP
- **Avance:** Se configuró la base del proyecto Node.js (`package.json`, `.gitignore`), se creó la receta de contenedorización (`Dockerfile` sobre `node:20-alpine`) y se implementó el servidor HTTP inicial (`src/server.js`) con el endpoint `/api/info` y la vista de prueba (`src/public/index.html`).
- **Decisiones:** Se parametriza la identidad de cada instancia mediante la variable de entorno `NODE_NAME` y se configura la escucha en `0.0.0.0:3000` para permitir comunicación futura desde el proxy inverso.
- **Uso de IA en esta fase:** Redacción de la documentación en el código y apoyo en la estructura base de la vista HTML/CSS (`src/public/index.html`).
- **Próximo paso:** Definir `compose.yaml` y `Caddyfile` para orquestar `nodo-a`, `nodo-b`, `coturn` y `caddy-proxy` con HTTPS local automático.

## 2026-11-21 — Fase 2 (Sesión 2.2): Orquestación Docker, Proxy HTTPS (Caddy) y STUN/TURN (Coturn)
- **Avance:** Se crearon `Caddyfile` y `compose.yaml` para levantar la infraestructura distribuida completa con 4 contenedores aislados (`nodo-a`, `nodo-b`, `caddy-proxy` y `coturn`) sobre una red interna `bridge` (`webrtc-net`), validando el acceso HTTPS independiente en `https://localhost:8443` (`nodo-a`) y `https://localhost:8444` (`nodo-b`).
- **Decisiones:** Se utilizó `tls internal` en Caddy para emitir certificados locales automáticos exigidos por el contexto seguro de WebRTC y se expusieron puertos diferenciados en el host (`8443` y `8444`) apuntando al puerto interno `3000` de cada nodo.
- **Incidencias y soluciones:**
  - *Comando `docker` no reconocido en Windows:* Se resolvió instalando Docker Desktop (arquitectura AMD64)[cite: 1].
  - *Fallo por requisito de "Virtual Machine Platform" en instalación Per-user:* Se resolvió ejecutando el instalador en modo *All-users installation* con privilegios de administrador para habilitar WSL 2 automáticamente[cite: 2, 3].
  - *Advertencia `NET::ERR_CERT_AUTHORITY_INVALID` en navegador:* Comportamiento esperado por el certificado autofirmado local de Caddy; se validó aceptando la excepción de seguridad en ambos puertos[cite: 4, 5].
- **Uso de IA en esta fase:** Apoyo en la estructura declarativa de `Caddyfile` y `compose.yaml`, diagnóstico de requisitos de virtualización en Windows y redacción de la bitácora.
- **Próximo paso:** Completar Fase 2 (Sesión 2.3) implementando el servidor de señalización WebSocket en cada nodo, su interconexión por nombre de servicio (`nodo-a` ↔ `nodo-b`) y las pruebas de intercambio de mensajes desde consola con logs visibles.

## 2026-11-22 — Fase 2 (Sesión 2.3): Señalización WebSocket entre nodos y prueba sin interfaz
- **Avance:** Se implementó el servidor y cliente WebSocket (`ws`) en `src/server.js` junto con el endpoint `POST /api/send`, configurando el enlace bidireccional automático entre `nodo-a` y `nodo-b` mediante DNS interno de Docker (`PEER_URL=ws://nodo-b:3000` y `ws://nodo-a:3000`). Se validó el intercambio de mensajes en ambos sentidos desde consola con `curl`, evidenciando la recepción en los logs de ambos contenedores.
- **Decisiones:** Se evitó cualquier dirección IP fija en el código utilizando nombres de servicio de `compose.yaml` sobre la red `webrtc-net` y agregando reconexión automática cada 3 segundos ante arranques desfasados de los contenedores.
- **Uso de IA en esta fase:** Apoyo en la estructura del cliente/servidor WebSocket en `src/server.js`, comandos de prueba en consola y redacción de la bitácora.
- **Próximo paso:** Iniciar Fase 3 implementando la negociación WebRTC completa (`RTCPeerConnection`, ofertas/respuestas `SDP`, intercambio de candidatos `ICE` con Coturn, `RTCDataChannel` y transmisión de audio/video en la interfaz web).

## 2026-11-25 — Fase 3 (Sesión 3.1): Interfaz web, puente WebSocket y chat P2P (`RTCDataChannel`)
- **Avance:** Se actualizó el servidor de señalización (`src/server.js`) para enrutar mensajes bidireccionales entre los navegadores y los contenedores pares (`nodo-a` ↔ `nodo-b`), y se implementó la interfaz web en dos columnas (`src/public/index.html` y `src/public/app.js`) con indicador de estado de conexión, negociación WebRTC (`Offer`/`Answer` SDP + *Trickle ICE* con Coturn), chat de texto directo sobre `RTCDataChannel` (`ordered: true`) y alerta visual inmediata ante la desconexión del otro extremo.
- **Decisiones:** Se introdujo la bandera `ws.isPeerNode` mediante el evento `node-handshake` para distinguir conexiones entre contenedores de clientes web y evitar bucles infinitos de reenvío; se separó la lógica de cliente en `app.js` con detección automática de protocolo `wss:` detrás de Caddy y manejo de desconexión en doble capa (`beforeunload` con `peer-bye` + `onconnectionstatechange`).
- **Uso de IA en esta fase:** Apoyo en la estructuración del cliente WebRTC (`RTCPeerConnection` / `RTCDataChannel`), diseño CSS de la interfaz de dos columnas y redacción de la entrada en bitácora.
- **Próximo paso:** Implementar en la Sesión 3.2 la transferencia fragmentada de archivos ($\ge 20\text{ MB}$) por `RTCDataChannel` con barra de progreso, verificación de integridad, reproductor multimedia en el receptor y manejo visible de transferencias interrumpidas.

## 2026-11-26 — Fase 3 (Sesión 3.2): Transferencia P2P de archivos ($\ge 20\text{ MB}$), SHA-256 y reproducción multimedia
- **Avance:** Se implementó la transferencia directa navegador a navegador de archivos grandes mediante `RTCDataChannel` (`src/public/index.html` y `src/public/app.js`) sin intermediación del servidor Node.js. Se validó exitosamente el envío bidireccional de audio MP3 (`4.90 MB`) y video MP4 Full HD (`25.00 MB`) con verificación criptográfica `SHA-256`, barra de progreso en tiempo real, reproducción embebida en el receptor (`<audio>`, `<video>`, `<img>`) y aborto visible ante cortes abruptos durante la transferencia.
- **Decisiones:** Se fragmentaron los archivos en paquetes binarios puros (`ArrayBuffer`) de `16 KB` (`CHUNK_SIZE = 16 * 1024`) para cumplir el límite interoperable de SCTP, aplicando control de flujo (*backpressure*) con `bufferedAmount` (`256 KB` umbral alto) y `bufferedamountlow` (`64 KB` umbral bajo), multiplexando metadatos JSON (`file-meta`, `file-end`, `chat`) con tramas binarias y verificando el hash `SHA-256` mediante `crypto.subtle.digest` antes de reconstruir el `Blob` en memoria.
- **Incidencias y soluciones:**
  - *Variables no definidas (`localBlobUrl` y `link`) por pérdida de saltos de línea al pegar código:* Algunas líneas quedaron comentadas detrás de comentarios `//` de una sola línea; se resolvió reindentando y limpiando los bloques afectados en `src/public/app.js` y reconstruyendo la imagen con `docker compose up --build`.
- **Uso de IA en esta fase:** Apoyo principal en la construcción, estructuración y estilizado de la interfaz web (frontend en `src/public/index.html` y `src/public/app.js`: barra de progreso, reproductor multimedia embebido y alertas visuales), depuración de sintaxis en JavaScript y redacción de la documentación en bitácora.
- **Próximo paso:** Implementar en la Sesión 3.3 la transmisión de audio y video en tiempo real (`getUserMedia`, `addTrack`, `ontrack`), controles de silenciar micrófono y apagar/encender cámara, y manejo visible de errores por permisos denegados o ausencia de dispositivos multimedia.

## 2026-11-27 — Fase 3 (Sesión 3.3): Videollamada WebRTC en tiempo real, controles multimedia y validación en Kali Linux
- **Avance:** Se implementó la captura y transmisión bidireccional de audio y video en tiempo real (`navigator.mediaDevices.getUserMedia`, `addTrack`, `ontrack`) en `src/public/index.html` y `src/public/app.js`, consolidando la botonera principal en cuatro acciones compactas (`Llamar`, `Silenciar`, `Cámara`, `Colgar`), ubicando el video local en la esquina inferior izquierda y validando la videollamada completa, el chat P2P y la transferencia de archivos entre `https://localhost:8443` y `https://localhost:8444` en Firefox sobre Kali Linux.
- **Decisiones:** Se unificó la negociación P2P bajo el flujo explícito de llamada (`Llamar` / `Colgar`) con liberación limpia de pistas de hardware (`track.stop()`), control instantáneo de pistas mediante `track.enabled` para silenciar micrófono y apagar/encender cámara sin renegociar la sesión SDP, y manejo visible en pantalla de errores por permisos denegados o ausencia de dispositivos (`NotAllowedError`, `NotFoundError`).
- **Incidencias y soluciones:**
  - *Ausencia de captura del micrófono digital integrado (`DMIC`) en Kali Linux:* El kernel cargaba el controlador genérico `snd_hda_intel` exponiendo únicamente salidas HDMI; se resolvió instalando `firmware-sof-signed`, configurando `options snd-intel-dspcfg dsp_driver=3` en `/etc/modprobe.d/alsa-sof.conf`, activando el perfil `HiFi` sobre `alsa_card.pci-0000_00_1f.3-platform-skl_hda_dsp_generic` en PipeWire y desbloqueando el canal `Dmic0` en ALSA para habilitar el micrófono integrado (`Ice Lake-LP Smart Sound Technology`).
- **Uso de IA en esta fase:** Apoyo en la actualización de la interfaz de videollamada en `src/public/index.html` y `src/public/app.js` (contenedor de video remoto, vista local en esquina inferior izquierda y controles de llamada), diagnóstico del subsistema de audio SOF/PipeWire en Kali Linux y redacción de la documentación en bitácora.
- **Próximo paso:** Realizar pruebas de integración final de extremo a extremo (videollamada simultánea con chat y envío de archivos), verificación de requisitos de entrega y preparación de la sustentación del proyecto.

### Sesión 3.4: Documentación final, validación de interfaz y entrega (2026-11-29)
- **Ajuste de interfaz y audio:** Se corrigió el desbordamiento del video remoto en `src/public/index.html` para mantener alineados los controles inferiores y se niveló el audio de la grabación de prueba.
- **Validación integral:** Se probaron y documentaron la compilación (`docker compose up --build`), interconexión WebSocket sobre `webrtc-net`, videollamada bidireccional, chat P2P y transferencia de archivo multimedia con verificación `SHA-256 OK`.
- **Entrega final:** Se generó `docs/Documento_Final_WebRTC.pdf` (manual técnico, manual de usuario y arquitectura UML), se publicó el video de demostración enlazado en `README.md` y se realizó el respaldo definitivo en GitHub.
