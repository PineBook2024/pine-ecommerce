FROM public.ecr.aws/docker/library/node:22.23.3-bookworm-slim AS build
WORKDIR /workspace
RUN corepack enable && corepack prepare pnpm@10.28.2 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages ./packages
COPY apps ./apps
RUN pnpm install --frozen-lockfile
ARG SITE
RUN case "$SITE" in storefront|dashboard) ;; *) exit 1;; esac && pnpm --filter "@books/$SITE" build
FROM public.ecr.aws/docker/library/node:22.23.3-bookworm-slim
WORKDIR /workspace
RUN corepack enable && corepack prepare pnpm@10.28.2 --activate
COPY --from=build --chown=node:node /workspace /workspace
USER node
ENV NODE_ENV=production
EXPOSE 3000
CMD ["sh", "-c", "case \"$SITE\" in storefront|dashboard) exec node apps/$SITE/node_modules/next/dist/bin/next start apps/$SITE -p 3000 ;; *) exit 1;; esac"]
