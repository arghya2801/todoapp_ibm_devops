package main

import (
	"context"
	"crypto/sha256"
	"embed"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"time"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/runtime"

	"todolist/core"
)

//go:embed all:dist
var assets embed.FS

type App struct {
	ctx   context.Context
	store *core.Store
	once  sync.Once
	quit  bool
	stop  func()
	ready chan struct{}
	keys  sync.Mutex
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	close(a.ready)
	a.store.Failed = func(err error) { runtime.EventsEmit(ctx, "savefailed", err.Error()) }
	time.AfterFunc(5*time.Second, a.Ready)
	if err := runtime.InitializeNotifications(ctx); err != nil {
		runtime.LogError(ctx, "notifications: "+err.Error())
	}
	runtime.OnNotificationResponse(ctx, func(r runtime.NotificationResult) {
		if r.Error == nil && r.Response.ID != "" {
			a.show()
			runtime.EventsEmit(ctx, "opentask", r.Response.ID)
		}
	})
	a.ApplyBackground()
}

func (a *App) Ready() {
	a.once.Do(func() {
		runtime.WindowShow(a.ctx)
		go a.watch(a.ctx)
	})
}

func (a *App) show() {
	select {
	case <-a.ready:
		runtime.WindowShow(a.ctx)
	default:
	}
}

func (a *App) ApplyBackground() bool {
	a.keys.Lock()
	defer a.keys.Unlock()
	if a.stop != nil {
		a.stop()
		a.stop = nil
	}
	if !a.store.Background() {
		return true
	}
	stop, ok := onHotkey(func() {
		a.show()
		runtime.EventsEmit(a.ctx, "quickadd")
	})
	a.stop = stop
	return ok
}

func (a *App) Quit() {
	a.quit = true
	runtime.Quit(a.ctx)
}

func (a *App) beforeClose(ctx context.Context) bool {
	if a.quit || !a.store.Background() {
		return false
	}
	runtime.Hide(ctx)
	return true
}

func (a *App) watch(ctx context.Context) {
	tick := time.NewTicker(15 * time.Second)
	defer tick.Stop()
	for {
		alerts, changed := a.store.Tick()
		for _, x := range alerts {
			runtime.EventsEmit(ctx, "reminder", x.TaskID, x.Title, x.Body)
			err := runtime.SendNotification(ctx, runtime.NotificationOptions{ID: x.TaskID, Title: x.Title, Body: x.Body})
			if err != nil {
				runtime.LogError(ctx, "notification: "+err.Error())
			}
		}
		if changed {
			runtime.EventsEmit(ctx, "changed")
		}
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
		}
	}
}

func (a *App) shutdown(ctx context.Context) {
	runtime.CleanupNotifications(ctx)
	a.store.Close()
}

var jsonFiles = []runtime.FileFilter{{DisplayName: "Backup (*.json)", Pattern: "*.json"}}

func (a *App) ExportBackup() (string, error) {
	path, err := runtime.SaveFileDialog(a.ctx, runtime.SaveDialogOptions{
		DefaultFilename: "tasks-" + time.Now().Format("2006-01-02") + ".json", Filters: jsonFiles,
	})
	if err != nil || path == "" {
		return "", err
	}
	return path, a.store.Export(path)
}

func (a *App) PickBackup() (string, error) {
	return runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{Filters: jsonFiles, DefaultDirectory: a.store.BackupDir()})
}

func dataPath() (string, error) {
	if p := os.Getenv("TASKMANAGER_DATA"); p != "" {
		return p, nil
	}
	dir, err := os.UserConfigDir()
	return filepath.Join(dir, "TaskManager", "data.json"), err
}

func main() {
	path, err := dataPath()
	if err != nil {
		fatal(err)
	}
	store, err := core.Open(path)
	if err != nil {
		fatal(err)
	}
	app := &App{store: store, ready: make(chan struct{})}
	err = wails.Run(&options.App{
		Title:            "Task Manager",
		Width:            1280,
		Height:           820,
		StartHidden:      true,
		MinWidth:         420,
		MinHeight:        480,
		BackgroundColour: &options.RGBA{R: 255, G: 255, B: 255, A: 255},
		AssetServer:      &assetserver.Options{Assets: assets},
		OnStartup:        app.startup,
		OnShutdown:       app.shutdown,
		OnBeforeClose:    app.beforeClose,
		SingleInstanceLock: &options.SingleInstanceLock{
			UniqueId: fmt.Sprintf("task-manager-%x", sha256.Sum256([]byte(path))),
			OnSecondInstanceLaunch: func(options.SecondInstanceData) {
				app.show()
			},
		},
		Bind: []any{app, store},
	})
	if err != nil {
		fatal(err)
	}
}
