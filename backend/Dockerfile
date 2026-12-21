# Stage 1: build the Tailwind stylesheet (replaces the Tailwind CDN script)
FROM node:20-slim AS css
WORKDIR /build
COPY frontend/package*.json ./
RUN npm install
COPY frontend ./
RUN npm run build:css

# Stage 2: the app
FROM node:20-slim
WORKDIR /app
COPY backend/package*.json backend/
RUN cd backend && npm install --omit=dev
COPY backend backend
COPY frontend frontend
COPY --from=css /build/css/tailwind.css frontend/css/tailwind.css
WORKDIR /app/backend
ENV NODE_ENV=production
EXPOSE 3000
CMD ["node", "server.js"]
