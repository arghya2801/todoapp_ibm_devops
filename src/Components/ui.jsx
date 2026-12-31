import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'

export function Popover({ anchor, onClose, children, className = '', width }) {
  const ref = useRef(null)
  const close = useRef(onClose)
  useEffect(() => { close.current = onClose })
  useLayoutEffect(() => {
    const el = ref.current
    const back = document.activeElement
    el.showPopover()
    const place = () => {
      const a = anchor instanceof Element ? anchor.getBoundingClientRect() : anchor
      const { offsetWidth: w, offsetHeight: h } = el
      const below = a.bottom + 4
      el.style.left = `${Math.max(8, Math.min(a.left, innerWidth - w - 8))}px`
      el.style.top = `${below + h > innerHeight - 8 ? Math.max(8, a.top - h - 4 < 8 ? innerHeight - h - 8 : a.top - h - 4) : below}px`
    }
    place()
    const watch = new ResizeObserver(place)
    watch.observe(el)
    if (!el.contains(document.activeElement)) (el.querySelector('[data-autofocus]') ?? el.querySelector('input,button'))?.focus()
    const outside = (e) => { if (!el.contains(e.target) && !(anchor instanceof Element && anchor.contains(e.target))) close.current() }
    addEventListener('mousedown', outside, true)
    addEventListener('resize', place)
    return () => {
      watch.disconnect()
      removeEventListener('mousedown', outside, true)
      removeEventListener('resize', place)
      if (back?.isConnected && (document.activeElement === document.body || el.contains(document.activeElement))) back.focus({ preventScroll: true })
    }
  }, [anchor])
  const keys = (e) => {
    e.stopPropagation()
    if (e.key === 'Escape') { e.preventDefault(); onClose() }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const rows = [...ref.current.querySelectorAll('.menu-row')]
      if (!rows.length) return
      e.preventDefault()
      const i = rows.indexOf(document.activeElement)
      rows[(i + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length].focus()
    }
  }
  return (
    <div ref={ref} popover="manual" tabIndex={-1} onKeyDown={keys} onClick={(e) => e.stopPropagation()} style={{ width }}
      className={`rounded-[10px] bg-raised p-1.5 shadow-pop outline-none max-h-[min(560px,90vh)] overflow-y-auto ${className}`}>
      {children}
    </div>
  )
}

export function Dropdown({ button, children, className, width = 230 }) {
  const [at, setAt] = useState(null)
  return (
    <>
      {button({ onClick: (e) => { e.stopPropagation(); setAt(at ? null : e.currentTarget) }, 'aria-expanded': Boolean(at), 'data-open': at ? '' : undefined })}
      {at && <Popover anchor={at} onClose={() => setAt(null)} className={className} width={width}>{children(() => setAt(null))}</Popover>}
    </>
  )
}

export function Row({ icon: Icon, children, hint, danger, color, ...rest }) {
  return (
    <button type="button" className={`menu-row ${danger ? 'text-late' : ''}`} {...rest}>
      {Icon && <Icon size={16} className="shrink-0" style={{ color }} />}
      <span className="flex-1 truncate">{children}</span>
      {hint && <span className="text-muted text-xs">{hint}</span>}
    </button>
  )
}

export function Pie({ done, total, color, size = 16 }) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} className="shrink-0 -rotate-90" fill="none" stroke={color} aria-hidden>
      <circle cx="8" cy="8" r="7" strokeWidth="1.5" />
      {done > 0 && <circle cx="8" cy="8" r="2.4" strokeWidth="4.8" pathLength="100" strokeDasharray={`${(done / total) * 100} 100`} />}
    </svg>
  )
}

export function TodayIcon({ day, size = 16, color = 'currentColor' }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} className="shrink-0" fill="none" stroke={color} strokeWidth="2" aria-hidden><rect x="3" y="4" width="18" height="17" rx="3" /><path d="M3 8.5h18" /><text x="12" y="18.2" textAnchor="middle" fontSize="9" fontWeight="700" fill={color} stroke="none">{day}</text></svg>
}

export const Line = () => <hr className="my-1.5 border-line" />

export function Toggle({ checked, onChange, label }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
      className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${checked ? 'bg-accent' : 'bg-[var(--p4)]'}`}>
      <span className={`absolute top-0.5 left-0.5 size-4 rounded-full bg-white transition-transform ${checked ? 'translate-x-4' : ''}`} />
    </button>
  )
}

export function Head({ title, onClose }) {
  return (
    <header className="flex items-center justify-between border-b border-line py-2 pr-3 pl-4">
      <h2 className="text-[14px] font-bold">{title}</h2>
      <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><X size={18} /></button>
    </header>
  )
}

const INLINE = /(\*\*[^*]+\*\*|(?<![\w*])\*[^*\s](?:[^*]*[^*\s])?\*(?![\w*])|`[^`]+`|~~[^~]+~~|\[[^\]]+\]\(https?:\/\/(?:\([^\s()]*\)|[^\s()])+\)|https?:\/\/(?:\([^\s()<]*\)|[^\s()<])*(?:\([^\s()<]*\)|[^\s()<.,;:!?\]'"]))/g

export function Rich({ text }) {
  const link = (href, label, key) => (
    <a key={key} href={href} className="text-accent-ink underline underline-offset-2" onClick={(e) => { e.preventDefault(); e.stopPropagation(); window.runtime?.BrowserOpenURL(href) }}>{label}</a>
  )
  return text.split(INLINE).map((s, i) => {
    if (i % 2 === 0) return s
    if (s.startsWith('**')) return <b key={i}>{s.slice(2, -2)}</b>
    if (s.startsWith('~~')) return <s key={i}>{s.slice(2, -2)}</s>
    if (s.startsWith('`')) return <code key={i} className="rounded bg-hover px-1 font-mono text-[.92em]">{s.slice(1, -1)}</code>
    if (s.startsWith('*')) return <i key={i}>{s.slice(1, -1)}</i>
    if (s.startsWith('[')) { const [, label, href] = s.match(/\[([^\]]+)\]\((.+)\)/); return link(href, label, i) }
    return link(s, s, i)
  })
}
