# Una sola imagen: Express entrega la API y la interfaz compilada.
FROM node:24-alpine AS construir
WORKDIR /app
COPY package.json package-lock.json ./
COPY frontend/package.json frontend/
COPY backend/package.json backend/
COPY db/package.json db/
RUN npm ci
COPY frontend frontend
RUN npm run build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production ARCHIVOS_DIR=/datos
COPY package.json package-lock.json ./
COPY frontend/package.json frontend/
COPY backend/package.json backend/
COPY db/package.json db/
RUN npm ci --omit=dev -w backend -w db && mkdir /datos && chown node /datos
COPY backend/src backend/src
COPY db db
COPY --from=construir /app/frontend/dist frontend/dist
USER node
EXPOSE 3000
CMD ["sh", "-c", "node db/migrar.ts && node db/primer-admin.ts && exec node backend/src/servidor.ts"]
