# Mensajero Distribuido WebRTC (Sistemas Distribuidos - UTP)

Aplicación de mensajería en tiempo real (videollamada, chat y transferencia de archivos P2P) desplegada sobre dos nodos aislados en Docker.

## Estructura del Repositorio
- `docs/`: Informe de investigación de la Fase 1 y archivos fuente PlantUML (`docs/uml/`).
- `src/`: Código fuente del servidor HTTP/WebSocket (`server.js`) y archivos estáticos del cliente (`src/public/index.html` y `src/public/app.js`).
- `Dockerfile`: Imagen base sobre `node:20-alpine` para ejecutar los nodos de señalización.
- `compose.yaml`: Orquestación de los contenedores (`nodo-a`, `nodo-b`, `caddy-proxy` y `coturn`) en la red interna `webrtc-net`.
- `Caddyfile`: Proxy inverso con certificados TLS locales automáticos (`8443` para `nodo-a` y `8444` para `nodo-b`).
- `package.json`: Dependencias del proyecto (`express` y `ws`).
- `BITACORA.md`: Registro cronológico de avances, decisiones técnicas, incidencias y declaración de uso de IA.

## Despliegue y Prueba con Interfaz Web (Fase 3 - Sesión 3.1)

1. **Construir y levantar los contenedores:**
   ```bash
   docker compose up --build
   ```

2. **Verificar estado de los nodos (opcional en otra terminal):**
   ```bash
   curl -k https://localhost:8443/api/info
   curl -k https://localhost:8444/api/info
   ```

3. **Abrir ambos extremos en el navegador:**
   - **Nodo A:** `https://localhost:8443` (aceptar el certificado autofirmado local de Caddy).
   - **Nodo B:** `https://localhost:8444` (aceptar el certificado autofirmado local de Caddy).

4. **Validar conexión P2P, chat y manejo de desconexión:**
   - Pulsar **Conectar con el otro extremo** en cualquiera de las dos pestañas y verificar que el indicador cambie a **Otro extremo: Conectado**.
   - Intercambiar mensajes de texto en tiempo real directamente entre ambos navegadores vía `RTCDataChannel` (SCTP/DTLS).
   - Cerrar una de las pestañas para comprobar la aparición inmediata del banner rojo de error por desconexión del otro extremo.

5. **Detener los servicios:**
   ```bash
   docker compose down
   ```