import { useEffect, useState } from 'react'
import { Activity, CalendarRange, CheckCircle2, Filter, Hash, Inbox, LayoutGrid, Plus, Search, Settings as Cog, Sun, Tag, Trophy, Undo2 } from 'lucide-react'
import { api, COLORS, colorOf, fmt, plain, projectName, tree, useApp } from '../lib'
import { TaskEditor } from './TaskEditor'
import { Modal } from './Modal'
import { Head, Toggle } from './ui'

const Labeled = ({ label, hint, children }) => <label className="block"><span className="mb-1 block text-[13px] font-semibold">{label}</span>{children}{hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}</label>
const Setting = ({ label, hint, children }) => <div className="flex min-h-12 items-center justify-between gap-6 border-b border-line py-2 max-sm:gap-3"><div><p>{label}</p>{hint && <p className="text-xs text-muted">{hint}</p>}</div>{children}</div>

export function QuickAdd({ defaults, onClose }) {
  return <Modal layer="dialog" label="Add task" onClose={onClose} className="mx-auto mt-[16vh] w-[min(580px,94vw)] overflow-visible bg-transparent shadow-none"><TaskEditor className="border-0 shadow-pop" once defaults={defaults} onClose={onClose} /></Modal>
}

export function Confirm({ title, body, yes, run, onClose }) {
  return (
    <Modal layer="dialog" label={title} onClose={onClose} className="m-auto w-[min(420px,92vw)]">
      <div className="p-5"><h2 className="text-base font-bold">{title}</h2><p className="mt-2 text-soft">{body}</p>
        <div className="mt-5 flex justify-end gap-2"><button type="button" className="btn-plain" onClick={onClose}>Cancel</button><button type="button" data-autofocus className="btn-main" onClick={() => { onClose(); run() }}>{yes}</button></div>
      </div>
    </Modal>
  )
}

export function EditItem({ kind, item, onClose }) {
  const { s, act, go } = useApp()
  const [f, setF] = useState({ name: '', color: 'charcoal', favorite: false, parentId: '', description: '', query: '', projectId: '', ...item })
  const [check, setCheck] = useState(null)
  const set = (p) => setF({ ...f, ...p })
  useEffect(() => {
    if (kind !== 'filter' || !f.query.trim()) return
    let live = true
    api.RunFilter(f.query, false).then((r) => { const n = new Set(r.flatMap((l) => l.ids)).size; if (live) setCheck({ text: `Matches ${n} task${n === 1 ? '' : 's'} right now.` }) }, (e) => live && setCheck({ bad: true, text: `${String(e).replace(/^Error: /, '')}. Try: p1 & tomorrow` }))
    return () => { live = false }
  }, [kind, f.query])
  const save = async (e) => {
    e.preventDefault()
    const keys = { project: ['name', 'color', 'favorite', 'parentId', 'description'], section: ['name', 'projectId'], label: ['name', 'color', 'favorite'], filter: ['name', 'query', 'color', 'favorite'] }[kind]
    const patch = Object.fromEntries(keys.map((k) => [k, f[k]]))
    const r = await (item.id ? act('Update', [kind, [item.id], patch]) : act('Add', [kind, patch]))
    if (!r) return
    onClose()
    if (!item.id && kind !== 'section') go(kind, r.id)
  }
  const within = (id) => { for (let p = id; p; p = s.projects.find((x) => x.id === p)?.parentId) if (p === item.id) return true; return false }
  const title = `${item.id ? 'Edit' : 'Add'} ${kind}`
  return (
    <Modal layer="dialog" label={title} onClose={onClose} className="m-auto w-[min(460px,92vw)]">
      <Head title={title} onClose={onClose} />
      <form onSubmit={save} className="space-y-4 p-5">
        <Labeled label="Name"><input data-autofocus className="field" maxLength={120} value={f.name} onChange={(e) => set({ name: e.target.value })} /></Labeled>
        {kind === 'filter' && <Labeled label="Query" hint={(f.query.trim() && check?.text) || 'Combine with & | ! and brackets. Try: (today | overdue) & p1, #Work & no date, 7 days & @email'}><input className="field" value={f.query} onChange={(e) => set({ query: e.target.value })} /></Labeled>}
        {kind === 'project' && <Labeled label="Description"><input className="field" value={f.description} onChange={(e) => set({ description: e.target.value })} /></Labeled>}
        {kind !== 'section' && (
          <fieldset><legend className="mb-1.5 text-[13px] font-semibold">Color</legend>
            <div className="flex flex-wrap gap-1.5">{Object.entries(COLORS).map(([n, c]) => <button type="button" key={n} aria-label={n} title={n} aria-pressed={f.color === n} onClick={() => set({ color: n })} className="size-7 rounded-full border-[3px] border-raised aria-pressed:outline-2 aria-pressed:outline-ink" style={{ background: c }} />)}</div>
          </fieldset>
        )}
        {kind === 'project' && <Labeled label="Parent project"><select className="field" value={f.parentId} onChange={(e) => set({ parentId: e.target.value })}><option value="">None</option>{tree(s.projects.filter((p) => !p.archived)).filter((p) => !item.id || !within(p.id)).map((p) => <option key={p.id} value={p.id}>{'\u00a0\u00a0'.repeat(p.depth)}{p.name}</option>)}</select></Labeled>}
        {kind !== 'section' && <div className="flex items-center gap-2.5"><Toggle label="Add to favorites" checked={f.favorite} onChange={(favorite) => set({ favorite })} />Add to favorites</div>}
        <div className="flex justify-end gap-2 pt-1"><button type="button" className="btn-plain" onClick={onClose}>Cancel</button><button className="btn-main" disabled={!f.name.trim() || (kind === 'filter' && (!f.query.trim() || check?.bad))}>{item.id ? 'Save' : `Add ${kind}`}</button></div>
      </form>
    </Modal>
  )
}

const THEMES = [['system', 'Match Windows', '#ffffff', '#1e1e1e'], ['light', 'Light', '#fcfaf8', '#cf3f31'], ['dark', 'Dark', '#1e1e1e', '#d14a3c'], ['midnight', 'Midnight', '#141a24', '#3d72c4'], ['kale', 'Kale', '#f5f8f2', '#4a7a35'], ['blueberry', 'Blueberry', '#f4f8fc', '#2a67b0'], ['lavender', 'Lavender', '#f9f6fc', '#7c4bb3'], ['tangerine', 'Tangerine', '#fef8f0', '#b85c00'], ['catppuccin-latte', 'Catppuccin Latte', '#eff1f5', '#8839ef'], ['catppuccin-frappe', 'Catppuccin Frappé', '#303446', '#ca9ee6'], ['catppuccin-macchiato', 'Catppuccin Macchiato', '#24273a', '#c6a0f6'], ['catppuccin-mocha', 'Catppuccin Mocha', '#1e1e2e', '#cba6f7'], ['rose-pine', 'Rosé Pine', '#191724', '#ebbcba'], ['rose-pine-moon', 'Rosé Pine Moon', '#232136', '#ea9a97'], ['rose-pine-dawn', 'Rosé Pine Dawn', '#faf4ed', '#a8586e']]
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

function Num({ value, onSave, label }) {
  const [v, setV] = useState(value)
  return <input type="number" min="0" max="999" aria-label={label} className="field w-24" value={v} onChange={(e) => setV(e.target.value)} onBlur={() => { const n = Math.min(999, Math.max(0, Math.round(Number(v)) || 0)); setV(n); if (n !== value) onSave(n) }} />
}

export function SettingsDialog({ onClose, tab: first = 'General' }) {
  const { s, act, notify, ask } = useApp()
  const [tab, setTab] = useState(first)
  const [name, setName] = useState(s.settings.name)
  const c = s.settings
  const set = (p) => act('Update', ['settings', [], p])
  const pick = (key, label, opts, num) => <select aria-label={label} className="field w-44" value={c[key]} onChange={(e) => set({ [key]: num ? Number(e.target.value) : e.target.value })}>{opts.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>
  const save = async () => { try { const p = await api.ExportBackup(); if (p) notify(`Backup saved to ${p}`) } catch (e) { notify(`Couldn't save the backup: ${e}`, { error: true }) } }
  const load = async () => {
    try {
      const p = await api.PickBackup()
      if (p) ask({ title: 'Replace everything with this backup?', body: 'Your current tasks, projects and settings will be swapped for the ones in the file. You can undo it straight after, and a copy of what you have now is kept with your backups.', yes: 'Replace', run: () => act('Import', [p], 'Backup restored') })
    } catch (e) { notify(`${e}`, { error: true }) }
  }
  const body = {
    General: () => <>
      <Setting label="Your name"><input aria-label="Your name" className="field w-44" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name !== c.name && set({ name })} /></Setting>
      <Setting label="Open on">{pick('home', 'Open on', [['today', 'Today'], ['inbox', 'Inbox'], ['upcoming', 'Upcoming'], ['filters', 'Filters & Labels'], ...s.projects.filter((p) => !p.archived).map((p) => [`project/${p.id}`, p.name])])}</Setting>
      <Setting label="Week starts on">{pick('weekStart', 'Week starts on', DAYS.map((d, i) => [i, d]), true)}</Setting>
      <Setting label="24-hour time"><Toggle label="24-hour time" checked={c.time24} onChange={(time24) => set({ time24 })} /></Setting>
      <Setting label="Day before month" hint={`When you type 10/5, it means ${c.dmy ? '10 May' : 'October 5'}.`}><Toggle label="Day before month" checked={c.dmy} onChange={(dmy) => set({ dmy })} /></Setting>
    </>,
    Theme: () => (
      <div className="grid grid-cols-2 gap-3 pt-3 sm:grid-cols-3">
        {THEMES.map(([v, n, a, b]) => <button type="button" key={v} aria-pressed={c.theme === v} onClick={() => set({ theme: v })} className="overflow-hidden rounded-[8px] border border-line text-left aria-pressed:outline-2 aria-pressed:outline-accent"><span className="block h-12" style={{ background: `linear-gradient(100deg, ${a} 62%, ${b} 62%)` }} /><span className="block px-2.5 py-1.5 text-[13px]">{n}</span></button>)}
      </div>
    ),
    Productivity: () => <>
      <Setting label="Karma" hint="Points for adding and finishing tasks, and for hitting goals."><Toggle label="Karma" checked={c.karma} onChange={(karma) => set({ karma })} /></Setting>
      <Setting label="Daily goal" hint="0 turns it off."><Num key={`d${c.dailyGoal}`} label="Daily goal" value={c.dailyGoal} onSave={(dailyGoal) => set({ dailyGoal })} /></Setting>
      <Setting label="Weekly goal" hint="0 turns it off."><Num key={`w${c.weeklyGoal}`} label="Weekly goal" value={c.weeklyGoal} onSave={(weeklyGoal) => set({ weeklyGoal })} /></Setting>
      <Setting label="Days off" hint="Missing your goal on these days won't break a streak."><div className="flex gap-1">{DAYS.map((d, i) => <button type="button" key={d} aria-label={d} aria-pressed={c.daysOff.includes(i)} className="size-8 rounded-full border border-line text-xs aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-on-accent" onClick={() => set({ daysOff: c.daysOff.includes(i) ? c.daysOff.filter((x) => x !== i) : [...c.daysOff, i] })}>{d[0]}</button>)}</div></Setting>
      <Setting label="Vacation mode" hint="Keeps your streaks and karma while you're away."><Toggle label="Vacation mode" checked={c.vacation} onChange={(vacation) => set({ vacation })} /></Setting>
    </>,
    Reminders: () => <>
      <Setting label="Windows notifications" hint="Any you missed in the last 24 hours show up when you start the app."><Toggle label="Windows notifications" checked={c.notify} onChange={(notify) => set({ notify })} /></Setting>
      <Setting label="Automatic reminder" hint="For tasks that have a time and no reminder of their own.">{pick('autoReminder', 'Automatic reminder', [[-1, 'Off'], [0, 'When it starts'], [5, '5 minutes before'], [10, '10 minutes before'], [30, '30 minutes before'], [60, '1 hour before'], [1440, '1 day before']], true)}</Setting>
      <Setting label="Keep running when closed" hint="Closing the window hides it, so reminders still arrive. Ctrl Alt Space opens Add task from any app. To stop it, choose Quit in the menu at the top left."><Toggle label="Keep running when closed" checked={c.background} onChange={async (background) => { if (await set({ background }) && !(await api.ApplyBackground())) notify('Another app already uses Ctrl Alt Space, so the shortcut is off. Closing to the background still works.') }} /></Setting>
    </>,
    Backup: () => <>
      <Setting label="Automatic backups" hint="A copy is saved each day the app runs, and the last 14 are kept. To go back to one, use Choose file below. It opens in the folder where they are." />
      <Setting label="Save a backup" hint="One JSON file with your tasks, projects, history and settings."><button type="button" className="btn-plain" onClick={save}>Save backup</button></Setting>
      <Setting label="Restore a backup" hint="Replaces what you have now."><button type="button" className="btn-plain" onClick={load}>Choose file</button></Setting>
    </>,
  }[tab]
  return (
    <Modal layer="dialog" label="Settings" onClose={onClose} className="m-auto h-[min(600px,90vh)] w-[min(780px,94vw)] overflow-hidden">
      <div className="flex h-full flex-col sm:flex-row">
        <div role="tablist" aria-label="Settings" className="flex shrink-0 overflow-x-auto bg-side p-3 sm:block sm:w-44">
          <h2 className="px-2 pb-3 font-bold max-sm:hidden">Settings</h2>
          {['General', 'Theme', 'Productivity', 'Reminders', 'Backup'].map((t) => <button type="button" role="tab" key={t} aria-selected={tab === t} data-autofocus={tab === t ? '' : undefined} className="menu-row aria-selected:bg-accent-bg aria-selected:text-accent-ink" onClick={() => setTab(t)}>{t}</button>)}
        </div>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col"><Head title={tab} onClose={onClose} /><div role="tabpanel" className="flex-1 overflow-y-auto px-5 pb-5">{body()}</div></div>
      </div>
    </Modal>
  )
}

function Bars({ data, goal, label }) {
  const top = Math.max(goal, ...data.map((d) => d.count), 1)
  return (
    <div className="space-y-1.5">
      {data.map((d) => (
        <div key={d.date} className="flex items-center gap-3 text-[13px]">
          <span className="w-20 shrink-0 text-muted">{label(d.date)}</span>
          <div className="relative h-4 flex-1">
            <div className="h-full rounded-r-[4px]" style={{ width: `${(d.count / top) * 100}%`, background: goal && d.count >= goal ? 'var(--today)' : 'var(--accent)' }} />
            {goal > 0 && <i className="absolute -inset-y-0.5 w-px bg-muted" style={{ left: `${(goal / top) * 100}%` }} />}
          </div>
          <span className="w-6 text-right tabular-nums">{d.count}</span>
        </div>
      ))}
    </div>
  )
}

export function StatsDialog({ onClose }) {
  const { stats: x, s, open, go } = useApp()
  const c = s.settings
  const [tab, setTab] = useState('Daily')
  const daily = tab === 'Daily'
  const goal = daily ? c.dailyGoal : c.weeklyGoal
  const done = daily ? x.today : x.week
  const [streak, best, unit] = daily ? [x.dayStreak, x.bestStreak, 'day'] : [x.weekStreak, x.bestWeeks, 'week']
  const many = (n) => `${n} ${unit}${n === 1 ? '' : 's'}`
  return (
    <Modal layer="dialog" label="Productivity" onClose={onClose} className="m-auto max-h-[92vh] w-[min(460px,94vw)] overflow-y-auto">
      <Head title="Productivity" onClose={onClose} />
      <div className="p-5">
        <p className="text-soft">{x.total} task{x.total === 1 ? '' : 's'} completed so far. <button type="button" className="text-accent-ink hover:underline" onClick={() => { onClose(); go('activity') }}>See them all</button></p>
        <div role="tablist" className="mt-4 flex border-b border-line">{['Daily', 'Weekly', ...(c.karma ? ['Karma'] : [])].map((t) => <button type="button" role="tab" key={t} aria-selected={tab === t} className="-mb-px border-b-2 border-transparent px-3 py-1.5 text-[13px] text-muted aria-selected:border-accent aria-selected:font-semibold aria-selected:text-ink" onClick={() => setTab(t)}>{t}</button>)}</div>
        {tab === 'Karma' ? (
          <div className="pt-4">
            <p className="text-lg font-bold">{x.level}</p>
            <p className="text-[13px] text-muted">{x.karma.toLocaleString()} karma{x.nextLevel && `, ${(x.nextAt - x.karma).toLocaleString()} to go until ${x.nextLevel}`}</p>
            {x.nextLevel && <div className="mt-2 h-2 rounded-full bg-hover"><div className="h-full rounded-full bg-accent" style={{ width: `${((x.karma - x.levelFrom) / (x.nextAt - x.levelFrom)) * 100}%` }} /></div>}
            <table className="mt-5 w-full text-[13px]"><caption className="pb-1 text-left font-semibold">Last 7 days</caption><tbody>{x.days.map((d) => <tr key={d.date} className="border-b border-line"><td className="py-1.5 text-muted">{fmt(d.date, { weekday: 'long' })}</td><td className="text-right tabular-nums">{d.karma > 0 ? '+' : ''}{d.karma}</td></tr>)}</tbody></table>
          </div>
        ) : (
          <div className="pt-4">
            <div className="flex items-center gap-4">
              <svg viewBox="0 0 36 36" className="size-16 shrink-0 -rotate-90" aria-hidden><circle cx="18" cy="18" r="15" fill="none" stroke="var(--line)" strokeWidth="4" /><circle cx="18" cy="18" r="15" fill="none" stroke={goal && done >= goal ? 'var(--today)' : 'var(--accent)'} strokeWidth="4" pathLength="100" strokeDasharray={`${goal ? Math.min(100, (done / goal) * 100) : 0} 100`} /></svg>
              <div><p className="text-lg font-bold">{goal ? `${done} of ${goal} tasks` : `${done} tasks`}</p>
                <p className="text-[13px] text-muted">{streak ? `${many(streak)} in a row. Your best is ${many(best)}.` : best ? `No streak right now. Your best is ${many(best)}.` : 'Hit your goal to start a streak.'}</p>
                <button type="button" className="text-[13px] text-accent-ink hover:underline" onClick={() => open({ type: 'settings', tab: 'Productivity' })}>Change goal</button></div>
            </div>
            <h3 className="mt-6 mb-2 text-[13px] font-semibold">{daily ? 'Last 7 days' : 'Last 6 weeks'}</h3>
            <Bars data={daily ? x.days : x.weeks} goal={goal} label={(d) => (daily ? fmt(d, { weekday: 'short', day: 'numeric' }) : fmt(d, { month: 'short', day: 'numeric' }))} />
          </div>
        )}
      </div>
    </Modal>
  )
}

const KEYS = [
  ['General', [['Q', 'Add a task'], ['Ctrl Alt Space', 'Add a task from any app, if turned on in Settings'], ['Ctrl K, / or F', 'Search and commands'], ['Ctrl Z', 'Undo'], ['M', 'Show or hide the sidebar'], ['?', 'This list'], ['Alt ← / Alt →', 'Back and forward']]],
  ['Go to', [['H', 'Home view'], ['G then I', 'Inbox'], ['G then T', 'Today'], ['G then U', 'Upcoming'], ['G then V', 'Filters & Labels'], ['G then A', 'Activity'], ['O then S', 'Settings'], ['O then P', 'Productivity']]],
  ['In a list', [['J / K or ↓ / ↑', 'Next and previous task'], ['A', 'Add a task to this list'], ['S', 'Add a section'], ['Shift V', 'Switch list, board and calendar'], ['X', 'Select the task'], ['Ctrl click', 'Select several'], ['Shift click', 'Select a range']]],
  ['With a task focused', [['Enter', 'Open'], ['Ctrl E or Alt click', 'Edit in place'], ['E', 'Complete'], ['T', 'Set a date'], ['Shift T', 'Remove the date'], ['1 2 3 4', 'Set priority'], ['Y', 'Priority menu'], ['L', 'Labels'], ['V', 'Move to'], ['.', 'More actions'], ['Ctrl ]', 'Make it a sub-task'], ['Ctrl [', 'Move it out a level'], ['Alt ↑ / Alt ↓', 'Move it up or down'], ['Delete', 'Delete']]],
  ['While typing a task', [['p1 to p4', 'Priority'], ['#name', 'Project'], ['/name', 'Section'], ['@name', 'Label'], ['tomorrow 5pm', 'Date and time'], ['every other fri', 'Repeat'], ['5pm for 45min', 'Duration'], ['{jan 30}', 'Deadline'], ['!30 min before', 'Reminder'], ['* at the start', 'No checkbox']]],
]

export function Shortcuts({ onClose }) {
  return (
    <Modal layer="dialog" label="Keyboard shortcuts" onClose={onClose} className="m-auto max-h-[88vh] w-[min(760px,94vw)] overflow-y-auto">
      <Head title="Keyboard shortcuts" onClose={onClose} />
      <div className="columns-1 gap-8 p-5 sm:columns-2">
        {KEYS.map(([t, rows]) => <section key={t} className="mb-6 break-inside-avoid"><h3 className="mb-1.5 font-bold">{t}</h3><dl>{rows.map(([k, d]) => <div key={k} className="flex justify-between gap-4 border-b border-line py-1.5 text-[13px]"><dd>{d}</dd><dt className="text-right whitespace-nowrap text-muted">{k}</dt></div>)}</dl></section>)}
      </div>
    </Modal>
  )
}

function snippet(t, words) {
  const text = [t.description, ...t.comments.map((c) => c.text), t.labels.map((l) => `@${l}`).join(' ')].find((x) => words.some((w) => x.toLowerCase().includes(w))) ?? ''
  const at = Math.max(0, text.toLowerCase().indexOf(words.find((w) => text.toLowerCase().includes(w)) ?? '') - 15)
  return `${at ? '…' : ''}${text.slice(at, at + 45)}`
}

export function CommandMenu({ onClose }) {
  const { s, go, open, openTask, act, newTask, undo } = useApp()
  const [q, setQ] = useState('')
  const [at, setAt] = useState(0)
  const words = q.trim().toLowerCase().split(/\s+/)
  const hit = (...text) => words.every((w) => text.join(' ').toLowerCase().includes(w))
  const nav = (n, view, icon, id) => ({ n, icon, run: () => { openTask(null); go(view, id) } })
  const places = [
    nav('Today', 'today', Sun), nav('Inbox', 'inbox', Inbox, 'inbox'), nav('Upcoming', 'upcoming', CalendarRange), nav('Filters & Labels', 'filters', LayoutGrid), nav('Activity', 'activity', Activity),
    ...s.projects.map((p) => ({ ...nav(p.name, 'project', Hash, p.id), color: colorOf(p.color), sub: p.archived ? 'Archived' : '' })),
    ...s.filters.map((f) => ({ ...nav(f.name, 'filter', Filter, f.id), color: colorOf(f.color) })), ...s.labels.map((l) => ({ ...nav(l.name, 'label', Tag, l.id), color: colorOf(l.color) })),
  ]
  const commands = [
    { n: 'Add task', icon: Plus, run: () => newTask(), stay: true }, { n: 'Add project', icon: Plus, run: () => open({ type: 'edit', kind: 'project', item: {} }), stay: true }, { n: 'Add filter', icon: Plus, run: () => open({ type: 'edit', kind: 'filter', item: {} }), stay: true },
    { n: 'Productivity', icon: Trophy, run: () => open({ type: 'stats' }), stay: true }, { n: 'Settings', icon: Cog, run: () => open({ type: 'settings' }), stay: true },
    { n: 'Undo the last change', icon: Undo2, run: undo }, { n: 'Change theme', icon: Cog, run: () => open({ type: 'settings', tab: 'Theme' }), stay: true }, { n: 'Backup and restore', icon: Cog, run: () => open({ type: 'settings', tab: 'Backup' }), stay: true },
    ...THEMES.map(([v, n]) => ({ n: `Theme: ${n}`, icon: Cog, only: true, run: () => act('Update', ['settings', [], { theme: v }]) })),
  ]
  const tasks = q.trim() ? s.tasks.filter((t) => hit(t.content, t.description, t.labels.map((l) => `@${l}`).join(' '), ...t.comments.map((c) => c.text))).sort((a, b) => a.done - b.done).slice(0, 30).map((t) => ({ n: plain(t.content), icon: t.done ? CheckCircle2 : Search, sub: hit(t.content) ? (t.done ? 'Completed' : projectName(s, t.projectId)) : snippet(t, words), run: () => openTask(t.id) })) : []
  const groups = [['Tasks', tasks], ['Go to', places.filter((p) => hit(p.n)).slice(0, q.trim() ? 12 : 5)], ['Commands', commands.filter((c) => hit(c.n) && (q.trim() || !c.only))]].filter(([, l]) => l.length)
  const flat = groups.flatMap(([, l]) => l)
  const run = (x) => { if (!x.stay) onClose(); x.run() }
  const keys = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt((at + (e.key === 'ArrowDown' ? 1 : -1) + flat.length) % (flat.length || 1)) }
    if (e.key === 'Enter' && flat[at]) { e.preventDefault(); run(flat[at]) }
  }
  useEffect(() => { document.querySelector('[data-at="1"]')?.scrollIntoView({ block: 'nearest' }) }, [at])
  return (
    <Modal layer="dialog" label="Search" onClose={onClose} className="mx-auto mt-[12vh] w-[min(600px,94vw)] overflow-hidden">
      <div className="flex items-center gap-2.5 border-b border-line px-4"><Search size={18} className="text-muted" /><input data-autofocus role="combobox" aria-expanded="true" aria-controls="results" aria-label="Search or type a command" className="h-12 flex-1 bg-transparent text-[15px]" placeholder="Search or type a command" value={q} onChange={(e) => { setQ(e.target.value); setAt(0) }} onKeyDown={keys} /></div>
      <div id="results" role="listbox" className="max-h-[52vh] overflow-y-auto p-2">
        {groups.map(([title, list]) => <div key={title} className="mb-1"><p className="px-2 py-1 text-xs font-semibold text-muted">{title}</p>
          {list.map((x) => { const i = flat.indexOf(x); return <button type="button" role="option" aria-selected={i === at} data-at={i === at ? 1 : 0} tabIndex={-1} key={i} className={`menu-row ${i === at ? 'bg-hover' : 'hover:bg-transparent'}`} onMouseMove={() => i !== at && setAt(i)} onClick={() => run(x)}><x.icon size={16} color={x.color} className="shrink-0" /><span className="flex-1 truncate">{x.n}</span>{x.sub && <span className="text-xs text-muted">{x.sub}</span>}</button> })}</div>)}
        {!flat.length && <p className="p-6 text-center text-muted">Nothing matches "{q}".</p>}
      </div>
    </Modal>
  )
}
