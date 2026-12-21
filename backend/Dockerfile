# Debian trixie: GDAL 3.10 (Django 5.2 wants GDAL >= 3.9 to block malicious spatial references)
FROM python:3.12-slim-trixie
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
# GeoDjango runtime libraries (works on amd64 and arm64)
RUN apt-get update && apt-get install -y --no-install-recommends gdal-bin libgdal-dev libgeos-dev libproj-dev curl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt
COPY . .
# Collect Django admin / API docs static files at build time (a throwaway key is enough for this step).
RUN SECRET_KEY=build-only-$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n') \
    DJANGO_SETTINGS_MODULE=config.settings.prod python manage.py collectstatic --noinput
RUN useradd --create-home app && chown -R app /app
USER app
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s CMD curl -fsS "http://localhost:${PORT:-8000}/api/v1/health/" || exit 1
# PORT is set by hosts like Render; GUNICORN_WORKERS lets small (512 MB) instances run fewer workers.
CMD ["sh", "-c", "exec gunicorn config.wsgi:application --bind 0.0.0.0:${PORT:-8000} --workers ${GUNICORN_WORKERS:-3} --timeout 60 --access-logfile -"]
