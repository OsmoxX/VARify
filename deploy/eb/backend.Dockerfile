# Artefakty (dist/, prisma/) zbudowane wcześniej przez build-bundle.sh
FROM node:24-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY backend/package*.json ./
COPY backend/prisma ./prisma
RUN npm ci --omit=dev --no-audit --no-fund && npx prisma generate && npm cache clean --force
COPY backend/dist ./dist
EXPOSE 3001
CMD ["node", "dist/main.js"]
