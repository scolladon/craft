#!/usr/bin/env bash
# Operate the ask relay daemon: start | stop | status | session <lane> [--] [claude args...]
set -euo pipefail
umask 077

SCRIPTS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENGINE_DIR="${SCRIPTS_DIR}/../engine"

RELAY_HOME="${CRAFT_RELAY_HOME:-$HOME/.config/craft-relay}"
LANES="$RELAY_HOME/lanes"
SOCK_DIR="$RELAY_HOME/sock"
STATE_DIR="$RELAY_HOME/state"
PID_FILE="$STATE_DIR/daemon.pid"
OUT_FILE="$STATE_DIR/daemon.out"
LOG_FILE="$STATE_DIR/relay.log"

usage() {
  echo "usage: relay.sh start [daemon flags...] | stop | status | session <lane> [--] [claude args...]" >&2
  exit 2
}

# Shared by start, stop and status: a recorded pid counts only while it is alive and runs the daemon.
is_relay_pid() {
  local pid="$1"
  [[ "$pid" =~ ^[0-9]+$ ]] || return 1
  [[ "$(ps -p "$pid" -o command= 2>/dev/null || true)" == *relay-daemon.js* ]]
}

recorded_pid() {
  [ -f "$PID_FILE" ] || return 0
  tr -d '[:space:]' <"$PID_FILE"
}

lane_ids() {
  awk '!/^[[:space:]]*(#|$)/ { print $1 }' "$LANES"
}

sockets_ready() {
  local id
  while read -r id; do
    [ -S "$SOCK_DIR/$id.sock" ] || return 1
  done < <(lane_ids)
}

wait_for_sockets() {
  local pid="$1"
  for _ in $(seq 1 100); do
    kill -0 "$pid" 2>/dev/null || return 1
    if sockets_ready; then return 0; fi
    sleep 0.1
  done
  return 1
}

fail_start() {
  local pid="$1"
  echo "relay: failed to start" >&2
  tail -n 20 "$OUT_FILE" >&2
  kill "$pid" 2>/dev/null || true
  rm -f "$PID_FILE"
  exit 1
}

cmd_start() {
  local config_args=() running
  if [ ! -f "$LANES" ]; then
    echo "relay: no lane table at $LANES" >&2
    exit 1
  fi
  running="$(recorded_pid)"
  if is_relay_pid "$running"; then
    echo "relay: already running (pid $running)" >&2
    exit 1
  fi
  mkdir -p "$STATE_DIR" "$SOCK_DIR"
  rm -f "$SOCK_DIR"/*.sock
  if [ -f "$RELAY_HOME/config.json" ]; then
    config_args=(--config "$RELAY_HOME/config.json")
  fi
  nohup node "$ENGINE_DIR/bin/relay-daemon.js" --lanes "$LANES" --sock-dir "$SOCK_DIR" --state "$STATE_DIR" ${config_args[@]+"${config_args[@]}"} "$@" </dev/null >"$OUT_FILE" 2>&1 &
  local pid=$!
  echo "$pid" >"$PID_FILE"
  wait_for_sockets "$pid" || fail_start "$pid"
  echo "relay: started (pid $pid)"
}

wait_for_exit() {
  local pid="$1"
  for _ in $(seq 1 50); do
    kill -0 "$pid" 2>/dev/null || return 0
    sleep 0.1
  done
}

cmd_stop() {
  local pid
  if [ ! -f "$PID_FILE" ]; then
    echo "relay: not running"
    return 0
  fi
  pid="$(recorded_pid)"
  if ! is_relay_pid "$pid"; then
    rm -f "$PID_FILE"
    echo "relay: removed a stale pid file"
    return 0
  fi
  kill -TERM "$pid"
  wait_for_exit "$pid"
  rm -f "$PID_FILE"
  echo "relay: stopped"
}

cmd_status() {
  local pid
  pid="$(recorded_pid)"
  if ! is_relay_pid "$pid"; then
    echo "relay: not running"
    return 1
  fi
  echo "relay: running (pid $pid)"
  { grep ' listening ' "$LOG_FILE" 2>/dev/null || true; } | tail -n 1
  { grep ' heartbeat ' "$LOG_FILE" 2>/dev/null || true; } | tail -n 1
}

cmd_session() {
  local lane="${1:-}" settings
  [ -n "$lane" ] || usage
  shift
  if [ "${1:-}" = "--" ]; then shift; fi
  settings="$(CRAFT_RELAY_HOME="$RELAY_HOME" node "$ENGINE_DIR/bin/relay-session.js" "$lane")" || exit 2
  exec claude --bg --setting-sources user --settings "$settings" "$@"
}

command="${1:-}"
[ "$#" -gt 0 ] && shift
case "$command" in
  start) cmd_start "$@" ;;
  stop) cmd_stop ;;
  status) cmd_status ;;
  session) cmd_session "$@" ;;
  *) usage ;;
esac
