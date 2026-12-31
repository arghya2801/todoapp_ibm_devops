# Task Manager

This is a task manager desktop app built with Go, Wails and ReactJS.

Needs Go, pnpm and the [Wails CLI](https://wails.io).

```
wails dev       # run with live reload
wails build     # build/bin/TaskManager.exe
go test ./core  # dates, recurrence, filters, storage
```

Tasks are saved in `%AppData%\TaskManager\data.json`. Set `TASKMANAGER_DATA` to use another file.
