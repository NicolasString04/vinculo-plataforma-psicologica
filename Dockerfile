FROM node:22-bookworm-slim

WORKDIR /app

ENV NODE_ENV=production

COPY package.json ./
COPY backend/package.json backend/package-lock.json ./backend/

WORKDIR /app/backend

RUN npm ci --omit=dev

WORKDIR /app

COPY backend/*.mjs ./backend/
COPY backend/biblioteca/ ./backend/biblioteca/
COPY src/utils/disponibilidade.js ./src/utils/disponibilidade.js

WORKDIR /app/backend

ENV PORT=8080

EXPOSE 8080

USER node

CMD ["node", "server.mjs"]