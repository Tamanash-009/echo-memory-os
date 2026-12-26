FROM node:24.24.0-bookworm-slim
WORKDIR /app
COPY EchoServer/package*.json ./
RUN npm ci --ignore-scripts --omit=dev --no-audit --no-fund
COPY EchoServer/*.mjs EchoServer/sw.js ./
COPY EchoAndroid/app/src/main/assets/echo /opt/UI
RUN node prepare.mjs /opt/UI
USER node
EXPOSE 8080 9464
CMD ["node","server.mjs"]
