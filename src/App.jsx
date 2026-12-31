import { Component, useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { PanelLeft } from 'lucide-react'
import { api, Ctx, Fns, inDesktop, iso, nowTime, patched, share } from './lib'
import { CommandMenu, Confirm, EditItem, QuickAdd, SettingsDialog, Shortcuts, StatsDialog } from './Components/Dialogs'
import { Overlay, SelectionBar } from './Components/Overlay'
import { Sidebar } from './Components/Sidebar'
import { TaskModal } from './Components/TaskModal'
import { ActivityPage, FiltersPage, ProjectsPage } from './Pages/Lists'
import { View } from './Pages/View'

const DARK = ['dark', 'midnight', 'catppuccin-frappe', 'catppuccin-macchiato', 'catppuccin-mocha', 'rose-pine', 'rose-pine-moon']
const readRoute = () => { const [view, id] = location.hash.slice(2).split('/'); return { view, id } }

class Guard extends Component {
  state = { error: null }
  static getDerivedStateFromError(error) { return { error } }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="p-10">
        <h1 className="text-lg font-bold">This screen hit an error</h1>
        <p className="mt-1">Your tasks are saved. Reload to carry on.</p>
        <p data-selectable className="mt-1 text-[13px] text-muted">{String(this.state.error)}</p>
        <button type="button" className="btn-main mt-4" onClick={() => { location.hash = '#/today'; location.reload() }}>Reload</button>
      </div>
    )
  }
}

export default function App() {
  const [data, setRaw] = useState(null)
  const held = useRef(null)
  const setData = useCallback(async (got) => {
    const r = got.patch && got.patch.base !== held.current.rev ? await api.Load() : got
    const now = held.current
    if (!now || r.rev >= now.rev) {
      held.current = { ...r, state: r.patch ? patched(now.state, r) : share(now?.state, r.state) }
      setRaw(held.current)
    }
    return { ...held.current, id: got.id, changed: got.changed }
  }, [])
  const [fatal, setFatal] = useState('')
  useEffect(() => {
    if (!inDesktop()) return
    api.Load().then((r) => {
      if (!location.hash) location.replace(`#/${r.state.settings.home}`)
      setData(r)
    }, (e) => setFatal(String(e)))
  }, [setData])
  if (!inDesktop()) return <p className="p-10">Task Manager runs as a desktop app. Start it with <code>wails dev</code>, or open TaskManager.exe.</p>
  if (fatal) return <p className="p-10">Your tasks couldn't be loaded: {fatal}</p>
  return data && <Guard><Main data={data} setData={setData} /></Guard>
}

function Main({ data, setData }) {
  const { state: s, stats } = data
  const [route, setRoute] = useState(readRoute)
  const [today, setToday] = useState(() => iso(new Date()))
  const [, setTick] = useState(nowTime)
  const [toast, setToast] = useState(data.warning ? { id: 0, text: data.warning, sticky: true, error: true } : null)
  const [menu, setMenu] = useState(null)
  const [dialog, setDialog] = useState(null)
  const [taskId, setTaskId] = useState(null)
  const [editing, setEditingId] = useState(null)
  const setEditing = (id) => {
    if (!id) setTimeout(() => { if (document.activeElement === document.body) document.querySelector(`[data-task="${editing}"]`)?.focus() }, 30)
    setEditingId(id)
  }
  const [selected, setSelected] = useState(() => new Set())
  const [narrow, setNarrow] = useState(innerWidth < 760)
  const [drawer, setDrawer] = useState(false)
  const chord = useRef({ key: '', at: 0 })
  const lastRow = useRef(null)
  const queue = useRef(Promise.resolve())
  useEffect(() => {
    const seen = (e) => {
      const el = e.target.closest?.('main [data-task]')
      if (el) lastRow.current = { id: el.dataset.task, at: [...document.querySelectorAll('main [data-task]')].indexOf(el) }
      else if (e.type === 'mousedown' && e.target.closest?.('main, nav')) lastRow.current = null
    }
    addEventListener('focusin', seen)
    addEventListener('mousedown', seen)
    return () => { removeEventListener('focusin', seen); removeEventListener('mousedown', seen) }
  }, [])
  useEffect(() => {
    const id = setTimeout(() => {
      const was = lastRow.current
      if (!was || document.activeElement !== document.body || document.querySelector('dialog[open]')) return
      const rows = [...document.querySelectorAll('main [data-task]')]
      ;(rows.find((x) => x.dataset.task === was.id) ?? rows[Math.min(was.at, rows.length - 1)])?.focus()
    })
    return () => clearTimeout(id)
  }, [data])

  const notify = useCallback((text, more) => setToast({ id: Date.now(), text, ...more }), [])
  const act = useCallback(async (name, args, text, hold) => {
    try {
      const call = queue.current.then(() => api[name](...args))
      queue.current = call.catch(() => {})
      const [got] = await Promise.all([call, hold])
      const r = await setData(got)
      if (text) notify(text, { undo: r.changed && r.canUndo })
      else if (r.changed) setToast((t) => (t?.undo ? null : t))
      return r
    } catch (e) {
      notify(String(e).replace(/^./, (c) => c.toUpperCase()), { error: true })
      return null
    }
  }, [setData, notify])

  const go = (view, id) => { location.hash = id && view !== 'inbox' ? `#/${view}/${id}` : `#/${view}` }
  const undo = () => (data.canUndo ? act('Undo', []).then((r) => r && notify('Undone')) : notify('Nothing to undo'))
  const openMenu = (type, ids, anchor, swap) => setMenu((m) => (m && !swap && m.anchor === anchor && m.type === type ? null : { type, ids, anchor }))
  const newTask = (defaults) => setDialog({ type: 'quick', defaults: defaults ?? (route.view === 'project' ? { projectId: route.id } : {}) })
  const complete = async (ids, done, forever = false) => {
    const list = s.tasks.filter((t) => ids.includes(t.id))
    const text = !done ? 'Task reopened' : list.length > 1 ? `${list.length} tasks completed` : list[0]?.due?.rule && !forever ? 'Done. Moved to the next date' : '1 task completed'
    const fade = done && !list.some((t) => t.due?.rule) && new Promise((r) => setTimeout(r, 220))
    const before = stats.today
    const r = await act('Complete', [ids, done, forever], text, fade)
    const also = r && done ? r.state.tasks.filter((t) => t.done && !ids.includes(t.id) && !s.tasks.find((x) => x.id === t.id)?.done).length : 0
    if (also) notify(`Completed, along with ${also} sub-task${also > 1 ? 's' : ''}`, { undo: true })
    const goal = s.settings.dailyGoal
    if (r && done && goal && before < goal && r.stats.today >= goal) notify(`Daily goal reached: ${r.stats.today} tasks`, { undo: true })
    return r
  }
  const remove = (ids) => {
    if (ids.includes(taskId)) flushSync(() => setTaskId(null))
    act('Remove', ['task', ids], ids.length > 1 ? `${ids.length} tasks deleted` : 'Task deleted')
  }

  useEffect(() => {
    const hash = () => { lastRow.current = null; setRoute(readRoute()); setSelected(new Set()); setMenu(null); setEditingId(null) }
    const size = () => setNarrow(innerWidth < 760)
    let day = iso(new Date())
    const tick = setInterval(() => {
      const now = iso(new Date())
      if (now !== day) api.Load().then(setData)
      day = now
      setToday(now)
      setTick(nowTime())
    }, 20000)
    addEventListener('hashchange', hash)
    addEventListener('resize', size)
    const off = [
      window.runtime?.EventsOn('reminder', (id, title, body) => setToast({ id: Date.now(), text: `${title}. ${body}`, sticky: true, action: { label: 'Open', run: () => { setDialog(null); setTaskId(id) } } })),
      window.runtime?.EventsOn('opentask', (id) => { setDialog(null); setMenu(null); setTaskId(id) }),
      window.runtime?.EventsOn('savefailed', (e) => setToast({ id: Date.now(), text: `Your last changes aren't on disk yet: ${e}. Keep the app open, it tries again every 15 seconds.`, sticky: true, error: true })),
      window.runtime?.EventsOn('changed', () => api.Load().then(setData)),
      window.runtime?.EventsOn('quickadd', () => setDialog({ type: 'quick', defaults: {} })),
    ]
    api.Ready()
    return () => { clearInterval(tick); removeEventListener('hashchange', hash); removeEventListener('resize', size); off.forEach((f) => f?.()) }
  }, [setData])

  const theme = s.settings.theme
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const paint = () => {
      const dark = DARK.includes(theme) || (theme === 'system' && mq.matches)
      document.documentElement.dataset.theme = theme
      document.documentElement.toggleAttribute('data-dark', dark)
      const [r, g, b] = getComputedStyle(document.body).backgroundColor.match(/\d+/g).map(Number)
      window.runtime?.WindowSetBackgroundColour?.(r, g, b, 255)
      window.runtime?.[theme === 'system' ? 'WindowSetSystemDefaultTheme' : dark ? 'WindowSetDarkTheme' : 'WindowSetLightTheme']?.()
    }
    paint()
    mq.addEventListener('change', paint)
    return () => mq.removeEventListener('change', paint)
  }, [theme])

  const background = s.settings.background
  const wasBackground = useRef(background)
  useEffect(() => {
    if (wasBackground.current !== background) api.ApplyBackground()
    wasBackground.current = background
  }, [background])
  useEffect(() => {
    setSelected((old) => {
      if (!old.size) return old
      const shown = new Set([...document.querySelectorAll('main [data-task]')].map((x) => x.dataset.task))
      const next = [...old].filter((id) => shown.has(id))
      return next.length === old.size ? old : new Set(next)
    })
  }, [data])

  const open = taskId && s.tasks.find((t) => t.id === taskId)
  const keys = useRef(null)
  useEffect(() => {
    keys.current = (e) => {
      if (e.isComposing || e.defaultPrevented) return
      const ctrl = e.ctrlKey || e.metaKey
      const typing = e.target.closest?.('input,textarea,select')
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key
      if (ctrl && k === 'k') { e.preventDefault(); return setDialog({ type: 'command' }) }
      if (typing) return
      const run = (f) => { e.preventDefault(); f() }
      if (ctrl && k === 'z') return run(undo)
      const el = document.activeElement?.closest?.('[data-task]') ?? (open ? null : document.querySelector('main [data-task]:hover'))
      const id = el?.dataset.task ?? open?.id
      if (open && !'e t y l v c . 1 2 3 4 Enter Delete Backspace [ ]'.split(' ').includes(k)) return
      if (open && !el && ctrl) return
      const task = s.tasks.find((t) => t.id === id)
      const ids = selected.size && !open ? [...selected] : task ? [id] : []
      const rows = [...document.querySelectorAll(open ? 'dialog [data-task]' : 'main [data-task]')]
      const focusNext = () => { const i = rows.indexOf(el); (rows[i + 1] ?? rows[i - 1])?.focus() }
      if (ctrl) {
        if (k === 'e' && task) return run(() => setEditing(id))
        if (k === ']' && task) {
          const above = rows.slice(0, rows.indexOf(el)).reverse().map((x) => s.tasks.find((t) => t.id === x.dataset.task))
            .find((t) => t && t.parentId === task.parentId && t.projectId === task.projectId && t.sectionId === task.sectionId)
          return run(() => above ? act('Move', ['task', [id], { projectId: task.projectId, sectionId: task.sectionId, parentId: above.id }]) : notify('There is no task above to put it under'))
        }
        if (k === '[' && task?.parentId) return run(() => act('Move', ['task', [id], { projectId: task.projectId, sectionId: task.sectionId, parentId: s.tasks.find((t) => t.id === task.parentId).parentId, afterId: task.parentId }]))
        return
      }
      if (e.altKey && task && el && !open && (k === 'ArrowUp' || k === 'ArrowDown')) {
        const near = [...(el.closest('section') ?? document).querySelectorAll('[data-task]')]
        const kin = near.filter((x) => { const t = s.tasks.find((y) => y.id === x.dataset.task); return x === el || !['project', 'inbox'].includes(route.view) || t?.parentId === task.parentId })
        const to = kin[kin.indexOf(el) + (k === 'ArrowUp' ? -1 : 1)]?.dataset.task
        if (s.views[route.id ? `${route.view}:${route.id}` : route.view]?.sort) return run(() => notify('This view is sorted. Set Sort by to Manual to reorder.'))
        const clock = (t) => (['today', 'upcoming'].includes(route.view) && t?.due?.date >= today && t.due.time) || ''
        if (to && clock(task) !== clock(s.tasks.find((t) => t.id === to))) return run(() => notify('Tasks with a time are kept in time order'))
        return run(() => to && act('Move', ['task', [id], { [k === 'ArrowUp' ? 'beforeId' : 'afterId']: to, keep: true }]))
      }
      if (e.altKey) return
      const last = Date.now() - chord.current.at < 1200 ? chord.current.key : ''
      chord.current = { key: k, at: Date.now() }
      if (last === 'g') {
        const to = { i: 'inbox', t: 'today', u: 'upcoming', v: 'filters', l: 'filters', a: 'activity', h: 'home' }[k]
        if (to) { chord.current.key = ''; return run(() => (to === 'home' ? (location.hash = `#/${s.settings.home}`) : go(to))) }
      }
      if (last === 'o') {
        const to = { s: { type: 'settings' }, t: { type: 'settings', tab: 'Theme' }, p: { type: 'stats' } }[k]
        if (to) { chord.current.key = ''; return run(() => setDialog(to)) }
      }
      if (k === 'Escape' && dialog) return
      if (k === 'Escape') { setSelected(new Set()); setMenu(null); setDrawer(false); return }
      if (k === 'q') return run(() => newTask())
      if (k === '/' || k === 'f') return run(() => setDialog({ type: 'command' }))
      if (k === '?') return run(() => setDialog({ type: 'shortcuts' }))
      if (k === 'h') return run(() => { location.hash = `#/${s.settings.home}` })
      if (k === 'm') return run(() => (narrow ? setDrawer(!drawer) : act('Update', ['settings', [], { sidebarHidden: !s.settings.sidebarHidden }])))
      if (k === 'j' || k === 'k' || ((k === 'ArrowDown' || k === 'ArrowUp') && (el || document.activeElement === document.body))) {
        const down = k === 'j' || k === 'ArrowDown'
        const i = rows.indexOf(el)
        return run(() => rows[i < 0 ? (down ? 0 : rows.length - 1) : Math.max(0, Math.min(rows.length - 1, i + (down ? 1 : -1)))]?.focus())
      }
      if (k === 'a') { const b = document.querySelector('[data-add-task]'); return run(() => (b ? b.click() : newTask())) }
      if (k === 's') { const b = [...document.querySelectorAll('[data-add-section]')].at(-1); return b && run(() => b.click()) }
      if (k === 'v' && e.shiftKey) {
        const key = route.id ? `${route.view}:${route.id}` : route.view
        const now = s.views[key] ?? {}
        const next = { list: 'board', board: 'calendar', calendar: 'list' }[now.layout || 'list']
        return ['today', 'inbox', 'upcoming', 'project', 'label', 'filter'].includes(route.view) && run(() => act('SetView', [key, { group: '', sort: '', label: '', priority: 0, ...now, layout: next }]))
      }
      if (!ids.length) return
      const anchor = el ?? { left: innerWidth / 2 - 130, top: innerHeight - 80, bottom: innerHeight - 80 }
      if (k === 'Enter' && e.target.dataset?.task) return run(() => setTaskId(id))
      if (k === 'x' && task) return run(() => { const n = new Set(selected); if (!n.delete(id)) n.add(id); setSelected(n) })
      if (k === 'e') return run(() => { const reopen = (open || !selected.size) && task.done; focusNext(); setSelected(new Set()); complete(ids, !reopen) })
      if (k === 't' && e.shiftKey) return run(() => act('Update', ['task', ids, { due: null, duration: 0 }], 'Date removed'))
      if (k === 't') return run(() => openMenu('due', ids, anchor))
      if ('1234'.includes(k)) return run(() => act('Update', ['task', ids, { priority: Number(k) }]))
      if (k === 'y') return run(() => openMenu('priority', ids, anchor))
      if (k === 'l') return run(() => openMenu('labels', ids, anchor))
      if (k === 'v') return run(() => openMenu('move', ids, anchor))
      if (k === 'c' && task) return run(() => { setTaskId(id); setTimeout(() => document.querySelector('[data-comment]')?.focus(), 80) })
      if (k === '.') return run(() => openMenu('more', ids, anchor))
      if (k === 'Delete' || k === 'Backspace') return run(() => { focusNext(); setSelected(new Set()); remove(ids) })
    }
  })
  useEffect(() => {
    const on = (e) => keys.current(e)
    addEventListener('keydown', on)
    return () => removeEventListener('keydown', on)
  }, [])

  const layer = dialog ? 'dialog' : open ? 'task' : 'app'
  const app = {
    s, stats, today, route, go, act, undo, notify, toast, setToast, menu, setMenu, openMenu, layer, complete, remove, newTask, editing, setEditing, selected, setSelected,
    dialogTask: open, open: setDialog, openTask: (id) => { setMenu(null); setTaskId(id) }, ask: (q) => setDialog({ type: 'confirm', ...q }),
  }
  const live = useRef(null)
  live.current = { ...app, picked: () => selected, has: (id) => s.tasks.some((t) => t.id === id) }
  const [fns] = useState(() => Object.fromEntries(['go', 'act', 'complete', 'openMenu', 'openTask', 'setEditing', 'setSelected', 'picked', 'has'].map((k) => [k, (...args) => live.current[k](...args)])))
  const shut = () => setDialog(null)
  const hidden = narrow ? !drawer : s.settings.sidebarHidden
  const Dialog = { quick: QuickAdd, confirm: Confirm, edit: EditItem, settings: SettingsDialog, stats: StatsDialog, shortcuts: Shortcuts, command: CommandMenu }[dialog?.type]
  const Page = { filters: FiltersPage, projects: ProjectsPage, activity: ActivityPage }[route.view] ?? View

  return (
    <Fns.Provider value={fns}><Ctx.Provider value={app}>
      <div className="flex h-full">
        {!hidden && (narrow ? <div className="fixed inset-0 z-40 flex bg-black/35" onClick={(e) => e.target === e.currentTarget && setDrawer(false)}><Sidebar onPick={() => setDrawer(false)} /></div> : <Sidebar />)}
        <main className="relative min-w-0 flex-1">
          {hidden && <button type="button" className="icon-btn absolute top-2.5 left-2.5 z-20" aria-label="Show sidebar" title="Show sidebar (M)" onClick={() => (narrow ? setDrawer(true) : act('Update', ['settings', [], { sidebarHidden: false }]))}><PanelLeft size={16} /></button>}
          <Page key={`${route.view}/${route.id ?? ''}`} />
        </main>
      </div>
      {selected.size > 0 && <SelectionBar />}
      {open && <TaskModal task={open} onClose={() => setTaskId(null)} />}
      {Dialog && <Dialog key={dialog.type + (dialog.item?.id ?? '')} {...dialog} onClose={shut} />}
      {layer === 'app' && <Overlay />}
    </Ctx.Provider></Fns.Provider>
  )
}
