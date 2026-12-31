import { useEffect, useRef, useState } from 'react'
import { AlarmClock, CalendarDays, ChevronDown, ChevronUp, Flag, Hash, Inbox, MessageSquare, MoreHorizontal, Plus, Repeat, Tag, Target, Trash2, X } from 'lucide-react'
import { clock, colorOf, dayName, dueLabel, dueTone, fmt, priorityColor, priorityName, projectName, reminderLabel, useApp, useFns } from '../lib'
import { TaskEditor } from './TaskEditor'
import { CheckCircle, TaskItem } from './TaskItem'
import { Modal } from './Modal'
import { Rich } from './ui'

function Attr({ label, icon: Icon, color, fill = 'none', children, empty, type, task }) {
  const { openMenu } = useApp()
  return (
    <div className="py-px">
      <button type="button" className={`flex w-full items-center gap-2 rounded-[5px] px-2 text-left hover:bg-hover min-h-7 py-1`} onClick={(e) => openMenu(type, [task.id], e.currentTarget)}>
        <span className="w-[60px] shrink-0 text-xs text-muted">{label}</span>
        {empty ? <Plus size={14} className="text-muted" /> : <>{Icon && <Icon size={14} color={color} fill={fill} className="shrink-0" />}<span className="min-w-0 flex-1 text-[13px] break-words">{children}</span></>}
      </button>
    </div>
  )
}

const drafts = new Map()

function Comments({ task }) {
  const { act, today, s } = useApp()
  const [text, setText] = useState(drafts.get(task.id) ?? '')
  useEffect(() => { drafts.set(task.id, text) }, [task.id, text])
  const add = async () => {
    if (!text.trim()) return
    const at = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)
    if (await act('Update', ['task', [task.id], { comments: [...task.comments, { id: crypto.randomUUID(), text: text.trim(), at }] }])) setText('')
  }
  return (
    <section className="mt-4">
      <h3 className="mb-1 text-[13px] font-bold">Comments {task.comments.length > 0 && <span className="font-normal text-muted">{task.comments.length}</span>}</h3>
      {task.comments.map((c) => (
        <div key={c.id} className="group/row flex gap-2 py-1">
          <MessageSquare size={16} className="mt-0.5 shrink-0 text-muted" />
          <div className="min-w-0 flex-1"><p className="text-xs text-muted">{dayName(c.at.slice(0, 10), today)} {clock(c.at.slice(11), s.settings.time24)}</p><p data-selectable className="break-words whitespace-pre-wrap"><Rich text={c.text} /></p></div>
          <button type="button" className="icon-btn reveal" aria-label="Delete comment" onClick={() => act('Update', ['task', [task.id], { comments: task.comments.filter((x) => x.id !== c.id) }], 'Comment deleted')}><Trash2 size={15} /></button>
        </div>
      ))}
      <form className="mt-1 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); add() }}>
        <textarea rows={1} data-comment aria-label="Comment" placeholder="Comment" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); add() } }}
          className="field h-auto min-h-8 resize-none py-1.5 [field-sizing:content]" />
        <button className="btn-main h-8" disabled={!text.trim()}>Comment</button>
      </form>
    </section>
  )
}

function Body({ task }) {
  const { act } = useApp()
  const { has } = useFns()
  const [edit, setEdit] = useState(false)
  const [content, setContent] = useState(task.content)
  const [description, setDescription] = useState(task.description)
  const [seen, setSeen] = useState(task)
  if (seen !== task) {
    setSeen(task)
    if (seen.content !== task.content) setContent(task.content)
    if (seen.description !== task.description) setDescription(task.description)
  }
  const latest = useRef(null)
  useEffect(() => { latest.current = () => { if (edit && has(task.id) && content.trim() && (content !== task.content || description !== task.description)) act('Update', ['task', [task.id], { content: content.trim(), description }], 'Changes saved') } })
  useEffect(() => () => latest.current(), [])
  const start = () => { setContent(task.content); setDescription(task.description); setEdit(true) }
  const save = async () => {
    if (content.trim() && (await act('Update', ['task', [task.id], { content: content.trim(), description }]))) setEdit(false)
  }
  if (!edit) {
    return (
      <div className="min-w-0 flex-1 cursor-text rounded" tabIndex={0} role="button" aria-label="Edit name and description" onClick={() => getSelection().isCollapsed && start()} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) { e.preventDefault(); start() } }}>
        <h2 data-selectable className={`text-[16px] leading-6 font-semibold break-words ${task.done ? 'text-muted line-through' : ''}`}><Rich text={task.content.replace(/^\* /, '')} /></h2>
        <p data-selectable className={`mt-0.5 break-words whitespace-pre-wrap ${task.description ? '' : 'text-muted'}`}>{task.description ? <Rich text={task.description} /> : 'Add a description'}</p>
      </div>
    )
  }
  return (
    <form className="min-w-0 flex-1" onSubmit={(e) => { e.preventDefault(); save() }} onKeyDown={(e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setEdit(false) }
      if (e.key === 'Enter' && (e.ctrlKey || e.target.dataset.name)) { e.preventDefault(); save() }
    }}>
      <div className="rounded-[10px] border border-line px-3 py-2 focus-within:border-muted">
        <textarea autoFocus data-name="1" rows={1} aria-label="Task name" value={content} onChange={(e) => setContent(e.target.value.replace(/\n/g, ' '))} className="w-full resize-none bg-transparent text-[16px] font-semibold [field-sizing:content]" />
        <textarea rows={2} aria-label="Description" placeholder="Description" value={description} onChange={(e) => setDescription(e.target.value)} className="w-full resize-none bg-transparent [field-sizing:content]" />
      </div>
      <div className="mt-2 flex justify-end gap-2"><button type="button" className="btn-plain" onClick={() => setEdit(false)}>Cancel</button><button className="btn-main" disabled={!content.trim()}>Save</button></div>
    </form>
  )
}

export function TaskModal({ task, onClose }) {
  const { s, today, openTask, openMenu, go, act } = useApp()
  const [adding, setAdding] = useState(false)
  const [siblings, setSiblings] = useState([])
  const main = useRef(null)
  useEffect(() => { setSiblings([...document.querySelectorAll('main [data-task]')].map((x) => x.dataset.task)) }, [])
  useEffect(() => { main.current?.scrollTo({ top: 0 }); setAdding(false) }, [task.id])
  const subs = s.tasks.filter((t) => t.parentId === task.id)
  const parent = s.tasks.find((t) => t.id === task.parentId)
  const project = s.projects.find((p) => p.id === task.projectId)
  const section = s.sections.find((x) => x.id === task.sectionId)
  const at = siblings.indexOf(task.id)
  const h24 = s.settings.time24
  const place = (ids, zone, t) => act('Move', ['task', ids, { projectId: task.projectId, sectionId: task.sectionId, parentId: zone === 'child' ? t.id : task.id, ...(zone === 'child' ? {} : { [zone === 'before' ? 'beforeId' : 'afterId']: t.id }) }])
  return (
    <Modal layer="task" label={task.content} onClose={onClose} className="m-auto h-[min(500px,92vh)] w-[min(760px,94vw)] overflow-hidden">
      <div className="flex h-full flex-col">
        <header className="flex shrink-0 items-center gap-0.5 border-b border-line py-1.5 pr-2 pl-4">
          <button type="button" className="flex min-w-0 items-center gap-1.5 hover:underline" onClick={() => { onClose(); go(project ? 'project' : 'inbox', task.projectId) }}>
            {project ? <Hash size={15} color={colorOf(project.color)} /> : <Inbox size={15} />}<span className="truncate">{projectName(s, task.projectId)}{section && ` / ${section.name}`}</span>
          </button>
          <span className="flex-1" />
          <button type="button" className="icon-btn" aria-label="Previous task" disabled={at < 1} onClick={() => openTask(siblings[at - 1])}><ChevronUp size={18} /></button>
          <button type="button" className="icon-btn" aria-label="Next task" disabled={at < 0 || at >= siblings.length - 1} onClick={() => openTask(siblings[at + 1])}><ChevronDown size={18} /></button>
          <button type="button" className="icon-btn" aria-label="More actions" onClick={(e) => openMenu('more', [task.id], e.currentTarget)}><MoreHorizontal size={18} /></button>
          <button type="button" className="icon-btn" aria-label="Close" data-autofocus onClick={onClose}><X size={18} /></button>
        </header>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto sm:flex-row sm:overflow-hidden">
          <div ref={main} className="min-w-0 flex-1 px-4 py-3 sm:overflow-y-auto">
            {parent && <button type="button" className="mb-1 ml-[26px] text-[13px] text-muted hover:underline" onClick={() => openTask(parent.id)}>Part of {parent.content}</button>}
            <div className="flex gap-2.5"><div className="pt-1"><CheckCircle task={task} size={16} /></div><Body key={task.id} task={task} /></div>
            <section className="mt-3 pl-[26px]">
              {subs.length > 0 && <h3 className="mb-1 text-[13px] font-bold">Sub-tasks <span className="font-normal text-muted">{subs.filter((t) => t.done).length}/{subs.length}</span></h3>}
              {subs.map((t) => <TaskItem key={t.id} task={t} onDropTask={(ids, zone) => place(ids, zone, t)} />)}
              {adding ? <TaskEditor key={task.id} className="mt-2" defaults={{ parentId: task.id, projectId: task.projectId, sectionId: task.sectionId }} onClose={() => setAdding(false)} />
                : !task.done && <button type="button" className="btn mt-1 px-1 text-soft hover:bg-hover" onClick={() => setAdding(true)}><Plus size={16} />Add sub-task</button>}
              <Comments key={task.id} task={task} />
            </section>
          </div>
          <aside className="shrink-0 bg-side px-2 py-2 sm:w-[230px] sm:overflow-y-auto">
            <Attr task={task} type="move" label="Project" icon={project ? Hash : Inbox} color={project && colorOf(project.color)}>{projectName(s, task.projectId)}{section && ` / ${section.name}`}</Attr>
            <Attr task={task} type="due" label="Date" icon={task.due?.rule ? Repeat : CalendarDays} empty={!task.due}>{task.due && <span className={dueTone(task.due, today)}>{dueLabel(task.due, today, h24, task.duration)}{task.due.rule && task.due.text && <span className="block text-xs text-muted">{task.due.text}</span>}</span>}</Attr>
            <Attr task={task} type="deadline" label="Deadline" icon={Target} empty={!task.deadline}>{task.deadline && dayName(task.deadline, today)}</Attr>
            <Attr task={task} type="priority" label="Priority" icon={Flag} color={priorityColor(task.priority)} fill={task.priority < 4 ? priorityColor(task.priority) : 'none'}>{priorityName(task.priority)}</Attr>
            <Attr task={task} type="labels" label="Labels" icon={Tag} empty={!task.labels.length}>{task.labels.join(', ')}</Attr>
            <Attr task={task} type="reminders" label="Reminders" icon={AlarmClock} empty={!task.reminders.length}>{task.reminders.map((r) => reminderLabel(r, h24)).join(', ')}</Attr>
            <p className="px-2 pt-3 text-xs text-muted">Added {fmt(task.createdAt.slice(0, 10), { month: 'short', day: 'numeric', year: 'numeric' })}{task.done && <><br />Completed {fmt(task.doneAt.slice(0, 10), { month: 'short', day: 'numeric', year: 'numeric' })}</>}</p>
          </aside>
        </div>
      </div>
    </Modal>
  )
}
