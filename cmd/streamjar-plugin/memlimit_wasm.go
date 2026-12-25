//go:build wasm

package main

import "runtime/debug"

func init() {
	// Keep Go's GC aggressive well below the 64 MiB WASM linear-memory cap.
	debug.SetMemoryLimit(48 << 20)
}
