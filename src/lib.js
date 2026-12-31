import { createContext, useCallback, useContext, useRef } from 'react'

export const Ctx = createContext(null)
export const useApp = () => useContext(Ctx)
export const Fns = createContext(null)
export const useFns = () => useContext(Fns)
export function useSteady(fn) {
  const last = useRef(fn)
  last.current = fn
  return useCallback((...args) => last.current(...args), [])
}

export const inDesktop = () => Boolean(window.go?.core?.Store)
const store = () => window.go.core.Store
export const api = new Proxy({}, { get: (_, name) => (...args) => (store()[name] ?? window.go.main.App[name])(...args) })

export const COLORS = {
  berry: '#b8255f', red: '#dc4c3e', orange: '#c77100', yellow: '#b29104', olive: '#949c31', lime: '#65a33a',
  green: '#369307', mint: '#42a393', teal: '#148fad', sky: '#319dc0', blue: '#6988a4', grape: '#4180ff',
  violet: '#692ec2', lavender: '#ca3fee', magenta: '#a4698c', salmon: '#e05095', charcoal: '#808080', taupe: '#8f7a69',
}
export const colorOf = (name) => COLORS[name] ?? COLORS.charcoal

const pad = (n) => String(n).padStart(2, '0')
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const toDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
export const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return iso(d) }
export const addMonths = (s, n) => { const d = toDate(s); return iso(new Date(d.getFullYear(), d.getMonth() + n, 1)) }
export const weekStart = (s, first) => addDays(s, -((toDate(s).getDay() - first + 7) % 7))
export const dayDiff = (a, b) => Math.round((toDate(a) - toDate(b)) / 864e5)
export const nowTime = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}` }
const formats = new Map()
export const fmt = (s, o) => {
  const key = JSON.stringify(o)
  if (!formats.has(key)) formats.set(key, new Intl.DateTimeFormat('en-US', o))
  return formats.get(key).format(toDate(s))
}
export const toMin = (hm) => { const [h, m] = hm.split(':').map(Number); return h * 60 + m }
export const fromMin = (n) => `${pad(Math.floor(n / 60))}:${pad(n % 60)}`

export function dayName(date, today) {
  const n = dayDiff(date, today)
  if (n === 0) return 'Today'
  if (n === 1) return 'Tomorrow'
  if (n === -1) return 'Yesterday'
  if (n > 1 && n < 7) return fmt(date, { weekday: 'long' })
  return fmt(date, { month: 'short', day: 'numeric', ...(date.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }) })
}

export function clock(hm, h24) {
  if (h24) return hm
  const [h, m] = hm.split(':').map(Number)
  return `${h % 12 || 12}${m ? `:${pad(m)}` : ''} ${h < 12 ? 'AM' : 'PM'}`
}

export const span = (n) => [n >= 60 && `${Math.floor(n / 60)}h`, n % 60 && `${n % 60}m`].filter(Boolean).join('\u00a0')

export function dueLabel(due, today, h24, duration) {
  const t = due.time ? ` ${clock(due.time, h24)}${duration ? `, ${span(duration)}` : ''}` : ''
  return dayName(due.date, today) + t
}

export const inToday = (t, today) => t.due?.date <= today || Boolean(t.deadline && t.deadline <= today)
export const plain = (text) => text.replace(/^\* /, '').replace(/\[([^\]]+)\]\((?:\([^\s()]*\)|[^()])+\)/g, '$1').replace(/(\*\*|~~|`)(.+?)\1/g, '$2').replace(/(?<![\w*])\*([^*\s](?:[^*]*[^*\s])?)\*(?![\w*])/g, '$1')

export function dueTone(due, today) {
  const n = dayDiff(due.date, today)
  if (n < 0 || (n === 0 && due.time && due.time < nowTime())) return 'text-late'
  if (n === 0) return 'text-today'
  if (n === 1) return 'text-tomorrow'
  if (n < 7) return 'text-week'
  return 'text-muted'
}

export const reminderLabel = (r, h24) => {
  if (r.at) return `${fmt(r.at.slice(0, 10), { month: 'short', day: 'numeric' })} at ${clock(r.at.slice(11), h24)}`
  if (!r.before) return 'When it starts'
  if (r.before % 1440 === 0) return `${r.before / 1440} day${r.before > 1440 ? 's' : ''} before`
  return `${span(r.before)} before`
}

const PRIORITY_NAMES = ['', 'Priority 1', 'Priority 2', 'Priority 3', 'Priority 4']
export const priorityName = (n) => PRIORITY_NAMES[n]
export const priorityColor = (n) => `var(--p${n})`

const once = (make) => { const seen = new WeakMap(); return (list) => { if (!seen.has(list)) seen.set(list, make(list)); return seen.get(list) } }
export const byId = once((list) => new Map(list.map((x) => [x.id, x])))
export const byName = once((list) => new Map(list.map((x) => [x.name, x])))
export const byParent = once((tasks) => Map.groupBy(tasks, (t) => t.parentId))
export const byProject = once((tasks) => Map.groupBy(tasks, (t) => t.projectId))

export function share(old, next) {
  if (old === next || !old || !next || typeof old !== 'object' || typeof next !== 'object') return next
  const ids = next[0]?.id && byId(old)
  const keys = Object.keys(next)
  let same = keys.length === Object.keys(old).length
  for (const k of keys) {
    next[k] = share(ids ? ids.get(next[k].id) : old[k], next[k])
    if (next[k] !== old[k]) same = false
  }
  return same ? old : next
}

export function patched(old, { state, patch: p }) {
  const fresh = byId(p.tasks), was = byId(old.tasks)
  const pick = (t) => fresh.get(t.id) ?? t
  const tasks = p.tasks.length || p.drop || p.ids.length ? [...old.tasks.slice(0, p.at).map(pick), ...p.ids.map((id) => fresh.get(id) ?? was.get(id)), ...old.tasks.slice(p.at + p.drop).map(pick)] : old.tasks
  const activity = p.activity.length || p.keep < old.activity.length ? [...old.activity.slice(0, p.keep), ...p.activity] : old.activity
  return share(old, { ...state, tasks, activity })
}

export const projectName = (s, id) => (id === 'inbox' ? 'Inbox' : byId(s.projects).get(id)?.name ?? 'Inbox')

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
const dueKey = (t) => (t.due ? `${t.due.date} ${t.due.time || '99'}` : '9999')
export function sortTasks(list, sort, desc) {
  if (!sort) return list
  const by = {
    date: (a, b) => cmp(dueKey(a), dueKey(b)),
    deadline: (a, b) => cmp(a.deadline || '9999', b.deadline || '9999'),
    priority: (a, b) => a.priority - b.priority,
    name: (a, b) => plain(a.content).localeCompare(plain(b.content)),
    added: (a, b) => cmp(a.createdAt, b.createdAt),
  }[sort]
  const out = [...list].sort(by)
  return desc ? out.reverse() : out
}

export function tree(items, parent = '', depth = 0) {
  return items.filter((x) => x.parentId === parent).flatMap((x) => [{ ...x, depth }, ...tree(items, x.id, depth + 1)])
}

export const slug = (name) => name.trim().replace(/\s+/g, '_')
