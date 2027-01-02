FROM python:3.11-slim
ARG SKILL_REVISION=e0ac1e7476e71bed780a6e2ae19a929e40146c87
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 SKILL_ROOT=/opt/youtube-agent-skill SKILL_REVISION=${SKILL_REVISION} PORT=8080
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates && rm -rf /var/lib/apt/lists/*
RUN git clone --filter=blob:none https://github.com/utillayer/youtube-agent-skill.git /opt/youtube-agent-skill \
 && cd /opt/youtube-agent-skill \
 && git checkout --detach "${SKILL_REVISION}" \
 && test "$(git rev-parse HEAD)" = "${SKILL_REVISION}"
WORKDIR /app
COPY server.py /app/server.py
RUN useradd --system --uid 10001 runner && chown -R runner:runner /app /opt/youtube-agent-skill
USER 10001
EXPOSE 8080
CMD ["python", "/app/server.py"]
