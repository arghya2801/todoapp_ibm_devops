package main

import (
	"os"
	"runtime"
	"syscall"
	"time"
	"unsafe"
)

var (
	user32         = syscall.NewLazyDLL("user32.dll")
	registerHotKey = user32.NewProc("RegisterHotKey")
	getMessage     = user32.NewProc("GetMessageW")
	postMessage    = user32.NewProc("PostThreadMessageW")
	threadID       = syscall.NewLazyDLL("kernel32.dll").NewProc("GetCurrentThreadId")
)

func fatal(err error) {
	text, _ := syscall.UTF16PtrFromString("Task Manager couldn't start: " + err.Error())
	title, _ := syscall.UTF16PtrFromString("Task Manager")
	user32.NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(text)), uintptr(unsafe.Pointer(title)), 0x10)
	os.Exit(1)
}

func onHotkey(fn func()) (func(), bool) {
	const (
		ctrlAlt  = 0x0002 | 0x0001 | 0x4000
		space    = 0x20
		wmHotkey = 0x0312
		wmQuit   = 0x0012
	)
	id := make(chan uintptr, 1)
	registered := make(chan bool, 1)
	done := make(chan struct{})
	go func() {
		runtime.LockOSThread()
		defer close(done)
		t, _, _ := threadID.Call()
		ok, _, _ := registerHotKey.Call(0, 1, ctrlAlt, space)
		id <- t
		registered <- ok != 0
		if ok == 0 {
			return
		}
		var msg struct {
			hwnd    uintptr
			message uint32
			wparam  uintptr
			lparam  uintptr
			time    uint32
			x, y    int32
			private uint32
		}
		for {
			r, _, _ := getMessage.Call(uintptr(unsafe.Pointer(&msg)), 0, 0, 0)
			if int32(r) <= 0 {
				return
			}
			if msg.message == wmHotkey {
				fn()
			}
		}
	}()
	t := <-id
	return func() {
		for {
			postMessage.Call(t, wmQuit, 0, 0)
			select {
			case <-done:
				return
			case <-time.After(50 * time.Millisecond):
			}
		}
	}, <-registered
}
