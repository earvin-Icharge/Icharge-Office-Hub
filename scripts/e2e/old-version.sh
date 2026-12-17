#!/usr/bin/env bash
# Builder only: a local copy of the LIVE version (origin/main) on port 3108, so a new screen test can be watched failing on the
# old pages before it is trusted (LESSONS "Proving it works": watch a new test fail on the old code; L-044, 17 Dec 2026).
# Usage:  bash scripts/e2e/old-version.sh start     builds origin/main in a side folder and starts it
#         BASE=http://localhost:3108 node scripts/e2e/<test>.mjs      every line about the new behaviour must FAIL there
#         bash scripts/e2e/old-version.sh stop      stops it and removes the side folder
# The side folder gets its own linked copy of node_modules (the build does not follow a shortcut to another folder).
set -euo pipefail
cd "$(dirname "$0")/../.."
SIDE="${OLD_DIR:-/tmp/oh-old-version}"; PORT=3108
case "${1:-}" in
  start)
    git fetch -q origin main
    [ -d "$SIDE" ] && { git worktree remove --force "$SIDE" 2>/dev/null || rm -rf "$SIDE"; }
    git worktree add -q -f --detach "$SIDE" origin/main
    cp -al node_modules "$SIDE/node_modules"; cp .env.local "$SIDE/.env.local"
    (cd "$SIDE" && npm run build > build.log 2>&1) || { echo "BUILD FAILED"; tail -20 "$SIDE/build.log"; exit 1; }
    (cd "$SIDE" && nohup npx next start -p $PORT > server.log 2>&1 &)
    for _ in $(seq 1 40); do curl -s -o /dev/null "http://localhost:$PORT/login" && break; sleep 0.5; done
    echo "old version ($(git rev-parse --short origin/main)) up on port $PORT: $(curl -s -o /dev/null -w '%{http_code}' "http://localhost:$PORT/login")";;
  stop)
    P=$(fuser $PORT/tcp 2>/dev/null | tr -d " " || true); [ -n "$P" ] && kill $P
    git worktree remove --force "$SIDE" 2>/dev/null || rm -rf "$SIDE"; git worktree prune
    echo "old version stopped and removed";;
  *) echo "Usage: bash scripts/e2e/old-version.sh start|stop"; exit 2;;
esac
