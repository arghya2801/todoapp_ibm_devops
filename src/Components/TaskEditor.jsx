import { useEffect, useRef, useState } from 'react'
import { AlarmClock, CalendarDays, Flag, Hash, Inbox, Plus, Repeat, Tag, Target, X } from 'lucide-react'
import { api, colorOf, dayName, dueLabel, dueTone, fmt, priorityColor, projectName, slug, useApp, useFns } from '../lib'
import { DatePicker, DeadlinePicker, LabelPicker, PriorityPicker, ProjectPicker, ReminderPicker } from './pickers'
import { Dropdown } from './ui'

const drafts = new Map()
const EMPTY = { segments: [], content: '', labels: [], reminders: [] }
const KEYS = ['due', 'duration', 'deadline', 'priority', 'labels', 'reminders', 'projectId', 'sectionId']
const TEXTBOX = 'col-start-1 row-start-1 w-full resize-none bg-transparent whitespace-pre-wrap break-words [field-sizing:content]'

function merge(base, parsed, over) {
  const pick = (k, empty) => (k in over ? over[k] : parsed[k] || base[k] || empty)
  const moved = 'projectId' in over ? over : parsed.projectId ? parsed : null
  const due = pick('due', null)
  return {
    content: parsed.content, due, duration: due?.time ? pick('duration', 0) : 0, deadline: pick('deadline', ''), priority: pick('priority', 4),
    labels: [...new Set([...(over.labels ?? base.labels ?? []), ...parsed.labels])],
    reminders: [...(over.reminders ?? base.reminders ?? []), ...parsed.reminders],
    projectId: moved?.projectId ?? base.projectId ?? 'inbox',
    sectionId: parsed.sectionId || (moved ? moved.sectionId : base.sectionId) || '',
  }
}

export function TaskEditor({ task, defaults = {}, onClose, once, onAdded, className = '' }) {
  const { s, act, today } = useApp()
  const { has } = useFns()
  const base = task ?? defaults
  const original = task?.content ?? ''
  const draftKey = once ? 'quick' : JSON.stringify(defaults)
  const draft = task ? null : drafts.get(draftKey)
  const [text, setText] = useState(task?.content ?? draft?.text ?? '')
  const [description, setDescription] = useState(task?.description ?? draft?.description ?? '')
  const [over, setOver] = useState(draft?.over ?? {})
  const [ignore, setIgnore] = useState(draft?.ignore ?? [])
  const [parsed, setParsed] = useState(EMPTY)
  const [suggest, setSuggest] = useState(null)
  const [bulk, setBulk] = useState(null)
  const input = useRef(null)
  const shown = useRef(null)
  const busy = useRef(false)
  const settled = useRef(false)
  const leave = useRef(null)
  const [seen, setSeen] = useState(task)
  if (task && seen !== task) {
    setSeen(task)
    if (seen.content !== task.content) setText(task.content)
    if (seen.description !== task.description) setDescription(task.description)
  }
  const h24 = s.settings.time24
  const where = over.projectId ?? base.projectId ?? 'inbox'

  useEffect(() => {
    let live = true
    api.ParseQuickAdd(text, where, ignore, original).then((r) => {
      if (!live) return
      const last = shown.current
      const fresh = !last ? [] : KEYS.filter((k) => JSON.stringify(last[k]) !== JSON.stringify(r[k]) && r[k] && r[k].length !== 0)
      shown.current = r
      setParsed(r)
      if (fresh.length) setOver((o) => Object.fromEntries(Object.entries(o).filter(([k]) => k === 'labels' || k === 'reminders' || !fresh.includes(k))))
    })
    return () => { live = false }
  }, [text, where, ignore, original])

  useEffect(() => {
    if (task) return
    if (text.trim()) drafts.set(draftKey, { text, description, over, ignore })
    else drafts.delete(draftKey)
  }, [task, draftKey, text, description, over, ignore])
  useEffect(() => { leave.current = () => { if (task && !settled.current && has(task.id) && (text !== task.content || description !== task.description || Object.keys(over).length)) submit(true) } })
  useEffect(() => () => leave.current(), [])

  useEffect(() => {
    const el = input.current
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
    el.closest('form').scrollIntoView({ block: 'nearest' })
  }, [])

  const v = merge(base, parsed, over)
  const set = (patch) => setOver((o) => ({ ...o, ...patch }))

  const findSuggest = (value, caret) => {
    const m = value.slice(0, caret).match(/(?:^|\s)([#@/])([^\s#@/]*)$/)
    if (!m) return setSuggest(null)
    const [, sigil, q] = m
    const low = q.toLowerCase()
    const hit = (n) => n.toLowerCase().includes(low)
    const starts = (x) => x.name.toLowerCase().startsWith(low)
    let list = []
    if (sigil === '#') list = [{ name: 'Inbox' }, ...s.projects.filter((p) => !p.archived)].filter((p) => hit(p.name))
    if (sigil === '@') list = s.labels.filter((l) => hit(l.name))
    if (sigil === '/') list = s.sections.filter((x) => x.projectId === v.projectId && hit(x.name))
    list = list.sort((a, b) => starts(b) - starts(a)).slice(0, 6)
    if (q && sigil !== '/' && !list.some((x) => x.name.toLowerCase() === q.toLowerCase())) list.push({ name: q, fresh: true })
    if (list.length === 1 && !list[0].fresh && list[0].name.toLowerCase() === low) list = []
    setSuggest(list.length ? { sigil, start: caret - q.length, end: caret, list, at: starts(list[0]) && !list[0].fresh ? 0 : -1 } : null)
  }

  const accept = async (item) => {
    const { sigil, start, end } = suggest
    setSuggest(null)
    let from = start, name = `${slug(item.name)} `
    if (sigil !== '@') {
      const r = item.fresh && (await act('Add', ['project', { name: item.name }]))
      if (item.fresh && !r) return
      set(sigil === '#' ? { projectId: r ? r.id : item.id ?? 'inbox', sectionId: '' } : { projectId: v.projectId, sectionId: item.id })
      from = start - 1
      name = ''
    }
    setText(text.slice(0, from) + name + text.slice(end).trimStart())
    input.current.focus()
    requestAnimationFrame(() => input.current?.setSelectionRange(from + name.length, from + name.length))
  }

  const fields = async (value) => {
    const p = await api.ParseQuickAdd(value, where, ignore, original)
    return { ...merge(base, p, over), description, parentId: base.parentId ?? '' }
  }

  const landed = (f) => {
    if (once || f.projectId !== (defaults.projectId ?? f.projectId)) return `Added to ${projectName(s, f.projectId)}`
    if (!defaults.due || f.due?.date === defaults.due.date) return ''
    return f.due ? `Added for ${dayName(f.due.date, today)}` : 'Added without a date'
  }

  const submit = async (leaving) => {
    if (!v.content || busy.current) return
    busy.current = settled.current = true
    const f = await fields(text)
    let r
    if (task) {
      const patch = Object.fromEntries(Object.entries(f).filter(([k, x]) => JSON.stringify(x) !== JSON.stringify(task[k])))
      r = !Object.keys(patch).length || (await act('Update', ['task', [task.id], patch], 'Changes saved'))
    } else {
      r = await act('Add', ['task', { ...f, top: defaults.top }], landed(f))
    }
    busy.current = false
    if (!r) { settled.current = false; return }
    onAdded?.(r)
    drafts.delete(draftKey)
    if (leaving) return
    if (task || once) return onClose()
    setBulk(null)
    setText('')
    setDescription('')
    setOver({})
    setIgnore([])
    input.current?.focus()
  }

  const addAll = async () => {
    if (busy.current) return
    busy.current = true
    const list = (await Promise.all(bulk.map(fields))).filter((f) => f.content)
    const r = await act('AddTasks', [list], `${list.length} tasks added`)
    busy.current = false
    if (!r) return
    setBulk(null)
    setText('')
    drafts.delete(draftKey)
    if (once) onClose()
  }

  const paste = (e) => {
    const lines = e.clipboardData.getData('text').split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)]|\[[ x]?\])\s+/i, '').trim()).filter(Boolean)
    if (task || lines.length < 2) return
    e.preventDefault()
    lines[0] = text.slice(0, e.target.selectionStart) + lines[0]
    lines[lines.length - 1] += text.slice(e.target.selectionEnd)
    setText(lines.join(' '))
    setBulk(lines)
  }

  const keys = (e) => {
    e.stopPropagation()
    if (suggest) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const n = suggest.list.length
        return setSuggest({ ...suggest, at: e.key === 'ArrowDown' ? (suggest.at + 1) % n : (suggest.at <= 0 ? n : suggest.at) - 1 })
      }
      if (suggest.at >= 0 && (e.key === 'Enter' || e.key === 'Tab')) { e.preventDefault(); return accept(suggest.list[suggest.at]) }
      if (e.key === 'Escape') { e.preventDefault(); return setSuggest(null) }
    }
    if (e.key === 'Escape') { e.preventDefault(); settled.current = true; onClose() }
    if (e.key === 'Enter' && !e.nativeEvent.isComposing && (e.target === input.current || e.ctrlKey || e.metaKey)) { e.preventDefault(); submit() }
  }

  const dropDate = () => {
    const seg = parsed.segments.find((x) => x.kind === 'date')
    if (seg && !('due' in over)) setIgnore([...ignore, seg.text])
    if (!seg || base.due || 'due' in over) set({ due: null, duration: 0 })
  }

  return (
    <form className={`relative rounded-[8px] border border-line bg-raised ${className}`} onSubmit={(e) => { e.preventDefault(); submit() }} onKeyDown={keys} onClick={(e) => e.stopPropagation()}>
      <div className="px-2.5 pt-2">
        <div className="grid text-[14px] font-medium">
          <div aria-hidden className={`hl pointer-events-none ${TEXTBOX}`}>
            {parsed.segments.map((x) => x.text).join('') === text && parsed.segments.map((x, i) => (x.kind ? <mark key={i}>{x.text}</mark> : x.text))}
          </div>
          <textarea ref={input} rows={1} aria-label="Task name" placeholder={task ? 'Task name' : 'Task name, like "Pay rent every 1st p1 #Home"'} value={text} className={TEXTBOX} onPaste={paste}
            onChange={(e) => { const t = e.target.value.replace(/\n/g, ' '); setText(t); setIgnore(ignore.filter((x) => t.toLowerCase().includes(x.toLowerCase()))); setBulk(null); findSuggest(t, e.target.selectionStart) }} onBlur={() => setTimeout(() => setSuggest(null), 150)} />
        </div>
        <textarea rows={1} aria-label="Description" placeholder="Description" value={description} onChange={(e) => setDescription(e.target.value)} className="max-h-60 w-full resize-none bg-transparent text-[13px] [field-sizing:content]" />
      </div>
      {suggest && (
        <ul role="listbox" className="absolute left-3 z-20 -mt-6 w-64 rounded-[10px] bg-raised p-1.5 shadow-pop">
          {suggest.list.map((x, i) => (
            <li key={x.name + i} role="option" aria-selected={i === suggest.at}>
              <button type="button" tabIndex={-1} className={`menu-row ${i === suggest.at ? 'bg-hover' : ''}`} onMouseDown={(e) => { e.preventDefault(); accept(x) }}>
                {x.fresh ? <Plus size={14} /> : suggest.sigil === '@' ? <Tag size={14} color={colorOf(x.color)} /> : <Hash size={14} color={colorOf(x.color)} />}
                <span className="truncate">{x.fresh ? `Create "${x.name}"` : x.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-1 px-2.5 pt-1 pb-1.5">
        <Dropdown button={(b) => (
          <span className={`chip pr-1 ${v.due ? dueTone(v.due, today) : ''}`}>
            <button type="button" {...b} className="inline-flex items-center gap-1.5"><CalendarDays size={14} />{v.due ? dueLabel(v.due, today, h24, v.duration) : 'Date'}{v.due?.rule && <Repeat size={13} />}</button>
            {v.due ? <button type="button" aria-label="Remove date" className="rounded p-0.5 text-muted hover:bg-hover" onClick={dropDate}><X size={13} /></button> : <i className="w-0.5" />}
          </span>
        )} width={260}>
          {(close) => <DatePicker due={v.due} duration={v.duration} close={close} onChange={(due, duration) => set({ due, duration: duration || 0 })} />}
        </Dropdown>
        <Dropdown button={(b) => <button type="button" className="chip" {...b}><Flag size={14} color={priorityColor(v.priority)} fill={v.priority < 4 ? priorityColor(v.priority) : 'none'} />{v.priority < 4 ? `P${v.priority}` : 'Priority'}</button>} width={180}>
          {(close) => <PriorityPicker value={v.priority} close={close} onChange={(priority) => set({ priority })} />}
        </Dropdown>
        <Dropdown button={(b) => <button type="button" className="chip max-w-56" {...b}><Tag size={14} /><span className="truncate">{v.labels.length ? v.labels.join(', ') : 'Labels'}</span></button>}>
          {() => <LabelPicker value={v.labels} onChange={(labels) => set({ labels })} />}
        </Dropdown>
        <Dropdown button={(b) => <button type="button" className="chip" {...b}><AlarmClock size={14} />{v.reminders.length ? `${v.reminders.length} reminder${v.reminders.length > 1 ? 's' : ''}` : 'Reminders'}</button>} width={270}>
          {() => <ReminderPicker value={v.reminders} timed={Boolean(v.due?.time)} onChange={(reminders) => set({ reminders })} />}
        </Dropdown>
        <Dropdown button={(b) => <button type="button" className="chip" {...b}><Target size={14} />{v.deadline ? fmt(v.deadline, { month: 'short', day: 'numeric' }) : 'Deadline'}</button>} width={260}>
          {(close) => <DeadlinePicker value={v.deadline} close={close} onChange={(deadline) => set({ deadline })} />}
        </Dropdown>
      </div>
      {bulk && (
        <div className="mx-3 mb-2 flex flex-wrap items-center gap-2 rounded-[5px] bg-accent-bg px-3 py-2 text-[13px]">
          <span className="flex-1">You pasted {bulk.length} lines.</span>
          <button type="button" className="btn-main" onClick={addAll}>Add {bulk.length} tasks</button>
          <button type="button" className="btn-plain" onClick={() => setBulk(null)}>Keep as one</button>
        </div>
      )}
      <footer className="flex items-center justify-between gap-2 border-t border-line p-1.5">
        {base.parentId && !task ? <span className="px-2 text-[13px] text-muted">Sub-task</span> : (
          <Dropdown button={(b) => (
            <button type="button" className="btn min-w-0 hover:bg-hover" {...b}>
              {v.projectId === 'inbox' ? <Inbox size={14} /> : <Hash size={14} color={colorOf(s.projects.find((p) => p.id === v.projectId)?.color)} />}
              <span className="truncate">{projectName(s, v.projectId)}{v.sectionId && ` / ${s.sections.find((x) => x.id === v.sectionId)?.name}`}</span>
            </button>
          )} width={260}>
            {(close) => <ProjectPicker projectId={v.projectId} sectionId={v.sectionId} close={close} onChange={(projectId, sectionId) => set({ projectId, sectionId })} />}
          </Dropdown>
        )}
        <span className="flex gap-2">
          <button type="button" className="btn-plain" onClick={() => { settled.current = true; drafts.delete(draftKey); setText(''); onClose() }}>Cancel</button>
          <button className="btn-main" disabled={!v.content}>{task ? 'Save' : 'Add task'}</button>
        </span>
      </footer>
    </form>
  )
}
