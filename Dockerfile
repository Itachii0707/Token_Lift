# Railway worker image (build context: repo root).
# Keep in sync with apps/worker/Dockerfile, which docker-compose uses.
FROM mcr.microsoft.com/playwright:v1.52.0-noble

WORKDIR /app

# Copy workspace manifests first for layer caching
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/extractor/package.json packages/extractor/tsconfig.json ./packages/extractor/
COPY apps/worker/package.json apps/worker/tsconfig.json ./apps/worker/

RUN npm ci --workspace=@tokenlift/extractor --workspace=@tokenlift/worker
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN npx playwright install chromium

COPY packages/extractor/src ./packages/extractor/src
COPY apps/worker/src ./apps/worker/src

RUN npm run build --workspace=@tokenlift/extractor && npm run build --workspace=@tokenlift/worker

# Drop root privileges for sandboxed execution
USER pwuser

ENV NODE_ENV=production
CMD ["node", "apps/worker/dist/index.js"]
