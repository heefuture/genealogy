#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ -e .env ]; then
  echo "deploy/.env already exists. Keeping all current settings." >&2
  exit 1
fi
umask 077
admin=$(openssl rand -hex 32)
owner=$(openssl rand -hex 32)
api=$(openssl rand -hex 32)
set -C
printf 'POSTGRES_PASSWORD=%s\nOWNER_PASSWORD=%s\nAPI_PASSWORD=%s\nAPI_PORT=3000\n' "$admin" "$owner" "$api" > .env
echo "Created deploy/.env. Keep it private and back it up."
