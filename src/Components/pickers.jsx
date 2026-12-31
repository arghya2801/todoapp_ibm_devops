import { useEffect, useRef, useState } from 'react'
import { Ban, CalendarArrowUp, CalendarDays, Check, ChevronLeft, ChevronRight, Clock, Flag, Hash, Inbox, Plus, Repeat, Sofa, Sun, Tag, X } from 'lucide-react'
import { addDays, addMonths, api, clock, colorOf, fmt, iso, priorityColor, priorityName, reminderLabel, slug, span, toDate, tree, useApp, weekStart } from '../lib'
import { Line, Row } from './ui'

const onEnter = (run) => (e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); run() } }

export function MonthGrid({ value, onPick }) {
  const { s, today } = useApp()
  const [month, setMonth] = useState((value || today).slice(0, 8) + '01')
  const start = weekStart(month, s.settings.weekStart)
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i))
  const counts = {}
  for (const t of s.tasks) if (!t.done && t.due) counts[t.due.date] = (counts[t.due.date] ?? 0) + 1
  return (
    <div className="px-1.5">
      <div className="mb-1 flex items-center">
        <span className="flex-1 text-[13px] font-semibold">{fmt(month, { month: 'long', year: 'numeric' })}</span>
        <button type="button" className="icon-btn" aria-label="Previous month" onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft size={16} /></button>
        <button type="button" className="icon-btn" aria-label="Next month" onClick={() => setMonth(addMonths(month, 1))}><ChevronRight size={16} /></button>
      </div>
      <div className="grid grid-cols-7 text-center text-xs">
        {days.slice(0, 7).map((d) => <span key={d} className="py-1 text-muted">{fmt(d, { weekday: 'narrow' })}</span>)}
        {days.map((d) => (
          <button type="button" key={d} onClick={() => onPick(d)} aria-label={fmt(d, { dateStyle: 'full' })} aria-pressed={d === value}
            className={`relative mx-auto grid size-8 place-items-center rounded-full tabular-nums ${d === value ? 'bg-accent text-on-accent' : `hover:bg-hover ${d === today ? 'font-bold text-accent-ink' : d.slice(0, 7) !== month.slice(0, 7) || d < today ? 'text-muted' : ''}`}`}>
            {toDate(d).getDate()}
            {counts[d] && d !== value && <i className="absolute bottom-1 size-1 rounded-full bg-muted" />}
          </button>
        ))}
      </div>
    </div>
  )
}

function TimeField({ value, onSave }) {
  const [v, setV] = useState(value)
  const latest = useRef()
  useEffect(() => { latest.current = () => { if (v !== value) onSave(v) } })
  useEffect(() => () => latest.current(), [])
  return <input type="time" className="field w-32" value={v} onChange={(e) => setV(e.target.value)} onBlur={() => latest.current()} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); latest.current() } }} />
}

export function DatePicker({ due, duration, many, onChange, close }) {
  const { today, s } = useApp()
  const h24 = s.settings.time24
  const [text, setText] = useState('')
  const [hit, setHit] = useState(null)
  const [bad, setBad] = useState(false)
  useEffect(() => {
    let live = true
    if (!text.trim()) return
    api.ParseDate(text).then((r) => live && (setHit(r), setBad(false)), () => live && (setHit(null), setBad(true)))
    return () => { live = false }
  }, [text])
  const pick = (date, keep = true) => {
    onChange(keep && due ? { ...due, date, rule: due.rule && { ...due.rule, anchor: toDate(date).getDate() } } : { date, time: '', text: '', rule: null }, duration)
    close()
  }
  const typed = () => {
    const keep = due?.rule && !hit.due.rule ? { rule: { ...due.rule, anchor: toDate(hit.due.date).getDate() }, text: due.text } : {}
    onChange({ ...hit.due, ...keep, time: hit.due.time || due?.time || '' }, hit.duration || duration, Boolean(hit.duration))
    close()
  }
  const say = (phrase) => api.ParseDate(`${phrase} starting ${base}`).then((r) => { onChange({ ...r.due, text: phrase, time: r.due.time || due?.time || '' }, duration); close() })
  const base = due?.date ?? today
  const wd = fmt(base, { weekday: 'long' }).toLowerCase()
  const weekend = addDays(today, (6 - toDate(today).getDay() + 7) % 7)
  const monday = addDays(today, ((8 - toDate(today).getDay()) % 7) || 7)
  const [more, setMore] = useState('')
  const found = text.trim() && hit
  return (
    <>
      <input data-autofocus className="w-full bg-transparent px-2 pt-1 pb-2" placeholder="Type a date, like every fri at 9am" value={text} onChange={(e) => { setText(e.target.value); setBad(false) }} onKeyDown={onEnter(() => found && typed())} aria-label="Type a date" />
      {found && <Row icon={hit.due.rule ? Repeat : CalendarDays} onClick={typed} hint="Enter">{fmt(hit.due.date, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}{hit.due.time && ` ${clock(hit.due.time, h24)}`}</Row>}
      {bad && <p className="px-2 pb-2 text-xs text-muted">Not a date yet. Try "in 3 days" or "every mon".</p>}
      <Line />
      {!more && <>
      <Row icon={CalendarDays} color="var(--today)" hint={fmt(today, { weekday: 'short' })} onClick={() => pick(today)}>Today</Row>
      <Row icon={Sun} color="var(--tomorrow)" hint={fmt(addDays(today, 1), { weekday: 'short' })} onClick={() => pick(addDays(today, 1))}>Tomorrow</Row>
      {weekend > addDays(today, 1) && <Row icon={Sofa} color="var(--p3)" hint={fmt(weekend, { weekday: 'short' })} onClick={() => pick(weekend)}>This weekend</Row>}
      <Row icon={CalendarArrowUp} color="var(--week)" hint={fmt(monday, { weekday: 'short', month: 'short', day: 'numeric' })} onClick={() => pick(monday)}>Next week</Row>
      {due && <Row icon={Ban} onClick={() => { onChange(null, 0); close() }}>No date</Row>}
      <Line />
      <MonthGrid value={due?.date} onPick={(d) => pick(d)} />
      <Line />
      </>}
      <div className="flex gap-1.5 px-1 pb-1">
        <button type="button" className={`btn flex-1 ${more === 'time' ? 'bg-hover' : 'border border-line'}`} onClick={() => setMore(more === 'time' ? '' : 'time')}><Clock size={15} />{due?.time ? clock(due.time, h24) : 'Time'}</button>
        <button type="button" className={`btn flex-1 ${more === 'repeat' ? 'bg-hover' : 'border border-line'}`} onClick={() => setMore(more === 'repeat' ? '' : 'repeat')}><Repeat size={15} />Repeat</button>
      </div>
      {more === 'time' && (
        <div className="space-y-2 p-1.5">
          <label className="flex items-center justify-between text-[13px]">Time
            <TimeField key={due?.time} value={due?.time ?? ''} onSave={(time) => onChange({ ...(due ?? { date: many ? '' : today, text: '', rule: null }), time }, time ? duration : 0)} />
          </label>
          <label className="flex items-center justify-between text-[13px]">Duration
            <select className="field w-32" disabled={!due?.time} value={duration || 0} onChange={(e) => onChange(due, Number(e.target.value))}>
              {[...new Set([0, 15, 30, 45, 60, 90, 120, 180, 240, duration || 0])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n ? span(n) : 'None'}</option>)}
            </select>
          </label>
        </div>
      )}
      {more === 'repeat' && (
        <div className="pt-1">
          {[['Every day', 'every day'], [`Every week on ${wd}`, `every ${wd}`], ['Every weekday', 'every weekday'],
            [`Every month on day ${toDate(base).getDate()}`, `every ${toDate(base).getDate()}`], [`Every year on ${fmt(base, { month: 'long', day: 'numeric' })}`, `every ${fmt(base, { month: 'short', day: 'numeric' })}`]]
            .map(([label, phrase]) => <Row key={phrase} icon={Repeat} onClick={() => say(phrase)}>{label}</Row>)}
          {due?.rule && <Row icon={X} onClick={() => { onChange({ ...due, rule: null, text: '' }, duration); close() }}>Stop repeating</Row>}
        </div>
      )}
    </>
  )
}

export function DeadlinePicker({ value, onChange, close }) {
  return (
    <>
      <p className="px-2 py-1 text-xs text-muted">The day this has to be finished by.</p>
      <MonthGrid value={value} onPick={(d) => { onChange(d); close() }} />
      {value && <><Line /><Row icon={Ban} onClick={() => { onChange(''); close() }}>No deadline</Row></>}
    </>
  )
}

export function PriorityPicker({ value, onChange, close }) {
  return [1, 2, 3, 4].map((n) => (
    <button type="button" key={n} className="menu-row" onClick={() => { onChange(n); close() }}>
      <Flag size={16} color={priorityColor(n)} fill={n < 4 ? priorityColor(n) : 'none'} />
      <span className="flex-1">{priorityName(n)}</span>
      {value === n ? <Check size={16} className="text-accent-ink" /> : <span className="text-xs text-muted">{n}</span>}
    </button>
  ))
}

export function LabelPicker({ value, onChange }) {
  const { s } = useApp()
  const [q, setQ] = useState('')
  const name = slug(q)
  const list = s.labels.filter((l) => l.name.toLowerCase().includes(name.toLowerCase()))
  const toggle = (n) => onChange(value.includes(n) ? value.filter((x) => x !== n) : [...value, n])
  const fresh = name && !s.labels.some((l) => l.name.toLowerCase() === name.toLowerCase())
  const extra = value.filter((n) => !s.labels.some((l) => l.name === n))
  return (
    <>
      <input data-autofocus className="w-full bg-transparent px-2 pt-1 pb-2" placeholder="Type a label" aria-label="Type a label" value={q} onChange={(e) => setQ(e.target.value)}
        onKeyDown={onEnter(() => { if (fresh) toggle(name); else if (list[0]) toggle(list[0].name); setQ('') })} />
      {[...list, ...extra.map((n) => ({ id: n, name: n }))].map((l) => (
        <button type="button" key={l.id} role="menuitemcheckbox" aria-checked={value.includes(l.name)} className="menu-row" onClick={() => toggle(l.name)}>
          <Tag size={15} color={colorOf(l.color)} /><span className="flex-1 truncate">{l.name}</span>
          {value.includes(l.name) && <Check size={16} className="text-accent-ink" />}
        </button>
      ))}
      {fresh && <Row icon={Plus} onClick={() => { toggle(name); setQ('') }}>Create "{name}"</Row>}
      {!list.length && !fresh && !extra.length && <p className="px-2 pb-1.5 text-xs text-muted">No labels yet. Type a name to make one.</p>}
    </>
  )
}

export function ProjectPicker({ projectId, sectionId, onChange, close }) {
  const { s } = useApp()
  const [q, setQ] = useState('')
  const hit = (n) => n.toLowerCase().includes(q.trim().toLowerCase())
  const live = [{ id: 'inbox', name: 'Inbox', parentId: '', depth: 0 }, ...tree(s.projects.filter((p) => !p.archived))]
  const rows = live.flatMap((p) => {
    const secs = s.sections.filter((x) => x.projectId === p.id && (hit(x.name) || hit(p.name)))
    return hit(p.name) || secs.length ? [{ p }, ...secs.map((sec) => ({ p, sec }))] : []
  })
  const best = q.trim() ? rows.findIndex(({ p, sec }) => hit((sec ?? p).name)) : -1
  return (
    <>
      <input data-autofocus className="w-full bg-transparent px-2 pt-1 pb-2" placeholder="Type a project or section" aria-label="Type a project or section" value={q} onChange={(e) => setQ(e.target.value)}
        onKeyDown={onEnter(() => { if (rows[best]) { onChange(rows[best].p.id, rows[best].sec?.id ?? ''); close() } })} />
      {rows.map(({ p, sec }, i) => (
        <button type="button" key={sec?.id ?? p.id} className={`menu-row ${i === best ? 'bg-hover' : ''}`} style={{ paddingLeft: 8 + p.depth * 14 + (sec ? 24 : 0) }} onClick={() => { onChange(p.id, sec?.id ?? ''); close() }}>
          {!sec && (p.id === 'inbox' ? <Inbox size={16} /> : <Hash size={16} color={colorOf(p.color)} />)}
          <span className="flex-1 truncate">{sec ? sec.name : p.name}</span>
          {p.id === projectId && (sec?.id ?? '') === (sectionId ?? '') && <Check size={16} className="text-accent-ink" />}
        </button>
      ))}
      {!rows.length && <p className="px-2 pb-1.5 text-xs text-muted">No project matches "{q}".</p>}
    </>
  )
}

export function ReminderPicker({ value, timed, onChange }) {
  const { s } = useApp()
  const [at, setAt] = useState('')
  const has = (r) => value.some((x) => x.at === r.at && x.before === r.before)
  const toggle = (r) => onChange(has(r) ? value.filter((x) => !(x.at === r.at && x.before === r.before)) : [...value, r])
  const add = () => { if (at) { toggle({ at, before: 0 }); setAt('') } }
  const auto = s.settings.autoReminder
  const presets = [0, 10, 30, 60, 1440]
  const extra = value.filter((r) => r.at || !presets.includes(r.before))
  return (
    <>
      {timed && auto >= 0 && !value.some((r) => !r.at) && <p className="px-2 py-1 text-xs text-muted">Reminds you {auto ? `${span(auto)} before` : 'when it starts'} unless you pick something else.</p>}
      {[...(timed ? presets.map((before) => ({ at: '', before })) : []), ...extra].map((r) => (
        <button type="button" key={r.at + r.before} role="menuitemcheckbox" aria-checked={has(r)} className="menu-row" onClick={() => toggle(r)}>
          <Clock size={15} /><span className="flex-1">{reminderLabel(r, s.settings.time24)}</span>{has(r) && <Check size={16} className="text-accent-ink" />}
        </button>
      ))}
      {!timed && <p className="px-2 py-1 text-xs text-muted">Give the task a time to be reminded before it starts, or pick an exact moment.</p>}
      <div className="mt-1 flex gap-1.5 p-1">
        <input type="datetime-local" className="field" aria-label="Exact moment" min={`${iso(new Date())}T00:00`} value={at} onChange={(e) => setAt(e.target.value)} onKeyDown={onEnter(add)} />
        <button type="button" className="btn-main" disabled={!at} onClick={add}>Add</button>
      </div>
    </>
  )
}
