import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Repeat } from 'lucide-react'
import { addDays, addMonths, clock, fmt, fromMin, nowTime, priorityColor, sortTasks, toDate, toMin, useApp, weekStart } from '../lib'
import { dragSource, dropTarget } from '../drag'
import { Popover } from './ui'
import { CheckCircle } from './TaskItem'

const HOUR = 48

function Event({ task, style, className = '' }) {
  const { openTask, s } = useApp()
  return (
    <div data-task={task.id} tabIndex={0} {...dragSource('task', [task.id])} onClick={(e) => { e.stopPropagation(); openTask(task.id) }}
      style={{ ...style, '--c': priorityColor(task.priority) }} title={task.content}
      className={`flex items-start gap-1.5 overflow-hidden rounded-[5px] border max-sm:px-0.5 max-sm:text-[11px] border-line border-l-[3px] border-l-[var(--c)] bg-raised px-1.5 py-0.5 text-xs ${task.done ? 'text-muted line-through' : ''} ${className}`}>
      <span className="pt-px max-sm:hidden"><CheckCircle task={task} size={13} /></span>
      <span className="min-w-0 truncate">{task.content}{task.due.time && <span className="text-muted max-sm:hidden"> {clock(task.due.time, s.settings.time24)}</span>}</span>
      {task.due.rule && <Repeat size={11} className="mt-0.5 shrink-0 text-muted max-sm:hidden" />}
    </div>
  )
}

function lanes(tasks) {
  const out = []
  let cluster = [], end = -1
  const flush = () => { const n = Math.max(0, ...cluster.map((x) => x.lane + 1)); cluster.forEach((x) => { x.of = n }); cluster = [] }
  for (const t of sortTasks(tasks, 'date')) {
    const from = toMin(t.due.time), to = from + Math.max(t.duration || 30, 30)
    if (from >= end) { flush(); end = -1 }
    let lane = 0
    while (cluster.some((x) => x.lane === lane && x.to > from)) lane++
    const item = { t, from, to, lane, of: 1 }
    cluster.push(item)
    out.push(item)
    end = Math.max(end, to)
  }
  flush()
  return out
}

let lastMode = 'month'

export function Calendar({ tasks, defaults }) {
  const { s, today, act, newTask } = useApp()
  const [mode, setMode] = useState(lastMode)
  const [at, setAt] = useState(today)
  const [more, setMore] = useState(null)
  const grid = useRef(null)
  const h24 = s.settings.time24
  const dated = sortTasks(tasks.filter((t) => t.due), 'date')
  const on = (d) => dated.filter((t) => t.due.date === d)
  const first = weekStart(mode === 'month' ? at.slice(0, 8) + '01' : at, s.settings.weekStart)
  const weeks = mode === 'month' && toDate(addDays(first, 35)).getMonth() === toDate(at).getMonth() ? 6 : 5
  const days = Array.from({ length: mode === 'month' ? weeks * 7 : 7 }, (_, i) => addDays(first, i))
  const step = (n) => setAt(mode === 'month' ? addMonths(at, n) : addDays(at, 7 * n))
  const add = (date, time = '') => newTask({ ...defaults, due: { date, time, text: '', rule: null } })
  useEffect(() => { if (mode === 'week') grid.current.scrollTop = 7.5 * HOUR }, [mode])
  const minuteAt = (e) => {
    const r = e.currentTarget.getBoundingClientRect()
    return Math.max(0, Math.min(1425, Math.round(((e.clientY - r.top) / HOUR) * 4) * 15))
  }
  const dayHead = (d) => <span className={`grid min-w-6 place-items-center rounded-full px-1 text-xs tabular-nums ${d === today ? 'bg-accent font-bold text-on-accent' : ''}`}>{toDate(d).getDate()}</span>

  return (
    <div className="flex min-h-0 flex-1 flex-col px-4 pb-4 sm:pl-11">
      <div className="mb-2 flex items-center gap-1">
        <h2 className="flex-1 font-bold">{fmt(mode === 'month' ? at : first, { month: 'long', year: 'numeric' })}</h2>
        <div className="mr-2 flex rounded-[5px] border border-line" role="group" aria-label="Calendar range">
          {['month', 'week'].map((m) => <button type="button" key={m} aria-pressed={mode === m} className={`h-7 px-2.5 text-[13px] capitalize ${mode === m ? 'bg-hover font-semibold' : ''}`} onClick={() => { lastMode = m; setMode(m) }}>{m}</button>)}
        </div>
        <button type="button" className="icon-btn" aria-label="Previous" onClick={() => step(-1)}><ChevronLeft size={17} /></button>
        <button type="button" className="btn-plain" onClick={() => setAt(today)}>Today</button>
        <button type="button" className="icon-btn" aria-label="Next" onClick={() => step(1)}><ChevronRight size={17} /></button>
      </div>
      <div className={`grid border-b border-line text-xs text-muted ${mode === 'week' ? 'grid-cols-[48px_repeat(7,minmax(0,1fr))] pr-2.5' : 'grid-cols-7'}`}>
        {mode === 'week' && <span />}
        {days.slice(0, 7).map((d) => <span key={d} className="flex flex-col items-center gap-x-1 px-1.5 py-1 sm:flex-row">{fmt(d, { weekday: 'short' })}{mode === 'week' && dayHead(d)}</span>)}
      </div>
      {mode === 'month' ? (
        <div className="grid min-h-0 flex-1 grid-cols-7 border-l border-line" style={{ gridTemplateRows: `repeat(${weeks}, minmax(0, 1fr))` }}>
          {days.map((d) => {
            const list = on(d)
            const fit = list.length > 3 ? 2 : 3
            return (
              <div key={d} data-day={d} onClick={() => add(d)} {...dropTarget('task', (ids) => act('Reschedule', [ids, d, ''], `Moved to ${fmt(d, { month: 'short', day: 'numeric' })}`), 'in')}
                className={`flex min-h-0 cursor-pointer flex-col gap-0.5 overflow-hidden border-r border-b border-line p-1 hover:bg-hover ${d.slice(0, 7) !== at.slice(0, 7) ? 'text-muted' : ''}`}>
                <button type="button" aria-label={`Add a task on ${fmt(d, { month: 'long', day: 'numeric' })}`} className="self-start rounded-full">{dayHead(d)}</button>
                {list.slice(0, fit).map((t) => <Event key={t.id} task={t} />)}
                {list.length > fit && <button type="button" className="px-1 text-left text-xs text-muted hover:underline" onClick={(e) => { e.stopPropagation(); setMore({ d, el: e.currentTarget.parentElement }) }}>{list.length - fit} more</button>}
              </div>
            )
          })}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-[48px_repeat(7,minmax(0,1fr))] border-b border-line pr-2.5">
            <span className="py-1 text-xs text-muted">All day</span>
            {days.map((d) => (
              <div key={d} onClick={() => add(d)} {...dropTarget('task', (ids) => act('Reschedule', [ids, d, 'none']), 'in')} className="max-h-28 min-h-7 cursor-pointer space-y-0.5 overflow-y-auto border-l border-line p-0.5 hover:bg-hover">
                {on(d).filter((t) => !t.due.time).map((t) => <Event key={t.id} task={t} />)}
              </div>
            ))}
          </div>
          <div ref={grid} className="grid min-h-0 flex-1 grid-cols-[48px_repeat(7,minmax(0,1fr))] overflow-y-scroll">
            <div style={{ height: 24 * HOUR }} className="relative text-xs text-muted">
              {Array.from({ length: 23 }, (_, i) => <span key={i} className="absolute -translate-y-1/2" style={{ top: (i + 1) * HOUR }}>{clock(fromMin((i + 1) * 60), h24)}</span>)}
            </div>
            {days.map((d) => (
              <div key={d} onClick={(e) => add(d, fromMin(Math.floor(minuteAt(e) / 30) * 30))} {...dropTarget('task', (ids, z, k, e) => act('Reschedule', [ids, d, fromMin(minuteAt(e))]), 'in')}
                className="relative cursor-pointer border-l border-line" style={{ height: 24 * HOUR, backgroundImage: `repeating-linear-gradient(to bottom, transparent 0 ${HOUR - 1}px, var(--line) ${HOUR - 1}px ${HOUR}px)` }}>
                {d === today && <i className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-accent" style={{ top: (toMin(nowTime()) / 60) * HOUR }} />}
                {lanes(on(d).filter((t) => t.due.time)).map(({ t, from, to, lane, of }) => (
                  <Event key={t.id} task={t} className="absolute" style={{ top: (from / 60) * HOUR + 1, height: ((to - from) / 60) * HOUR - 2, left: `${(lane / of) * 100}%`, width: `calc(${100 / of}% - 2px)` }} />
                ))}
              </div>
            ))}
          </div>
        </>
      )}
      {more && <Popover anchor={more.el} width={240} onClose={() => setMore(null)}>
        <p className="px-1 pb-1.5 text-[13px] font-semibold">{fmt(more.d, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
        <div className="space-y-1">{on(more.d).map((t) => <Event key={t.id} task={t} />)}</div>
      </Popover>}
    </div>
  )
}
