import { useEffect, useRef } from 'react'
import { useApp } from '../lib'
import { Overlay } from './Overlay'

export function Modal({ onClose, children, className = '', label, layer }) {
  const { layer: top } = useApp()
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    const back = document.activeElement
    const row = back?.closest?.('[data-task]')?.dataset.task
    if (!el.open) el.showModal()
    el.querySelector('[data-autofocus]')?.focus()
    return () => { setTimeout(() => { if (document.activeElement === document.body) (back?.isConnected && back !== document.body ? back : row && document.querySelector(`main [data-task="${row}"]`))?.focus() }) }
  }, [])
  const leave = () => { if (ref.current.contains(document.activeElement)) document.activeElement.blur(); onClose() }
  const outside = (e) => { const r = ref.current.getBoundingClientRect(); return e.target === ref.current && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) }
  return (
    <dialog ref={ref} aria-label={label} onCancel={(e) => { e.preventDefault(); leave() }}
      onKeyDown={(e) => { if (e.key !== 'Escape' && layer !== 'task') e.stopPropagation() }}
      onMouseDown={(e) => { if (outside(e)) leave() }}
      className={`rounded-[10px] bg-raised p-0 shadow-pop outline-none ${className}`}>
      {children}
      {top === layer && <Overlay />}
    </dialog>
  )
}
