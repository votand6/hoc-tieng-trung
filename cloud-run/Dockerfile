FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --chown=node:node server.js ./server.js
USER node
EXPOSE 8080
CMD ["node", "server.js"]
