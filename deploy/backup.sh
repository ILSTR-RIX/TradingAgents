#!/bin/sh
# Copyright 2026 Tauric Research
# SPDX-License-Identifier: Apache-2.0
#
# Back up the web deployment's data volume (sessions, memory, settings, web.json, sign-ins) on the
# Docker host: one dated archive a run, kept for KEEP_DAYS days. Installed on the VPS as
# /usr/local/bin/tradingagents-backup and run daily from /etc/cron.d/tradingagents-backup.
#
# Restore one (the service stopped in Coolify first):
#   docker run --rm -v <volume>:/data -v /root/backups/tradingagents:/backup alpine \
#     sh -c 'rm -rf /data/* /data/.[!.]* ; tar xzf /backup/data-<stamp>.tar.gz -C /data'
set -eu

DEST=${DEST:-/root/backups/tradingagents}
KEEP_DAYS=${KEEP_DAYS:-14}

# Coolify names the compose volume <resource>_tradingagents-data; exactly one must match.
volumes=$(docker volume ls -q | grep -E '(^|_)tradingagents-data$' || true)
count=$(printf '%s\n' "$volumes" | grep -c . || true)
if [ "$count" -ne 1 ]; then
  echo "expected one tradingagents-data volume, found $count: $volumes" >&2
  exit 1
fi

umask 077
mkdir -p "$DEST"
stamp=$(date -u +%Y%m%dT%H%M%SZ)
# Read-only: the running app keeps writing while the archive is made.
docker run --rm -v "$volumes":/data:ro -v "$DEST":/backup alpine \
  tar czf "/backup/data-$stamp.tar.gz" -C /data .
find "$DEST" -name 'data-*.tar.gz' -mtime +"$KEEP_DAYS" -delete
echo "$(date -u +%FT%TZ) backed up $volumes to $DEST/data-$stamp.tar.gz"
