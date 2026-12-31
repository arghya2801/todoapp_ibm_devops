import { useDeferredValue, useEffect, useRef, useState } from 'react'
import { Archive, CalendarDays, CalendarRange, ChevronDown, ChevronLeft, ChevronRight, Copy, Filter, Inbox, Kanban, List, MoreHorizontal, Pencil, Plus, Rows3, SlidersHorizontal, Star, Tag, Trash2 } from 'lucide-react'
import { addDays, api, byProject, colorOf, dayDiff, dayName, fmt, inToday, priorityName, projectName, sortTasks, toDate, useApp, weekStart } from '../lib'
import { dragSource, dropTarget } from '../drag'
import { Calendar } from '../Components/Calendar'
import { TaskEditor } from '../Components/TaskEditor'
import { TaskCard, TaskItem } from '../Components/TaskItem'
import { Dropdown, Line, Pie, Row, TodayIcon, Toggle } from '../Components/ui'

const OPTS = { layout: 'list', group: '', sort: '', desc: false, showDone: false, priority: 0, label: '' }

function flatten(tasks) {
  const ids = new Set(tasks.map((t) => t.id))
  const kids = Map.groupBy(tasks, (t) => (ids.has(t.parentId) ? t.parentId : ''))
  const walk = (key, depth) => (kids.get(key) ?? []).flatMap((t) => [{ t, depth, hasKids: kids.has(t.id) }, ...(t.collapsed ? [] : walk(t.id, depth + 1))])
  return walk('', 0)
}

function groupBy(s, today, tasks, by) {
  const make = (key, title, list, dest) => ({ key, title, tasks: list, dest })
  if (by === 'priority') return [1, 2, 3, 4].map((n) => make(`p${n}`, priorityName(n), tasks.filter((t) => t.priority === n), { priority: n }))
  if (by === 'label') {
    return [...s.labels.map((l) => make(l.id, l.name, tasks.filter((t) => t.labels.includes(l.name)), { label: l.name })), make('none', 'No label', tasks.filter((t) => !t.labels.length), { label: '' })]
  }
  if (by === 'project') {
    return [{ id: 'inbox', name: 'Inbox' }, ...s.projects].map((p) => make(p.id, p.name, tasks.filter((t) => t.projectId === p.id), { projectId: p.id, sectionId: '' }))
  }
  const days = [...new Set(tasks.map((t) => t.due?.date ?? ''))].sort((a, b) => (a || '9').localeCompare(b || '9'))
  return days.map((d) => make(d || 'none', d ? dayName(d, today) : 'No date', tasks.filter((t) => (t.due?.date ?? '') === d), d ? { date: d } : { noDate: true }))
}

function destDefaults(d) {
  if (!d) return {}
  if (d.date) return { due: { date: d.date, time: '', text: '', rule: null } }
  if (d.priority) return { priority: d.priority }
  if (d.label) return { labels: [d.label] }
  if (d.projectId) return { projectId: d.projectId, sectionId: d.sectionId }
  return {}
}

function useDrop(sorted) {
  const { act, notify, today, s } = useApp()
  return (group) => async (ids, zone, target) => {
    const d = group.dest
    const here = ids.every((id) => group.tasks.some((t) => t.id === id))
    if (target && ids.includes(target.id)) return
    const rel = target && zone !== 'child' ? { [zone === 'before' ? 'beforeId' : 'afterId']: target.id } : {}
    if (here && zone !== 'child' && sorted) return notify('This view is sorted. Set Sort by to Manual to reorder.')
    const clock = (t) => (d?.date && t.due?.date === d.date && t.due.time) || ''
    if (here && target && group.tasks.some((t) => ids.includes(t.id) && clock(t) !== clock(target))) return notify('Tasks with a time are kept in time order')
    if (here && !group.nested && zone !== 'child') return target && act('Move', ['task', ids, { ...rel, keep: true }])
    const beside = (up) => group.tasks.some((t) => t.id === up) || ids.every((id) => s.tasks.find((t) => t.id === id)?.parentId === up)
    if (d?.projectId) {
      const parentId = zone === 'child' ? target.id : group.nested && target && beside(target.parentId) ? target.parentId : ''
      return act('Move', ['task', ids, { projectId: d.projectId, sectionId: d.sectionId, parentId, ...rel }])
    }
    if (d?.date) return act('Reschedule', [ids, d.date, ''], `Moved to ${dayName(d.date, today)}`)
    if (d?.noDate) return act('Update', ['task', ids, { due: null, duration: 0 }])
    if (d?.priority) return act('Update', ['task', ids, { priority: d.priority }])
    if (d?.label) return act('SetLabels', [ids, [d.label], []])
    if (d && 'label' in d) return act('Update', ['task', ids, { labels: [] }], 'Labels removed')
  }
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
function tally(tasks) {
  const done = tasks.filter((t) => t.done).length
  return [tasks.length - done && plural(tasks.length - done, 'open task'), done && plural(done, 'completed task')].filter(Boolean).join(' and ')
}

function SectionMenu({ section }) {
  const { act, ask, s } = useApp()
  const inside = s.tasks.filter((t) => t.sectionId === section.id)
  const { open } = useApp()
  return (
    <Dropdown button={(b) => <button type="button" className="icon-btn" aria-label={`Actions for ${section.name}`} {...b}><MoreHorizontal size={17} /></button>}>
      {(close) => <>
        <Row icon={Pencil} onClick={() => { close(); open({ type: 'edit', kind: 'section', item: section }) }}>Edit section</Row>
        <Row icon={Copy} onClick={() => { close(); act('Duplicate', ['section', section.id]) }}>Duplicate</Row>
        <Line />
        <Row icon={Trash2} danger onClick={() => { close(); ask({ title: `Delete ${section.name}?`, body: inside.length ? `This also deletes ${tally(inside)}.` : 'It has no tasks.', yes: 'Delete section', run: () => act('Remove', ['section', [section.id]], 'Section deleted') }) }}>Delete section</Row>
      </>}
    </Dropdown>
  )
}

function AddSection({ projectId, afterId, shown }) {
  const { act } = useApp()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const add = async (e) => {
    e.preventDefault()
    const r = await act('Add', ['section', { name, projectId }])
    if (!r) return
    if (afterId) await act('Move', ['section', [r.id], { afterId }])
    setName('')
    setOpen(false)
  }
  if (!open) {
    return (
      <button type="button" data-add-section className={`group flex w-full items-center gap-2 py-0.5 text-xs font-semibold ${shown ? 'text-muted hover:text-accent-ink [&>i]:bg-line hover:[&>i]:bg-accent' : 'text-accent-ink opacity-0 hover:opacity-100 focus-visible:opacity-100'}`} onClick={() => setOpen(true)}>
        <i className="h-px flex-1 bg-accent" />Add section<i className="h-px flex-1 bg-accent" />
      </button>
    )
  }
  return (
    <form className="flex gap-2 py-2" onSubmit={add} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') setOpen(false) }}>
      <input autoFocus className="field" placeholder="Name this section" aria-label="Section name" value={name} onChange={(e) => setName(e.target.value)} />
      <button className="btn-main" disabled={!name.trim()}>Add section</button>
      <button type="button" className="btn-plain" onClick={() => setOpen(false)}>Cancel</button>
    </form>
  )
}

function AddTask({ defaults, first }) {
  const [open, setOpen] = useState(false)
  if (open) return <TaskEditor className="my-2" defaults={defaults} onClose={() => setOpen(false)} />
  return (
    <button type="button" data-add-task={first ? '' : undefined} className="group/add flex w-full items-center gap-2 py-[5px] text-muted hover:text-accent-ink" onClick={() => setOpen(true)}>
      <span className="grid size-[15px] place-items-center rounded-[4px] text-accent-ink group-hover/add:bg-accent group-hover/add:text-on-accent"><Plus size={14} /></span>Add task
    </button>
  )
}

function ListGroup({ group, view, first, last, drop, cap }) {
  const { act, s, openMenu } = useApp()
  const [shut, setShut] = useState(false)
  const closed = group.section ? group.section.collapsed : shut
  const toggle = () => (group.section ? act('Update', ['section', [group.section.id], { collapsed: !closed }]) : setShut(!shut))
  const rows = group.nested ? flatten(group.tasks) : group.tasks.map((t) => ({ t, depth: 0 }))
  const sec = group.section
  const open = group.tasks.filter((t) => !t.done).length
  const line = group.day ? 'after:top-0 pt-1' : 'after:bottom-0'
  const secDrop = (ids, zone, kind) => (kind === 'section' ? act('Move', ['section', ids, { [zone === 'before' ? 'beforeId' : 'afterId']: sec.id }]) : drop(ids, 'in'))
  return (
    <section className={view.sections ? '' : 'mb-3'} data-date={group.dest?.date}>
      {group.title && (
        <header {...(sec ? dragSource('section', [sec.id]) : {})} {...(sec ? dropTarget('task section', secDrop) : group.dest ? dropTarget('task', drop, 'in') : {})}
          className={`group/row sticky top-0 z-10 mb-0.5 -ml-11 flex min-h-7 items-center gap-1.5 bg-bg pl-11 after:absolute after:right-0 after:left-11 after:h-px after:bg-line ${line}`}>
          <button type="button" aria-label={closed ? `Show ${group.title}` : `Hide ${group.title}`} aria-expanded={!closed} className="relative -ml-[22px] rounded text-muted after:absolute after:-inset-1.5 hover:text-ink" onClick={toggle}><ChevronDown size={16} className={closed ? '-rotate-90' : ''} /></button>
          {group.day ? <h2 aria-label={group.title} className="flex items-baseline gap-2"><span className="text-[20px] leading-6 font-bold tabular-nums">{toDate(group.day).getDate()}</span><span className="font-semibold text-soft">{group.label}</span></h2>
            : <h2 className={`truncate font-semibold ${sec ? 'text-accent-ink' : group.overdue ? 'text-late' : ''}`}>{group.title}</h2>}
          <span className={`text-xs text-muted ${group.day ? 'pt-1' : ''}`}>{open || ''}</span>
          <span className="flex-1" />
          {group.overdue && <button type="button" className="px-1 text-[13px] text-accent-ink hover:underline" onClick={(e) => openMenu('due', group.tasks.map((t) => t.id), e.currentTarget)}>Reschedule</button>}
          {sec && <SectionMenu section={sec} />}
        </header>
      )}
      {!closed && <>
        {rows.slice(0, cap).map(({ t, depth, hasKids }) => {
          const onDrop = (ids, zone) => drop(ids, zone, t)
          onDrop.mode = group.nested ? 'tree' : 'y'
          return <TaskItem key={t.id} task={t} depth={depth} hasKids={hasKids} showProject={view.showProject} hideDate={group.dest?.date} onDropTask={group.dest || !group.overdue ? onDrop : undefined} />
        })}
        {!group.overdue && view.canAdd && <AddTask defaults={{ ...view.defaults, ...destDefaults(group.dest) }} first={first} />}
      </>}
      {view.sections && s.projects && <AddSection projectId={view.projectId} afterId={sec?.id} shown={last} />}
    </section>
  )
}

function Board({ groups, view, dropFor, cap }) {
  const { act } = useApp()
  return (
    <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto px-4 pb-3 sm:pl-11">
      {groups.map((g, i) => {
        const drop = dropFor(g)
        const sec = g.section
        const headDrop = (ids, zone, kind) => (kind === 'section' ? act('Move', ['section', ids, { [zone === 'before' ? 'beforeId' : 'afterId']: sec.id }]) : drop(ids, 'in'))
        headDrop.mode = 'x'
        return (
          <section key={g.key} className="flex max-h-full w-[248px] shrink-0 flex-col rounded-[10px]" {...(g.dest ? dropTarget('task', (ids) => drop(ids, 'in'), 'in') : {})}>
            <header className="flex min-h-7 items-center gap-2" {...(sec ? { ...dragSource('section', [sec.id]), ...dropTarget('task section', headDrop) } : {})}>
              <h2 className={`truncate font-semibold ${sec ? 'text-accent-ink' : ''}`}>{g.title || 'No section'}</h2>
              <span className="flex-1 text-muted">{(g.count ?? g.tasks.filter((t) => !t.done).length) || ''}</span>
              {sec && <SectionMenu section={sec} />}
            </header>
            <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-0.5">
              {g.tasks.slice(0, cap).map((t) => <TaskCard key={t.id} task={t} showProject={view.showProject} hideDate={g.dest?.date} onDropTask={g.dest || !g.overdue ? (ids, zone) => drop(ids, zone, t) : undefined} />)}
              {!g.overdue && view.canAdd && <AddTask defaults={{ ...view.defaults, ...destDefaults(g.dest) }} first={i === 0} />}
            </div>
          </section>
        )
      })}
      {view.sections && <div className="w-[248px] shrink-0 [&>button]:opacity-100"><AddSection projectId={view.projectId} /></div>}
    </div>
  )
}

function DisplayMenu({ opts, setOpts, view }) {
  const { s } = useApp()
  const changed = opts.group || opts.sort || opts.priority || opts.label || opts.showDone
  const pick = (label, key, choices) => (
    <label className="flex min-h-8 items-center justify-between gap-3 px-2 text-[13px]">{label}
      <select className="field h-7 w-36 text-[13px]" value={opts[key]} onChange={(e) => setOpts({ [key]: key === 'priority' ? Number(e.target.value) : e.target.value })}>
        {choices.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
      </select>
    </label>
  )
  const layouts = [['list', 'List', List], ['board', 'Board', Kanban], ['calendar', 'Calendar', CalendarDays]]
  return (
    <Dropdown width={280} button={(b) => <button type="button" className="btn text-muted hover:bg-hover hover:text-ink" {...b}><SlidersHorizontal size={16} />Display{changed ? <i className="size-1.5 rounded-full bg-accent" aria-label="Changed" /> : null}</button>}>
      {() => <>
        <div role="group" aria-label="Layout" className="mb-1.5 grid grid-cols-3 gap-1 rounded-[8px] bg-hover p-1">
          {layouts.map(([v, n, Icon]) => <button type="button" key={v} aria-pressed={opts.layout === v} className={`flex flex-col items-center gap-0.5 rounded-[6px] py-1.5 text-xs ${opts.layout === v ? 'bg-raised font-semibold shadow-sm' : 'text-soft'}`} onClick={() => setOpts({ layout: v })}>{Icon && <Icon size={18} />}{n}</button>)}
        </div>
        <div className="flex min-h-8 items-center justify-between px-2 text-[13px]">Completed tasks<Toggle label="Completed tasks" checked={opts.showDone} onChange={(showDone) => setOpts({ showDone })} /></div>
        <Line />
        {opts.layout !== 'calendar' && view.key !== 'upcoming' && pick('Group by', 'group', [['', view.sections ? 'Section' : 'Default'], ['date', 'Date'], ['priority', 'Priority'], ['label', 'Label'], ['project', 'Project']])}
        {pick('Sort by', 'sort', [['', 'Manual'], ['date', 'Date'], ['deadline', 'Deadline'], ['priority', 'Priority'], ['name', 'Name'], ['added', 'Date added']])}
        {opts.sort && <div className="flex min-h-8 items-center justify-between px-2 text-[13px]">Reverse order<Toggle label="Reverse order" checked={opts.desc} onChange={(desc) => setOpts({ desc })} /></div>}
        <Line />
        {pick('Priority', 'priority', [[0, 'All'], ...[1, 2, 3, 4].map((n) => [n, priorityName(n)])])}
        {pick('Label', 'label', [['', 'All'], ...s.labels.map((l) => [l.name, l.name])])}
        {changed && <><Line /><Row onClick={() => setOpts({ ...OPTS, layout: opts.layout })}>Reset to default</Row></>}
      </>}
    </Dropdown>
  )
}

export function ItemMenu({ kind, item }) {
  const { act, ask, open, go, route, s } = useApp()
  const family = (id) => [id, ...s.projects.filter((p) => p.parentId === id).flatMap((p) => family(p.id))]
  const ids = kind === 'project' ? family(item.id) : []
  const inside = ids.flatMap((id) => byProject(s.tasks).get(id) ?? [])
  const parts = [ids.length > 1 && plural(ids.length - 1, 'sub-project'), inside.length && tally(inside)].filter(Boolean)
  const remove = () => ask({
    title: `Delete ${item.name}?`,
    body: kind === 'project' ? (parts.length ? `This also deletes ${parts.join(', with ')}.` : 'It has no tasks.') : kind === 'label' ? 'It will be removed from every task that has it.' : 'Your tasks stay as they are.',
    yes: `Delete ${kind}`,
    run: () => { if (route.id === item.id) go(kind === 'project' ? 'today' : 'filters'); act('Remove', [kind, [item.id]], `${item.name} deleted`) },
  })
  return (
    <Dropdown button={(b) => <button type="button" className="icon-btn" aria-label={`Actions for ${item.name}`} {...b}><MoreHorizontal size={17} /></button>}>
      {(close) => <>
        <Row icon={Pencil} onClick={() => { close(); open({ type: 'edit', kind, item }) }}>Edit</Row>
        <Row icon={Star} onClick={() => { close(); act('Update', [kind, [item.id], { favorite: !item.favorite }]) }}>{item.favorite ? 'Remove from favorites' : 'Add to favorites'}</Row>
        {kind === 'project' && <>
          <Row icon={Rows3} onClick={() => { close(); open({ type: 'edit', kind: 'section', item: { projectId: item.id } }) }}>Add section</Row>
          {!item.archived && <Row icon={Plus} onClick={() => { close(); open({ type: 'edit', kind, item: { parentId: item.id } }) }}>Add sub-project</Row>}
          <Row icon={Copy} onClick={async () => { close(); const r = await act('Duplicate', ['project', item.id], 'Project duplicated'); if (r) go('project', r.id) }}>Duplicate</Row>
          <Row icon={Archive} onClick={() => { close(); act('Update', ['project', [item.id], { archived: !item.archived }], item.archived ? 'Project restored' : 'Project archived') }}>{item.archived ? 'Restore' : 'Archive'}</Row>
        </>}
        <Line />
        <Row icon={Trash2} danger onClick={() => { close(); remove() }}>Delete</Row>
      </>}
    </Dropdown>
  )
}

function WeekStrip({ from, setFrom, scroller }) {
  const { s, today } = useApp()
  const first = weekStart(from, s.settings.weekStart)
  const jump = (d) => { setFrom(d < today ? today : d); scroller.current?.scrollTo({ top: 0 }) }
  return (
    <div className="mb-2">
      <div className="flex items-center gap-1">
        <label className="relative flex-1 text-[13px] font-semibold">{fmt(from, { month: 'long', year: 'numeric' })}
          <input type="date" aria-label="Jump to a date" min={today} value={from} onChange={(e) => e.target.value && jump(e.target.value)} className="absolute inset-0 w-40 cursor-pointer opacity-0" onClick={(e) => e.currentTarget.showPicker()} />
        </label>
        <button type="button" className="icon-btn" aria-label="Previous week" disabled={first <= today} onClick={() => jump(addDays(first, -7))}><ChevronLeft size={17} /></button>
        <button type="button" className="btn-plain" onClick={() => jump(today)}>Today</button>
        <button type="button" className="icon-btn" aria-label="Next week" onClick={() => jump(addDays(first, 7))}><ChevronRight size={17} /></button>
      </div>
      <div className="mt-1 grid grid-cols-7 pb-1 text-center text-[13px]">
        {Array.from({ length: 7 }, (_, i) => addDays(first, i)).map((d) => {
          const n = s.tasks.filter((t) => !t.done && t.due?.date === d).length
          return (
            <button type="button" key={d} disabled={d < today} onClick={() => jump(d)} aria-label={`${fmt(d, { dateStyle: 'full' })}, ${n} tasks`} className={`mx-auto flex flex-col items-center gap-x-1.5 rounded-[5px] px-1.5 py-0.5 hover:bg-hover sm:flex-row ${d === from ? 'text-ink' : 'text-muted'}`}>
              {fmt(d, { weekday: 'short' })}<span className={`grid min-w-5 place-items-center rounded-full px-1 leading-5 ${d === from ? 'bg-accent font-bold text-on-accent' : n ? 'bg-hover' : ''}`}>{toDate(d).getDate()}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function Empty({ view }) {
  const { stats, s, newTask } = useApp()
  const goal = s.settings.dailyGoal
  const [title, body] = view.key === 'today'
    ? stats.today ? [`You're done for today`, `${stats.today} task${stats.today > 1 ? 's' : ''} finished${goal ? `, against a goal of ${goal}` : ''}.`] : ['Nothing due today', 'Add something for today, or pull a task in from Upcoming.']
    : view.key === 'inbox' ? ['Your inbox is clear', 'New tasks land here until you give them a project.']
      : view.sections ? ['No tasks in this project', 'Add the first one, or drag tasks here from another list.'] : ['No tasks match', 'Tasks that fit this view will show up on their own.']
  return (
    <div className="mx-auto max-w-sm py-10 text-center">
      <svg viewBox="0 0 160 90" className="mx-auto mb-4 w-32" aria-hidden>
        <path d="M0 90C24 62 44 56 66 68c18-30 50-36 94-6v28Z" fill="var(--accent-bg)" />
        <circle cx="92" cy="38" r="22" fill="var(--bg)" stroke="var(--accent)" strokeWidth="3" />
        <path d="m82 38 7 7 13-14" fill="none" stroke="var(--accent)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <h2 className="font-bold">{title}</h2>
      <p className="mt-1 text-[13px] text-muted">{body}</p>
      {view.canAdd && <button type="button" className="btn-main mt-4" onClick={() => newTask(view.defaults)}><Plus size={16} />Add task</button>}
    </div>
  )
}

function useView(route) {
  const { s, today } = useApp()
  const { view, id } = route
  const filter = view === 'filter' ? s.filters.find((f) => f.id === id) : null
  const [lists, setLists] = useState(null)
  const [error, setError] = useState('')
  const query = filter?.query
  const done = Boolean(s.views[`filter:${id}`]?.showDone)
  useEffect(() => {
    if (!query) return
    let live = true
    api.RunFilter(query, done).then((r) => { if (live) { setLists(r); setError('') } }, (e) => live && (setLists([]), setError(String(e))))
    return () => { live = false }
  }, [query, s, today, done])
  if (view === 'today') return { key: 'today', title: 'Today', showProject: true, canAdd: true, defaults: destDefaults({ date: today }) }
  if (view === 'upcoming') return { key: 'upcoming', title: 'Upcoming', showProject: true, canAdd: true, defaults: destDefaults({ date: today }) }
  if (view === 'label') {
    const l = s.labels.find((x) => x.id === id)
    return l && { key: `label:${id}`, title: l.name, kind: 'label', item: l, showProject: true, canAdd: true, defaults: { labels: [l.name] }, base: (t) => t.labels.includes(l.name) }
  }
  if (view === 'filter') return filter && { key: `filter:${id}`, title: filter.name, kind: 'filter', item: filter, subtitle: filter.query, showProject: true, lists: lists ?? [], error, loading: !lists }
  const p = view === 'inbox' ? { id: 'inbox', name: 'Inbox' } : s.projects.find((x) => x.id === id)
  return p && { key: view === 'inbox' ? 'inbox' : `project:${id}`, title: p.name, kind: view === 'inbox' ? '' : 'project', item: p, subtitle: p.description, projectId: p.id, sections: true, canAdd: true, defaults: { projectId: p.id }, base: (t) => t.projectId === p.id }
}

export function View() {
  const { s, today, route, act, go } = useApp()
  const view = useView(route)
  const scroller = useRef(null)
  const tail = useRef(null)
  const [from, setFrom] = useState(today)
  const [span, setSpan] = useState(14)
  const upcoming = route.view === 'upcoming'
  const start = from < today ? today : from
  const key = view?.key
  useEffect(() => { scroller.current?.scrollTo({ top: 0 }) }, [key])
  useEffect(() => {
    if (!upcoming || !tail.current) return
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setSpan((n) => Math.min(n + 14, 370)), { rootMargin: '400px' })
    io.observe(tail.current)
    return () => io.disconnect()
  }, [upcoming, span])
  if (!view) return <div className="p-16 text-center"><p>This list no longer exists.</p><button type="button" className="btn-main mt-3" onClick={() => go('today')}>Go to Today</button></div>

  const opts = { ...OPTS, ...s.views[view.key] }
  if (opts.label && !s.labels.some((l) => l.name === opts.label)) opts.label = ''
  const setOpts = (p) => act('SetView', [view.key, { ...opts, ...p }])
  const archived = new Set(s.projects.filter((p) => p.archived).map((p) => p.id))
  const pool = sortTasks(s.tasks.filter((t) => (opts.showDone || !t.done) && (!opts.priority || t.priority === opts.priority) && (view.sections || !archived.has(t.projectId))), opts.sort, opts.desc)
  const calendar = opts.layout === 'calendar'
  const board = opts.layout === 'board'
  const late = (t) => !t.done && t.due && t.due.date < today

  let groups, all
  if (view.lists) {
    const sets = view.lists.map((l) => new Set(l.ids))
    all = pool.filter((t) => sets.some((x) => x.has(t.id)))
    groups = view.lists.map((l, i) => ({ key: `l${i}`, title: view.lists.length > 1 ? l.query : '', tasks: pool.filter((t) => sets[i].has(t.id)) }))
  } else if (route.view === 'today') {
    const now = pool.filter((t) => t.due?.date === today || (!t.done && !late(t) && inToday(t, today)) || (t.done && t.doneAt.slice(0, 10) === today))
    const timed = opts.sort ? now : [...now].sort((a, b) => (a.due?.time || '99').localeCompare(b.due?.time || '99'))
    all = [...pool.filter(late), ...now]
    groups = [{ key: 'late', title: 'Overdue', tasks: pool.filter(late), overdue: true }, { key: 'today', title: pool.some(late) ? 'Today' : '', tasks: timed, dest: { date: today } }].filter((g) => !g.overdue || g.tasks.length)
  } else if (upcoming) {
    const dayOf = (t) => t.due?.date ?? (t.deadline && t.deadline < today && !t.done ? today : t.deadline)
    all = pool.filter(dayOf)
    groups = Array.from({ length: span }, (_, i) => addDays(start, i)).map((d) => ({
      key: d, day: d, label: `${dayDiff(d, today) < 2 ? dayName(d, today) : fmt(d, { weekday: 'long' })}${d.endsWith('-01') ? `, ${fmt(d, { month: 'long' })}` : ''}`, title: `${fmt(d, { month: 'short', day: 'numeric' })}, ${dayDiff(d, today) < 2 ? `${dayName(d, today)}, ` : ''}${fmt(d, { weekday: 'long' })}`,
      tasks: all.filter((t) => dayOf(t) === d).sort((a, b) => (opts.sort ? 0 : (a.due?.time || '99').localeCompare(b.due?.time || '99'))), dest: { date: d },
    }))
    if (start === today && pool.some(late)) groups.unshift({ key: 'late', title: 'Overdue', tasks: pool.filter(late), overdue: true })
  } else {
    all = pool.filter(view.base)
    groups = view.sections
      ? [{ key: 'root', title: '', tasks: all.filter((t) => !t.sectionId), dest: { projectId: view.projectId, sectionId: '' }, nested: true },
        ...s.sections.filter((x) => x.projectId === view.projectId).map((x) => ({ key: x.id, title: x.name, section: x, tasks: all.filter((t) => t.sectionId === x.id), dest: { projectId: view.projectId, sectionId: x.id }, nested: true }))]
      : [{ key: 'all', title: '', tasks: all }]
  }
  const names = new Set(all.flatMap((t) => t.labels))
  const tags = view.kind === 'label' ? [] : s.labels.map((l) => l.name).filter((n) => names.has(n) || n === opts.label)
  if (opts.label) {
    const fits = (t) => t.labels.includes(opts.label)
    all = all.filter(fits)
    groups = groups.map((g) => ({ ...g, tasks: g.tasks.filter(fits) })).filter((g) => !g.overdue || g.tasks.length)
  }
  const regrouped = opts.group && !upcoming
  if (regrouped) groups = groupBy(s, today, all, opts.group).filter((g) => g.tasks.length || opts.group === 'priority')
  const shape = { ...view, sections: view.sections && !regrouped, defaults: opts.label ? { ...view.defaults, labels: [opts.label] } : view.defaults }
  if (board && !regrouped && view.sections) groups = groups.map((g) => ({ ...g, count: g.tasks.filter((t) => !t.done).length, tasks: g.tasks.filter((t) => !t.parentId || !g.tasks.some((x) => x.id === t.parentId)) }))
  const empty = !all.length && !upcoming && !calendar && !groups.some((g) => g.section) && !view.loading
  const wide = board || calendar
  const count = all.filter((t) => !t.done).length

  return (
    <ViewBody {...{ view, shape, opts, setOpts, groups, all, empty, wide, count, calendar, board, upcoming, start, setFrom, scroller, tail, tags }} />
  )
}

function ViewBody({ view, shape, opts, setOpts, groups, all, empty, wide, count, calendar, board, upcoming, start, setFrom, scroller, tail, tags }) {
  const { act } = useApp()
  const dropFor = useDrop(Boolean(opts.sort))
  const cap = useDeferredValue(Infinity, 40)
  let above = 0
  const caps = groups.map((g) => { const n = Math.max(0, cap - above); above += g.tasks.length; return n })
  return (
    <div className="flex h-full min-w-0 flex-col">
      <header className={`shrink-0 ${wide ? '' : 'pr-[10px]'}`}>
        <div className={`flex h-11 items-center gap-1 pr-4 pl-11 ${wide ? '' : 'mx-auto max-w-[720px]'}`}>
          <Title view={view} count={count} />
          <DisplayMenu opts={opts} setOpts={setOpts} view={view} />
          {view.kind && <ItemMenu kind={view.kind} item={view.item} />}
        </div>
      </header>
      {wide && <div className="pr-4 pl-11"><Notes view={view} tags={tags} label={opts.label} setOpts={setOpts} /></div>}
      {view.error && <p className="mx-8 mb-3 rounded-[5px] bg-accent-bg px-3 py-2">This filter can't run: {view.error}. Edit it to fix the query.</p>}
      {wide && upcoming && board && <div className="px-4 sm:pl-11"><WeekStrip from={start} setFrom={setFrom} scroller={scroller} /></div>}
      {calendar ? <Calendar tasks={all} defaults={shape.defaults} />
        : board ? <Board groups={upcoming ? groups.slice(0, 15) : groups} view={shape} dropFor={dropFor} cap={cap / 3} />
          : (
            <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">
              <div className="mx-auto max-w-[720px] pr-5 pb-16 pl-11">
                <Notes view={view} tags={tags} label={opts.label} setOpts={setOpts} />
                {upcoming && <WeekStrip from={start} setFrom={setFrom} scroller={scroller} />}
                {empty ? <><Empty view={shape} />{shape.sections && <AddSection projectId={view.projectId} shown />}</>
                  : groups.map((g, i) => <ListGroup key={g.key} group={g} view={shape} first={groups[0].overdue ? i === 1 : i === 0} last={i === groups.length - 1} drop={dropFor(g)} cap={caps[i]} />)}
                {upcoming && <div ref={tail} className="h-8" />}
              </div>
            </div>
          )}
      {view.item?.archived && (
        <div className="flex items-center justify-center gap-3 border-t border-line p-3 text-[13px]">This project is archived, so its tasks stay out of Today and Upcoming.
          <button type="button" className="btn-plain" onClick={() => act('Update', ['project', [view.item.id], { archived: false }], 'Project restored')}>Restore</button>
        </div>
      )}
    </div>
  )
}

function Title({ view, count }) {
  const { s, today } = useApp()
  const parent = view.kind === 'project' && view.item.parentId ? projectName(s, view.item.parentId) : ''
  const own = view.kind === 'project' ? byProject(s.tasks).get(view.item.id) ?? [] : []
  const Icon = { inbox: Inbox, upcoming: CalendarRange }[view.key] ?? (view.kind === 'label' ? Tag : Filter)
  const color = { inbox: 'var(--p3)', upcoming: 'var(--week)' }[view.key] ?? colorOf(view.item?.color)
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      {view.kind === 'project' ? <Pie done={own.filter((t) => t.done).length} total={own.length} color={color} size={18} />
        : view.key === 'today' ? <TodayIcon day={toDate(today).getDate()} size={20} color="var(--today)" /> : <Icon size={19} color={color} className="shrink-0" />}
      <h1 className="truncate text-[20px] leading-7 font-bold tracking-[-0.01em]">{parent && <span className="font-normal text-muted">{parent} / </span>}{view.title}</h1>
      {count > 0 && <span className="pt-1 text-xs text-muted" title={`${count} open task${count > 1 ? 's' : ''}`}>{count}</span>}
    </div>
  )
}

function Notes({ view, tags, label, setOpts }) {
  if (!view.subtitle && !tags.length) return null
  const pill = (name, value) => <button type="button" key={name} aria-pressed={label === value} className={`rounded-full px-2 text-xs leading-5 font-medium ${label === value ? 'bg-sel text-ink' : 'text-muted hover:text-ink'}`} onClick={() => setOpts({ label: label === value ? '' : value })}>{name}</button>
  return (
    <div className="pb-2">
      {view.subtitle && <p className="text-soft">{view.subtitle}</p>}
      {tags.length > 0 && <div role="group" aria-label="Filter by label" className="mt-1 -ml-2 flex flex-wrap gap-x-0.5">{pill('All', '')}{tags.map((n) => pill(n, n))}</div>}
    </div>
  )
}
