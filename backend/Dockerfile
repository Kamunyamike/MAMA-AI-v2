# Build context: repository root  (docker build -f backend/Dockerfile .)
FROM python:3.12-slim
ARG WITH_TORCH=false
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*
COPY backend/requirements.txt /tmp/backend-req.txt
RUN pip install -r /tmp/backend-req.txt numpy scipy scikit-learn lightgbm joblib \
 && if [ "$WITH_TORCH" = "true" ]; then pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu; fi
COPY ai_models /app/ai_models
RUN pip install --no-deps /app/ai_models
COPY datasets/registry.json /app/datasets/registry.json
COPY backend /app/backend
WORKDIR /app/backend
RUN useradd -m -u 10001 mama && mkdir -p /data/storage && chown -R mama /data /app
USER mama
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import urllib.request;urllib.request.urlopen('http://localhost:8000/health')"
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers"]
