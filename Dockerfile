FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY . .
RUN npm ci && npm run build:web

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production HUMANOIT_WEB_HOST=0.0.0.0 PORT=8080
COPY --from=build /app/output/web ./output/web
COPY --from=build /app/deploy ./deploy
COPY --from=build /app/services ./services
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/companion ./companion
COPY --from=build /app/mcp ./mcp
COPY --from=build /app/src ./src
COPY --from=build /app/skills ./skills
COPY --from=build /app/scripts ./scripts
COPY --from=build /app/public/licenses ./public/licenses
COPY --from=build /app/public/hair-bust ./public/hair-bust
COPY --from=build /app/public/body ./public/body
COPY --from=build /app/AUTHORS ./AUTHORS
COPY --from=build /app/LICENSE* ./
RUN mkdir -p /private/character /private/library /private/home && chown node:node /private/character /private/library /private/home
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=300s CMD node -e "fetch('http://127.0.0.1:8080/'+(process.env.HUMANOIT_HOSTED==='1'?'healthz':'')).then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"
CMD ["node","deploy/portainer.mjs"]
