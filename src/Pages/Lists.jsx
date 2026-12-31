import { useState } from 'react'
import { Activity, CheckCheck, CircleCheck, Filter, Flame, Hash, Inbox, LayoutGrid, Plus, RotateCcw, Tag, Trophy, TriangleAlert } from 'lucide-react'
import { byId, colorOf, dayName, clock, projectName, tree, useApp } from '../lib'
import { dragSource, dropTarget } from '../drag'
import { ItemMenu } from './View'

const Page = ({ title, mark, children }) => (
  <div className="h-full overflow-y-auto [scrollbar-gutter:stable]"><div className="mx-auto max-w-[720px] pt-2 pr-5 pb-16 pl-11"><h1 className="mb-3 flex items-center gap-2 text-[20px] leading-7 font-bold tracking-[-0.01em]">{mark}{title}</h1>{children}</div></div>
)

function Items({ kind, title, items, icon: Icon, empty }) {
  const { s, go, open, act } = useApp()
  return (
    <section className="mb-6">
      <header className="flex items-center border-b border-line pb-0.5"><h2 className="flex-1 font-semibold text-accent-ink">{title}</h2>
        <button type="button" className="icon-btn" aria-label={`Add ${kind}`} onClick={() => open({ type: 'edit', kind, item: {} })}><Plus size={18} /></button>
      </header>
      {!items.length && <p className="py-3 text-[13px] text-muted">{empty}</p>}
      {items.map((x) => {
        const n = kind === 'label' ? s.tasks.filter((t) => !t.done && t.labels.includes(x.name) && !byId(s.projects).get(t.projectId)?.archived).length : 0
        return (
          <div key={x.id} className="group/row flex min-h-7 items-center gap-2 rounded-[5px]" {...dragSource(kind, [x.id])}
            {...dropTarget(kind, (ids, zone) => act('Move', [kind, ids, { [zone === 'before' ? 'beforeId' : 'afterId']: x.id }]))}>
            <button type="button" className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left" onClick={() => go(kind, x.id)}>
              {Icon && <Icon size={16} color={colorOf(x.color)} className="shrink-0" />}<span className="truncate">{x.name}</span>
              {x.query && <span className="truncate text-xs text-muted">{x.query}</span>}
            </button>
            <span className="text-xs text-muted">{n || ''}</span>
            <ItemMenu kind={kind} item={x} />
          </div>
        )
      })}
    </section>
  )
}

export function FiltersPage() {
  const { s } = useApp()
  return (
    <Page title="Filters & Labels" mark={<LayoutGrid size={19} color="var(--p2)" />}>
      <Items kind="filter" title="Filters" items={s.filters} icon={Filter} empty={'Save a search you use often, like "(today | overdue) & p1".'} />
      <Items kind="label" title="Labels" items={s.labels} icon={Tag} empty="Type @ and a name while adding a task to make your first label." />
    </Page>
  )
}

export function ProjectsPage() {
  const { s, go, open } = useApp()
  const [archived, setArchived] = useState(false)
  const list = tree(s.projects.filter((p) => p.archived === archived).map((p, _, all) => ({ ...p, parentId: all.some((x) => x.id === p.parentId) ? p.parentId : '' })))
  return (
    <Page title="My Projects" mark={<Hash size={19} className="text-muted" />}>
      <div className="mb-3 flex gap-2">
        <select aria-label="Show" className="field w-44" value={archived ? 'a' : ''} onChange={(e) => setArchived(e.target.value === 'a')}><option value="">Active projects</option><option value="a">Archived projects</option></select>
        <button type="button" className="btn-plain h-8" onClick={() => open({ type: 'edit', kind: 'project', item: {} })}><Plus size={16} />Add project</button>
      </div>
      {list.map((p) => (
        <div key={p.id} className="group/row flex min-h-7 items-center" style={{ paddingLeft: p.depth * 24 }}>
          <button type="button" className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left" onClick={() => go('project', p.id)}><Hash size={16} color={colorOf(p.color)} className="shrink-0" /><span className="truncate">{p.name}</span></button>
          <span className="text-xs text-muted">{s.tasks.filter((t) => !t.done && t.projectId === p.id).length || ''}</span>
          <ItemMenu kind="project" item={p} />
        </div>
      ))}
      {!list.length && <p className="py-6 text-muted">{archived ? 'Projects you archive are kept here.' : 'Group related tasks in a project.'}</p>}
    </Page>
  )
}

const KINDS = {
  added: ['Added', Plus], completed: ['Completed', CircleCheck], uncompleted: ['Reopened', RotateCcw],
  dailyGoal: ['Daily goal reached', Trophy], weeklyGoal: ['Weekly goal reached', Flame], overdue: ['Tasks 5 or more days overdue', TriangleAlert],
}

export function ActivityPage() {
  const { s, today, openTask, act } = useApp()
  const [kind, setKind] = useState('completed')
  const [project, setProject] = useState('')
  const [limit, setLimit] = useState(100)
  const list = s.activity.filter((a) => (!kind || a.type === kind) && (!project || a.projectId === project)).reverse()
  const days = Map.groupBy(list.slice(0, limit), (a) => a.at.slice(0, 10))
  return (
    <Page title="Activity" mark={<Activity size={19} className="text-muted" />}>
      <div className="mb-5 flex gap-2">
        <select aria-label="Type" className="field w-44" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">Everything</option><option value="completed">Completed tasks</option><option value="added">Added tasks</option>
        </select>
        <select aria-label="Project" className="field w-44" value={project} onChange={(e) => setProject(e.target.value)}>
          <option value="">All projects</option><option value="inbox">Inbox</option>{s.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>
      {!list.length && <div className="py-12 text-center text-muted"><CheckCheck size={32} className="mx-auto mb-3" />Nothing here yet. Finish a task and it shows up in this list.</div>}
      {[...days].map(([d, items]) => (
        <section key={d} className="mb-5">
          <h2 className="border-b border-line pb-1 font-semibold text-accent-ink">{dayName(d, today)}</h2>
          {items.map((a, i) => {
            const [label, Icon] = KINDS[a.type] ?? [a.type, CircleCheck]
            const t = byId(s.tasks).get(a.taskId)
            return (
              <div key={i} className="group/row flex min-h-7 items-center gap-2.5">
                <Icon size={16} className="shrink-0 text-muted" />
                <button type="button" disabled={!t} className="min-w-0 flex-1 truncate text-left enabled:hover:underline disabled:opacity-100" onClick={() => openTask(t.id)}>
                  <span className="text-muted">{label}</span> {a.content}
                </button>
                {a.type === 'completed' && t?.done && <button type="button" className="reveal text-accent-ink hover:underline" onClick={() => act('Complete', [[t.id], false, false], 'Task reopened')}>Reopen</button>}
                {a.karma !== 0 && <span className="text-xs text-muted tabular-nums">{a.karma > 0 ? '+' : ''}{a.karma} karma</span>}
                {a.projectId && <span className="flex max-w-32 items-center gap-1 text-xs text-muted"><span className="truncate">{projectName(s, a.projectId)}</span>{a.projectId === 'inbox' ? <Inbox size={12} /> : <Hash size={12} />}</span>}
                <span className="w-16 text-right text-xs text-muted">{clock(a.at.slice(11, 16), s.settings.time24)}</span>
              </div>
            )
          })}
        </section>
      ))}
      {list.length > limit && <button type="button" className="btn-plain" onClick={() => setLimit(limit + 100)}>Show older</button>}
    </Page>
  )
}
