FROM node:20-alpine
WORKDIR /app
COPY propedge/package*.json ./propedge/
RUN cd propedge && npm install --omit=dev
COPY propedge ./propedge
ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000
CMD ["node", "propedge/server.js"]
