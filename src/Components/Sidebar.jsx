import { Activity, CalendarRange, ChevronDown, Command, Filter, Inbox, LayoutGrid, LogOut, PanelLeft, Plus, PlusCircle, Search, Settings, Tag, Trophy } from 'lucide-react'
import { api, byProject, colorOf, inToday, toDate, useApp } from '../lib'
import { dragSource, dropTarget } from '../drag'
import { ItemMenu } from '../Pages/View'
import { Dropdown, Line, Pie, Row, TodayIcon } from './ui'

function Item({ icon: Icon, mark, label, count, late, on, color, onClick, drop, children, depth = 0, menu, drag = {} }) {
  return (
    <div className={`group/row relative flex min-h-7 items-center rounded-[5px] ${on ? 'bg-sel font-semibold' : 'hover:bg-hover'}`} onContextMenu={menu && ((e) => { e.preventDefault(); e.currentTarget.querySelector('[aria-label^="Actions for"]')?.click() })} {...drag} {...drop}>
      <button type="button" aria-current={on ? 'page' : undefined} className="flex min-w-0 flex-1 items-center gap-2 self-stretch px-2 text-left" style={{ paddingLeft: 8 + depth * 16 }} onClick={onClick}>
        {mark ?? (Icon && <Icon size={16} color={color} className="shrink-0" />)}<span className="truncate">{label}</span>
      </button>
      {count > 0 && <span className={`pr-2 text-xs font-normal tabular-nums ${late ? 'text-late' : 'text-muted'} ${menu ? 'group-hover/row:hidden' : ''}`}>{count}</span>}
      {menu && <span className="hidden group-focus-within/row:flex group-hover/row:flex has-[[data-open]]:flex">{menu}</span>}
      {children}
    </div>
  )
}

export function Sidebar({ onPick }) {
  const { s, stats, today, route, go, open, act, newTask } = useApp()
  const openTasks = s.tasks.filter((t) => !t.done)
  const archived = new Set(s.projects.filter((p) => p.archived).map((p) => p.id))
  const visible = openTasks.filter((t) => !archived.has(t.projectId))
  const count = (f) => visible.filter(f).length
  const late = count((t) => t.due && t.due.date < today)
  const nav = (view, id) => () => { go(view, id); onPick?.() }
  const is = (view, id) => route.view === view && (!id || route.id === id)
  const toProject = (projectId) => (ids) => act('Move', ['task', ids, { projectId, sectionId: '', parentId: '' }], `Moved to ${projectId === 'inbox' ? 'Inbox' : s.projects.find((p) => p.id === projectId).name}`)
  const favs = [...s.projects.filter((p) => p.favorite && !p.archived).map((x) => ['project', x]), ...s.labels.filter((l) => l.favorite).map((x) => ['label', x, Tag]), ...s.filters.filter((f) => f.favorite).map((x) => ['filter', x, Filter])]
  const goal = s.settings.dailyGoal
  const pie = (p) => { const all = byProject(s.tasks).get(p.id) ?? []; return <Pie done={all.filter((t) => t.done).length} total={all.length} color={colorOf(p.color)} size={14} /> }

  const branch = (parentId, depth) => s.projects.filter((p) => p.parentId === parentId && !p.archived).map((p) => {
    const kids = s.projects.some((x) => x.parentId === p.id && !x.archived)
    const drop = (ids, zone, kind) => {
      if (kind === 'task') return toProject(p.id)(ids)
      if (ids.includes(p.id)) return
      return act('Move', ['project', ids, zone === 'child' ? { parentId: p.id } : { parentId: p.parentId, [zone === 'before' ? 'beforeId' : 'afterId']: p.id }])
    }
    drop.mode = 'tree'
    return (
      <div key={p.id}>
        <Item mark={pie(p)} label={p.name} depth={depth} count={(byProject(s.tasks).get(p.id) ?? []).filter((t) => !t.done).length} on={is('project', p.id)} onClick={nav('project', p.id)}
          drag={dragSource('project', [p.id])} drop={dropTarget('task project', drop)} menu={<ItemMenu kind="project" item={p} />}>
          {kids && <button type="button" className="icon-btn" aria-label={p.collapsed ? `Show projects in ${p.name}` : `Hide projects in ${p.name}`} aria-expanded={!p.collapsed} onClick={() => act('Update', ['project', [p.id], { collapsed: !p.collapsed }])}><ChevronDown size={15} className={p.collapsed ? '-rotate-90' : ''} /></button>}
        </Item>
        {kids && !p.collapsed && branch(p.id, depth + 1)}
      </div>
    )
  })

  return (
    <nav aria-label="Main" className="flex h-full w-[240px] flex-col bg-side">
      <div className="flex h-11 shrink-0 items-center gap-1 px-2">
        <Dropdown width={250} button={(b) => (
          <button type="button" className="btn min-w-0 px-1.5 hover:bg-hover" {...b}>
            <span className="grid size-5 place-items-center rounded-full bg-accent text-[11px] font-bold text-on-accent">{(s.settings.name || 'M')[0].toUpperCase()}</span>
            <span className="truncate">{s.settings.name || 'My tasks'}</span><ChevronDown size={14} />
          </button>
        )}>
          {(close) => <>
            <Row icon={Trophy} hint="O P" onClick={() => { close(); open({ type: 'stats' }) }}>Productivity</Row>
            <Row icon={Activity} hint="G A" onClick={() => { close(); nav('activity')() }}>Activity</Row>
            <Row icon={Command} hint="?" onClick={() => { close(); open({ type: 'shortcuts' }) }}>Keyboard shortcuts</Row>
            <Line />
            <Row icon={Settings} hint="O S" onClick={() => { close(); open({ type: 'settings' }) }}>Settings</Row>
            <Row icon={LogOut} onClick={() => api.Quit()}>Quit</Row>
          </>}
        </Dropdown>
        <span className="flex-1" />
        {goal > 0 && (
          <button type="button" className="btn gap-1 px-1 text-xs font-normal text-muted tabular-nums hover:bg-hover" title={`${stats.today} of ${goal} tasks today`} aria-label={`Productivity: ${stats.today} of ${goal} tasks today`} onClick={() => open({ type: 'stats' })}>
            <svg viewBox="0 0 36 36" className="size-4 -rotate-90"><circle cx="18" cy="18" r="14" fill="none" stroke="var(--line)" strokeWidth="5" /><circle cx="18" cy="18" r="14" fill="none" stroke="var(--accent)" strokeWidth="5" pathLength="100" strokeDasharray={`${Math.min(100, (stats.today / goal) * 100)} 100`} /></svg>{stats.today}/{goal}
          </button>
        )}
        <button type="button" className="icon-btn" aria-label="Settings" title="Settings (O then S)" onClick={() => { onPick?.(); open({ type: 'settings' }) }}><Settings size={15} /></button>
        <button type="button" className="icon-btn" aria-label="Hide sidebar" title="Hide sidebar (M)" onClick={() => onPick ? onPick() : act('Update', ['settings', [], { sidebarHidden: true }])}><PanelLeft size={16} /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        <button type="button" className="flex min-h-7 w-full items-center gap-2 rounded-[5px] px-2 font-semibold text-accent-ink hover:bg-hover" title="Add task (Q)" onClick={() => { onPick?.(); newTask() }}><PlusCircle size={16} fill="var(--accent)" color="var(--side)" className="scale-125" />Add task</button>
        <Item icon={Search} label="Search" onClick={() => { onPick?.(); open({ type: 'command' }) }} />
        <Item icon={Inbox} color="var(--p3)" label="Inbox" count={count((t) => t.projectId === 'inbox')} on={is('inbox')} onClick={nav('inbox', 'inbox')} drop={dropTarget('task', toProject('inbox'), 'in')} />
        <Item mark={<TodayIcon day={toDate(today).getDate()} color="var(--today)" />} label="Today" count={count((t) => inToday(t, today))} late={late > 0 && !is('today')} on={is('today')} onClick={nav('today')} drop={dropTarget('task', (ids) => act('Reschedule', [ids, today, ''], 'Moved to today'), 'in')} />
        <Item icon={CalendarRange} color="var(--week)" label="Upcoming" on={is('upcoming')} onClick={nav('upcoming')} />
        <Item icon={LayoutGrid} color="var(--p2)" label="Filters & Labels" on={is('filters')} onClick={nav('filters')} />
        {favs.length > 0 && <>
          <h2 className="px-2 pt-3 pb-0.5 text-xs font-semibold text-muted">Favorites</h2>
          {favs.map(([kind, x, Icon]) => <Item key={x.id} icon={Icon} mark={kind === 'project' ? pie(x) : undefined} color={colorOf(x.color)} label={x.name} on={is(kind, x.id)} onClick={nav(kind, x.id)} drop={kind === 'project' ? dropTarget('task', toProject(x.id), 'in') : {}} menu={<ItemMenu kind={kind} item={x} />} />)}
        </>}
        <div className="group/row flex items-center pt-3 pb-0.5 pl-2">
          <button type="button" className="flex-1 text-left text-xs font-semibold text-muted hover:text-ink" onClick={nav('projects')}>My Projects</button>
          <button type="button" className="icon-btn" aria-label="Add project" onClick={() => open({ type: 'edit', kind: 'project', item: {} })}><Plus size={15} /></button>
        </div>
        {branch('', 0)}
        {!s.projects.some((p) => !p.archived) && <p className="px-2 text-[13px] text-muted">Group related tasks in a project.</p>}
      </div>
    </nav>
  )
}
