/* eslint-disable react-refresh/only-export-components -- this file also exports shared helpers; moving them out means editing every file that imports them */
import { useState } from 'react'
import { DAYS, TYPES, TYPE_KEYS, clamp, isHttp, normalizeUrl, notify, uid, useStore } from './shared'
import { play } from './sound'
import { GoogleCalendarSection, NotificationsSection } from './IntegrationsSettings'
import { runRecurringNow } from './Rewards'

// [key, label, icon, placeholder]
export const LINK_KINDS = [
    ['portfolio', 'Portfolio', '🌐', 'yoursite.dev'],
    ['github', 'GitHub', '🐙', 'github.com/you'],
    ['linkedin', 'LinkedIn', '💼', 'linkedin.com/in/you'],
    ['x', 'X / Twitter', '🐦', 'x.com/you'],
    ['youtube', 'YouTube', '▶️', 'youtube.com/@you'],
    ['instagram', 'Instagram', '📷', 'instagram.com/you'],
    ['other', 'Other', '🔗', 'any link'],
]

// [key, label]. A card is hidden when settings.hide[key] is true.
export const RAIL_CARDS = [
    ['study', 'Study timer (left)'],
    ['scratch', 'Scratchpad (left)'],
    ['calendar', 'Mini calendar (right)'],
    ['roadmaps', 'Roadmap progress (right)'],
    ['links', 'My links (right)'],
    ['quote', 'Daily quote (right)'],
]

export const SETTINGS_EVENT = 'studyhub-settings'
export const openSettings = () => window.dispatchEvent(new Event(SETTINGS_EVENT))

// What it does: shows your saved links as small chips.
// When to use it: in a sidebar card. With no links yet it shows a button that opens Settings.
export function SocialLinks() {
    const [settings] = useStore('settings', { dailyGoal: 3 })
    const links = settings.links || {}
    const items = LINK_KINDS.filter(([k]) => isHttp(links[k] || ''))
    if (!items.length) return <button className="btn sm" onClick={openSettings}>Add your links</button>
    return (
        <div className="sl-list">
            {items.map(([k, label, icon]) => (
                <a key={k} className="sl-chip" href={links[k]} target="_blank" rel="noopener noreferrer" title={links[k]}>
                    <span aria-hidden="true">{icon}</span> {label}
                </a>
            ))}
        </div>
    )
}


/* ============================================================
   Recurring todos
   This card used to sit on the dashboard. Same behaviour, its home is Settings now.
   It is not a <form> of its own because it lives inside the settings form, so Enter is handled by hand.
   ============================================================ */
function RecurringTodos() {
    const [list, , update] = useStore('recurring', [])
    const [text, setText] = useState('')
    const [type, setType] = useState('task')
    const [sel, setSel] = useState([0, 1, 2, 3, 4, 5, 6])
    const items = Array.isArray(list) ? list : []

    const add = () => {
        const v = text.trim()
        if (!v || !sel.length) return
        update(d => { (Array.isArray(d) ? d : []).push({ id: uid(), text: v, type, days: [...sel].sort(), last: '' }) })
        setText('')
        play('add')
        setTimeout(runRecurringNow, 50)
    }
    const label = days => (days.length === 7 ? 'Every day' : days.map(i => DAYS[i].slice(0, 3)).join(', '))

    return (
        <div className="st-recur">
            <h3 className="st-h">Recurring todos</h3>
            <p className="muted small" style={{ marginTop: 0 }}>Todos you repeat appear on their days by themselves. Stopping one keeps the todos it already made.</p>
            <div className="row" style={{ marginBottom: 8, flexWrap: 'nowrap' }}>
                <input className="grow" value={text} maxLength={120} aria-label="Recurring todo" placeholder="e.g. Review flashcards"
                    onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add() } }} />
                <select value={type} onChange={e => setType(e.target.value)} aria-label="Type" style={{ flex: '0 0 148px' }}>
                    {TYPE_KEYS.map(k => <option key={k} value={k}>{TYPES[k].icon} {TYPES[k].label}</option>)}
                </select>
                <button type="button" className="btn primary" onClick={add} disabled={!text.trim() || !sel.length}>Repeat</button>
            </div>
            <div className="seg" role="group" aria-label="Repeat on" style={{ marginBottom: 10 }}>
                {DAYS.map((name, i) => (
                    <button type="button" key={name} className={'btn sm' + (sel.includes(i) ? ' on' : '')} aria-pressed={sel.includes(i)} title={name}
                        onClick={() => setSel(sel.includes(i) ? sel.filter(x => x !== i) : [...sel, i])}>{name.slice(0, 1)}</button>
                ))}
            </div>
            {items.length === 0
                ? <p className="muted small" style={{ margin: 0 }}>Nothing repeats yet.</p>
                : (
                    <ul className="st-recur-list">
                        {items.map(r => (
                            <li key={r.id}>
                                <span className="grow"><b>{r.text}</b><small className="muted">{label(r.days || [])}</small></span>
                                <button type="button" className="icon-btn" onClick={() => { update(d => d.filter(x => x.id !== r.id)); play('delete') }}
                                    aria-label={`Stop repeating ${r.text}`} title="Stop repeating (todos already created stay)">×</button>
                            </li>
                        ))}
                    </ul>
                )}
        </div>
    )
}

// Parent: App. Edits your links, daily goal and what shows in the sidebars and on the dashboard.
// Everything is saved in the synced "settings" key, so it follows you to your other devices.
export function SettingsModal({ onClose }) {
    const [settings, , update] = useStore('settings', { dailyGoal: 3 })
    const [links, setLinks] = useState(() => ({ ...(settings.links || {}) }))
    const [goal, setGoal] = useState(settings.dailyGoal || 3)
    const [heat, setHeat] = useState(settings.heatmap !== false)
    const [hide, setHide] = useState(() => ({ ...(settings.hide || {}) }))
    const [remindAt, setRemindAt] = useState(settings.dailyRemind || '')

    const save = e => {
        e.preventDefault()
        const clean = Object.fromEntries(Object.entries(links).map(([k, v]) => [k, normalizeUrl(v)]).filter(([, v]) => v))
        update(d => {
            d.links = clean
            d.dailyGoal = clamp(Number(goal) || 3, 1, 20)
            d.heatmap = heat
            d.hide = hide
            d.dailyRemind = /^\d{2}:\d{2}$/.test(remindAt) ? remindAt : ''
        })
        play('save')
        notify({ title: 'Settings saved', icon: '⚙️' })
        onClose()
    }

    return (
        <div className="modal-back" onMouseDown={e => e.target === e.currentTarget && onClose()}>
            <form className="modal" onSubmit={save} role="dialog" aria-label="Settings">
                <h2>⚙️ Settings</h2>

                <h3 className="st-h">Your links</h3>
                <p className="muted small" style={{ marginTop: 0 }}>They appear in the right sidebar. Leave a field empty to hide it.</p>
                {LINK_KINDS.map(([key, label, icon, hint]) => (
                    <label key={key} className="field"><span>{icon} {label}</span>
                        <input value={links[key] || ''} placeholder={hint} maxLength={200} onChange={e => setLinks(cur => ({ ...cur, [key]: e.target.value }))} />
                    </label>
                ))}

                <h3 className="st-h">Dashboard</h3>
                <label className="field"><span>Daily todo goal</span>
                    <input type="number" min="1" max="20" value={goal} onChange={e => setGoal(e.target.value)} />
                </label>
                <label className="row" style={{ marginBottom: 12 }}>
                    <input type="checkbox" checked={heat} onChange={e => setHeat(e.target.checked)} /> Show the study activity graph
                </label>

                <RecurringTodos />

                <NotificationsSection time={remindAt} onTime={setRemindAt} />
                <GoogleCalendarSection />

                <h3 className="st-h">Sidebar cards</h3>
                <p className="muted small" style={{ marginTop: 0 }}>Untick a card to hide it.</p>
                <div className="st-cards">
                    {RAIL_CARDS.map(([key, label]) => (
                        <label key={key} className="row">
                            <input type="checkbox" checked={!hide[key]} onChange={e => setHide(cur => ({ ...cur, [key]: !e.target.checked }))} /> {label}
                        </label>
                    ))}
                </div>

                <div className="row" style={{ marginTop: 16 }}>
                    <span className="grow" />
                    <button type="button" className="btn" onClick={onClose}>Cancel</button>
                    <button type="submit" className="btn primary">Save settings</button>
                </div>
                <style>{`.st-h{font-size:16px;margin:18px 0 8px}.st-h:first-of-type{margin-top:4px}.st-cards{display:grid;gap:8px;grid-template-columns:repeat(auto-fit,minmax(200px,1fr))}
.st-recur{margin:4px 0 6px}
.st-recur-list{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.st-recur-list li{display:flex;gap:8px;align-items:center;padding:7px 10px;border-radius:8px;background:var(--sf2);border:1px solid var(--ln)}
.st-recur-list li span{display:grid;min-width:0}
.st-recur-list b{font-size:13px;font-weight:500;overflow-wrap:anywhere}
.st-recur-list small{font-size:11.5px}`}</style>
            </form>
        </div>
    )
}
