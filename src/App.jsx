import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
    BADGES, GLOBAL_CSS, checkBackup, dayIndex, dismissToast, downloadBackup, getStore, importAll, iso, notify, registerWorker, setStore,
    systemNotify, useNow, useStats, useStore, useToasts, weekStart, fmt12
} from './shared'
import Dashboard from './Dashboard'
import { CrownIcon } from './icons'
import Notes from './Notes'
import Roadmap from './Roadmap'
import { AccountButton, AccountModal, CloudSync } from './Account'
import { SoundButton, SoundModal } from './SoundSettings'
import { play } from './sound'
import { Count } from './motion'
import StudyGroup, { StudyPublisher } from './StudyGroup'
import { RAIL_CSS, RightRail } from './Rails'
import { useNotifEngine } from './notifications'
import { NotifBell, NotifIsland } from './NotificationUI'
import { SETTINGS_EVENT, SettingsModal } from './Settings'
import { useSyncState } from './sync'
import AuthGate from './AuthGate'
import { AdminModal, AdminWatcher } from './AdminPanel'
import { TodoDetailsHost } from './TodoTools'
import { startGoogleAutoSync } from './gcal'
import './dragScroll'
import LiveWatcher from './LiveWatcher'
import WelcomeBrief from './WelcomeBrief'
import * as fb from './firebase'

const PAGES = [
    { id: 'dashboard', label: 'Dashboard', icon: '◧' },
    { id: 'notes', label: 'Notes', icon: '🗒️' },
    { id: 'roadmap', label: 'Roadmap', icon: '🗺️' },
    { id: 'studygroup', label: 'Study Group', icon: '👥' },
]

const fromHash = () => {
    const id = window.location.hash.replace(/^#\/?/, '')
    return PAGES.some(p => p.id === id) ? id : 'dashboard'
}

/* ---------- Top bar ---------- */
function TopBar({ page, go, onBackup, onAccount, onSound, onSettings, onPanels, onAdmin }) {
    useNotifEngine()
    const stats = useStats()
    const [meta] = useStore('meta', {})
    const now = useNow(60000)
    const stale = !meta.lastBackup || now.getTime() - meta.lastBackup > 7 * 86400000
    const [theme, setTheme] = useStore('theme', 'system')
    const [ui, setUi] = useStore('ui', { left: true, right: true })
    const [more, setMore] = useState(false)
    const [sound] = useStore('sound', { on: true })
    const cloud = useSyncState()
    const [perm, setPerm] = useState(() => ('Notification' in window ? Notification.permission : 'denied'))

    useEffect(() => {
        const root = document.documentElement
        if (theme === 'system') delete root.dataset.theme
        else root.dataset.theme = theme
    }, [theme])

    const toggleTheme = () => {
        const dark = theme === 'system' ? window.matchMedia('(prefers-color-scheme: dark)').matches : theme === 'dark'
        setTheme(dark ? 'light' : 'dark')
    }

    const askPermission = async () => {
        try {
            await registerWorker()
            const result = await Notification.requestPermission()
            setPerm(result)
            if (result === 'granted') {
                notify({ title: 'Alerts enabled', body: 'Event reminders will also appear as system notifications.', icon: '✅' })
                systemNotify('Alerts enabled', 'Event reminders will appear like this.', { tag: 'welcome' })
            }
        } catch {return null}
    }

    return (
        <header className="app-top">
            <div className="app-top-in">
                <a className="app-brand" href="#/dashboard" onClick={() => go('dashboard')}>
                    <span className="app-mark" aria-hidden="true">
                        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M12 6.6C10 5.2 7.6 4.4 4.6 4.4v13.2c3 0 5.4.8 7.4 2.2 2-1.4 4.4-2.2 7.4-2.2V4.4c-3 0-5.4.8-7.4 2.2Z" /><path d="M12 6.6v13.2" /></svg>
                    </span>
                    <span className="app-word">Study Hub</span>
                </a>
                <nav className="app-nav" aria-label="Pages">
                    {PAGES.map(p => (
                        <button key={p.id} className={page === p.id ? 'on' : ''} onClick={() => go(p.id)} aria-current={page === p.id ? 'page' : undefined}>
                            <span aria-hidden="true">{p.icon}</span> {p.label}
                        </button>
                    ))}
                </nav>
                <div className="app-right">
                    {perm === 'default' && (
                        <button className="btn sm app-desk" onClick={askPermission} title="Get system notifications for event reminders" aria-label="Enable alerts">
                            <span className="tb-g" aria-hidden="true">🔔</span><span className="app-lbl"> Enable alerts</span>
                        </button>
                    )}
                    <span className="app-chip" title={`${stats.streak}-day streak. Best: ${stats.best}`}>
                        <span className={stats.streak > 0 ? 'flame-on' : ''}>🔥</span> <Count value={stats.streak} />
                    </span>
                    <span className="app-chip lvl" title={`${stats.level.into}/${stats.level.span} XP to the next level`}>
                        Lv <Count value={stats.level.level} />
                        <i><b style={{ width: stats.level.pct + '%' }} /></i>
                    </span>
                    <AccountButton onClick={onAccount} />
                    {fb.isAdmin(cloud.user) && cloud.access === 'approved' && (
                        <button className="icon-btn app-desk" onClick={onAdmin} aria-label="Approve or remove accounts" title="Approve or remove accounts"><span className="tb-g crown" aria-hidden="true"><CrownIcon size={15} /></span></button>
                    )}
                    <button className="btn sm app-desk" onClick={onBackup} aria-label="Backup and restore" title={stale ? 'You have not backed up in over a week' : 'Backup and restore'}>
                        <span className="tb-g" aria-hidden="true">💾</span><span className="app-lbl"> Backup</span>{stale && <span className="app-dot" role="img" aria-label="Backup recommended" />}
                    </button>
                    <span className="app-desk"><SoundButton onClick={onSound} /></span>
                    <button className="icon-btn app-desk" onClick={onSettings} aria-label="Settings" title="Settings"><span className="tb-g" aria-hidden="true">⚙️</span></button>
                    <button className="icon-btn app-sheetbtn" onClick={onPanels} aria-label="Overview" title="Overview"><span className="tb-g sym" aria-hidden="true">◧</span></button>
                    <button className="icon-btn app-railbtn" onClick={() => setUi({ ...ui, right: !ui.right })} aria-pressed={ui.right} aria-label="Toggle right sidebar" title="Toggle right sidebar"><span className="tb-g sym" aria-hidden="true">◨</span></button>
                    <NotifBell />
                    <button className="icon-btn app-desk" onClick={toggleTheme} aria-label="Switch theme" title="Switch theme"><span className="tb-g" aria-hidden="true">🌙</span></button>
                    <button className="icon-btn app-more" onClick={() => setMore(!more)} aria-label="More" aria-expanded={more} aria-haspopup="menu">
                        <span className="tb-g sym" aria-hidden="true">☰</span>{stale && <span className="app-dot" aria-hidden="true" />}
                    </button>
                </div>
            </div>
            {createPortal(
                <nav className="app-bottom" aria-label="Pages (bottom bar)">
                    {PAGES.map(p => (
                        <button key={p.id} className={page === p.id ? 'on' : ''} onClick={() => go(p.id)} aria-current={page === p.id ? 'page' : undefined}>
                            <span aria-hidden="true">{p.icon}</span>
                            <em>{p.label}</em>
                        </button>
                    ))}
                </nav>,
                document.body,
            )}
            {more && createPortal(
                <>
                    <div className="app-moreback" onClick={() => setMore(false)} />
                    <div className="app-menu" role="menu">
                        {[
                            ...PAGES.map(p => [p.icon, p.label + (page === p.id ? ' (open)' : ''), () => go(p.id)]),
                            ...(fb.isAdmin(cloud.user) ? [['👑', 'Approve or remove accounts', onAdmin]] : []),
                            ...(cloud.phase === 'off' ? [] : [[cloud.user ? '☁️' : '🔑', cloud.user ? 'Account and sync' : 'Sign in to sync', onAccount]]),
                            ['📋', 'Overview', onPanels],
                            ['💾', stale ? 'Backup (overdue)' : 'Backup and restore', onBackup],
                            [sound.on ? '🔊' : '🔇', sound.on ? 'Sound is on' : 'Sound is muted', onSound],
                            ['⚙️', 'Settings and links', onSettings],
                            ['🌓', 'Switch theme', toggleTheme],
                            ...(perm === 'default' ? [['🔔', 'Enable alerts', askPermission]] : []),
                        ].map(([icon, label, fn]) => (
                            <button key={label} role="menuitem" onClick={() => { setMore(false); fn() }}><span aria-hidden="true">{icon}</span> {label}</button>
                        ))}
                    </div>
                </>,
                document.body,
            )}
            <NotifIsland />
        </header>
    )
}

/* ---------- Toasts ---------- */
function Toasts() {
    const toasts = useToasts()
    const [exiting, setExiting] = useState([])
    const seen = useRef([])
    // Toasts leave with a short fade: keep the node for the length of that animation only.
    useEffect(() => {
        const live = new Set(toasts.map(t => t.id))
        const gone = seen.current.filter(t => !live.has(t.id))
        seen.current = toasts
        if (!gone.length) return
        setExiting(x => [...x, ...gone])
        const ids = new Set(gone.map(t => t.id))
        const timer = setTimeout(() => setExiting(x => x.filter(t => !ids.has(t.id))), 200)
        return () => clearTimeout(timer)
    }, [toasts])
    const list = toasts.map(t => [t, false]).concat(exiting.map(t => [t, true]))
    return (
        <div className="toasts" aria-live="polite">
            {list.map(([t, out]) => (
                <div key={t.id} className={'toast' + (t.sticky ? ' sticky' : '') + (out ? ' out' : '')} aria-hidden={out ? 'true' : undefined}>
                    <span className="ico" aria-hidden="true">{t.icon}</span>
                    <div className="tx">
                        <b>{t.title}</b>
                        {t.body && <p>{t.body}</p>}
                        <div className="row">
                            {t.actions.map(a => (
                                <button key={a.label} className="btn sm" onClick={() => { a.onClick && a.onClick(); dismissToast(t.id) }}>{a.label}</button>
                            ))}
                            {t.sticky && <button className="btn sm ghost" onClick={() => dismissToast(t.id)}>Dismiss</button>}
                        </div>
                    </div>
                    {!t.sticky && <button className="icon-btn toast-x" onClick={() => dismissToast(t.id)} aria-label="Dismiss">×</button>}
                </div>
            ))}
        </div>
    )
}


/* ---------- Event reminders (run on every page) ---------- */
function Reminders() {
    const now = useNow(1000)
    const snoozed = useRef([])

    useEffect(() => {
        const t = now.getTime()
        const events = getStore('events', [])
        const fired = getStore('fired', {})
        const patch = {}

        const fire = (ev, kind) => {
            const late = t - new Date(`${ev.date}T${ev.time}`).getTime()
            const title = ev.title || 'Event'
            const tm = fmt12(ev.time)
            const body = kind === 'pre'
                ? `Starts at ${tm} (in ${Math.max(1, Math.round(-late / 60000))} min)`
                : late > 120000 ? `Started at ${tm}` : `Starting now (${tm})`
            notify({
                title,
                body: ev.notes ? `${body}. ${ev.notes}` : body,
                icon: kind === 'pre' ? '⏳' : '🔔',
                sticky: true,
                actions: [{
                    label: 'Snooze 5 min',
                    onClick: () => snoozed.current.push({ ev, at: Date.now() + 5 * 60000 }),
                }],
            })
            play(kind === 'pre' ? 'reminder' : 'alarm')
            systemNotify(title, body, { tag: `${ev.id}|${ev.date}|${ev.time}|${kind}`, sticky: kind === 'at' })
        }

        events.forEach(ev => {
            if (!ev.time || ev.done) return
            const at = new Date(`${ev.date}T${ev.time}`).getTime()
            const lead = Number(ev.remind) || 0
            const preKey = `${ev.id}|${ev.date}|${ev.time}|pre`
            const atKey = `${ev.id}|${ev.date}|${ev.time}|at`
            const inWindow = t >= at && t < at + 3600000
            if (lead > 0 && !fired[preKey] && !fired[atKey] && t >= at - lead * 60000 && t < at) {
                patch[preKey] = true
                fire(ev, 'pre')
            }
            if (!fired[atKey] && inWindow) {
                patch[atKey] = true
                patch[preKey] = true
                fire(ev, 'at')
            }
        })

        // Optional daily nudge: a notification at the chosen time if todos are still open
        const at = (getStore('settings', {}).dailyRemind || '').split(':').map(Number)
        if (at.length === 2 && !at.some(Number.isNaN)) {
            const dayKey = `daily|${iso(now)}`
            const when = new Date(now)
            when.setHours(at[0], at[1], 0, 0)
            if (!fired[dayKey] && t >= when.getTime() && t < when.getTime() + 3600000) {
                const week = getStore('todos', {})[iso(weekStart(now))]
                const open = ((week && week[dayIndex(now)]) || []).filter(x => !x.done).length
                if (open > 0) {
                    patch[dayKey] = true // only counts as sent when there was something to say
                    const text = `${open} todo${open > 1 ? 's' : ''} still open today.`
                    notify({ title: 'Todo reminder', body: text, icon: '📝', sticky: true })
                    systemNotify('Todo reminder', text, { tag: dayKey })
                    play('reminder')
                }
            }
        }

        const due = snoozed.current.filter(s => s.at <= t)
        if (due.length) {
            snoozed.current = snoozed.current.filter(s => s.at > t)
                        due.forEach(s => {
                const current = getStore('events', []).find(x => x.id === s.ev.id)
                if (current && !current.done) notify({ title: current.title || 'Event', body: 'Snoozed reminder', icon: '⏰', sticky: true })
            })
            play('reminder')
        }

        if (Object.keys(patch).length) setStore('fired', cur => ({ ...cur, ...patch }), {})
    }, [now])

    return null
}

/* ---------- Level ups and badges ---------- */
function GameWatcher() {
    const stats = useStats()
    const ready = useRef(false)

    useEffect(() => {
        const game = getStore('game', { badges: {}, level: 1 })
        const earned = BADGES.filter(b => b.test(stats) && !game.badges[b.id])
        const levelUp = stats.level.level > game.level

        if (ready.current) {
            if (levelUp) {
                notify({ title: `Level ${stats.level.level}: ${stats.level.title}`, body: 'You levelled up. Keep the chain going.', icon: '🚀' })
                play('levelup')
            } else if (earned.length) {
                play('badge')
            }
            earned.forEach(b => notify({ title: `Badge unlocked: ${b.name}`, body: b.desc, icon: b.icon }))
        }
        ready.current = true

        if (earned.length || levelUp) {
            setStore('game', cur => ({
                level: Math.max(cur.level, stats.level.level),
                badges: { ...cur.badges, ...Object.fromEntries(earned.map(b => [b.id, Date.now()])) },
            }), { badges: {}, level: 1 })
        }
    }, [stats])

    return null
}

/* ---------- Backup and restore ---------- */
function BackupModal({ onClose }) {
    const [pending, setPending] = useState(null)
    const [error, setError] = useState('')

    const download = () => {
        downloadBackup()
        play('save')
        notify({ title: 'Backup downloaded', body: 'Keep the file somewhere safe, like a cloud drive.', icon: '💾' })
    }

    const onFile = async e => {
        const file = e.target.files[0]
        e.target.value = ''
        if (!file) return
        try {
            let obj
            try { obj = JSON.parse(await file.text()) } catch { throw new Error('That file is not valid JSON.') }
            checkBackup(obj)
            setPending({ obj, name: file.name })
            setError('')
        } catch (err) {
            setPending(null)
            setError(err.message)
        }
    }

    const restore = () => {
        importAll(pending.obj)
        play('save')
        notify({ title: 'Backup restored', body: 'Your data is back.', icon: '✅' })
        onClose()
    }

    const d = pending ? pending.obj.data : {}
    const todos = Object.values(d.todos || {}).reduce((n, week) => n + week.reduce((m, day) => m + day.length, 0), 0)
    const rows = pending ? [
        ['Todos', todos], ['Events', (d.events || []).length], ['Database tables', d.database ? (d.database.blocks ? d.database.blocks.reduce((n, b) => n + b.order.length, 0) : d.database.order.length) : 0],
        ['Notes', (d.notes || []).length], ['Roadmap topics', d.roadmap ? d.roadmap.topics.length : 0],
    ] : []

    return (
        <div className="modal-back" onMouseDown={e => e.target === e.currentTarget && onClose()}>
            <div className="modal" role="dialog" aria-label="Backup and restore">
                <h2>Backup and restore</h2>
                <p className="muted small" style={{ marginTop: -6 }}>
                    Your data is stored in this browser only. A backup file holds the dashboard, courses database, events, streak, notes and roadmap.
                </p>
                <div className="field"><span>1. Save a copy</span>
                    <button className="btn primary" onClick={download}>Download backup file</button>
                </div>
                <div className="field"><span>2. Restore from a copy</span>
                    <input type="file" accept="application/json,.json" onChange={onFile} aria-label="Choose a backup file" />
                </div>
                {error && <p style={{ color: 'var(--bad)' }}>{error}</p>}
                {pending && (
                    <div className="card" style={{ padding: 14, boxShadow: 'none' }}>
                        <b>{pending.name}</b>
                        <p className="muted small">Saved {new Date(pending.obj.exportedAt).toLocaleString()}</p>
                        <ul style={{ margin: '6px 0 12px', paddingLeft: 18 }}>{rows.map(([k, v]) => <li key={k}>{k}: {v}</li>)}</ul>
                        <p className="small">Restoring replaces the matching data in this browser.</p>
                        <button className="btn danger" onClick={restore}>Replace my data with this backup</button>
                    </div>
                )}
                <div className="row" style={{ marginTop: 12 }}><span className="grow" /><button className="btn" onClick={onClose}>Close</button></div>
            </div>
        </div>
    )
}

/* ---------- Overview sheet, for screens too small for the right sidebar ---------- */
function PanelsModal({ onClose }) {
    return (
        <div className="modal-back sheet-back" onMouseDown={e => e.target === e.currentTarget && onClose()}>
            <div className="modal sheet-modal" role="dialog" aria-label="Overview">
                <div className="row"><h2 className="grow" style={{ margin: 0 }}>Overview</h2><button className="btn sm" onClick={onClose}>Close</button></div>
                <RightRail sheet />
            </div>
        </div>
    )
}

/* ---------- App ---------- */
export default function App() {
    const [page, setPage] = useState(fromHash)
    const [backup, setBackup] = useState(false)
    const [account, setAccount] = useState(false)
    const [soundOpen, setSoundOpen] = useState(false)
    const [settingsOpen, setSettingsOpen] = useState(false)
    const [panels, setPanels] = useState(false)
    const [adminOpen, setAdminOpen] = useState(false)
    const [ui] = useStore('ui', { left: true, right: true })
    // Ask the browser not to evict our data when disk space runs low
    useEffect(() => {
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {})
    }, [])

    // Phone-friendly setup done here, because index.html is not part of the source files:
    // a viewport that fills the screen, the app manifest, the notification service worker, Google Calendar auto sync
    useEffect(() => {
        let vp = document.querySelector('meta[name="viewport"]')
        if (!vp) {
            vp = document.createElement('meta')
            vp.name = 'viewport'
            document.head.appendChild(vp)
        }
        if (!/viewport-fit/.test(vp.content)) vp.content = 'width=device-width, initial-scale=1, viewport-fit=cover'
        if (!document.querySelector('link[rel="manifest"]')) {
            const link = document.createElement('link')
            link.rel = 'manifest'
            link.href = '/manifest.webmanifest'
            document.head.appendChild(link)
        }
        if (!document.querySelector('meta[name="theme-color"]')) {
            [['(prefers-color-scheme: light)', '#faf9f5'], ['(prefers-color-scheme: dark)', '#151412']].forEach(([media, color]) => {
                const tc = document.createElement('meta')
                tc.name = 'theme-color'
                tc.content = color
                tc.media = media
                document.head.appendChild(tc)
            })
        }
        registerWorker()
        startGoogleAutoSync()
    }, [])

    useEffect(() => {
        const onHash = () => setPage(fromHash())
        window.addEventListener('hashchange', onHash)
        return () => window.removeEventListener('hashchange', onHash)
    }, [])

    // The "Add your links" button in the sidebar asks for the settings page with this event
    useEffect(() => {
        const open = () => setSettingsOpen(true)
        window.addEventListener(SETTINGS_EVENT, open)
        return () => window.removeEventListener(SETTINGS_EVENT, open)
    }, [])

    const go = id => {
        window.location.hash = '/' + id
        setPage(id)
        window.scrollTo({ top: 0 })
    }

    return (
        <div className="app">
            <style>{GLOBAL_CSS}</style>
            <style>{CSS}</style>
            <style>{RAIL_CSS}</style>
            <CloudSync />
            <AuthGate>
                <TopBar page={page} go={go} onBackup={() => setBackup(true)} onAccount={() => setAccount(true)} onSound={() => setSoundOpen(true)} onSettings={() => setSettingsOpen(true)} onPanels={() => setPanels(true)} onAdmin={() => setAdminOpen(true)} />
                <div className="app-shell">
                    <main>
                        {page === 'notes' && <Notes />}
                        {page === 'roadmap' && <Roadmap />}
                        {page === 'studygroup' && <StudyGroup />}
                        {page === 'dashboard' && <Dashboard />}
                    </main>
                    {ui.right && <RightRail />}
                </div>
                {backup && <BackupModal onClose={() => setBackup(false)} />}
                {account && <AccountModal onClose={() => setAccount(false)} onAdmin={() => setAdminOpen(true)} />}
                {soundOpen && <SoundModal onClose={() => setSoundOpen(false)} />}
                {settingsOpen && <SettingsModal onClose={() => setSettingsOpen(false)} />}
                {panels && <PanelsModal onClose={() => setPanels(false)} />}
                {adminOpen && <AdminModal onClose={() => setAdminOpen(false)} />}
                <AdminWatcher onOpen={() => setAdminOpen(true)} />
                <TodoDetailsHost />
                <StudyPublisher />
                <LiveWatcher />
                <WelcomeBrief />
                <Reminders />
                <GameWatcher />
            </AuthGate>
            <Toasts />
        </div>
    )
}

const CSS = `
.app{min-height:100vh}
.app-top{position:sticky;top:0;z-index:40;background:color-mix(in srgb,var(--bg) 92%,transparent);backdrop-filter:blur(10px);border-bottom:1px solid var(--ln)}
.app-top-in{max-width:none;margin:auto;padding:0 20px;display:flex;align-items:center;gap:18px;flex-wrap:wrap;min-height:52px}
.app-brand{display:flex;align-items:center;gap:9px;font:600 16.5px var(--serif);color:var(--tx);text-decoration:none;letter-spacing:-.01em;white-space:nowrap}
.app-word{white-space:nowrap}
.app-mark{display:grid;place-items:center;width:26px;height:26px;border-radius:7px;background:var(--ac);color:#fff;flex:none}
.app-nav{display:flex;gap:1px;flex:0 1 auto;min-width:0}
.app-nav button{border:0;background:none;padding:5px 11px;border-radius:6px;cursor:pointer;color:var(--mu);font-size:13.5px;font-weight:500;
    display:inline-flex;align-items:center;gap:6px;white-space:nowrap;transition:background .12s,color .12s;
    /* A tab never shrinks. A nowrap label that shrinks below its own width paints over its
       neighbour instead of ellipsing, so the squeeze is spent on the wordmark and the padding. */
    flex:0 0 auto}
.app-nav button>span{font-size:13px;opacity:.85}
.app-nav button:hover{color:var(--tx);background:var(--sf2)}
.app-nav button.on{background:var(--sf2);color:var(--tx)}
.app-right{margin-left:auto;display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:flex-end;min-width:0}
/* Top bar: one square box for every icon button, and the glyph sits in its own square box so a
   wide emoji or a narrow geometric shape can never push itself off centre. Centring is grid
   place-items, never line-height or the text baseline. */
.app-top{--tb:28px}
.app-right .icon-btn{position:relative;width:var(--tb);height:var(--tb);padding:0;line-height:1}
.app-right .btn.sm{position:relative;height:var(--tb)}
.app-right .tb-g{display:grid;place-items:center;width:1em;height:1em;line-height:1;font-size:15px;
    font-family:"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",system-ui,sans-serif}
.app-right .tb-g.sym{font-family:system-ui,sans-serif;font-size:15px}
.app-right .tb-g.crown{color:#c9922f}
.app-chip{display:inline-flex;align-items:center;gap:5px;font-variant-numeric:tabular-nums;border:1px solid var(--ln);background:var(--sf);border-radius:var(--pill);
    padding:0 9px;height:24px;font-weight:500;font-size:12px;white-space:nowrap;color:var(--tx2);font-variant-numeric:tabular-nums}
.app-chip.lvl{gap:7px;color:var(--mu)}
.app-chip.lvl i{display:block;width:32px;height:4px;border-radius:99px;background:var(--sf3);overflow:hidden}
.app-chip.lvl b{display:block;height:100%;background:var(--ac);transition:width .5s}
/* A corner badge on its button, never a second line under the icon. */
.app-dot{position:absolute;top:-1px;right:-1px;width:6px;height:6px;border-radius:50%;background:var(--wip);
    box-shadow:0 0 0 2px var(--bg)}
.app-cloud.signedout{background:var(--ink);color:var(--ink-tx);border-color:var(--ink)}
.app-cloud.synced{color:var(--ok)}
.app-cloud.offline,.app-cloud.error{color:var(--wip)}
.app-cloud.choose{color:var(--bad);border-color:color-mix(in srgb,var(--bad) 45%,var(--ln))}
.app-railbtn,.app-more,.app-sheetbtn{display:none}
.app-bottom{display:none}
.app-more{font-size:17px;width:30px;height:30px}
.app-moreback{position:fixed;inset:0;z-index:65}
.app-menu{position:fixed;z-index:70;top:50px;right:12px;width:min(272px,calc(100vw - 24px));background:var(--sf);border:1px solid var(--ln);
    border-radius:12px;box-shadow:var(--shadow-lg);padding:5px;display:grid;animation:rise .14s}
.app-menu button{display:flex;gap:10px;align-items:center;border:0;background:none;text-align:left;padding:8px 10px;border-radius:7px;
    cursor:pointer;font-size:13.5px;color:var(--tx)}
.app-menu button:hover{background:var(--sf2)}
.app-menu button span{width:20px;text-align:center;font-size:14px;opacity:.9}
.app-shell{display:flex;align-items:flex-start;max-width:none;margin:0 auto}
.app-shell>main{flex:1;min-width:0}
.rail{display:none;flex:none;width:264px;gap:12px;align-content:start;position:sticky;top:60px;
    max-height:calc(100vh - 68px);overflow:auto;padding:16px 10px 16px 16px;scrollbar-width:thin}
.rail.r{width:320px;padding:16px 16px 16px 0}
@media(min-width:1100px){.app-railbtn{display:inline-grid}.app-sheetbtn{display:none!important}}
@media(max-width:1099px){.app-sheetbtn{display:inline-grid}}
@media(min-width:1400px){.rail.r{display:grid}}
.sheet-back{align-items:end;padding:0}
.sheet-modal{width:min(560px,100%);max-height:92vh;border-radius:18px 18px 0 0;display:grid;gap:14px;align-content:start}
/* 901 to 1180: one row. The right cluster gives up its words, the pills lose their padding and the
   gaps close up, so the bar fits beside the tabs instead of wrapping under them. */
/* Squeeze ladder for the bar: no word ever breaks. First the wordmark goes and the mark stays,
   then the tab padding tightens (below), then the low-value icons move into the More menu (at 900). */
@media(max-width:1080px){
.app-word{display:none}
}
@media(max-width:1180px) and (min-width:901px){
.app-top-in{gap:12px;flex-wrap:nowrap}
.app-right{gap:4px;flex-wrap:nowrap}
.app-lbl{display:none}
.app-cloud.signedout .app-lbl{display:inline}
.app-chip{padding:0 7px;gap:4px}
.app-chip.lvl{gap:5px}
.app-chip.lvl i{width:22px}
.app-nav button{padding:5px 8px}
.app-nav{min-width:0}
}
@media(max-width:900px){
.app-top-in{padding:8px 12px}
.app-desk{display:none!important}
.app-more{display:inline-grid}
.app-nav{order:3;flex:1 1 100%;padding-bottom:6px}
.app-nav button{flex:1;justify-content:center}
.app-top-in{gap:8px 12px}
}
@media(max-width:640px){
.app-top{backdrop-filter:none;background:var(--bg)}
.app-top-in{gap:8px;padding:8px 12px;flex-wrap:nowrap;min-height:0}
.app-brand{font-size:16px;flex:none}
.app-mark{width:24px;height:24px}
.app-right{flex:1;gap:4px;flex-wrap:nowrap}
.app-lbl{display:none}
.app-cloud.signedout .app-lbl{display:inline}
.app-chip{padding:0 7px}
.app-nav{display:none}
.app-bottom{display:flex;position:fixed;left:0;right:0;bottom:0;z-index:45;background:var(--sf);border-top:1px solid var(--ln);
    padding:4px 6px calc(4px + env(safe-area-inset-bottom,0px));gap:2px;box-shadow:0 -6px 20px rgba(0,0,0,.08)}
.app-bottom button{flex:1;min-width:0;display:grid;justify-items:center;gap:1px;border:0;background:none;color:var(--mu2);
    padding:7px 2px 6px;border-radius:9px;cursor:pointer;font-size:11px;position:relative}
.app-bottom button>span{font-size:18px;line-height:1.2}
.app-bottom button>em{font-style:normal;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.app-bottom button.on{background:var(--ac-soft);color:var(--ac)}
.app-bottom button.on::before{content:'';position:absolute;top:-4px;left:34%;right:34%;height:2px;border-radius:0 0 2px 2px;background:var(--ac)}
.app-shell>main{padding-bottom:68px}
.toasts{bottom:76px}
.app-menu{top:48px}
}
@media(max-width:640px){.modal-back{align-items:end;padding:0}
.modal{width:100%;max-height:92vh;border-radius:18px 18px 0 0;padding:18px 16px calc(18px + env(safe-area-inset-bottom))}
.modal input,.modal select,.modal textarea{font-size:16px}
.modal .row .btn{flex:1 1 auto}}
@media(max-width:420px){.app-brand{font-size:0}.app-chip.lvl i{display:none}}
@media(pointer:coarse){.btn{min-height:36px}.btn.sm{min-height:30px}:where(input[type=checkbox]){width:18px;height:18px}.app-menu button{padding:11px 10px}}
`
