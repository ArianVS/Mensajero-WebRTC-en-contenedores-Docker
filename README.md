# Mensajero Distribuido WebRTC (Sistemas Distribuidos - UTP)

Aplicación de mensajería en tiempo real (videollamada, chat y transferencia de archivos P2P) desplegada sobre dos nodos aislados en Docker.

## Video de Demostración

- **Demostración en vivo (YouTube):** [Ver video de funcionamiento](https://youtu.be/wtUBc7VBEt0)
- **Documentación final (Manual técnico, manual de usuario y arquitectura UML):** [`docs/Final_Mensajero_Distribuido_WebRTC_en_Contenedores_Docker.pdf`](docs/Final_Mensajero_Distribuido_WebRTC_en_Contenedores_Docker.pdf)

## Estructura del Repositorio
- `docs/`: Documentación del proyecto (`Final_Mensajero_Distribuido_WebRTC_en_Contenedores_Docker.pdf` e `Informe_Investigacion_WebRTC.pdf`) y diagramas fuente PlantUML en `docs/uml/` (`componentes.puml`, `despliegue.puml`, `secuencia.puml`).
- `src/`: Código fuente del servidor HTTP/WebSocket (`server.js`) y archivos estáticos del cliente (`src/public/index.html` y `src/public/app.js`).
- `Dockerfile`: Imagen base sobre `node:20-alpine` para ejecutar los nodos de señalización.
- `compose.yaml`: Orquestación de los contenedores (`nodo-a`, `nodo-b`, `caddy-proxy` y `coturn`) en la red interna `webrtc-net`.
- `Caddyfile`: Proxy inverso con certificados TLS locales automáticos (`8443` para `nodo-a` y `8444` para `nodo-b`).
- `package.json`: Dependencias del proyecto (`express` y `ws`).
- `BITACORA.md`: Registro cronológico de avances, decisiones técnicas, incidencias y declaración de uso de IA.

## Características Técnicas Implementadas
- **Señalización WebSocket desacoplada:** Intercambio bidireccional de ofertas/respuestas SDP y candidatos Trickle ICE entre `nodo-a` y `nodo-b` con prevención de bucles mediante `node-handshake`.
- **Videollamada P2P en tiempo real:** Captura y transmisión bidireccional de audio y video (`getUserMedia`, `addTrack`, `ontrack`) sobre SRTP/DTLS con vista remota principal, vista local en la esquina inferior izquierda y controles compactos (`Llamar`, `Silenciar`, `Cámara`, `Colgar`).
- **Chat P2P sobre `RTCDataChannel`:** Mensajería directa entre navegadores sobre SCTP/DTLS sin intermediación del servidor Node.js.
- **Transferencia P2P de archivos grandes ($\ge 20\text{ MB}$):** Envío binario directo navegador a navegador mediante fragmentación en bloques de `16 KB` (`CHUNK_SIZE = 16 * 1024`) y control de flujo (*backpressure*) con `bufferedAmount` y `bufferedamountlow`.
- **Integridad y reproducción multimedia:** Verificación extremo a extremo mediante hash `SHA-256` (`crypto.subtle.digest`) antes de reconstruir el `Blob` en memoria, con reproducción embebida en el receptor para audio, video e imágenes.
- **Tolerancia a fallos y alertas visibles:** Manejo de errores de acceso a cámara/micrófono, detección inmediata de desconexión del otro extremo y aborto limpio de transferencias interrumpidas con banners de error en pantalla.

## Despliegue y Prueba con Interfaz Web

1. **Construir y levantar los contenedores:**
   `docker compose up --build`

2. **Verificar estado de los nodos (opcional en otra terminal):**
   `curl -k https://localhost:8443/api/info`
   `curl -k https://localhost:8444/api/info`

3. **Abrir ambos extremos en el navegador:**
   - **Nodo A:** `https://localhost:8443` (aceptar el certificado autofirmado local de Caddy).
   - **Nodo B:** `https://localhost:8444` (aceptar el certificado autofirmado local de Caddy).

4. **Validar videollamada P2P, controles multimedia y chat:**
   - Pulsar **Llamar** en cualquiera de las dos pestañas, conceder permisos de micrófono y cámara, y verificar que el indicador cambie a **Otro extremo: Conectado** mostrando el video remoto en pantalla y el video local en la esquina inferior izquierda.
   - Probar los botones **Silenciar** (corte inmediato de audio), **Cámara** (pausa/reanudación de video) y **Colgar** (cierre limpio de sesión y liberación de dispositivos).
   - Intercambiar mensajes de texto en tiempo real directamente entre ambos navegadores vía `RTCDataChannel` (SCTP/DTLS) y comprobar la aparición del banner rojo de error al cerrar una de las pestañas.

5. **Validar transferencia P2P de archivos $\ge 20\text{ MB}$ y multimedia:**
   - Seleccionar un archivo multimedia (audio, video o imagen) o un archivo $\ge 20\text{ MB}$ y pulsar **Enviar archivo**.
   - Verificar el avance fluido de la barra de progreso, la confirmación `SHA-256 OK` en ambos extremos y la reproducción multimedia embebida en el receptor junto con su enlace de descarga.
   - Iniciar una transferencia grande y cerrar la pestaña receptora a mitad del envío para validar la alerta visual de transferencia interrumpida.

6. **Detener los servicios:**
   `docker compose down`