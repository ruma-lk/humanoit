FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY . .
RUN npm ci && npm run build:web

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production HUMANOIT_WEB_HOST=0.0.0.0 PORT=8080
COPY --from=build /app/output/web ./output/web
COPY --from=build /app/deploy ./deploy
RUN mkdir -p /private/character && chown node:node /private/character
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=300s CMD node -e "fetch('http://127.0.0.1:8080/').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"
CMD ["node","deploy/portainer.mjs"]
