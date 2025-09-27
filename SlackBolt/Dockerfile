FROM oven/bun:debian AS build

WORKDIR /app

COPY package.json bun.lock* ./

RUN bun install

COPY . .

RUN bun run build

FROM node:lts AS base

WORKDIR /app

COPY --from=build /app/dist /app/dist

CMD ["./dist/slack-service"]