package main

import (
	"github.com/mrpoundsign/TownCrier-StreamJar/internal/plugin"
	"github.com/mrpoundsign/TownCrier/pkg/pluginsdk"
)

func init() {
	pluginsdk.Register(plugin.New())
}

func main() {
	_ = pluginsdk.Run()
}
