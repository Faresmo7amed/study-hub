import { useEffect, useRef, useState } from 'react'
import { dismissIsland, markAllRead, markRead, useIslands, useNotifs } from './notifications'
import { pad } from './shared'

const hhmm = ts => {
    const d = new Date(ts)
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/* ---------- the bell and its panel ---------- */
export function NotifBell() {
    const { items } = useNotifs()
    const [open, setOpen] = useState(false)
    const wrap = useRef(null)
    const unread = items.filter(i => !i.read).length

    useEffect(() => {
        if (!open) return
        const onDown = e => {
            if (wrap.current && !wrap.current.contains(e.target)) setOpen(false)
        }
        const onKey = e => {
            if (e.key === 'Escape') setOpen(false)
        }
        document.addEventListener('mousedown', onDown)
        document.addEventListener('keydown', onKey)
        return () => {
            document.removeEventListener('mousedown', onDown)
            document.removeEventListener('keydown', onKey)
        }
    }, [open])

    return (
        <div className="nf-wrap" ref={wrap}>
            <button
                className={`icon-btn nf-bell${unread ? ' has-unread' : ''}`}
                onClick={() => setOpen(o => !o)}
                aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
                aria-expanded={open}
                aria-haspopup="dialog"
                title="Notifications"
            >
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M18 8a6 6 0 1 0-12 0c0 5-2 6-2 6h16s-2-1-2-6" />
                    <path d="M10.3 20a2 2 0 0 0 3.4 0" />
                </svg>
                {unread > 0 && <i className="nf-dot" aria-hidden="true">{unread > 9 ? '9+' : unread}</i>}
            </button>
            {open && (
                <div className="nf-panel" role="dialog" aria-label="Notifications">
                    <div className="nf-head">
                        <b>Notifications</b>
                        {unread > 0 && <button className="nf-link" onClick={markAllRead}>Mark all read</button>}
                    </div>
                    {items.length === 0 ? (
                        <p className="nf-empty">Nothing yet. Today's tasks and events that are coming soon show up here, and the list clears every week.</p>
                    ) : (
                        <ul className="nf-list">
                            {items.map(i => (
                                <li key={i.id} className={i.read ? 'read' : ''}>
                                    <button className="nf-item" onClick={() => markRead(i.id)}>
                                        <span className={`nf-ico ${i.kind}`} aria-hidden="true">{i.kind === 'event' ? '◷' : '✓'}</span>
                                        <span className="nf-body">
                                            <b>{i.title}</b>
                                            {i.body && <em>{i.body}</em>}
                                        </span>
                                        <span className="nf-time">{hhmm(i.ts)}</span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            )}
        </div>
    )
}

/* ---------- the island ---------- */
export function NotifIsland() {
    const list = useIslands()
    const item = list[0]
    if (!item) return null
    // Keyed by id so a new notification starts closed and on its own timer
    return <IslandCard key={item.id} item={item} />
}

function IslandCard({ item }) {
    const [open, setOpen] = useState(false)
    const [out, setOut] = useState(false)

    useEffect(() => {
        const hide = setTimeout(() => setOut(true), open ? 12000 : 6000)
        const gone = setTimeout(() => dismissIsland(item.id), open ? 12200 : 6200)
        return () => {
            clearTimeout(hide)
            clearTimeout(gone)
        }
    }, [item.id, open])

    return (
        <div className={`island${open ? ' open' : ''}${out ? ' out' : ''}`}>
            <button className="island-tap" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-label={open ? 'Hide notification' : 'Show notification details'}>
                <span className={`nf-ico ${item.kind}`} aria-hidden="true">{item.kind === 'event' ? '◷' : '✓'}</span>
                <span className="island-title">{item.title}</span>
                <span className="island-chev" aria-hidden="true">{open ? '⌃' : '⌄'}</span>
            </button>
            <div className="island-more">
                <p>{item.body}</p>
                <div className="island-acts">
                    <button className="nf-link" onClick={() => { markRead(item.id); dismissIsland(item.id) }}>Mark read</button>
                    <button className="nf-link" onClick={() => dismissIsland(item.id)}>Dismiss</button>
                </div>
            </div>
        </div>
    )
}
