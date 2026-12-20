FROM node:22-slim
ENV NODE_ENV=production \
    PORT=3000 \
    DB_FILE=/data/epj-migrering.sqlite \
    TZ=Europe/Oslo
WORKDIR /app
COPY package.json package-lock.json ./
COPY vendor ./vendor
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY server ./server
COPY migrations ./migrations
COPY public ./public
RUN mkdir -p /data /backup && chown node:node /data /backup
# Settes av GitHub Actions ved publisering (f.eks. 1.2.0) og vises i oppstartsloggen.
# Står sent i fila så en ny versjon ikke gjør npm ci-laget ugyldig.
ARG APP_VERSION=lokal
ENV APP_VERSION=$APP_VERSION
USER node
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "--disable-warning=ExperimentalWarning", "server/index.js"]
