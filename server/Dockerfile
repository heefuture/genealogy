FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY tsconfig.json ./
COPY src/ ./src/
RUN npm run build && npm prune --omit=dev --ignore-scripts --no-audit --no-fund

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist/src ./dist/src
COPY package.json ./
COPY migrations/ ./migrations/
RUN mkdir -p /var/lib/genealogy/photos && chown node:node /var/lib/genealogy/photos && chmod 700 /var/lib/genealogy/photos
USER node
EXPOSE 3000
CMD ["node", "dist/src/index.js"]
