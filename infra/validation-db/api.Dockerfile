FROM node:22-bookworm-slim
WORKDIR /app
ENV PUPPETEER_SKIP_DOWNLOAD=true
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
RUN npm install -g pnpm@9.12.2
# Only a generated, allowlisted build context is used; never the repository root.
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @tour/prisma db:generate
CMD ["node", "infra/validation-db/api-bootstrap.cjs"]
