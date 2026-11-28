# SAFAR SYNC API image.
#
# Build from the REPOSITORY ROOT, not from backend/, because the app imports the
# two transform modules that Condense also containerises:
#
#     docker build -t safar-api .
#     docker run -p 8000:8000 --env-file backend/.env safar-api
#
# Render / Railway / Fly all accept this file as-is.

FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

# Dependencies first so code edits do not invalidate the pip layer.
COPY backend/requirements.txt backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt

# Both trees: the API and the transforms it runs in local mode.
COPY backend/ backend/
COPY pipeline/ pipeline/

WORKDIR /app/backend

EXPOSE 8000

# Hosts (Render, Railway, Fly, plain docker) inject $PORT; default to 8000.
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
