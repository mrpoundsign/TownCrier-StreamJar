#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

TARGET="${1:-all}"
BIN_DIR="$ROOT_DIR/build/bin"
WASM_OUT="$BIN_DIR/towncrier-streamjar.wasm"
VERSION="${VERSION:-0.3.0}"

build_web() {
    echo "==> Typechecking, testing, and bundling TypeScript overlay..."
    (
        cd "$ROOT_DIR/web"
        if [ ! -d node_modules ]; then
            npm ci
        fi
        npm run typecheck
        npm test
        npm run build
    )
    echo "✓ Web overlay built"
}

run_lint() {
    echo "==> Checking code modernizations (go fix --diff)..."
    local diff_output
    if ! diff_output=$(go fix --diff ./... 2>&1); then
        echo "$diff_output"
        echo "Error: run 'go fix ./...' to apply unfixed modernizations."
        exit 1
    fi
    if [ -n "$diff_output" ]; then
        echo "$diff_output"
        echo "Error: run 'go fix ./...' to apply unfixed modernizations."
        exit 1
    fi
    echo "✓ go fix --diff clean"

    echo "==> Vetting WASM build target..."
    GOOS=wasip1 GOARCH=wasm CGO_ENABLED=0 go vet ./cmd/streamjar-plugin

    echo "==> Running golangci-lint-v2..."
    golangci-lint-v2 run ./...
    echo "✓ Lint passed"
}

run_test() {
    echo "==> Running unit & race tests..."
    go test -race -count=1 ./...
    echo "✓ Tests passed"
}

build_wasm() {
    echo "==> Building $WASM_OUT (version $VERSION)..."
    mkdir -p "$BIN_DIR"
    GOOS=wasip1 GOARCH=wasm CGO_ENABLED=0 \
        go build -trimpath -buildmode=c-shared \
        -ldflags="-s -w -X github.com/mrpoundsign/TownCrier-StreamJar/internal/plugin.Version=$VERSION" \
        -o "$WASM_OUT" ./cmd/streamjar-plugin
    echo "✓ Built $WASM_OUT"
}

case "$TARGET" in
    web)
        build_web
        ;;
    wasm)
        build_wasm
        ;;
    lint)
        run_lint
        ;;
    test)
        run_test
        ;;
    all)
        build_web
        run_lint
        run_test
        build_wasm
        ;;
    clean)
        rm -rf "$ROOT_DIR/build" "$ROOT_DIR/dist"
        ;;
    *)
        echo "Usage: ./build.sh [all|web|wasm|lint|test|clean]"
        exit 1
        ;;
esac
