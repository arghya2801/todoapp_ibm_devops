let held = null

export const dragSource = (kind, ids) => ({
  draggable: true,
  onDragStart: (e) => {
    e.stopPropagation()
    held = { kind, ids: typeof ids === 'function' ? ids() : ids }
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', '')
  },
  onDragEnd: () => {
    held = null
    document.querySelectorAll('[data-drop]').forEach((x) => delete x.dataset.drop)
  },
})

const zoneOf = (e, mode) => {
  if (mode === 'in') return 'in'
  const r = e.currentTarget.getBoundingClientRect()
  if (mode === 'x') return e.clientX < r.left + r.width / 2 ? 'before' : 'after'
  if (e.clientY < r.top + r.height / 2) return 'before'
  return mode === 'tree' && e.clientX > r.left + 60 ? 'child' : 'after'
}

export function dropTarget(kinds, onDrop, mode = 'y') {
  if (!onDrop) return {}
  const ok = () => held && kinds.split(' ').includes(held.kind)
  return {
    onDragOver: (e) => {
      if (!ok()) return
      e.preventDefault()
      e.stopPropagation()
      e.currentTarget.dataset.drop = zoneOf(e, onDrop.mode ?? mode)
    },
    onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) delete e.currentTarget.dataset.drop },
    onDrop: (e) => {
      if (!ok()) return
      e.preventDefault()
      e.stopPropagation()
      const zone = zoneOf(e, onDrop.mode ?? mode)
      delete e.currentTarget.dataset.drop
      onDrop(held.ids, zone, held.kind, e)
    },
  }
}
