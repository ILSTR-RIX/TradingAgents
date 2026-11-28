# Copyright 2026 ILSTR-RIX
# SPDX-License-Identifier: Apache-2.0
#
# Build: the same steps CI runs (npm run ci:install, npm run compile) produce one glibc executable, and
# npm run compile:web the web front end that runs it.
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts && node node_modules/bun/install.js
COPY . .
RUN npm run compile && npm run compile:web

# Run: the two executables. The web front end listens on PORT and runs one CLI per question.
FROM debian:bookworm-slim
RUN apt-get update \
	&& apt-get install -y --no-install-recommends ca-certificates curl tini \
	&& rm -rf /var/lib/apt/lists/* \
	&& useradd --create-home --uid 1000 app \
	&& mkdir -p /data \
	&& chown app:app /data
COPY --from=build /app/dist-bin/tradingagents /app/dist-bin/tradingagents-web /usr/local/bin/
ENV TRADINGAGENTS_HOME=/data \
	TRADINGAGENTS_NO_UPDATE_CHECK=1 \
	PORT=3000
USER app
WORKDIR /data
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD curl -fsS "http://127.0.0.1:${PORT}/healthz" || exit 1
ENTRYPOINT ["tini", "--"]
CMD ["tradingagents-web"]
