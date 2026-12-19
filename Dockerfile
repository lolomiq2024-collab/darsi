FROM node:22-slim
RUN corepack enable
WORKDIR /app
COPY --chown=node:node . .
RUN chown node:node /app
USER node
RUN pnpm install --frozen-lockfile && pnpm build
ENV PORT=7860 NODE_ENV=production
EXPOSE 7860
CMD ["pnpm", "start"]
