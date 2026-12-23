#!/usr/bin/env bash
set -euo pipefail
umask 077
: "${DATABASE_URL:?Missing database connection}"
: "${AGE_RECIPIENT:?Missing public encryption recipient}"
: "${RCLONE_CONFIG:?Missing private rclone configuration path}"
: "${BACKUP_REMOTE:?Missing configured private Drive remote}"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
name="daynest-$(date -u +%Y%m%dT%H%M%SZ).dump.age"
# Never print credentials, dump contents or upload plaintext.
pg_dump --format=custom --no-owner --no-acl --dbname="$DATABASE_URL" | age -r "$AGE_RECIPIENT" -o "$work/$name"
test -s "$work/$name"
rclone copyto "$work/$name" "$BACKUP_REMOTE/$name" --config "$RCLONE_CONFIG" --immutable
rclone check "$work" "$BACKUP_REMOTE" --config "$RCLONE_CONFIG" --one-way --download
printf 'Encrypted backup upload verified: %s\n' "$name"
