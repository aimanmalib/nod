#!/usr/bin/env bash
# deploy.sh: build, start, verify and roll back on a Docker + Traefik host.
#
#   ./deploy/deploy.sh vX.Y.Z      build -> start -> verify; a failed verify rolls back by itself
#   ./deploy/deploy.sh --status    what is recorded, what is running, what answers
#   ./deploy/deploy.sh --rollback  back to the previous tag
#
# Site values live in deploy/site.env (copy site.env.example). Assumed on the host, all overridable by env:
#   BUILD_BIN   image builder that takes `docker build` arguments   (default ~/bin/bina-imej.sh, else docker build)
#   PROXY_CTR   Traefik container with a file provider              (default coolify-proxy)
#   PROXY_DIR   its dynamic-config folder                           (default /traefik/dynamic)
#   NOTIFY_BIN  `<bin> "<message>" <info|warn|critical>`, optional  (default ~/bin/notify.sh)
#   META_BIN    share-card / favicon checker, optional, warns only  (default ~/bin/meta-awam)
main() {
  set -euo pipefail
  local ROOT; ROOT=$(cd "$(dirname "$0")/.." && pwd)
  [ -f "$ROOT/deploy/site.env" ] || { echo "deploy/site.env missing: copy deploy/site.env.example" >&2; return 2; }
  # shellcheck disable=SC1091
  . "$ROOT/deploy/site.env"
  : "${SITE_ID:?site.env: SITE_ID}" "${SITE_URL:?site.env: SITE_URL}"
  export SITE_ID
  local COMPOSE="$ROOT/deploy/compose.yaml" CUR="$ROOT/deploy/CURRENT_TAG" PREV="$ROOT/deploy/PREVIOUS_TAG"
  local HIST="$ROOT/deploy/HISTORY.log" LOCK="$ROOT/deploy/.deploy.lock"
  local SITE=${SITE_URL%/} HOST=${SITE_URL#https://} CTR="$SITE_ID-web" RID="entri-$SITE_ID"
  local BUILD_BIN=${BUILD_BIN:-$HOME/bin/bina-imej.sh} PROXY_CTR=${PROXY_CTR:-coolify-proxy} PROXY_DIR=${PROXY_DIR:-/traefik/dynamic}
  local NOTIFY_BIN=${NOTIFY_BIN:-$HOME/bin/notify.sh} META_BIN=${META_BIN:-$HOME/bin/meta-awam}
  local MIN_FREE_GB=5 HEALTH_TRIES=45 HTTP_TRIES=6 HTTP_WAIT=10 UA='Mozilla/5.0 (deploy-check)'
  HOST=${HOST%%/*}

  say()    { printf '\033[1m> %s\033[0m\n' "$*"; }
  warn()   { printf '\033[31mx %s\033[0m\n' "$*" >&2; }
  notify() { [ -x "$NOTIFY_BIN" ] && "$NOTIFY_BIN" "$SITE_ID ($HOST): $1" "${2:-info}" >/dev/null 2>&1 || true; }
  up()     { IMAGE_TAG="$1" docker compose -f "$COMPOSE" up -d --force-recreate >/dev/null 2>&1; }
  code()   { curl -s -o /dev/null -w '%{http_code}' -m 20 -A "$UA" "$1" || true; }

  # Image cleaners delete images that no container uses, which silently breaks --rollback.
  # A STOPPED container (no network, no restart) keeps the previous image alive.
  hold_previous() {
    docker rm -f "$CTR-undo" >/dev/null 2>&1 || true
    docker image inspect "$CTR:$1" >/dev/null 2>&1 || { warn "previous image $CTR:$1 is gone: rollback will need a rebuild"; return 0; }
    docker create --name "$CTR-undo" --network none --restart no "$CTR:$1" >/dev/null && say "holding $CTR:$1 for rollback"
  }

  # ALIVE = the container that runs is the tag we asked for, it is healthy, and the public URLs answer 200.
  alive() {
    local img st=none _ p
    img=$(docker inspect -f '{{.Config.Image}}' "$CTR" 2>/dev/null || echo none)
    [ "$img" = "$CTR:$1" ] || { warn "$CTR runs $img, not $CTR:$1"; return 1; }
    for _ in $(seq 1 "$HEALTH_TRIES"); do
      st=$(docker inspect -f '{{.State.Health.Status}}' "$CTR" 2>/dev/null || echo none)
      [ "$st" = healthy ] && break; sleep 2
    done
    [ "$st" = healthy ] || { warn "container not healthy ($st)"; return 1; }
    for p in / /robots.txt ${ALIVE_PATHS:-}; do
      for _ in $(seq 1 "$HTTP_TRIES"); do
        [ "$(code "$SITE$p")" = 200 ] && continue 2
        sleep "$HTTP_WAIT"   # a new route or certificate takes a moment; retry before calling it a failure
      done
      warn "$SITE$p did not answer 200 after $HTTP_TRIES tries"; return 1
    done
  }

  # Checks that warn and never roll back: compression, share card, favicon.
  after() {
    curl -s -o /dev/null -D - -m 20 -A "$UA" -H 'Accept-Encoding: gzip, br' "$SITE/" | grep -qi '^content-encoding' \
      || warn "/ is NOT compressed: the compress middleware is missing from the route"
    if [ -x "$META_BIN" ]; then "$META_BIN" "$SITE/" || warn "share card / favicon check failed (site stays up)"; fi
  }

  ensure_route() {
    local tmp; tmp=$(mktemp)
    sed -e "s/__HOST__/$HOST/g" -e "s/__CTR__/$CTR/g" -e "s/__RID__/$RID/g" "$ROOT/deploy/route.traefik.tmpl.yaml" > "$tmp"
    if ! docker exec "$PROXY_CTR" cat "$PROXY_DIR/$RID.yaml" 2>/dev/null | cmp -s - "$tmp"; then
      docker cp "$tmp" "$PROXY_CTR:$PROXY_DIR/$RID.yaml" && say "route $RID.yaml copied to $PROXY_CTR"
    fi
    rm -f "$tmp"
  }

  case "${1:-}" in
    --status)
      echo "site     : $SITE"
      echo "recorded : $(cat "$CUR" 2>/dev/null || echo -)   previous: $(cat "$PREV" 2>/dev/null || echo -)"
      echo "running  : $(docker inspect -f '{{.Config.Image}} ({{.State.Health.Status}})' "$CTR" 2>/dev/null || echo none)"
      echo "answers  : $(code "$SITE/")"
      tail -5 "$HIST" 2>/dev/null || true
      return 0 ;;
    --rollback)
      local to; to=$(cat "$PREV" 2>/dev/null) || { warn "no PREVIOUS_TAG"; return 1; }
      docker image inspect "$CTR:$to" >/dev/null 2>&1 || { warn "image $CTR:$to is gone: check out tag $to and deploy it again"; return 1; }
      say "rolling back to $to"; up "$to"
      alive "$to" || { notify "ROLLBACK to $to FAILED: the site does not answer" critical; return 1; }
      cp "$CUR" "$PREV"; echo "$to" > "$CUR"; hold_previous "$(cat "$PREV")"
      echo "$(date -Is) rollback -> $to" >> "$HIST"; notify "rolled back to $to" warn; say "$to is live"
      return 0 ;;
    v[0-9]*) ;;
    *) echo "usage: $0 vX.Y.Z | --status | --rollback" >&2; return 2 ;;
  esac

  local TAG=$1 OLD; OLD=$(cat "$CUR" 2>/dev/null || true)
  exec 9>"$LOCK"; flock -n 9 || { warn "another deploy is running"; return 1; }
  [ "$TAG" != "$OLD" ] || { warn "$TAG is already the current tag"; return 1; }
  [ -z "$(git -C "$ROOT" status --porcelain)" ] || { warn "uncommitted changes: commit first (the image is built from HEAD)"; return 1; }
  grep -q "\"url\": \"$SITE\"" "$ROOT/kit.config.json" || { warn "kit.config.json \"url\" must be $SITE (it is baked into share-card URLs)"; return 1; }
  local free; free=$(df --output=avail -BG / | tail -1 | tr -dc 0-9)
  [ "${free:-0}" -ge "$MIN_FREE_GB" ] || { warn "only ${free}G free, an image build needs $MIN_FREE_GB G"; return 1; }
  [ -n "$(dig +short "$HOST" 2>/dev/null)" ] || { warn "$HOST does not resolve: create the DNS record first (the certificate needs it)"; return 1; }

  # Build from a clean export of HEAD: untracked files in the working folder cannot leak into the image.
  local ctx; ctx=$(mktemp -d)
  git -C "$ROOT" archive HEAD | tar -x -C "$ctx" || { rm -rf "$ctx"; warn "git archive failed"; return 1; }
  say "building $CTR:$TAG"
  local build=(docker build); [ -x "$BUILD_BIN" ] && build=("$BUILD_BIN")
  "${build[@]}" -q -t "$CTR:$TAG" --label "git.sha=$(git -C "$ROOT" rev-parse HEAD)" "$ctx" >/dev/null \
    || { rm -rf "$ctx"; warn "build failed (site untouched)"; notify "build $TAG failed (site untouched)" warn; return 1; }
  rm -rf "$ctx"

  ensure_route || { warn "could not install the route (site untouched)"; return 1; }
  say "starting $TAG"; up "$TAG" || true
  if alive "$TAG"; then
    [ -n "$OLD" ] && { echo "$OLD" > "$PREV"; hold_previous "$OLD"; }
    echo "$TAG" > "$CUR"; echo "$(date -Is) deploy $TAG" >> "$HIST"
    after; notify "deploy $TAG is live" info; say "$TAG is live at $SITE"
    return 0
  fi
  if [ -n "$OLD" ] && docker image inspect "$CTR:$OLD" >/dev/null 2>&1; then
    warn "$TAG failed verification: back to $OLD"; up "$OLD"
    alive "$OLD" && notify "deploy $TAG rejected, site stays on $OLD" warn \
      || notify "deploy $TAG failed AND $OLD does not answer: run ./deploy/deploy.sh --status" critical
  else
    docker compose -f "$COMPOSE" down >/dev/null 2>&1 || true
    notify "first deploy $TAG failed, container stopped" warn
  fi
  echo "$(date -Is) deploy $TAG FAILED" >> "$HIST"
  return 1
}
main "$@"
