FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --chown=node:node package.json ./
COPY --chown=node:node server.mjs analysis.mjs index.html styles.css app.js recovery-map.js recovery-map.css ./
USER node
CMD ["node", "server.mjs"]
