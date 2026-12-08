ARG BUILD_FROM=oven/bun:1-alpine

FROM oven/bun:1-alpine AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build

FROM ${BUILD_FROM}
WORKDIR /app
ENV NODE_ENV=production PORT=8099
COPY --from=build /app/dist ./dist
COPY --from=build /app/src/shared ./src/shared
COPY --from=build /app/src/server ./src/server
COPY package.json ./
EXPOSE 8099
CMD ["bun", "src/server/main.ts"]
