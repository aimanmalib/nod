#!/usr/bin/env bash
# Run Nod on your own machine with one command. Needs Docker only: no Kipps account, key or phone number.
#
#   bash demo/run.sh            # builds the image, then serves http://localhost:3000
#   PORT=8080 bash demo/run.sh  # another port
#   NOD_DEMO_IMAGE=<tag> bash demo/run.sh   # skip the build and run an image you already have
#
# The secrets are random values made for this run only. Data lives in memory and is gone when you stop (Ctrl-C).
# Without a Kipps key the server answers the agent's functions and runs the walkthrough pages; nothing is sent to WhatsApp.
# Works with the bash 3.2 that ships with macOS.
set -eu

here="$(cd "$(dirname "$0")/.." && pwd)"
port="${PORT:-3000}"
image="${NOD_DEMO_IMAGE:-}"
name="nod-demo-$$"

command -v docker >/dev/null 2>&1 || { echo "Docker is needed: https://docs.docker.com/get-docker/" >&2; exit 1; }
docker info >/dev/null 2>&1 || { echo "Docker is installed but not running. Start Docker, then run this again." >&2; exit 1; }

secret() {
  # 64 hex characters; openssl when present, /dev/urandom otherwise.
  if command -v openssl >/dev/null 2>&1; then openssl rand -hex 32; else od -An -N32 -tx1 /dev/urandom | tr -d ' \n'; fi
}

cleanup() { docker rm -f "$name" >/dev/null 2>&1 || true; }
trap cleanup EXIT INT TERM

if [ -z "$image" ]; then
  image="nod-demo:local"
  echo "Building the image (first run: a few minutes)…"
  docker build -t "$image" "$here"
fi

fn_secret="$(secret)"
echo "Starting Nod on http://localhost:$port (Ctrl-C stops it and removes the container)…"
docker run -d --name "$name" \
  -p "127.0.0.1:$port:3000" \
  --tmpfs /data:uid=1000,gid=1000,mode=0700 \
  -e NOD_DATA_DIR=/data \
  -e NOD_FN_SECRET="$fn_secret" \
  -e NOD_LINK_SECRET="$(secret)" \
  -e NOD_ADMIN_TOKEN="$(secret)" \
  -e NOD_PUBLIC_URL="http://localhost:$port" \
  -e NOD_MANAGERS='[]' \
  "$image" >/dev/null

i=0
until curl -fsS "http://127.0.0.1:$port/api/health" >/dev/null 2>&1; do
  i=$((i + 1))
  if [ "$i" -gt 60 ]; then
    echo "Nod did not answer within 60 seconds. Last log lines:" >&2
    docker logs --tail 30 "$name" >&2 || true
    exit 1
  fi
  sleep 1
done

cat <<EOF

Nod is running.
  http://localhost:$port/          what Nod is
  http://localhost:$port/try       be the guest, then the manager
  http://localhost:$port/stage     guest, manager and front desk on one screen
  http://localhost:$port/api/health

Call an agent function the way Kipps does (the path secret is this run's random value):
  curl -s -X POST http://localhost:$port/api/kipps/$fn_secret/answer_lookup \\
       -H 'content-type: application/json' -d '{"question_en":"When is breakfast?","topic":"breakfast"}'

Press Ctrl-C to stop.
EOF

if [ "${NOD_DEMO_DETACH:-}" = "1" ]; then trap - EXIT INT TERM; echo "container: $name"; exit 0; fi
docker logs -f "$name" >/dev/null 2>&1 || true
