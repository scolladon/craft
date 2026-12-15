#!/usr/bin/env bash
# Operate the ask relay daemon: start | stop | status | session <lane> [--driver-state <dir>] [--] [claude args...]
set -euo pipefail
umask 077

SCRIPTS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENGINE_DIR="${SCRIPTS_DIR}/../engine"

RELAY_HOME="${CRAFT_RELAY_HOME:-$HOME/.config/craft-relay}"
LANES="$RELAY_HOME/lanes"
SOCK_DIR="$RELAY_HOME/sock"
CONTROL_SOCKET="_register.sock"
STATE_DIR="$RELAY_HOME/state"
PID_FILE="$STATE_DIR/daemon.pid"
OUT_FILE="$STATE_DIR/daemon.out"
LOG_FILE="$STATE_DIR/relay.log"
DAEMON_ARGV=(--lanes "$LANES" --sock-dir "$SOCK_DIR" --state "$STATE_DIR")

POLL_S=0.1
START_WAIT_POLLS=100
STOP_WAIT_POLLS=50
FAILURE_TAIL_LINES=20
# The exit status driver-state.sh active gives an unset or empty directory.
DRIVER_STATE_NOT_DRIVEN=1

usage() {
  echo "usage: relay.sh start [daemon flags...] | stop | status | session <lane> [--driver-state <dir>] [--] [claude args...]" >&2
  exit 2
}

# Shared by start, stop and status: a recorded pid counts only while it is alive and runs this
# relay home's daemon, so a pid file can never point stop at another process.
is_relay_pid() {
  local pid="$1"
  [[ "$pid" =~ ^[0-9]+$ ]] || return 1
  [[ "$(ps -ww -p "$pid" -o command= 2>/dev/null || true)" == *"relay-daemon.js ${DAEMON_ARGV[*]}"* ]]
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
  [ -S "$SOCK_DIR/$CONTROL_SOCKET" ] || return 1
  [ -f "$LANES" ] || return 0
  while read -r id; do
    [ -S "$SOCK_DIR/$id.sock" ] || return 1
  done < <(lane_ids)
}

wait_for_sockets() {
  local pid="$1"
  for _ in $(seq 1 "$START_WAIT_POLLS"); do
    kill -0 "$pid" 2>/dev/null || return 1
    if sockets_ready; then return 0; fi
    sleep "$POLL_S"
  done
  return 1
}

fail_start() {
  local pid="$1"
  echo "relay: failed to start" >&2
  tail -n "$FAILURE_TAIL_LINES" "$OUT_FILE" >&2
  kill "$pid" 2>/dev/null || true
  rm -f "$PID_FILE"
  exit 1
}

cmd_start() {
  local config_args=() running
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
  nohup node "$ENGINE_DIR/bin/relay-daemon.js" "${DAEMON_ARGV[@]}" ${config_args[@]+"${config_args[@]}"} "$@" </dev/null >"$OUT_FILE" 2>&1 &
  local pid=$!
  echo "$pid" >"$PID_FILE"
  wait_for_sockets "$pid" || fail_start "$pid"
  echo "relay: started (pid $pid)"
}

wait_for_exit() {
  local pid="$1"
  for _ in $(seq 1 "$STOP_WAIT_POLLS"); do
    kill -0 "$pid" 2>/dev/null || return 0
    sleep "$POLL_S"
  done
  return 1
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
  # A daemon that outlives the wait stays recorded: forgetting it would let the next start run a second one.
  if ! wait_for_exit "$pid"; then
    echo "relay: still running (pid $pid)" >&2
    exit 1
  fi
  rm -f "$PID_FILE"
  echo "relay: stopped"
}

# Anchored on the timestamp: an event word inside a logged request key is not an event.
last_event() {
  { grep -E "^[^ ]+ $1 " "$LOG_FILE" 2>/dev/null || true; } | tail -n 1
}

cmd_status() {
  local pid
  pid="$(recorded_pid)"
  if ! is_relay_pid "$pid"; then
    echo "relay: not running"
    return 1
  fi
  echo "relay: running (pid $pid)"
  last_event listening
  last_event heartbeat
}

# The launcher's settings flags must stay the only ones: a second value could widen what the session loads.
refuse_settings_flags() {
  local arg
  for arg in "$@"; do
    case "$arg" in
      --settings | --settings=* | --setting-sources | --setting-sources=*)
        echo "relay: session arguments may not set --settings or --setting-sources" >&2
        exit 2
        ;;
      --driver-state | --driver-state=*)
        echo "relay: --driver-state goes right after the lane, its directory as the next word" >&2
        exit 2
        ;;
    esac
  done
}

# The directory is checked by driver-state's own resolver, so a launch never records a path the driver would refuse.
require_driver_state() {
  local status=0
  CRAFT_DRIVER_STATE="$1" bash "$SCRIPTS_DIR/driver-state.sh" active >/dev/null || status=$?
  case "$status" in
    0) ;;
    "$DRIVER_STATE_NOT_DRIVEN") echo "relay: --driver-state needs a directory" >&2; exit 2 ;;
    *) exit 2 ;;
  esac
}

readonly DROPPED_DRIVER_STATE_NOTE="relay: dropped CRAFT_DRIVER_STATE from the environment; pass --driver-state <dir> to drive this session"

cmd_session() {
  local lane="${1:-}" settings inherited_state="${CRAFT_DRIVER_STATE:-}" driven=""
  [ -n "$lane" ] || usage
  shift
  local -a session_args=("$lane")
  if [ "${1:-}" = "--driver-state" ]; then
    [ "$#" -ge 2 ] || usage
    require_driver_state "$2"
    session_args+=(--driver-state "$2")
    driven="yes"
    shift 2
  fi
  if [ "${1:-}" = "--" ]; then shift; fi
  refuse_settings_flags "$@"
  settings="$(CRAFT_RELAY_HOME="$RELAY_HOME" node "$ENGINE_DIR/bin/relay-session.js" "${session_args[@]}")" || exit 2
  if [ -n "$inherited_state" ] && [ -z "$driven" ]; then
    echo "$DROPPED_DRIVER_STATE_NOTE" >&2
  fi
  # An exported value would otherwise reach the background service and every later session.
  unset CRAFT_DRIVER_STATE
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
