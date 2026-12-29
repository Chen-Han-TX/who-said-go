#!/bin/sh
# Run open source Meko inside this project only: no service, no menu bar, no stats, no updates.
# Usage: scripts/meko.sh fetch | start | stop | status | env
set -e
ROOT=$(cd "$(dirname "$0")/.." && pwd)
VERSION=1.20261215.0
HOME_DIR="$ROOT/.meko-home"
case "$(uname -s)-$(uname -m)" in
  Darwin-arm64) PLATFORM=darwin-arm64 ;;
  Linux-x86_64) PLATFORM=linux-x64 ;;
  Linux-aarch64) PLATFORM=linux-arm64 ;;
  *) echo "Meko has no release for this computer"; exit 1 ;;
esac
APP="$HOME_DIR/app/meko-$VERSION"
export MEKO_HOME="$HOME_DIR/data" MEKO_PORT="${MEKO_PORT:-7877}"
export MEKO_CALL_HOME=false YB_DISABLE_CALLHOME=1 MEKO_UPDATE_CHANNEL=off MEKO_UPDATE_AUTO=false
export MEKO_SECRETS=file MEKO_MODELS_OFFLINE=1

case "$1" in
  fetch)
    [ -x "$APP/bin/meko" ] && { echo "Meko $VERSION is already here"; exit 0; }
    mkdir -p "$HOME_DIR/app" && cd "$HOME_DIR/app"
    BASE="https://github.com/yugabyte/meko/releases/download/meko-v$VERSION"
    FILE="meko-$VERSION-$PLATFORM.tar.gz"
    curl -fLO "$BASE/$FILE" && curl -fLO "$BASE/SHA256SUMS"
    grep " $FILE\$" SHA256SUMS | shasum -a 256 -c -
    tar xzf "$FILE" && rm -f "$FILE" ;;
  start)
    mkdir -p "$MEKO_HOME" && chmod 700 "$MEKO_HOME"
    "$APP/bin/meko" start --port "$MEKO_PORT" ;;
  stop) "$APP/bin/meko" stop ;;
  status) "$APP/bin/meko" status --verbose ;;
  env) echo "export WHOSAIDGO_MEKO_URL=http://127.0.0.1:$MEKO_PORT/mcp" ;;
  cli) shift; exec "$APP/bin/meko-cli" "$@" ;;
  *) echo "Usage: scripts/meko.sh fetch | start | stop | status | cli ..."; exit 2 ;;
esac
