FROM node:20-alpine AS base
WORKDIR /app
RUN npm install -g pnpm@10

FROM base AS build
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/shared ./packages/shared
COPY apps/server/package.json ./apps/server/
RUN pnpm install --filter @krillion/shared --filter @krillion/server --no-frozen-lockfile

COPY apps/server ./apps/server
COPY content ./content

FROM node:20-alpine AS runner
WORKDIR /app
RUN npm install -g pnpm@10
ENV NODE_ENV=production

COPY --from=build /app/package.json /app/pnpm-workspace.yaml ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages/shared ./packages/shared
COPY --from=build /app/apps/server ./apps/server
COPY --from=build /app/content ./content

EXPOSE 4000
CMD ["pnpm", "--filter", "@krillion/server", "start"]
