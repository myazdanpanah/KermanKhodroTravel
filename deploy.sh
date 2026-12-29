#!/usr/bin/env bash
# One production update: back up, pull, rebuild, wait for /health/, and roll
# back when the new version does not come up.
#
#   ./deploy.sh              back up, then update
#   ./deploy.sh --skip-backup   update without a new backup (small doc changes)
#   ./deploy.sh --rollback      go back to the newest backup in backups/
#
# Run it on the server, from this folder, as the user that owns the checkout.

set -euo pipefail

cd "$(dirname "$0")"

# The port and the other deployment values live in .env, not in the shell.
# Without this the health check would call the old port after a port change
# and roll back a good update.
if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi

COMPOSE=(docker compose -f docker-compose.prod.yml)
BACKUP_DIR="backups"
KEEP_BACKUPS=10
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:${NEXIVO_HTTP_PORT:-18080}/health/}"
HEALTH_TRIES="${HEALTH_TRIES:-40}"
STAMP="$(date +%Y%m%d_%H%M)"
DUMP="${BACKUP_DIR}/before_${STAMP}.dump"
MEDIA_TAR="${BACKUP_DIR}/media_${STAMP}.tar.gz"
PRIVATE_MEDIA_TAR="${BACKUP_DIR}/private_media_${STAMP}.tar.gz"
VERSION_FILE="${BACKUP_DIR}/version_${STAMP}.txt"

# Training Center content (catalog + media) comes from a GitHub Release asset so
# the 1 GB of videos, images and PDFs is not stored in git. It is unpacked into
# the host checkout and copied into the backend once, then kept in the media
# volume; later deploys skip it unless the catalog or file count changes.
TRAINING_TAG="training-content-20261228"
TRAINING_URL="https://github.com/myazdanpanah/KermanKhodroTravel/releases/download/${TRAINING_TAG}/training-content.tar"
TRAINING_DIR="autoguide/output/training"

log() { printf '[deploy] %s\n' "$*"; }
die() { printf '[deploy] ERROR: %s\n' "$*" >&2; exit 1; }

need_file() { [ -f "$1" ] || die "$1 is missing"; }

# ── Backups ────────────────────────────────────────────────────────

backup_database() {
  log "backing up the database to ${DUMP}"
  docker exec nexivo_postgres pg_dump -U nexivo_user -d nexivo -Fc > "$DUMP"
  [ -s "$DUMP" ] || die "database backup is empty"
}

backup_media() {
  log "backing up uploaded files to ${MEDIA_TAR}"
  if ! "${COMPOSE[@]}" exec -T backend tar czf - -C /app/media . > "$MEDIA_TAR"; then
    die "media backup failed; the backend container must be running"
  fi
  [ -s "$MEDIA_TAR" ] || die "media backup is empty"
  log "backing up private files to ${PRIVATE_MEDIA_TAR}"
  if ! "${COMPOSE[@]}" exec -T backend sh -c 'if [ -d /app/private_media ]; then tar czf - -C /app/private_media .; fi' > "$PRIVATE_MEDIA_TAR"; then
    die "private media backup failed; the backend container must be running"
  fi
  [ -s "$PRIVATE_MEDIA_TAR" ] || die "private media backup is empty"
}

record_version() {
  git rev-parse HEAD > "$VERSION_FILE"
  "${COMPOSE[@]}" images > "${BACKUP_DIR}/images_${STAMP}.txt" 2>/dev/null || true
  log "recorded version $(cat "$VERSION_FILE")"
}

# Only the newest files matter; old ones fill the disk and nobody reads them.
prune_backups() {
  # A missing group of files is normal on a young server, so never let the
  # pipeline failure of `ls` stop the deploy after a good update.
  ls -1t "${BACKUP_DIR}"/before_*.dump 2>/dev/null | tail -n +$((KEEP_BACKUPS + 1)) | xargs -r rm -f || true
  ls -1t "${BACKUP_DIR}"/media_*.tar.gz 2>/dev/null | tail -n +$((KEEP_BACKUPS + 1)) | xargs -r rm -f || true
  ls -1t "${BACKUP_DIR}"/private_media_*.tar.gz 2>/dev/null | tail -n +$((KEEP_BACKUPS + 1)) | xargs -r rm -f || true
  ls -1t "${BACKUP_DIR}"/version_*.txt 2>/dev/null | tail -n +$((KEEP_BACKUPS + 1)) | xargs -r rm -f || true
  ls -1t "${BACKUP_DIR}"/images_*.txt 2>/dev/null | tail -n +$((KEEP_BACKUPS + 1)) | xargs -r rm -f || true
  log "kept the newest ${KEEP_BACKUPS} backups"
}

# ── Health ─────────────────────────────────────────────────────────

wait_for_health() {
  local i=1
  log "waiting for ${HEALTH_URL}"
  while [ "$i" -le "$HEALTH_TRIES" ]; do
    if curl -fsS --max-time 5 "$HEALTH_URL" >/dev/null 2>&1; then
      log "health is ok"
      return 0
    fi
    sleep 3
    i=$((i + 1))
  done
  return 1
}

# ── Restore ────────────────────────────────────────────────────────

restore_database() {
  local dump="$1"
  need_file "$dump"
  log "restoring the database from ${dump}"
  docker exec nexivo_postgres dropdb -U nexivo_user --if-exists nexivo
  docker exec nexivo_postgres createdb -U nexivo_user nexivo
  docker exec -i nexivo_postgres pg_restore -U nexivo_user -d nexivo --no-owner < "$dump"
}

restore_media() {
  local archive="$1"
  [ -f "$archive" ] || return 0
  log "restoring uploaded files from ${archive}"
  "${COMPOSE[@]}" exec -T backend sh -c 'rm -rf /app/media/*'
  "${COMPOSE[@]}" exec -T backend tar xzf - -C /app/media < "$archive"
}

restore_private_media() {
  local archive="$1"
  [ -f "$archive" ] || return 0
  log "restoring private files from ${archive}"
  "${COMPOSE[@]}" exec -T backend sh -c 'mkdir -p /app/private_media && rm -rf /app/private_media/*'
  "${COMPOSE[@]}" exec -T backend tar xzf - -C /app/private_media < "$archive"
}

# ── Training content ───────────────────────────────────────────────

download_training_content() {
  [ -f "${TRAINING_DIR}/training_catalog.json" ] && return 0
  log "downloading training content from release ${TRAINING_TAG}"
  mkdir -p autoguide/output
  local archive="${BACKUP_DIR}/training-content.tar"
  if ! curl -fsSL --retry 3 -o "$archive" "$TRAINING_URL"; then
    log "ERROR: training content download failed (${TRAINING_URL})"
    return 1
  fi
  if ! tar -xf "$archive" -C autoguide/output; then
    log "ERROR: training content archive could not be extracted"
    rm -f "$archive"
    return 1
  fi
  rm -f "$archive"
}

sync_training_content() {
  download_training_content || return 1

  # The catalog hash plus the media file count is enough to tell whether the
  # guides in the database and the media volume already match this content.
  local want have
  want="$(sha256sum "${TRAINING_DIR}/training_catalog.json" | cut -d' ' -f1) $(find "${TRAINING_DIR}/media" -type f | wc -l | tr -d ' ')"
  have="$("${COMPOSE[@]}" exec -T backend sh -c 'cat /app/media/training/.training-content-state 2>/dev/null || true' | tr -d '\r')"
  if [ "$want" = "$have" ]; then
    log "training content is up to date"
    return 0
  fi

  log "syncing training guides and media into the backend"
  docker cp "${TRAINING_DIR}/." nexivo_backend:/tmp/training-sync || return 1
  if ! "${COMPOSE[@]}" exec -T backend python manage.py sync_training_guides --source /tmp/training-sync; then
    "${COMPOSE[@]}" exec -T backend rm -rf /tmp/training-sync || true
    return 1
  fi
  "${COMPOSE[@]}" exec -T backend sh -c "printf '%s' '${want}' > /app/media/training/.training-content-state" || true
  "${COMPOSE[@]}" exec -T backend rm -rf /tmp/training-sync || true
  log "training content is synced"
}

# ── Deploy ─────────────────────────────────────────────────────────

do_update() {
  local previous_commit
  previous_commit="$(git rev-parse HEAD)"
  record_version

  log "fetching the newest code"
  git pull --ff-only || die "git pull failed; nothing changed"

  log "building and starting"
  APP_VERSION="$(git rev-parse --short HEAD)" "${COMPOSE[@]}" up -d --build || {
    log "build or start failed; rolling back"
    rollback "$previous_commit" "$DUMP" "$MEDIA_TAR" "$PRIVATE_MEDIA_TAR"
    die "update failed"
  }

  if ! wait_for_health; then
    log "/health/ never became ok; rolling back"
    "${COMPOSE[@]}" logs --tail=80 backend || true
    rollback "$previous_commit" "$DUMP" "$MEDIA_TAR" "$PRIVATE_MEDIA_TAR"
    die "rolled back after a failed health check"
  fi

  if ! sync_training_content; then
    log "WARNING: training content was not synced; the site is up, fix the error and run ./deploy.sh --skip-backup again"
  fi

  prune_backups
  log "update finished at version $(git rev-parse --short HEAD)"
}

rollback() {
  local commit="$1" dump="$2" media="$3" private_media="${4:-}"
  log "rolling back to ${commit}"
  # The dump is from before the update. Anything written since then is gone.
  log "WARNING: restoring $(basename "${dump:-the backup}") drops every row saved after that backup"
  git checkout "$commit" || die "could not check out ${commit}"
  if [ -f "$dump" ]; then restore_database "$dump"; else log "no database dump; schema left as is"; fi
  APP_VERSION="$(git rev-parse --short HEAD)" "${COMPOSE[@]}" up -d --build || die "rebuild failed"
  restore_media "$media"
  restore_private_media "$private_media"
  wait_for_health || die "health is still failing after the rollback; help needed"
  log "rollback finished"
}

manual_rollback() {
  local dump media private_media version
  dump="$(ls -1t "${BACKUP_DIR}"/before_*.dump 2>/dev/null | head -1 || true)"
  media="$(ls -1t "${BACKUP_DIR}"/media_*.tar.gz 2>/dev/null | head -1 || true)"
  private_media="$(ls -1t "${BACKUP_DIR}"/private_media_*.tar.gz 2>/dev/null | head -1 || true)"
  version="$(ls -1t "${BACKUP_DIR}"/version_*.txt 2>/dev/null | head -1 || true)"
  [ -n "$dump" ] || die "no backup in ${BACKUP_DIR}"
  [ -n "$version" ] || die "no version file in ${BACKUP_DIR}"
  log "newest backup: ${dump}"
  rollback "$(cat "$version")" "$dump" "$media" "$private_media"
}

# ── Default credentials ─────────────────────────────────────────

gen_secret() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex 24
  else
    tr -dc 'A-Za-z0-9' </dev/urandom | head -c 48
  fi
}

set_env_value() {
  local key="$1" value="$2"
  if grep -q "^${key}=" .env; then
    sed -i "s|^${key}=.*|${key}=${value}|" .env
  else
    printf '\n%s=%s\n' "$key" "$value" >> .env
  fi
}

is_weak_value() {
  local value="$1"
  [ -z "$value" ] && return 0
  case "$value" in
    *change-me*|*changeme*|*django-insecure*|nexivo_pass|postgres|password|admin|123456*|*example*) return 0 ;;
  esac
  [ "${#value}" -lt 12 ] && return 0
  return 1
}

# Warn about default or weak credentials and replace them in .env with random
# values. The PostgreSQL password is also changed in the running database.
check_default_credentials() {
  [ -f .env ] || die ".env is missing; copy .env.prod.example to .env first"
  local new

  if is_weak_value "${DJANGO_SECRET_KEY:-}"; then
    new="$(gen_secret)"
    log "WARNING: DJANGO_SECRET_KEY is missing or a default value; replacing it with a random key"
    set_env_value DJANGO_SECRET_KEY "$new"
    DJANGO_SECRET_KEY="$new"
  fi

  if is_weak_value "${REDIS_PASSWORD:-}"; then
    new="$(gen_secret)"
    log "WARNING: REDIS_PASSWORD is missing or weak; replacing it with a random password"
    set_env_value REDIS_PASSWORD "$new"
    REDIS_PASSWORD="$new"
  fi

  if is_weak_value "${POSTGRES_PASSWORD:-}"; then
    new="$(gen_secret)"
    log "WARNING: POSTGRES_PASSWORD is missing or weak; replacing it with a random password"
    set_env_value POSTGRES_PASSWORD "$new"
    if docker ps --format '{{.Names}}' 2>/dev/null | grep -qx nexivo_postgres; then
      log "changing the password of the existing database user"
      docker exec nexivo_postgres psql -U nexivo_user -d nexivo -v ON_ERROR_STOP=1 \
        -c "ALTER USER nexivo_user WITH PASSWORD '${new}';" >/dev/null \
        || die "could not change the database password; set POSTGRES_PASSWORD in .env by hand"
    fi
    POSTGRES_PASSWORD="$new"
  fi

  if [ -n "${UPDATE_AGENT_TOKEN:-}" ] && is_weak_value "$UPDATE_AGENT_TOKEN"; then
    log "WARNING: UPDATE_AGENT_TOKEN looks weak; put a random value in .env"
  fi
  if [ "${ALLOWED_HOSTS:-}" = "*" ] || [ -z "${ALLOWED_HOSTS:-}" ]; then
    log "WARNING: ALLOWED_HOSTS is open to every host; set your real domain in .env"
  fi
  if [ "${COOKIE_SECURE:-0}" != "1" ]; then
    log "WARNING: COOKIE_SECURE is 0; set it to 1 because the site runs on HTTPS"
  fi
}

main() {
  local skip_backup=0
  for arg in "$@"; do
    case "$arg" in
      --skip-backup) skip_backup=1 ;;
      --rollback) manual_rollback; exit 0 ;;
      -h|--help) sed -n '2,9p' "$0"; exit 0 ;;
      *) die "unknown option: $arg" ;;
    esac
  done

  mkdir -p "$BACKUP_DIR"
  "${COMPOSE[@]}" ps >/dev/null || die "docker compose is not usable here"
  check_default_credentials

  if [ "$skip_backup" = "0" ]; then
    backup_database
    backup_media
    log "copy the backup off this server before you trust it:"
    log "  scp <user>@<host>:$(pwd)/${DUMP} ."
  fi

  do_update
}

main "$@"
