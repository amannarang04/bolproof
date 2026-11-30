# Multi-stage Dockerfile for BolProof
# Stage 1: Dependencies & Build
FROM node:20-bookworm-slim AS builder

WORKDIR /app

# Install build tools for native module better-sqlite3 compilation
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    make \
    g++ \
    && rm -rf /var/lib/apt/lists/*

COPY package*.json ./
# npm ci compiles better-sqlite3 native bindings for Linux x64
RUN npm ci

COPY . .

# Run next build in non-interactive production mode without requiring .env
ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production
RUN npm run build

# Stage 2: Production Runner
FROM node:20-bookworm-slim AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"
ENV NEXT_TELEMETRY_DISABLED=1
ENV DATABASE_PATH=/app/data/bolproof.db

# Create non-root group and user
RUN groupadd --system --gid 1001 nodejs && \
    useradd --system --uid 1001 nextjs

# Copy built application & full node_modules containing compiled better-sqlite3 native binary
COPY --from=builder /app/package*.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public
COPY --from=builder /app/next.config.ts ./

# Ensure data directory exists and is owned by nextjs user before switching
RUN mkdir -p /app/data && chown -R nextjs:nodejs /app/data

USER nextjs

EXPOSE 3000

# Listen on 0.0.0.0:3000
CMD ["npm", "start", "--", "-p", "3000", "-H", "0.0.0.0"]
