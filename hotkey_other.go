//go:build !windows

package main

import "log"

func onHotkey(func()) (func(), bool) { return func() {}, false }

func fatal(err error) { log.Fatal(err) }
