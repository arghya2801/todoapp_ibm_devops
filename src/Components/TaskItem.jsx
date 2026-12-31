import { memo, useState } from 'react'
import { AlarmClock, CalendarDays, Check, ChevronRight, GripVertical, Hash, Inbox, ListTree, MessageSquare, MoreHorizontal, Pencil, Repeat, StickyNote, Target } from 'lucide-react'
import { byId, byName, byParent, clock, colorOf, dayDiff, dayName, dueLabel, dueTone, plain, priorityColor, priorityName, span, useApp, useFns, useSteady } from '../lib'
import { dragSource, dropTarget } from '../drag'
import { Rich } from './ui'
import { TaskEditor } from './TaskEditor'

export function CheckCircle({ task, onLeave, size = 15 }) {
  const { complete } = useFns()
  if (task.content.startsWith('* ')) return <span className="grid shrink-0 place-items-center text-muted" style={{ width: size }}>•</span>
  return (
    <button type="button" role="checkbox" aria-checked={task.done} aria-label={`${task.done ? 'Reopen' : 'Complete'} ${plain(task.content)}`} title={priorityName(task.priority)}
      className="check grid shrink-0 place-items-center" style={{ width: size, height: size, borderRadius: task.parentId ? '50%' : size * 0.27, '--c': priorityColor(task.priority) }}
      onClick={(e) => { e.stopPropagation(); if (e.detail > 1) return; if (!task.done && !task.due?.rule) onLeave?.(true); complete([task.id], !task.done, e.shiftKey).then((ok) => ok || onLeave?.(false)) }}>
      <Check size={size - 5} strokeWidth={3.5} />
    </button>
  )
}

function Marks({ task, parent, subs, labels }) {
  const { go } = useFns()
  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted empty:hidden">
      {task.description && <span title={task.description}><StickyNote size={12} aria-label="Has a description" /></span>}
      {parent && <span className="inline-flex max-w-48 items-center gap-1"><ListTree size={12} /><span className="truncate">{parent}</span></span>}
      {subs && <span className="inline-flex items-center gap-1"><ListTree size={12} aria-label="Sub-tasks" />{subs}</span>}
      {task.comments.length > 0 && <span className="inline-flex items-center gap-1"><MessageSquare size={12} aria-label="Comments" />{task.comments.length}</span>}
      {task.reminders.length > 0 && <AlarmClock size={12} aria-label="Has reminders" />}
      {task.labels.map((n) => {
        const l = labels.get(n)
        return <button type="button" tabIndex={-1} key={n} className="rounded-full border px-1.5 text-[11px] leading-4 text-soft hover:text-ink" style={{ borderColor: `color-mix(in srgb, ${colorOf(l?.color)} 55%, transparent)` }} onClick={(e) => { e.stopPropagation(); if (l) go('label', l.id) }}>{n}</button>
      })}
    </span>
  )
}

function When({ task, showProject, hideDate, today, h24, tone, project, section, className = '' }) {
  const { go, openMenu } = useFns()
  const place = project?.name ?? 'Inbox'
  const left = task.deadline && !task.done ? dayDiff(task.deadline, today) : 9
  const onlyTime = hideDate && task.due?.date === hideDate
  const label = task.due && (onlyTime ? task.due.time && `${clock(task.due.time, h24)}${task.duration ? `, ${span(task.duration)}` : ''}` : dueLabel(task.due, today, h24, task.duration))
  return (
    <span className={`inline-flex max-w-full flex-wrap items-center gap-x-2.5 text-xs text-muted empty:hidden ${className}`}>
      {task.deadline && <span className={`inline-flex items-center gap-1 ${left < 1 ? 'text-late' : left < 2 ? 'text-tomorrow' : ''}`} title="Deadline"><Target size={12} aria-hidden />due {dayName(task.deadline, today).replace(/^(To|Ye).*/, (x) => x.toLowerCase())}</span>}
      {(label || task.due?.rule) && <button type="button" tabIndex={-1} title={task.due.rule ? `Repeats ${task.due.text}` : 'Change the date'} className={`inline-flex items-center gap-1 hover:underline ${tone}`} onClick={(e) => { e.stopPropagation(); openMenu('due', [task.id], e.currentTarget) }}>{task.due.rule && <Repeat size={11} aria-hidden />}{label || task.due.text}</button>}
      {showProject && (
        <button type="button" tabIndex={-1} title={section && `${place} / ${section.name}`} className="inline-flex max-w-40 items-center gap-1 hover:underline" onClick={(e) => { e.stopPropagation(); go(task.projectId === 'inbox' ? 'inbox' : 'project', task.projectId) }}>
          {project ? <Hash size={11} color={colorOf(project.color)} className="shrink-0" /> : <Inbox size={11} className="shrink-0" />}<span className="truncate">{place}</span>
        </button>
      )}
    </span>
  )
}

export function useRow(task, onDropTask) {
  const { picked, setSelected, openTask, setEditing, openMenu } = useFns()
  const ids = () => (picked().has(task.id) ? [...picked()] : [task.id])
  return {
    'data-task': task.id,
    tabIndex: 0,
    ...dragSource('task', ids),
    ...dropTarget('task', onDropTask),
    onContextMenu: (e) => {
      e.preventDefault()
      e.stopPropagation()
      openMenu('more', ids(), { left: e.clientX, top: e.clientY, bottom: e.clientY })
    },
    onClick: (e) => {
      const selected = picked()
      if (e.altKey) return setEditing(task.id)
      if (e.shiftKey && selected.size) {
        const all = [...document.querySelectorAll('[data-task]')].map((x) => x.dataset.task)
        const [a, b] = [all.indexOf([...selected].at(-1)), all.indexOf(task.id)].sort((x, y) => x - y)
        return setSelected(new Set([...selected, ...all.slice(Math.max(a, 0), b + 1)]))
      }
      if (e.ctrlKey || e.metaKey || selected.size) {
        const next = new Set(selected)
        if (!next.delete(task.id)) next.add(task.id)
        return setSelected(next)
      }
      openTask(task.id)
    },
  }
}

const row = (item) => function Row({ onDropTask, ...rest }) {
  const Body = item
  const { s, today, selected, editing } = useApp()
  const { task } = rest
  const drop = useSteady(onDropTask)
  drop.mode = onDropTask?.mode
  const kids = byParent(s.tasks).get(task.id)
  return (
    <Body {...rest} onDropTask={onDropTask && drop} today={today} h24={s.settings.time24} on={selected.has(task.id)} edit={editing === task.id}
      tone={task.due && !task.done ? dueTone(task.due, today) : ''} subs={kids ? `${kids.filter((t) => t.done).length}/${kids.length}` : ''}
      parent={rest.showProject && task.parentId ? byId(s.tasks).get(task.parentId)?.content : ''}
      project={byId(s.projects).get(task.projectId)} section={byId(s.sections).get(task.sectionId)} labels={byName(s.labels)} />
  )
}

export const TaskItem = row(memo(function Item({ task, depth = 0, showProject, hideDate, onDropTask, hasKids, on, edit, today, h24, tone, subs, parent, project, section, labels }) {
  const { act, setEditing, openMenu } = useFns()
  const [leaving, setLeaving] = useState(false)
  if (leaving && task.done) setLeaving(false)
  const [near, setNear] = useState(false)
  const row = useRow(task, onDropTask)
  if (edit) return <div className="py-1.5" style={{ marginLeft: depth * 23 }}><TaskEditor task={task} onClose={() => setEditing(null)} /></div>
  const btn = (label, Icon, type) => (
    <button type="button" tabIndex={-1} className="icon-btn" aria-label={label} title={label} onClick={(e) => { e.stopPropagation(); if (type === 'edit') setEditing(task.id); else openMenu(type, [task.id], e.currentTarget) }}><Icon size={15} /></button>
  )
  return (
    <div {...row} onPointerEnter={() => setNear(true)} onFocus={() => setNear(true)} style={{ marginLeft: depth * 23 - 6 }}
      className={`group/row relative -mx-1.5 flex gap-2 rounded-[5px] px-1.5 py-1 outline-offset-[-2px] ${on ? 'bg-accent-bg [--row:var(--accent-bg)]' : '[--row:var(--bg)] in-[dialog]:[--row:var(--raised)]'} ${leaving && !task.done ? 'leaving' : ''}`}>
      {near && <span className="reveal absolute top-1.5 -left-8 hidden w-8 items-center justify-end text-muted sm:flex">
        <GripVertical size={14} className="cursor-grab" />
      </span>}
      {hasKids && (
        <button type="button" tabIndex={-1} aria-label={task.collapsed ? 'Show sub-tasks' : 'Hide sub-tasks'} aria-expanded={!task.collapsed} className="absolute top-1.5 -left-3.5 rounded text-muted after:absolute after:-inset-1.5 after:right-0 hover:text-ink"
          onClick={(e) => { e.stopPropagation(); act('Update', ['task', [task.id], { collapsed: !task.collapsed }]) }}>
          <ChevronRight size={16} className={task.collapsed ? '' : 'rotate-90'} />
        </button>
      )}
      <div className="pt-[2.5px]"><CheckCircle task={task} onLeave={setLeaving} /></div>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2">
        <p title={task.content.length > 90 ? plain(task.content) : undefined} className={`line-clamp-2 max-w-full text-[14px] leading-5 break-words ${task.done ? 'text-muted line-through' : ''}`}><Rich text={task.content.replace(/^\* /, '')} /></p>
        <Marks {...{ task, parent, subs, labels }} />
        <When {...{ task, showProject, hideDate, today, h24, tone, project, section }} className="bg-(--row) sm:ml-auto sm:group-focus-within/row:-translate-x-[78px] sm:group-hover/row:-translate-x-[78px]" />
      </div>
      {near && <span className="reveal absolute top-0.5 right-0.5 flex bg-(--row) pl-1.5">
        {btn('Edit', Pencil, 'edit')}{btn('Set date', CalendarDays, 'due')}{btn('More actions', MoreHorizontal, 'more')}
      </span>}
    </div>
  )
}))

export const TaskCard = row(memo(function Card({ task, showProject, hideDate, onDropTask, on, edit, today, h24, tone, subs, parent, project, section, labels }) {
  const { setEditing, openMenu } = useFns()
  const [leaving, setLeaving] = useState(false)
  if (leaving && task.done) setLeaving(false)
  const row = useRow(task, onDropTask)
  if (edit) return <TaskEditor task={task} onClose={() => setEditing(null)} />
  return (
    <div {...row} className={`group/row relative flex gap-2 rounded-[7px] border border-line bg-raised px-2 py-1.5 hover:shadow-[0_1px_4px_#0000001f] ${on ? 'bg-accent-bg' : ''} ${leaving && !task.done ? 'leaving' : ''}`}>
      <div className="pt-[2.5px]"><CheckCircle task={task} onLeave={setLeaving} /></div>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2">
        <p className={`w-full leading-5 break-words ${task.done ? 'text-muted line-through' : ''}`}><Rich text={task.content.replace(/^\* /, '')} /></p>
        <When {...{ task, showProject, hideDate, today, h24, tone, project, section }} />
        <Marks {...{ task, parent, subs, labels }} />
      </div>
      <button type="button" tabIndex={-1} className="icon-btn reveal absolute top-1 right-1 bg-raised" aria-label="More actions" onClick={(e) => { e.stopPropagation(); openMenu('more', [task.id], e.currentTarget) }}><MoreHorizontal size={17} /></button>
    </div>
  )
}))
