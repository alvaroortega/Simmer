#!/usr/bin/env bash
# Usage: scripts/dev.sh start|stop|status|logs
set -euo pipefail

cd "$(dirname "$0")/.."

STATE_DIR=.dev
PID_FILE="$STATE_DIR/servers.pid"
LOG_FILE="$STATE_DIR/servers.log"
PORTS=(8000 4200)

running_pid() {
  [[ -f "$PID_FILE" ]] || return 1
  local pid
  pid=$(cat "$PID_FILE")
  kill -0 "$pid" 2>/dev/null && echo "$pid"
}

port_in_use() {
  lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1
}

wait_until_up() {
  for _ in $(seq 1 60); do
    if curl -sf http://localhost:8000/health >/dev/null && curl -sf http://localhost:4200 >/dev/null; then
      return 0
    fi
    sleep 1
  done
  return 1
}

start() {
  if pid=$(running_pid); then
    echo "Already running (PID $pid). Stop with: pnpm dev:stop"
    exit 0
  fi
  for port in "${PORTS[@]}"; do
    if port_in_use "$port"; then
      echo "Port $port is already in use by another process:" >&2
      lsof -nP -iTCP:"$port" -sTCP:LISTEN >&2
      exit 1
    fi
  done

  bash scripts/dev-infra.sh

  mkdir -p "$STATE_DIR"
  # Job control gives the servers their own process group, so stop can end all of them.
  set -m
  nohup pnpm exec nx run-many -t dev --projects=simmer-web,simmer-backend --parallel=2 \
    >"$LOG_FILE" 2>&1 &
  echo $! >"$PID_FILE"
  set +m

  echo "Starting servers (logs: pnpm dev:logs)..."
  if ! wait_until_up; then
    echo "Servers did not come up within 60s. Last log lines:" >&2
    tail -n 20 "$LOG_FILE" >&2
    stop
    exit 1
  fi
  echo "Running:"
  echo "  UI:  http://localhost:4200"
  echo "  API: http://localhost:8000/docs"
  echo "Stop with: pnpm dev:stop"
}

stop() {
  if pid=$(running_pid); then
    kill -TERM -- "-$pid" 2>/dev/null || true
    for _ in $(seq 1 10); do
      kill -0 "$pid" 2>/dev/null || break
      sleep 1
    done
    if kill -0 "$pid" 2>/dev/null; then
      kill -KILL -- "-$pid" 2>/dev/null || true
    fi
    echo "Servers stopped."
  else
    echo "No servers started by dev:start are running."
  fi
  rm -f "$PID_FILE"

  docker-compose stop postgres
}

status() {
  if pid=$(running_pid); then
    echo "Servers: running (PID $pid)"
  else
    echo "Servers: not running"
  fi
  docker-compose ps postgres
}

case "${1:-}" in
  start) start ;;
  stop) stop ;;
  status) status ;;
  logs) mkdir -p "$STATE_DIR" && touch "$LOG_FILE" && tail -f "$LOG_FILE" ;;
  *)
    echo "Usage: $0 start|stop|status|logs" >&2
    exit 2
    ;;
esac
