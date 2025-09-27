FROM oven/bun:debian AS build

WORKDIR /app

COPY package.json bun.lock* ./

RUN bun install

COPY . .

RUN bun run build

FROM node:lts AS base

WORKDIR /app

COPY --from=build /app/dist /app/dist
COPY --from=build /app/config /app/config
COPY --from=build /app/prompts /app/prompts

EXPOSE 3400

CMD ["./dist/genkit-service"]