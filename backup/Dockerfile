FROM postgres:18-alpine
RUN apk add --no-cache nodejs ca-certificates
WORKDIR /app
COPY --chown=postgres:postgres backup/run.js ./run.js
ENV NODE_ENV=production
USER postgres
CMD ["node", "run.js"]
