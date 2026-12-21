# One image: the built React app served by the FastAPI backend.

FROM node:22-alpine AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app
COPY engine/ engine/
COPY api/ api/
RUN pip install ./engine[metrics] "./api[postgres,s3]"
COPY --from=web /web/dist /app/static
RUN useradd --system --uid 10001 app && mkdir -p /data/images && chown -R app /data
USER app
ENV HIH_STATIC_DIR=/app/static HIH_STORAGE_DIR=/data/images
EXPOSE 8000
CMD ["uvicorn", "hideinhue_api.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers"]
