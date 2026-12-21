# Backend image (used by docker-compose.demo.yml for the public live demo).
FROM node:20-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates tzdata && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY prisma ./prisma
RUN npx prisma generate
COPY tsconfig.json ./
COPY src ./src
RUN npm run build && mkdir -p uploads
ENV NODE_ENV=production PORT=4001
EXPOSE 4001
# Apply migrations, then start. Demo data is loaded by the app itself when DEMO_MODE=true.
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/index.js"]
