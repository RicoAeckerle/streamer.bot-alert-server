FROM node:22-alpine

ARG VERSION=dev
LABEL org.opencontainers.image.title="streamerbot-alert-server" \
      org.opencontainers.image.description="Selbst gehosteter Alert-Server für Streamer.bot und OBS – nur für das lokale Netz" \
      org.opencontainers.image.source="https://github.com/RicoAeckerle/streamer.bot-alert-server" \
      org.opencontainers.image.version="${VERSION}"

WORKDIR /app
COPY package.json ./
COPY app/ ./app/
COPY examples/ ./examples/
# Doku: liest die KI über die MCP-Schnittstelle direkt vom Server
COPY docs/ ./docs/
COPY docker/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh

ENV NODE_ENV=production \
    PORT=8787 \
    DATA_DIR=/data \
    PUID=99 \
    PGID=100 \
    TZ=Europe/Berlin

# Alle Benutzerdaten (Videos, Alerts, Aussehen, Verlauf) – MUSS persistent gemountet werden
VOLUME ["/data"]
EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- "http://127.0.0.1:${PORT}/health" >/dev/null || exit 1

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
CMD ["node", "/app/app/server.js"]
