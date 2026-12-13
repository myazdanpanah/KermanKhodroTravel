#!/bin/sh
# Container entrypoint for every Django-based service.
#
# Only the web container runs migrations (RUN_MIGRATIONS=1). Celery uses the
# same image, and two services starting a schema change at the same time can
# deadlock, so the default is off.
set -eu

if [ "${RUN_MIGRATIONS:-0}" = "1" ]; then
    # The database container may still be starting. migrate is idempotent, so
    # retry a few times instead of failing the whole deploy on the first try.
    attempt=1
    until python manage.py migrate --noinput; do
        if [ "$attempt" -ge 30 ]; then
            echo "entrypoint: migrate failed after $attempt attempts" >&2
            exit 1
        fi
        echo "entrypoint: database not ready, retry $attempt" >&2
        attempt=$((attempt + 1))
        sleep 2
    done
    python manage.py collectstatic --noinput
fi

exec "$@"
