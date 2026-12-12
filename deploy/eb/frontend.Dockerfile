# Samodzielny serwer Next.js (output: "standalone") zbudowany przez build-bundle.sh
FROM node:24-slim
WORKDIR /app
COPY frontend/standalone ./
COPY frontend/static ./.next/static
COPY frontend/public ./public
EXPOSE 3000
CMD ["node", "server.js"]
