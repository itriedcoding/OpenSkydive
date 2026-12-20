#!/usr/bin/env bash
# Build the OpenSkydive macOS menu-bar app into macos/build/OpenSkydive.app.
# Run on macOS with Xcode Command Line Tools, Node.js 20+, and Python 3.9+.
set -euo pipefail

cd "$(dirname "$0")/.."
ROOT="$(pwd)"

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "macos/build.sh must run on macOS. It needs swiftc and the Apple frameworks." >&2
  exit 1
fi

if ! command -v swiftc >/dev/null 2>&1; then
  echo "swiftc was not found. Install Xcode Command Line Tools: xcode-select --install" >&2
  exit 1
fi

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 20 or newer is required." >&2
  exit 1
fi

if [[ ! -d node_modules ]]; then
  npm ci
fi

# Build the web app first so the bundle serves the current dist/.
npm run build

APP_DIR="$ROOT/macos/build/OpenSkydive.app"
CONTENTS="$APP_DIR/Contents"
RESOURCES="$CONTENTS/Resources/app"

rm -rf "$APP_DIR"
mkdir -p "$CONTENTS/MacOS" "$RESOURCES"

echo "Compiling the menu-bar app..."
swiftc -O -parse-as-library \
  -framework Cocoa -framework Carbon -framework WebKit -framework Security \
  -o "$CONTENTS/MacOS/OpenSkydiveMenuBar" \
  "$ROOT/macos/OpenSkydiveMenuBar.swift"

cp "$ROOT/macos/Info.plist" "$CONTENTS/Info.plist"

# Bundle the server, web build, bridge, and production dependencies.
cp "$ROOT/package.json" "$ROOT/package-lock.json" "$ROOT/.env.example" "$RESOURCES/"
cp -R "$ROOT/dist" "$ROOT/server" "$ROOT/bridge" "$RESOURCES/"
find "$RESOURCES/bridge" -name '__pycache__' -type d -exec rm -rf {} + 2>/dev/null || true
find "$RESOURCES/server" -name '*.test.js' -delete

if [[ ! -d "$RESOURCES/node_modules/express" ]]; then
  echo "Installing production dependencies into the app bundle..."
  (cd "$RESOURCES" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund)
fi

# Ad-hoc signing is enough for local use and lets macOS keep permissions per app.
codesign --force --deep --sign - "$APP_DIR" >/dev/null 2>&1 \
  || echo "warning: ad-hoc codesign failed; the app may still open."

echo
echo "Built: $APP_DIR"
echo "Open it with: open \"$APP_DIR\""
echo "Put planner settings in ~/.openskydive/.env (for example OPENAI_API_KEY=...)."
