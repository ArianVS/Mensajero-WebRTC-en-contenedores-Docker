# Mensajero Distribuido WebRTC (Sistemas Distribuidos - UTP)

Aplicación de mensajería en tiempo real (videollamada, chat y transferencia de archivos P2P) desplegada sobre dos nodos aislados en Docker.

## Estructura del Repositorio
- `docs/`: Informe de investigación de la Fase 1 y archivos fuente PlantUML (`docs/uml/`).
- `src/`: Código fuente del servidor HTTP/WebSocket (`server.js`) y archivos estáticos del cliente (`src/public/`).
- `Dockerfile`: Imagen base sobre `node:20-alpine` para ejecutar los nodos de señalización.
- `compose.yaml`: Orquestación de los contenedores (`nodo-a`, `nodo-b`, `caddy-proxy` y `coturn`) en la red interna `webrtc-net`.
- `Caddyfile`: Proxy inverso con certificados TLS locales automáticos (`8443` para `nodo-a` y `8444` para `nodo-b`).
- `package.json`: Dependencias del proyecto (`express` y `ws`).
- `BITACORA.md`: Registro cronológico de avances, decisiones técnicas, incidencias y declaración de uso de IA.

## Despliegue y Prueba sin Interfaz (Fase 2)

1. **Construir y levantar los contenedores:**
   ```bash
   docker compose up --build
   ```

2. **Verificar estado e interconexión de ambos nodos (en otra terminal):**
   ```bash
   curl -k https://localhost:8443/api/info
   curl -k https://localhost:8444/api/info
   ```

3. **Probar intercambio de mensajes entre nodos desde consola:**
   - Enviar mensaje de `nodo-a` hacia `nodo-b`:
     ```bash
     curl -k -X POST https://localhost:8443/api/send -H "Content-Type: application/json" -d "{\"message\":\"Hola nodo-b desde nodo-a\"}"
     ```
   - Enviar mensaje de `nodo-b` hacia `nodo-a`:
     ```bash
     curl -k -X POST https://localhost:8444/api/send -H "Content-Type: application/json" -d "{\"message\":\"Recibido nodo-a, saludos desde nodo-b\"}"
     ```
   *(Los mensajes enviados y recibidos se reflejan en tiempo real en los logs de `webrtc-nodo-a` y `webrtc-nodo-b`).*

4. **Detener los servicios:**
   ```bash
   docker compose down
   ```