FROM mcr.microsoft.com/playwright:v1.57.0-noble
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY server.js public-connect-proxy.js ./
ENV NODE_ENV=production PORT=8090
EXPOSE 8090
USER pwuser
CMD ["npm","start"]
