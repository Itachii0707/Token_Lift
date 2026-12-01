FROM mcr.microsoft.com/playwright:v1.52.0-noble AS base

WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/extractor/package.json packages/extractor/tsconfig.json ./packages/extractor/
COPY apps/web/package.json apps/web/tsconfig.json ./apps/web/

RUN npm ci --workspace=@tokenlift/extractor --workspace=@tokenlift/web --include-workspace-root
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN npx playwright install chromium

COPY packages/extractor/src ./packages/extractor/src
COPY apps/web ./apps/web
COPY scripts ./scripts

RUN npm run setup && npm run build --workspace=@tokenlift/extractor && npm run build --workspace=@tokenlift/web
RUN mkdir -p /app/apps/web/.data /app/apps/web/.extractions-cache && chown -R pwuser:pwuser /app

USER pwuser

ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

WORKDIR /app/apps/web
CMD ["sh", "-c", "npx next start -p ${PORT:-3000} -H 0.0.0.0"]
