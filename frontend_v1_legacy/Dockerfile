# Build context: repository root  (docker build -f frontend/Dockerfile .)
FROM python:3.12-alpine AS build
WORKDIR /src
COPY frontend /src/frontend
COPY ai_models/mama_ai/reference_model.json /src/ai_models/mama_ai/reference_model.json
COPY ai_models/artifacts /src/ai_models/artifacts
RUN python frontend/build.py

FROM nginx:1.27-alpine
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /src/frontend/dist/index.html /usr/share/nginx/html/index.html
EXPOSE 80
