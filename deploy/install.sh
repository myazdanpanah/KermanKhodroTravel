#!/usr/bin/env bash
# One-command setup for a fresh NEXIVO server.
#
#   sudo deploy/install.sh                 # first setup, asks everything
#   sudo deploy/install.sh --resume        # only the steps that are left
#   sudo deploy/install.sh --rebuild       # build the images again and restart
#   sudo deploy/install.sh --https-only    # turn the HTTPS block on later
#
# It asks for the domain, an email, the company name and the admin account,
# installs Docker and nginx, gets a Let's Encrypt certificate, writes .env with
# random secrets, starts the stack and creates the admin user.
#
# An existing .env does not stop the script: it reads the domain and the port
# from that file and skips the steps that are already done. --resume does the
# same on purpose, so you can continue after a run that failed half way.
#
# A healthy stack is left alone, so new code is not built on a resume. Add
# --rebuild to build the images again and restart, even when /health/ answers.
#
# Run it from the repository folder on a Debian or Ubuntu server.

set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_DIR"

COMPOSE=(docker compose -f docker-compose.prod.yml)
NGINX_SITE=/etc/nginx/sites-available/nexivo
CERTBOT_WEBROOT=/var/www/certbot
HTTPS_ONLY=0
RESUME=0
REBUILD=0

say() { printf '\n\033[1m%s\033[0m\n' "$*"; }
info() { printf '  %s\n' "$*"; }
warn() { printf '\n\033[1mهشدار:\033[0m %s\n' "$*" >&2; }
die() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }

require_root() {
  [ "$(id -u)" -eq 0 ] || die "این اسکریپت را با sudo اجرا کنید: sudo deploy/install.sh"
  command -v apt-get >/dev/null || die "این اسکریپت برای Debian و Ubuntu نوشته شده است."
  [ -f docker-compose.prod.yml ] || die "docker-compose.prod.yml پیدا نشد. از ریشهٔ پروژه اجرا کنید."
}

# ── Questions ──────────────────────────────────────────────────────

ask_domain() {
  say "۱. دامنه"
  info "دامنه‌ای که به IP این سرور اشاره می‌کند. چند دامنه را با فاصله بنویسید."
  read -r -p "  دامنه [kmctravel.ir]: " DOMAINS
  DOMAINS="${DOMAINS:-kmctravel.ir}"
  DOMAINS="$(echo "$DOMAINS" | xargs)"
  [ -n "$DOMAINS" ] || die "دامنه لازم است."
  # shellcheck disable=SC2206
  DOMAIN_LIST=($DOMAINS)
  PRIMARY_DOMAIN="${DOMAIN_LIST[0]}"
  case "$PRIMARY_DOMAIN" in
    *[!a-zA-Z0-9.-]*|.*|*.) die "دامنهٔ «$PRIMARY_DOMAIN» درست نیست." ;;
  esac
  info "دامنهٔ اصلی: $PRIMARY_DOMAIN"

  read -r -p "  پورت داخلی اپ [18080]: " APP_PORT
  APP_PORT="${APP_PORT:-18080}"
}

ask_email() {
  say "۲. ایمیل"
  info "Let's Encrypt برای هشدار تمدید گواهی از این ایمیل استفاده می‌کند."
  read -r -p "  ایمیل: " EMAIL
  case "$EMAIL" in
    *@*.*) ;;
    *) die "ایمیل «$EMAIL» درست نیست." ;;
  esac
}

ask_admin() {
  say "۳. شرکت و حساب مدیر"
  read -r -p "  نام شرکت: " COMPANY_NAME
  [ -n "$COMPANY_NAME" ] || die "نام شرکت لازم است."
  read -r -p "  نام کاربری: " ADMIN_USER
  [ -n "$ADMIN_USER" ] || die "نام کاربری لازم است."
  while true; do
    read -r -s -p "  رمز عبور (حداقل ۸ نویسه): " ADMIN_PASS; echo
    [ ${#ADMIN_PASS} -ge 8 ] || { info "رمز کوتاه است."; continue; }
    read -r -s -p "  تکرار رمز: " ADMIN_PASS2; echo
    [ "$ADMIN_PASS" = "$ADMIN_PASS2" ] && break
    info "دو رمز یکسان نیستند."
  done
}

confirm_questions() {
  say "خلاصه"
  info "دامنه‌ها: $DOMAINS"
  info "ایمیل: $EMAIL"
  info "شرکت: $COMPANY_NAME"
  info "مدیر: $ADMIN_USER"
  info "پورت داخلی: 127.0.0.1:$APP_PORT (پشت nginx روی ۸۰ و ۴۴۳)"
  read -r -p "ادامه بدهم؟ [y/N] " CONFIRM
  case "$CONFIRM" in
    y|Y|yes|YES) ;;
    *) die "لغو شد." ;;
  esac
}

# Reads the domain list and the port back from .env, so a resume needs no input.
load_env() {
  DOMAINS="$(sed -n 's/^ALLOWED_HOSTS=//p' .env | tail -n 1 | tr ',' ' ')"
  DOMAINS="$(echo "$DOMAINS" | xargs)"
  [ -n "$DOMAINS" ] || die "ALLOWED_HOSTS در .env خالی است. مقدار آن را پر کنید."
  # shellcheck disable=SC2206
  DOMAIN_LIST=($DOMAINS)
  PRIMARY_DOMAIN="${DOMAIN_LIST[0]}"
  APP_PORT="$(sed -n 's/^NEXIVO_HTTP_PORT=//p' .env | tail -n 1)"
  APP_PORT="${APP_PORT:-18080}"
}

# ── Packages ───────────────────────────────────────────────────────

install_packages() {
  if command -v docker >/dev/null &&
     docker compose version >/dev/null 2>&1 &&
     command -v nginx >/dev/null &&
     command -v certbot >/dev/null &&
     command -v cron >/dev/null; then
    info "Docker، nginx و certbot از قبل نصب هستند؛ این مرحله رد شد."
    return 0
  fi

  say "۴. نصب Docker، nginx و certbot"
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq
  apt-get install -y -qq curl ca-certificates nginx certbot openssl cron >/dev/null

  if ! command -v docker >/dev/null; then
    info "Docker نصب می‌شود؛ این چند دقیقه طول می‌کشد."
    curl -fsSL https://get.docker.com | sh >/dev/null
  else
    info "Docker از قبل نصب بود."
  fi
  systemctl enable --now docker >/dev/null 2>&1 || true
  docker compose version >/dev/null 2>&1 || die "افزونهٔ docker compose نصب نشد."
}

# ── .env ───────────────────────────────────────────────────────────

write_env() {
  say "۵. نوشتن .env با رمزهای تصادفی"
  secret() { openssl rand -hex "$1"; }
  local origin="https://$PRIMARY_DOMAIN"
  umask 077
  cat > .env <<EOF
POSTGRES_PASSWORD=$(secret 24)
DJANGO_SECRET_KEY=$(secret 48)
REDIS_PASSWORD=$(secret 24)
SUPERSET_SECRET_KEY=$(secret 24)

NEXIVO_BIND_IP=127.0.0.1
NEXIVO_HTTP_PORT=$APP_PORT

ALLOWED_HOSTS=$DOMAINS
CORS_ALLOWED_ORIGINS=$origin
CSRF_TRUSTED_ORIGINS=$origin

UPDATE_AGENT_TOKEN=$(secret 24)
COOKIE_SECURE=1
APP_VERSION=$(git rev-parse --short HEAD 2>/dev/null || echo unknown)
EOF
  info ".env نوشته شد."
}

# ── Stack ──────────────────────────────────────────────────────────

stack_is_healthy() {
  curl -fsS --max-time 5 "http://127.0.0.1:$APP_PORT/health/" >/dev/null 2>&1
}

start_stack() {
  if [ "$REBUILD" = "0" ] && stack_is_healthy; then
    info "سامانه از قبل بالا و سالم است؛ این مرحله رد شد."
    info "برای ساخت دوبارهٔ ایمیج‌ها از --rebuild استفاده کنید."
    return 0
  fi

  say "۶. ساخت و بالا آوردن سامانه"
  info "اولین بیلد چند دقیقه طول می‌کشد."
  "${COMPOSE[@]}" up -d --build || die "بالا آوردن سامانه ناموفق بود."

  info "انتظار برای /health/ …"
  for _ in $(seq 1 60); do
    if stack_is_healthy; then
      info "سامانه سالم است."
      return 0
    fi
    sleep 5
  done
  die "سامانه بالا آمد ولی /health/ جواب نداد. لاگ: docker logs nexivo_backend"
}

# True when the database already holds a superuser. The command answers with
# a plain exit code: 0 = exists, 1 = missing. No output parsing, no heredoc.
admin_exists() {
  "${COMPOSE[@]}" exec -T backend python manage.py bootstrap_admin --check >/dev/null 2>&1
}

# Installs the host agent that runs updates asked for from the settings page.
# A request becomes an UpdateRequest row; this script picks it up within a
# minute and runs deploy.sh with its backup and rollback.
install_update_agent() {
  local target=/etc/cron.d/nexivo-update
  if [ -f "$target" ] && grep -q "$REPO_DIR/deploy/update-window.sh" "$target"; then
    info "عامل آپدیت از قبل نصب است؛ این مرحله رد شد."
    return 0
  fi

  say "عامل آپدیت"
  mkdir -p /etc/cron.d
  cat > "$target" <<EOF
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
* * * * * root $REPO_DIR/deploy/update-window.sh >> /var/log/nexivo-update.log 2>&1
EOF
  chmod 644 "$target"
  touch /var/log/nexivo-update.log
  info "درخواست‌های آپدیت از صفحهٔ تنظیمات، حداکثر تا یک دقیقه بعد اجرا می‌شوند."
}

create_admin() {
  if admin_exists; then
    info "حساب مدیر از قبل هست؛ این مرحله رد شد."
    return 0
  fi

  [ -n "${ADMIN_USER:-}" ] || ask_admin

  say "۷. ساخت حساب مدیر و شرکت"
  "${COMPOSE[@]}" exec -T backend python manage.py bootstrap_admin \
    --company "$COMPANY_NAME" \
    --username "$ADMIN_USER" \
    --password "$ADMIN_PASS" \
    --email "${EMAIL:-}" || die "ساخت حساب مدیر ناموفق بود."
}

# ── nginx + certificate ────────────────────────────────────────────

build_config() {
  # $1 = "http" writes only the port 80 block; "full" writes both blocks.
  local mode="$1"
  sed -e "s/server_name kmctravel.ir;/server_name $DOMAINS;/" \
      -e "s|/etc/letsencrypt/live/kmctravel.ir/|/etc/letsencrypt/live/$PRIMARY_DOMAIN/|g" \
      deploy/host-nginx.conf > /tmp/nexivo-nginx.conf
  if [ "$mode" = "http" ]; then
    sed -i '/^# ===== HTTPS server/,$d' /tmp/nexivo-nginx.conf
  fi
  install -m 644 /tmp/nexivo-nginx.conf "$NGINX_SITE"
  ln -sf "$NGINX_SITE" /etc/nginx/sites-enabled/nexivo
  nginx -t >/dev/null 2>&1 || die "تنظیم nginx درست نیست. دستی چک کنید: nginx -t"
  systemctl reload nginx
}

setup_nginx_http() {
  if [ -f "$NGINX_SITE" ]; then
    info "فایل nginx سایت از قبل هست؛ این مرحله رد شد."
    return 0
  fi

  say "۸. nginx روی پورت ۸۰"
  mkdir -p "$CERTBOT_WEBROOT"
  [ -f /etc/nginx/sites-enabled/default ] && rm -f /etc/nginx/sites-enabled/default
  info "اول فقط پورت ۸۰، تا certbot بتواند دامنه را تأیید کند."
  build_config http
}

cert_exists() {
  [ -f "/etc/letsencrypt/live/$PRIMARY_DOMAIN/fullchain.pem" ]
}

request_certificate() {
  if cert_exists; then
    info "گواهی $PRIMARY_DOMAIN از قبل هست؛ این مرحله رد شد."
    return 0
  fi

  say "۹. گرفتن گواهی Let's Encrypt"
  [ -n "${EMAIL:-}" ] || ask_email
  mkdir -p "$CERTBOT_WEBROOT"

  local cert_args=()
  for name in "${DOMAIN_LIST[@]}"; do
    cert_args+=(-d "$name")
  done

  if certbot certonly --webroot -w "$CERTBOT_WEBROOT" "${cert_args[@]}" \
      --email "$EMAIL" --agree-tos --no-eff-email --non-interactive; then
    info "گواهی گرفته شد."
    build_config full
  else
    warn "گواهی گرفته نشد. سایت فعلاً فقط روی http://$PRIMARY_DOMAIN کار می‌کند."
    info "اگر DNS را درست کردید، بعداً این را بزنید:"
    info "  sudo deploy/install.sh --https-only"
  fi
  systemctl enable --now certbot.timer >/dev/null 2>&1 || true
}

# Reads the domain list back from the site file, so --https-only needs no files.
enable_https_later() {
  [ -f "$NGINX_SITE" ] || die "فایل nginx سایت پیدا نشد. اول نصب کامل را اجرا کنید."
  DOMAINS="$(grep -m1 'server_name' "$NGINX_SITE" | sed -e 's/.*server_name //' -e 's/;.*//' -e 's/^ *//')"
  [ -n "$DOMAINS" ] || die "دامنه در فایل nginx پیدا نشد."
  PRIMARY_DOMAIN="${DOMAINS%% *}"
  [ -f "/etc/letsencrypt/live/$PRIMARY_DOMAIN/fullchain.pem" ] \
    || die "گواهی برای $PRIMARY_DOMAIN وجود ندارد. اول certbot را اجرا کنید."

  say "فعال کردن HTTPS برای: $DOMAINS"
  build_config full
  sed -i 's/^COOKIE_SECURE=.*/COOKIE_SECURE=1/' .env 2>/dev/null || true
  "${COMPOSE[@]}" up -d >/dev/null 2>&1 || true
  info "تمام شد: https://$PRIMARY_DOMAIN"
}

# ── Main ───────────────────────────────────────────────────────────

main() {
  while [ $# -gt 0 ]; do
    case "$1" in
      --resume) RESUME=1 ;;
      --rebuild) REBUILD=1 ;;
      --https-only) HTTPS_ONLY=1 ;;
      -h|--help) sed -n '2,22p' "$0"; exit 0 ;;
      *) die "گزینهٔ ناشناخته: $1" ;;
    esac
    shift
  done

  require_root

  if [ "$HTTPS_ONLY" = "1" ]; then
    enable_https_later
    return 0
  fi

  if [ -f .env ]; then
    load_env
    RESUME=1
    say "ادامهٔ نصب"
    info ".env از قبل هست و دست نمی‌خورد."
    info "دامنه‌ها: $DOMAINS"
    info "پورت داخلی: 127.0.0.1:$APP_PORT"
    info "مراحلی که انجام شده‌اند رد می‌شوند."
  else
    ask_domain
    ask_email
    ask_admin
    confirm_questions
  fi

  install_packages
  [ -f .env ] || write_env
  start_stack
  create_admin
  install_update_agent
  setup_nginx_http
  request_certificate

  say "تمام شد"
  if cert_exists; then
    info "سامانه: https://$PRIMARY_DOMAIN"
  else
    info "سامانه: http://$PRIMARY_DOMAIN"
  fi
  [ -n "${ADMIN_USER:-}" ] && info "کاربر مدیر: $ADMIN_USER"
  info "آپدیت‌های بعدی: sudo ./deploy.sh (یا: sudo deploy/install.sh --rebuild)"
  info "بکاپ و برگشت: docs/PRODUCTION-UPDATE.md"
}

main "$@"
