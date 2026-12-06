# Build context: repository root   (docker build -f web/Dockerfile .)
FROM node:20-alpine AS build
WORKDIR /repo
COPY ai_models/mama_ai/reference_model.json ai_models/mama_ai/reference_model.json
COPY ai_models/artifacts/synthetic_run/metrics.json ai_models/artifacts/synthetic_run/metrics.json
COPY datasets/registry.json datasets/registry.json
COPY web/package.json web/package-lock.json* web/
WORKDIR /repo/web
RUN npm ci --no-audit --no-fund || npm install --no-audit --no-fund
COPY web/ ./
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.27-alpine
COPY web/deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/web/out /usr/share/nginx/html
EXPOSE 8080
