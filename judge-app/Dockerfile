FROM oven/bun:1.4.4

RUN apt-get update -y && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json bun.lock ./
COPY packages/judging-core/package.json ./packages/judging-core/
COPY judge-app/package.json ./judge-app/

RUN bun install --frozen-lockfile

COPY packages ./packages
COPY judge-app ./judge-app

RUN bunx prisma generate

WORKDIR /app/judge-app
RUN BETTER_AUTH_SECRET=build-time-placeholder bun prod:build

ENV NODE_ENV=production
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=60s --retries=5 \
	CMD ["bun", "-e", "process.exit((await fetch('http://127.0.0.1:3000/health')).ok ? 0 : 1)"]

CMD ["bun", "../packages/judging-core/src/serve.ts"]
