#!/bin/sh
# ChessDuel 64 · macOS and Linux · run as your own user
set -eu

fail() { echo "ChessDuel 64: $*" >&2; exit 1; }

install_game() {
  site=${1:-__SITE__}
  case "$site" in
    ''|*[!a-zA-Z0-9.:/_\[\]-]*) fail 'Invalid website.' ;;
    https://*|http://localhost|http://localhost:*|http://127.0.0.1|http://127.0.0.1:*|http://\[::1\]|http://\[::1\]:*) ;;
    *) fail 'Use an HTTPS site or a local development server.' ;;
  esac

  if command -v bun >/dev/null && bun -e 'const [a,b]=Bun.version.split(".").map(Number);process.exit(a>1||a===1&&b>=5?0:1)'; then
    runtime=bun
  elif command -v node >/dev/null && node -e 'process.exit(parseInt(process.versions.node)>=24?0:1)'; then
    runtime=node
  else
    fail 'Install Bun 1.5+ or Node.js 24+, then run this command again.'
  fi

  bin="$HOME/.local/bin"
  game="$bin/chessduel64"
  mkdir -p "$bin"
  if [ -e "$game" ] || [ -L "$game" ]; then
    [ -f "$game" ] && [ ! -L "$game" ] && head -n 2 "$game" | grep -q '^// ChessDuel 64 ' ||
      fail "Another file already exists at $game."
  fi
  tmp=$(mktemp -d "$bin/.chessduel64.XXXXXXXX")
  trap 'rm -rf "$tmp"' EXIT
  curl -fsSL "$site/chessduel64.mjs" -o "$tmp/game.mjs"
  if command -v sha256sum >/dev/null; then
    digest=$(sha256sum < "$tmp/game.mjs")
  else
    digest=$(shasum -a 256 < "$tmp/game.mjs")
  fi
  [ "${digest%% *}" = '__DIGEST__' ] || fail 'Download verification failed. Please retry.'

  {
    printf '#!/usr/bin/env %s\n// ChessDuel 64 · installed from %s\n' "$runtime" "$site"
    printf 'process.env.CHESSDUEL64_SITE = "%s"\n' "$site"
    tail -n +2 "$tmp/game.mjs"
  } > "$tmp/chessduel64"
  chmod 755 "$tmp/chessduel64"
  "$tmp/chessduel64" --help >/dev/null
  mv -f "$tmp/chessduel64" "$game"
  echo "ChessDuel 64 installed at $game."
  case ":${PATH}:" in
    *:"$bin":*) echo 'Run chessduel64 to play.' ;;
    *) echo 'Run ~/.local/bin/chessduel64 to play. To use the short name, run:'
       echo 'export PATH="$HOME/.local/bin:$PATH"' ;;
  esac
}
install_game "$@"
