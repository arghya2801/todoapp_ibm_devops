import { useEffect, useRef } from 'react'
import { AlarmClock, CalendarArrowUp, CalendarDays, CheckCheck, CircleSlash, Copy, CornerDownRight, FolderInput, Flag, Pencil, Sun, Tag, Target, Trash2, X } from 'lucide-react'
import { addDays, dayName, priorityColor, toDate, useApp } from '../lib'
import { DatePicker, DeadlinePicker, LabelPicker, PriorityPicker, ProjectPicker, ReminderPicker } from './pickers'
import { Line, Popover, Row } from './ui'

function MoreMenu({ tasks, ids, close, anchor }) {
  const { act, today, setEditing, openTask, openMenu, go, complete, dialogTask, remove } = useApp()
  const one = tasks.length === 1 ? tasks[0] : null
  const monday = addDays(today, ((8 - toDate(today).getDay()) % 7) || 7)
  const when = (d) => () => { close(); if (d) act('Reschedule', [ids, d, ''], `Moved to ${dayName(d, today)}`); else act('Update', ['task', ids, { due: null, duration: 0 }], 'Date removed') }
  const sub = (type) => () => openMenu(type, ids, anchor, true)
  return (
    <>
      {one && !dialogTask && <Row icon={Pencil} hint="Ctrl E" onClick={() => { close(); setEditing(one.id) }}>Edit</Row>}
      {one && !dialogTask && <Row icon={CornerDownRight} hint="Enter" onClick={() => { close(); openTask(one.id) }}>Open and add sub-tasks</Row>}
      {one && <Row icon={FolderInput} onClick={() => { close(); openTask(null); go(one.projectId === 'inbox' ? 'inbox' : 'project', one.projectId) }}>Go to project</Row>}
      <Line />
      <p className="px-2 pt-1 text-xs font-semibold text-muted">Date</p>
      <div className="flex gap-1 px-1 py-1">
        {[['Today', CalendarDays, 'var(--today)', today], ['Tomorrow', Sun, 'var(--tomorrow)', addDays(today, 1)], ['Next week', CalendarArrowUp, 'var(--week)', monday], ['No date', CircleSlash, undefined, null]].map(([n, Icon, c, d]) => <button type="button" key={n} title={n} aria-label={n} className="icon-btn" onClick={when(d)}>{Icon && <Icon size={18} color={c} />}</button>)}
        <button type="button" className="btn px-2 text-soft hover:bg-hover" onClick={sub('due')}>More</button>
      </div>
      <p className="px-2 pt-1 text-xs font-semibold text-muted">Priority</p>
      <div className="flex gap-1 px-1 py-1">
        {[1, 2, 3, 4].map((n) => <button type="button" key={n} title={`Priority ${n}`} aria-label={`Priority ${n}`} aria-pressed={one?.priority === n} className={`icon-btn ${one?.priority === n ? 'bg-hover' : ''}`} onClick={() => { close(); act('Update', ['task', ids, { priority: n }]) }}><Flag size={18} color={priorityColor(n)} fill={n < 4 ? priorityColor(n) : 'none'} /></button>)}
      </div>
      <Line />
      <Row icon={Target} onClick={sub('deadline')}>Deadline</Row>
      {one && <Row icon={AlarmClock} onClick={sub('reminders')}>Reminders</Row>}
      <Row icon={Tag} hint="L" onClick={sub('labels')}>Labels</Row>
      <Row icon={FolderInput} hint="V" onClick={sub('move')}>Move to</Row>
      {one && <Row icon={Copy} onClick={() => { close(); act('Duplicate', ['task', one.id], 'Task duplicated') }}>Duplicate</Row>}
      {tasks.some((t) => t.due?.rule && !t.done) && <Row icon={CheckCheck} onClick={() => { close(); complete(ids, true, true) }}>Complete for good</Row>}
      <Line />
      <Row icon={Trash2} danger hint="Del" onClick={() => { close(); remove(ids) }}>Delete</Row>
    </>
  )
}

function TaskMenu() {
  const { s, act, menu, setMenu, today } = useApp()
  if (!menu) return null
  const { type, ids, anchor } = menu
  const tasks = ids.map((id) => s.tasks.find((t) => t.id === id)).filter(Boolean)
  if (!tasks.length || (anchor instanceof Element && !anchor.isConnected)) return null
  const close = () => setMenu(null)
  const t = tasks[0]
  const patch = (p, text) => act('Update', ['task', ids, p], text)
  const labels = tasks.length === 1 ? t.labels : t.labels.filter((n) => tasks.every((x) => x.labels.includes(n)))
  const setLabels = (next) => act('SetLabels', [ids, next.filter((n) => !labels.includes(n)), labels.filter((n) => !next.includes(n))])
  const body = {
    due: () => <DatePicker many={tasks.length > 1} due={tasks.length === 1 ? t.due : null} duration={t.duration} close={close} onChange={(due, duration, typedLength) => {
      const said = !due ? 'Date removed' : due.date && tasks.some((x) => x.due?.date !== due.date) ? `Moved to ${dayName(due.date, today)}` : ''
      if (tasks.length > 1 && due && !due.rule && !typedLength) return act('Reschedule', [ids, due.date, due.time], said)
      return patch({ due, duration: due?.time ? duration || 0 : 0 }, said)
    }} />,
    deadline: () => <DeadlinePicker value={t.deadline} close={close} onChange={(deadline) => patch({ deadline })} />,
    priority: () => <PriorityPicker value={t.priority} close={close} onChange={(priority) => patch({ priority })} />,
    labels: () => <LabelPicker value={labels} onChange={setLabels} />,
    move: () => <ProjectPicker projectId={t.projectId} sectionId={t.sectionId} close={close} onChange={(projectId, sectionId) => act('Move', ['task', ids, { projectId, sectionId, parentId: '' }], `Moved to ${s.projects.find((p) => p.id === projectId)?.name ?? 'Inbox'}`)} />,
    reminders: () => <ReminderPicker value={t.reminders} timed={Boolean(t.due?.time)} onChange={(reminders) => patch({ reminders })} />,
    more: () => <MoreMenu tasks={tasks} ids={ids} close={close} anchor={anchor} />,
  }[type]
  return <Popover key={type + ids.join()} anchor={anchor} onClose={close} width={type === 'priority' ? 180 : 265}>{body()}</Popover>
}

function Toast({ toast, setToast }) {
  const { undo } = useApp()
  const ref = useRef(null)
  useEffect(() => {
    ref.current.showPopover()
    const id = setTimeout(() => setToast(null), toast.sticky ? 60000 : 7000)
    return () => clearTimeout(id)
  }, [toast, setToast])
  return (
    <div ref={ref} popover="manual" role={toast.error ? 'alert' : 'status'} className="toast fixed top-auto bottom-6 left-6 rounded-[8px] bg-[#282828] dark:bg-[#404040] text-white shadow-pop">
      <div className="flex max-w-[440px] items-center gap-4 py-2.5 pr-2.5 pl-4 text-[13px]">
        <span className="min-w-0 break-words">{toast.text}</span>
        {toast.undo && <button type="button" className="font-semibold text-[#ff9a8a] hover:underline" onClick={() => { setToast(null); undo() }}>Undo</button>}
        {toast.action && <button type="button" className="font-semibold text-[#ff9a8a] hover:underline" onClick={() => { setToast(null); toast.action.run() }}>{toast.action.label}</button>}
        <button type="button" aria-label="Dismiss" className="rounded p-1 hover:bg-white/15" onClick={() => setToast(null)}><X size={15} /></button>
      </div>
    </div>
  )
}

export function Overlay() {
  const { toast, setToast } = useApp()
  return <><TaskMenu />{toast && <Toast key={toast.id} toast={toast} setToast={setToast} />}</>
}

export function SelectionBar() {
  const { selected, setSelected, openMenu, complete, remove } = useApp()
  const ids = [...selected]
  const btn = (label, Icon, type) => <button type="button" className="icon-btn text-white hover:bg-white/15 hover:text-white" title={label} aria-label={label} onClick={(e) => openMenu(type, ids, e.currentTarget)}><Icon size={18} /></button>
  return (
    <div role="toolbar" aria-label="Selected tasks" className="toast fixed bottom-6 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 rounded-[10px] bg-[#282828] px-3 py-2 text-white shadow-pop">
      <span className="pr-2 text-[13px] font-semibold whitespace-nowrap">{ids.length} selected</span>
      <button type="button" className="icon-btn text-white hover:bg-white/15 hover:text-white" title="Complete" aria-label="Complete" onClick={() => { setSelected(new Set()); complete(ids, true) }}><CheckCheck size={18} /></button>
      {btn('Date', CalendarDays, 'due')}{btn('Priority', Flag, 'priority')}{btn('Labels', Tag, 'labels')}{btn('Move to', FolderInput, 'move')}
      <button type="button" className="icon-btn text-white hover:bg-white/15 hover:text-white" title="Delete" aria-label="Delete" onClick={() => { setSelected(new Set()); remove(ids) }}><Trash2 size={18} /></button>
      <button type="button" className="icon-btn text-white hover:bg-white/15 hover:text-white" title="Clear selection" aria-label="Clear selection" onClick={() => setSelected(new Set())}><X size={18} /></button>
    </div>
  )
}
