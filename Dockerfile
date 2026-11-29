# SAFAR SYNC full-stack image (React frontend + FastAPI backend + transforms).
# Build from the REPOSITORY ROOT; Render / Railway / Fly accept this as-is.

FROM node:22-alpine AS frontend-build
WORKDIR /web
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

# Dependencies first so code edits do not invalidate the pip layer.
COPY backend/requirements.txt backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt

# Backend, transforms (for local mode fallback), and built frontend assets.
COPY backend/ backend/
COPY pipeline/ pipeline/
COPY --from=frontend-build /web/dist frontend/dist

WORKDIR /app/backend

EXPOSE 8000

# Hosts (Render, Railway, Fly, plain docker) inject $PORT; default to 8000.
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
