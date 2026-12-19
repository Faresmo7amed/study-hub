import { useEffect, useMemo, useRef, useState } from 'react'
import Database from './Database'
import { play } from './sound'
import { Count, SlideSeg } from './motion'
import { CrownIcon, FilterIcon } from './icons'
import {
    BADGES, DAYS, MONTH_TIERS, STUDY_DEFAULT, TYPES, TYPE_KEYS, activeDaysIn, addDays, clamp, dayIndex, emptyWeek, hms, isHttp, iso, monthKey, monthLength, monthTrophies, tierState,
    normalizeUrl, notify, pad, parseISO, quoteOfDay, QUOTES, setStore, startOfDay, systemNotify, todayISO, tone, uid, until,
    useNow, useStats, useStore, weekStart, fmt12
} from './shared'
import { EVENT_COLORS, carryYesterday, moveTodos, openTodoDetails, removeEvent, toggleTodo, toggleEvent} from './todoActions'
import { ShiftModal, detailsBadge } from './TodoTools'
import { MAX_SESSION, STREAK_MIN, fmtMin, pauseSession, resumeSession, runActive, runElapsed, runRunning, saveMyGoal, startSession, stopSession, streakOf } from './StudyGroup'
import { useSyncState } from './sync'
import Contributions from './Heatmap'

const fmtShort = d => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

/* The five todo row actions: one stroke system, one box, one colour. */
const ACT_ICONS = {
    edit: ['M3.2 12.8l.7-2.9 6.3-6.3 2.2 2.2-6.3 6.3z', 'M9.4 3.9l2.2 2.2'],
    details: ['M6 3H3v3', 'M10 3h3v3', 'M3 10v3h3', 'M13 10v3h-3'],
    move: ['M3 8h9', 'M9.4 5.2 12.2 8l-2.8 2.8'],
    duplicate: ['M5.8 5.8h7.4v7.4H5.8z', 'M3 10.4V3h7.4'],
    del: ['M4.4 4.4l7.2 7.2', 'M11.6 4.4l-7.2 7.2'],
}
function ActIcon({ name }) {
    return (
        <svg className="td-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
            {ACT_ICONS[name].map((d, i) => <path key={i} d={d} />)}
        </svg>
    )
}


/* ============================================================
   Today: date, live clock and how much of the day is gone
   ============================================================ */
function DayCard() {
    const now = useNow(1000)
    const [quote, setQuote] = useState(() => quoteOfDay())
    const start = startOfDay(now)
    const total = addDays(start, 1) - start
    const elapsed = now - start
    const pct = (elapsed / total) * 100
    const hour = now.getHours()
    const greeting = hour < 5 ? 'Still up' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
    const R = 52
    const C = 2 * Math.PI * R

    const anotherQuote = () => {
        let next = quote
        while (next === quote) next = QUOTES[Math.floor(Math.random() * QUOTES.length)]
        setQuote(next)
    }

    return (
        <section className="card dc num-card" aria-label="Today">
            <div className="dc-text">
                <p className="muted">{greeting}</p>
                <h1>{now.toLocaleDateString(undefined, { weekday: 'long' })}</h1>
                <p className="dc-date">{now.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}</p>
                <p className="dc-clock" aria-label="Current time">{pad(now.getHours())}:{pad(now.getMinutes())}:{pad(now.getSeconds())}</p>
                <div className="dc-meta">
                    <span><b>{hms(elapsed)}</b> passed</span>
                    <span><b>{hms(total - elapsed)}</b> left</span>
                </div>
            </div>
            <div className="dc-ring" role="img" aria-label={`${pct.toFixed(1)} percent of today has passed`}>
                <svg viewBox="0 0 140 140">
                    <defs>
                        <linearGradient id="dcg" x1="0" y1="0" x2="1" y2="1">
                            <stop offset="0" stopColor="var(--ac2)" />
                            <stop offset="1" stopColor="var(--ok)" />
                        </linearGradient>
                    </defs>
                    {Array.from({ length: 24 }, (_, h) => (
                        <line key={h} x1="70" y1="5" x2="70" y2="12" transform={`rotate(${h * 15} 70 70)`}
                            className={'tick' + (h < hour ? ' on' : h === hour ? ' now' : '')} />
                    ))}
                    <circle cx="70" cy="70" r={R} fill="none" stroke="var(--ln)" strokeWidth="9" />
                    <circle cx="70" cy="70" r={R} className="dc-arc" strokeDasharray={C} strokeDashoffset={C * (1 - pct / 100)} />
                </svg>
                <div className="dc-pct"><b><Count value={pct} decimals={1} />%</b><span>of today</span></div>
            </div>
            <figure className="dc-quote">
                <blockquote key={quote} className="fadein">{quote}</blockquote>
                <button className="icon-btn" onClick={anotherQuote} title="Show another quote" aria-label="Show another quote">↻</button>
            </figure>
        </section>
    )
}

/* ============================================================
   Streak, daily goal, level and badges
   ============================================================ */
function Flame({ lit }) {
    return (
        <svg className={'flame' + (lit ? ' lit' : '')} viewBox="0 0 64 80" aria-hidden="true">
            <defs>
                <linearGradient id="fl" x1="0" y1="1" x2="0" y2="0">
                    <stop offset="0" stopColor="#ff4d4d" />
                    <stop offset=".6" stopColor="#ff9d2e" />
                    <stop offset="1" stopColor="#ffd75e" />
                </linearGradient>
            </defs>
            <path d="M32 3c3 14 21 22 21 45a21 21 0 0 1-42 0c0-10 5-17 10-22 0 8 4 12 8 12-3-13-1-26 3-35z" fill="url(#fl)" />
            <path d="M32 40c2 7 9 10 9 19a9 9 0 0 1-18 0c0-5 3-8 5-10 0 3 2 5 4 5-1-5-1-9 0-14z" fill="#fff6c9" opacity=".85" />
        </svg>
    )
}

function StreakCard() {
    const stats = useStats()
    const [activity] = useStore('activity', {})
    const [settings, , updateSettings] = useStore('settings', { dailyGoal: 3 })
    const today = todayISO()
    const doneToday = activity[today] || 0
    const goal = settings.dailyGoal || 3
    const ws = weekStart()
    const level = stats.level

    return (
        <section className="card st num-card" aria-label="Streak and progress">
            <div className="st-top">
                <Flame lit={stats.streak > 0} />
                <div>
                    <div className="st-num"><b><Count value={stats.streak} /></b> day{stats.streak === 1 ? '' : 's'}</div>
                    <p className="muted small">
                        {stats.streak === 0 ? 'Finish one todo or focus session to start a streak.' : `Best streak: ${stats.best} · ${stats.done} todos done in total`}
                    </p>
                </div>
            </div>

            <div className="st-week" role="list" aria-label="This week">
                {DAYS.map((name, i) => {
                    const d = addDays(ws, i)
                    const key = iso(d)
                    const on = stats.active.has(key)
                    return (
                        <div key={key} role="listitem" className={'st-day' + (on ? ' on' : '') + (key === today ? ' today' : '') + (key > today ? ' future' : '')} title={`${name}${on ? ': active' : ''}`}>
                            <span>{on ? '✓' : ''}</span>
                            <small>{name.slice(0, 3)}</small>
                        </div>
                    )
                })}
            </div>

            <div>
                <div className="row">
                    <b className="small">Daily goal</b>
                    <span className="muted small grow">{Math.min(doneToday, 99)} of {goal} todos today</span>
                    <button className="icon-btn" onClick={() => updateSettings(s => { s.dailyGoal = clamp((s.dailyGoal || 3) - 1, 1, 20) })} aria-label="Lower daily goal">−</button>
                    <button className="icon-btn" onClick={() => updateSettings(s => { s.dailyGoal = clamp((s.dailyGoal || 3) + 1, 1, 20) })} aria-label="Raise daily goal">+</button>
                </div>
                <div className="bar"><i style={{ width: clamp((doneToday / goal) * 100, 0, 100) + '%' }} className={doneToday >= goal ? 'full' : ''} /></div>
            </div>

            <div>
                <div className="row">
                    <b className="small">Level {level.level} · {level.title}</b>
                    <span className="muted small grow" style={{ textAlign: 'right' }}>{level.into} / {level.span} XP</span>
                </div>
                <div className="bar"><i style={{ width: level.pct + '%' }} /></div>
            </div>

            <div className="st-badges" aria-label="Badges">
                {BADGES.map(b => (
                    <span key={b.id} className={'st-badge' + (b.test(stats) ? ' got' : '')} title={`${b.name}: ${b.desc}`}>{b.icon}</span>
                ))}
            </div>
        </section>
    )
}


/* ============================================================
   Monthly title: active days decide the title, six tiers per month
   ============================================================ */
function TitleCard() {
    const [activity] = useStore('activity', {})
    const [focus] = useStore('focus', {})
    const [study] = useStore('studygroup', STUDY_DEFAULT)
    const now = useNow(60000)
    const ym = monthKey(now)
    const days = useMemo(() => study.days || {}, [study.days])
    const st = useMemo(() => tierState(activeDaysIn(ym, activity, focus, days, STREAK_MIN), ym), [ym, activity, focus, days])
    const trophies = useMemo(() => monthTrophies(activity, focus, days, STREAK_MIN).filter(t => t.ym !== ym), [ym, activity, focus, days])
    const len = monthLength(ym)
    const isActive = k => (activity[k] || 0) > 0 || (focus[k] || 0) > 0 || (days[k] || 0) >= STREAK_MIN
    const label = now.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
    const monthName = ymKey => new Date(Number(ymKey.slice(0, 4)), Number(ymKey.slice(5, 7)) - 1, 1).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })

    return (
        <section className="card ttl" aria-label="Monthly title" style={st.cur ? { '--tc': st.cur.color } : undefined}>
            <div className="ttl-head">
                <span className="ttl-badge" aria-hidden="true">{st.cur ? st.cur.icon : '🌑'}</span>
                <div className="grow">
                    <p className="muted small">{label} · {st.count} active day{st.count === 1 ? '' : 's'}</p>
                    <h2>{st.cur ? st.cur.name : 'No title yet'}</h2>
                    <p className="muted small">
                        {st.next ? `${st.left} more active day${st.left === 1 ? '' : 's'} to become ${st.next.name}. A day counts when you finish a todo, a focus session, or study ${STREAK_MIN} minutes.` : 'Top title reached. Every day counted!'}
                    </p>
                </div>
            </div>
            <div className="bar"><i className={st.tier === MONTH_TIERS.length ? 'full' : ''} style={{ width: st.pct + '%' }} /></div>
            <ol className="ttl-tiers" aria-label="Titles of this month">
                {MONTH_TIERS.map((t, i) => (
                    <li key={t.name} className={'ttl-tier' + (st.tier > i ? ' got' : '')} style={{ '--tc': t.color }} title={`${t.name}: ${st.needs[i]} active days`}>
                        <span>{st.tier > i ? (t.icon === '👑' ? <CrownIcon size={15} className="crown" /> : t.icon) : '🔒'}</span>
                        <b>{t.name}</b>
                        <small>{st.needs[i]} days</small>
                    </li>
                ))}
            </ol>
            <div className="ttl-days" aria-label="Active days this month">
                {Array.from({ length: len }, (_, i) => {
                    const k = `${ym}-${pad(i + 1)}`
                    return <i key={k} className={(isActive(k) ? 'on' : '') + (k === iso(now) ? ' today' : '')} title={`${i + 1}${isActive(k) ? ': active' : ''}`} />
                })}
            </div>
            {trophies.length > 0 && (
                <div className="ttl-shelf" aria-label="Trophies from earlier months">
                    <span className="muted small">Trophies</span>
                    {trophies.slice(0, 12).map(t => <span key={t.ym} className="ttl-trophy" style={{ '--tc': t.cur.color }} title={`${t.count} active days`}>{t.cur.icon} {monthName(t.ym)} · {t.cur.name}</span>)}
                </div>
            )}
        </section>
    )
}

/* ============================================================
   Weekly review: how the week went, last week or this week so far
   ============================================================ */
function WeeklyReview() {
    const [todos] = useStore('todos', {})
    const [activity] = useStore('activity', {})
    const [focus] = useStore('focus', {})
    const [study] = useStore('studygroup', STUDY_DEFAULT)
    const [which, setWhich] = useState(-1)
    const now = useNow(60000)
    const ws = addDays(weekStart(now), which * 7)
    const week = todos[iso(ws)] || emptyWeek()
    const all = week.flat()
    const planned = all.length
    const done = all.filter(t => t.done).length
    const per = DAYS.map((name, i) => {
        const k = iso(addDays(ws, i))
        return { name, k, done: activity[k] || 0, sessions: focus[k] || 0, min: (study.days || {})[k] || 0 }
    })
    const sessions = per.reduce((n, d) => n + d.sessions, 0)
    const minutes = per.reduce((n, d) => n + d.min, 0)
    const activeDays = per.filter(d => d.done > 0 || d.sessions > 0 || d.min >= STREAK_MIN).length
    const best = [...per].sort((a, b) => b.done + b.sessions - (a.done + a.sessions))[0]
    const top = Math.max(1, ...per.map(d => d.done + d.sessions))
    const pct = planned ? Math.round((100 * done) / planned) : 0
    const verdict = !planned && !sessions && !minutes ? 'Nothing recorded for this week.'
        : pct >= 80 ? 'Great week. Keep this rhythm.' : pct >= 50 ? 'Solid week. A few todos slipped, plan fewer next time.' : 'A slow week. Pick two small todos tomorrow and restart.'
    const fmtM = m => (m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`)

    return (
        <section className="card side-card wr" aria-label="Weekly review">
            <div className="row">
                <h3 className="grow">Weekly review</h3>
                <div className="seg" role="group" aria-label="Which week">
                    <button className={'btn sm' + (which === -1 ? ' on' : '')} onClick={() => setWhich(-1)}>Last week</button>
                    <button className={'btn sm' + (which === 0 ? ' on' : '')} onClick={() => setWhich(0)}>So far</button>
                </div>
            </div>
            <div className="wr-grid">
                <div><b>{done}/{planned}</b><span>todos ({pct}%)</span></div>
                <div><b>{sessions}</b><span>focus sessions</span></div>
                <div><b>{fmtM(minutes)}</b><span>studied</span></div>
                <div><b>{activeDays}/7</b><span>active days</span></div>
            </div>
            <div className="wr-bars" aria-hidden="true">
                {per.map(d => <div key={d.k} title={`${d.name}: ${d.done} todos, ${d.sessions} sessions`}><i style={{ height: Math.max(4, (100 * (d.done + d.sessions)) / top) + '%' }} /><small>{d.name.slice(0, 1)}</small></div>)}
            </div>
            <p className="muted small" style={{ margin: 0 }}>{best && best.done + best.sessions > 0 ? `Best day: ${best.name}. ` : ''}{verdict}</p>
        </section>
    )
}

/* ============================================================
   Recurring todos: created automatically on the days you choose
   ============================================================ */
/* ============================================================
   My goal: a private weekly study goal (the same one as on the Study Group page, where you can also share it with a group)
   ============================================================ */
function MyGoalCard() {
    const [study] = useStore('studygroup', STUDY_DEFAULT)
    const now = useNow(60000)
    const goal = study.myGoal || null
    const from = iso(weekStart(now))
    const to = iso(now)
    const week = Object.entries(study.days || {}).reduce((n, [k, v]) => (k >= from && k <= to ? n + v : n), 0)
    const change = () => {
        const raw = window.prompt('Your own weekly study goal, in hours (0 removes it)', goal && goal.min ? String(+(goal.min / 60).toFixed(1)) : '10')
        if (raw === null) return
        const hours = Number(raw)
        if (!Number.isFinite(hours) || hours < 0 || hours > 150) return notify({ title: 'Enter a number of hours', body: 'For example 10.', icon: '🔢' })
        if (hours === 0) return saveMyGoal(0)
        const title = window.prompt('What is it for? (optional)', (goal && goal.title) || '')
        if (title === null) return
        saveMyGoal(hours, title)
        play('save')
    }
    return (
        <section className="card side-card" aria-label="My goal">
            <div className="row"><h3 className="grow">My goal{goal && goal.title ? ` · ${goal.title}` : ''}</h3><button className="btn sm" onClick={change}>{goal ? 'Change' : 'Set a goal'}</button></div>
            {goal ? (
                <>
                    <p className="muted small" style={{ margin: 0 }}>{fmtMin(week)} of {fmtMin(goal.min)} this week</p>
                    <div className="bar"><i className={week >= goal.min ? 'full' : ''} style={{ width: Math.min(100, (100 * week) / goal.min) + '%' }} /></div>
                    <p className="muted small" style={{ margin: 0 }}>{week >= goal.min ? '🎉 Goal reached this week.' : `${fmtMin(goal.min - week)} to go.`} Private unless you share it on the Study Group page.</p>
                </>
            ) : <p className="muted small" style={{ margin: 0 }}>A weekly study target just for you. Only you can see it.</p>}
        </section>
    )
}

/* ============================================================
   Weekly board (Saturday to Friday)
   ============================================================ */

function TodoItem({ todo, day, onToggle, onEdit, onDelete, onDropOn, onShift, onDup }) {
    const [editing, setEditing] = useState(false)
    const [edge, setEdge] = useState(null) // 'top' | 'bottom' | null: where a dragged todo would land
    const [draft, setDraft] = useState(todo.text)
    const [linkDraft, setLinkDraft] = useState(todo.link || '')
    const meta = TYPES[todo.type] || TYPES.task
    const hasLink = isHttp(todo.link || '')
    const badge = detailsBadge(todo)
    const startEdit = () => {
        setDraft(todo.text)
        setLinkDraft(todo.link || '')
        setEditing(true)
    }
    const save = () => {
        const v = draft.trim()
        const link = normalizeUrl(linkDraft)
        if (v && (v !== todo.text || link !== (todo.link || ''))) onEdit(todo.id, { text: v, link })
        setEditing(false)
    }

    return (
        <li className={'td' + (todo.done ? ' done' : '') + (edge ? ' drop-' + edge : '')} draggable={!editing}
            onDragStart={e => e.dataTransfer.setData('text/plain', JSON.stringify({ day, id: todo.id }))}
            onDragOver={e => {
                e.preventDefault()
                const r = e.currentTarget.getBoundingClientRect()
                setEdge(e.clientY < r.top + r.height / 2 ? 'top' : 'bottom')
            }}
            onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget)) setEdge(null) }}
            onDrop={e => {
                e.preventDefault()
                e.stopPropagation() // the column's own drop handler would append to the end
                const where = edge
                setEdge(null)
                try {
                    const d = JSON.parse(e.dataTransfer.getData('text/plain'))
                    if (d.id !== todo.id) onDropOn(d.day, d.id, todo.id, where === 'bottom')
                } catch { return }
            }}
            onDragEnd={() => setEdge(null)}>
            <input type="checkbox" checked={todo.done} onChange={e => onToggle(todo.id, e.currentTarget)} aria-label={`Mark "${todo.text}" as done`} />
            <div className="td-main">
                {editing ? (
                    <div className="td-edit"
                        onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) save() }}
                        onKeyDown={e => {
                            if (e.key === 'Enter') save()
                            if (e.key === 'Escape') setEditing(false)
                        }}>
                        <input autoFocus value={draft} onChange={e => setDraft(e.target.value)} aria-label="Edit todo" />
                        <input value={linkDraft} onChange={e => setLinkDraft(e.target.value)} placeholder="Link (optional)" aria-label="Edit link, optional" inputMode="url" maxLength={500} />
                    </div>
                ) : (
                    <>
                        <div className="td-title">
                            {hasLink
                                ? <a className="td-text td-link" href={todo.link} target="_blank" rel="noopener noreferrer" draggable={false} title={todo.link}>{todo.text}</a>
                                : <button className="td-text" onClick={startEdit} title={todo.text}>{todo.text}</button>}
                        </div>
                        <div className="td-meta">
                            <select className="td-type" value={todo.type} onChange={e => onEdit(todo.id, { type: e.target.value })} style={{ '--c': meta.color }} aria-label="Type">
                                {TYPE_KEYS.map(k => <option key={k} value={k}>{TYPES[k].icon} {TYPES[k].label}</option>)}
                            </select>
                            {badge && <span className="td-pomo" title="Sub-todos done in the details">☑ {badge.done}/{badge.total}</span>}
                            {todo.pomos > 0 && <span className="td-pomo" title="Focus sessions spent on this todo">🍅 {todo.pomos}</span>}
                            {todo.rid && <span className="td-pomo" title="Repeats automatically">🔁</span>}
                            <div className="td-acts">
                                <button className="td-act" onClick={startEdit} aria-label={`Edit ${todo.text}`} title="Edit"><ActIcon name="edit" /></button>
                                <button className="td-act" onClick={() => openTodoDetails(todo.id)} aria-label={`Open details of ${todo.text}`} title="Open details"><ActIcon name="details" /></button>
                                <button className="td-act" onClick={() => onShift(todo)} aria-label={`Move ${todo.text} to another day`} title="Move to another day"><ActIcon name="move" /></button>
                                <button className="td-act" onClick={() => onDup(todo)} aria-label={`Duplicate ${todo.text}`} title="Duplicate this todo"><ActIcon name="duplicate" /></button>
                                <button className="td-act td-x" onClick={() => onDelete(todo.id)} aria-label="Delete todo" title="Delete"><ActIcon name="del" /></button>
                            </div>
                        </div>
                    </>
                )}
            </div>
        </li>
    )
}

function DayColumn({ day, date, list, isToday, isPast, filter, query = '', onAdd, onToggle, onEdit, onDelete, onMove, onShift, onDup, onMoveDay }) {
    const [adding, setAdding] = useState(false)
    const [text, setText] = useState('')
    const [type, setType] = useState('task')
    const [link, setLink] = useState('')
    const [over, setOver] = useState(false)
    const q = query.trim().toLowerCase()
    const shown = list.filter(t => (filter === 'all' || t.type === filter) && (!q || t.text.toLowerCase().includes(q)))
    const done = list.filter(t => t.done).length

    const submit = e => {
        e.preventDefault()
        const v = text.trim()
        if (!v) return
        onAdd(day, { text: v, type, link: normalizeUrl(link) })
        setText('')
        setLink('')
    }

    return (
        <div className={'wk-col' + (isToday ? ' today' : '') + (isPast ? ' past' : '') + (over ? ' over' : '')}
            onDragOver={e => { e.preventDefault(); setOver(true) }}
            onDragLeave={() => setOver(false)}
            onDrop={e => {
                e.preventDefault()
                setOver(false)
                try {
                    const d = JSON.parse(e.dataTransfer.getData('text/plain'))
                    onMove(d.day, d.id, day)
                } catch {return null}
            }}>
            <div className="wk-col-head">
                <h3><span className="dn-l">{DAYS[day]}</span><span className="dn-s">{DAYS[day].slice(0, 3)}</span></h3>
                <span className="muted small">{fmtShort(date)}</span>
                {list.length > 0 && <span className={'wk-count' + (done === list.length ? ' all' : '')}>{done === list.length ? '✓ ' : ''}{done}/{list.length}</span>}
            </div>
            <div className="wk-move">
                <button type="button" className="wk-arrow" disabled={!list.length} onClick={() => onMoveDay(-1)}
                    title="Move every todo of this day to the previous day" aria-label={`Move every ${DAYS[day]} todo to the previous day`}>
                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M10 3.5 5.5 8 10 12.5" /></svg>
                </button>
                <button type="button" className="wk-arrow" disabled={!list.length} onClick={() => onMoveDay(1)}
                    title="Move every todo of this day to the next day" aria-label={`Move every ${DAYS[day]} todo to the next day`}>
                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M6 3.5 10.5 8 6 12.5" /></svg>
                </button>
            </div>
            <ul className="wk-list">
                {shown.map(t => (
                    <TodoItem key={t.id} todo={t} day={day} onToggle={(id, el) => onToggle(day, id, el)}
                        onEdit={(id, patch) => onEdit(day, id, patch)} onDelete={id => onDelete(day, id)}
                        onDropOn={(from, id, targetId, after) => onMove(from, id, day, targetId, after)} onShift={t => onShift(iso(date), t.id)} onDup={t2 => onDup(day, t2)} />
                ))}
            </ul>
            {shown.length === 0 && !adding && <p className="muted small wk-empty">{list.length ? 'Nothing of this type.' : isPast ? 'Nothing planned.' : 'Plan something for this day.'}</p>}
            {adding ? (
                <form className="wk-add" onSubmit={submit}>
                    <input autoFocus value={text} onChange={e => setText(e.target.value)} placeholder="What will you do?" aria-label="New todo"
                        onKeyDown={e => e.key === 'Escape' && setAdding(false)} />
                    <input value={link} onChange={e => setLink(e.target.value)} placeholder="Link (optional)" aria-label="Link, optional" inputMode="url" maxLength={500}
                        onKeyDown={e => e.key === 'Escape' && setAdding(false)} />
                    <div className="row">
                        <select value={type} onChange={e => setType(e.target.value)} aria-label="Type" style={{ flex: 1 }}>
                            {TYPE_KEYS.map(k => <option key={k} value={k}>{TYPES[k].icon} {TYPES[k].label}</option>)}
                        </select>
                        <button className="btn sm primary" type="submit">Add</button>
                        <button className="btn sm ghost" type="button" onClick={() => setAdding(false)}>Done</button>
                    </div>
                </form>
            ) : (
                <button className="btn sm ghost wk-new" onClick={() => setAdding(true)}>+ Add todo</button>
            )}
        </div>
    )
}

function WeekBoard() {
    const [todos, , update] = useStore('todos', {})
    const [offset, setOffset] = useState(0)
    const [filter, setFilter] = useState('all')
    const [query, setQuery] = useState('')
    const [shift, setShift] = useState(null) // { from: 'YYYY-MM-DD', ids: [] } while the shift window is open
    const now = useNow(30000)
    const ws = addDays(weekStart(now), offset * 7)
    const key = iso(ws)
    const week = todos[key] || emptyWeek()
    const today = iso(startOfDay(now))
    const all = week.flat()
    const done = all.filter(t => t.done).length
    const title = offset === 0 ? 'This week' : offset === -1 ? 'Last week' : offset === 1 ? 'Next week' : 'Week of ' + fmtShort(ws)

    const ensure = draft => {
        if (!draft[key]) draft[key] = emptyWeek()
        return draft[key]
    }
    const add = (day, { text, type, link }) => {
        update(d => { ensure(d)[day].push({ id: uid(), text, type, ...(link ? { link } : {}), done: false, doneOn: null }) })
        play('add')
    }
    const edit = (day, id, patch) => update(d => {
        const t = ensure(d)[day].find(x => x.id === id)
        if (t) Object.assign(t, patch)
    })
    // What it does: puts a copy of a todo right under it (not done, new id, same type and link).
    // When to use it: from the ⧉ button of a todo.
    const duplicate = (day, todo) => {
        update(d => {
            const list = ensure(d)[day]
            const at = list.findIndex(x => x.id === todo.id)
            const { details, ...plain } = todo
            list.splice(at + 1, 0, { ...plain, id: uid(), done: false, doneOn: null, ...(details ? { details: structuredClone(details).map(function re(b) { return { ...b, id: uid(), ...(b.kids ? { kids: b.kids.map(re) } : {}) } }) } : {}) })
        })
        play('add')
    }
    const remove = (day, id) => {
        const t = week[day].find(x => x.id === id)
        if (t && t.done && t.doneOn) setStore('activity', cur => ({ ...cur, [t.doneOn]: Math.max(0, (cur[t.doneOn] || 1) - 1) }), {})
        update(d => { ensure(d)[day] = ensure(d)[day].filter(x => x.id !== id) })
        play('delete')
    }
    // targetId: drop next to this todo (before it, or after it when `after` is true); omitted = append to the end
    const move = (from, id, to, targetId = null, after = false) => {
        if (from === to && !targetId) return
        update(d => {
            const w = ensure(d)
            const i = w[from].findIndex(t => t.id === id)
            if (i < 0) return
            const [item] = w[from].splice(i, 1)
            // Find the target after removing the item, so the index is correct for same-day moves
            const j = targetId ? w[to].findIndex(t => t.id === targetId) : -1
            if (j < 0) w[to].push(item)
            else w[to].splice(after ? j + 1 : j, 0, item)
        })
        play('move')
    }
    // What it does: sends every todo of one day to the day before or after it.
    // When to use it: from the two arrows under a day's name, when the whole day slips.
    // The todos keep their id, type, link, details and done state. Crossing into the next or the
    // previous week is allowed: those weeks are one tap away with the week arrows above.
    const moveDay = (day, dir) => {
        const fromDate = addDays(ws, day)
        const toDate = addDays(fromDate, dir)
        const ids = (week[day] || []).map(t => t.id)
        if (!ids.length) return
        const from = iso(fromDate)
        const to = iso(toDate)
        const n = moveTodos(from, ids, to)
        if (!n) return
        play('move')
        const where = toDate.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })
        notify({
            title: `Moved ${n} todo${n > 1 ? 's' : ''} to ${where}`,
            body: `${DAYS[day]} is empty now. The day's events did not move.`,
            icon: '↔️',
            actions: [{ label: 'Undo', onClick: () => { moveTodos(to, ids, from); play('undo') } }],
        })
    }
    const carryOver = () => {
        const prev = todos[iso(addDays(ws, -7))]
        let count = 0
        if (prev) {
            update(d => {
                const cur = ensure(d)
                prev.forEach((list, i) => list.filter(t => !t.done).forEach(t => {
                    if (cur[i].some(x => x.text === t.text && x.type === t.type)) return
                    cur[i].push({ id: uid(), text: t.text, type: t.type, ...(t.link ? { link: t.link } : {}), ...(t.details ? { details: t.details } : {}), done: false, doneOn: null })
                    count += 1
                }))
            })
        }
        if (count) play('save')
        notify({ title: count ? `Carried over ${count} unfinished todo${count > 1 ? 's' : ''}` : 'Nothing to carry over', body: count ? 'They were copied to the same weekday this week.' : 'Last week has no unfinished todos.', icon: '↪️' })
    }

    const moveYesterday = () => {
        const n = carryYesterday()
        if (n) play('save')
        notify({ title: n ? `Moved ${n} unfinished todo${n > 1 ? 's' : ''} to today` : 'Nothing to move', body: n ? 'They were taken from yesterday.' : 'Yesterday has no unfinished todos.', icon: '↪️' })
    }

    // Shortcuts: n = new todo today, / = search
    useEffect(() => {
        const onKey = e => {
            if (e.ctrlKey || e.metaKey || e.altKey) return
            const el = e.target
            if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))) return
            if (e.key === 'n') {
                const btn = document.querySelector('.wk-col.today .wk-new')
                if (btn) { e.preventDefault(); btn.click() }
            } else if (e.key === '/') {
                const box = document.getElementById('wk-search')
                if (box) { e.preventDefault(); box.focus() }
            }
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [])

    return (
        <section className="card wk" id="section-week" aria-label="Weekly todos">
            <div className="wk-head">
                <div>
                    <h2>{title}</h2>
                    <p className="muted small">{fmtShort(ws)} to {fmtShort(addDays(ws, 6))}</p>
                </div>
                <div className="wk-prog">
                    <div className="bar"><i style={{ width: (all.length ? (100 * done) / all.length : 0) + '%' }} className={all.length && done === all.length ? 'full' : ''} /></div>
                    <span className="small muted">{done} of {all.length} done</span>
                </div>
                <div className="row">
                    <button className="btn sm" onClick={() => setOffset(offset - 1)} aria-label="Previous week">‹</button>
                    <button className="btn sm" onClick={() => setOffset(0)} disabled={offset === 0}>This week</button>
                    <button className="btn sm" onClick={() => setOffset(offset + 1)} aria-label="Next week">›</button>
                    <button className="btn sm" onClick={carryOver} title="Copy unfinished todos from the previous week">Carry over unfinished</button>
                    <button className="btn sm" onClick={moveYesterday} title="Move yesterday's unfinished todos to today">Yesterday → today</button>
                    <button className="btn sm" onClick={() => setShift({ from: today, ids: [] })} title="Pick todos from one day and move them to another day">Shift todos…</button>
                </div>
            </div>
            <SlideSeg className="seg wk-filters" label="Filter by type">
                <button className={'btn sm' + (filter === 'all' ? ' on' : '')} onClick={() => setFilter('all')}><span className="wk-lbl">All</span></button>
                {TYPE_KEYS.map(k => (
                    <button key={k} className={'btn sm' + (filter === k ? ' on' : '')} onClick={() => setFilter(filter === k ? 'all' : k)} aria-pressed={filter === k}>
                        <span className="wk-ico"><FilterIcon type={k} /></span><span className="wk-lbl">{TYPES[k].label}</span>
                    </button>
                ))}
                <input id="wk-search" className="wk-search" type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search todos ( / )" aria-label="Search todos"
                    onKeyDown={e => { if (e.key === 'Escape') { setQuery(''); e.currentTarget.blur() } }} />
            </SlideSeg>
            <p className="muted small wk-keys">Shortcuts: <kbd>n</kbd> new todo today · <kbd>/</kbd> search · <kbd>Space</kbd> start or pause the focus timer</p>
            <div className="wk-grid">
                {DAYS.map((_, i) => {
                    const date = addDays(ws, i)
                    return (
                        <DayColumn key={i} day={i} date={date} list={week[i]} filter={filter} query={query}
                            isToday={iso(date) === today} isPast={iso(date) < today}
                            onAdd={add} onToggle={(day, id, el) => toggleTodo(key, day, id, el)} onEdit={edit} onDelete={remove} onMove={move} onDup={duplicate} onShift={(from, id) => setShift({ from, ids: [id] })}
                            onMoveDay={dir => moveDay(i, dir)} />
                    )
                })}
            </div>
            {shift && <ShiftModal from={shift.from} ids={shift.ids} onClose={() => setShift(null)} />}
        </section>
    )
}

/* ============================================================
   Calendar + events
   ============================================================ */
const REMIND = [[0, 'At the time'], [5, '5 minutes before'], [10, '10 minutes before'], [15, '15 minutes before'], [30, '30 minutes before'], [60, '1 hour before'], [120, '2 hours before'], [1440, '1 day before']]

function EventModal({ initial, onClose }) {
    const [ev, setEv] = useState(initial)
    const set = (k, v) => setEv(cur => ({ ...cur, [k]: v }))
    const valid = ev.title.trim() && ev.date

    const save = e => {
        e.preventDefault()
        if (!valid) return
        const clean = { ...ev, title: ev.title.trim(), remind: Number(ev.remind) }
        setStore('events', cur => (clean.id ? cur.map(x => (x.id === clean.id ? clean : x)) : [...cur, { ...clean, id: uid() }]), [])
        play('save')
        onClose()
    }
    const remove = () => {
        removeEvent(initial)
        onClose()
    }

    return (
        <div className="modal-back" onMouseDown={e => e.target === e.currentTarget && onClose()}>
            <form className="modal" onSubmit={save} role="dialog" aria-label={ev.id ? 'Edit event' : 'New event'}>
                <h2>{ev.id ? 'Edit event' : 'New event'}</h2>
                <label className="field"><span>Title</span><input autoFocus value={ev.title} onChange={e => set('title', e.target.value)} placeholder="Mock interview, exam, study group…" /></label>
                <div className="row">
                    <label className="field grow"><span>Date</span><input type="date" value={ev.date} onChange={e => set('date', e.target.value)} /></label>
                    <label className="field grow"><span>Time (empty for all day)</span><input type="time" value={ev.time} onChange={e => set('time', e.target.value)} /></label>
                </div>
                <label className="field"><span>Remind me</span>
                    <select value={ev.remind} disabled={!ev.time} onChange={e => set('remind', e.target.value)}>
                        {REMIND.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                </label>
                <div className="field"><span>Colour</span>
                    <div className="row">
                        {EVENT_COLORS.map(c => (
                            <button key={c} type="button" className={'ev-swatch' + (ev.color === c ? ' on' : '')} style={{ background: c }} onClick={() => set('color', c)} aria-label={`Colour ${c}`} />
                        ))}
                    </div>
                </div>
                <label className="field"><span>Notes</span><textarea rows={3} value={ev.notes} onChange={e => set('notes', e.target.value)} /></label>
                <div className="row">
                    {ev.id && <button type="button" className="btn danger" onClick={remove}>Delete</button>}
                    <span className="grow" />
                    <button type="button" className="btn" onClick={onClose}>Cancel</button>
                    <button type="submit" className="btn primary" disabled={!valid}>Save event</button>
                </div>
            </form>
        </div>
    )
}

export function CalendarCard() {
    const now = useNow(30000)
    const stats = useStats()
    const [events] = useStore('events', [])
    const [todos] = useStore('todos', {})
    const [cursor, setCursor] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1))
    const [selected, setSelected] = useState(todayISO())
    const [modal, setModal] = useState(null)
    const todayKey = iso(startOfDay(now))

    const byDate = useMemo(() => {
        const map = {}
        const sorted = [...events].sort((a, b) => (a.time || '').localeCompare(b.time || ''))
        sorted.forEach(e => {
            if (!map[e.date]) map[e.date] = []
            map[e.date].push(e)
        })
        return map
    }, [events])

    const gridStart = weekStart(cursor)
    const rows = addDays(gridStart, 35).getMonth() === cursor.getMonth() ? 6 : 5
    const cells = Array.from({ length: rows * 7 }, (_, i) => addDays(gridStart, i))
    const shift = n => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + n, 1))

    const selDate = parseISO(selected)
    const selEvents = byDate[selected] || []
    // The one upcoming list in the sidebar: the next few events from now on.
    const upcoming = useMemo(() => events
        .map(e => ({ ...e, at: new Date(`${e.date}T${e.time || '23:59'}`).getTime() }))
        .filter(e => e.at >= now.getTime() && !e.done)
        .sort((a, b) => a.at - b.at)
        .slice(0, 4), [events, now])
    const newEvent = date => ({ title: '', date, time: '09:00', remind: 10, color: EVENT_COLORS[0], notes: '' })

    return (
        <section className="card cal" id="section-calendar" aria-label="Calendar">
            <div className="cal-head">
                <h2>{cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h2>
                <div className="row">
                    <button className="btn sm" onClick={() => shift(-1)} aria-label="Previous month">‹</button>
                    <button className="btn sm" onClick={() => { setCursor(new Date(now.getFullYear(), now.getMonth(), 1)); setSelected(todayKey) }}>Today</button>
                    <button className="btn sm" onClick={() => shift(1)} aria-label="Next month">›</button>
                    <button className="btn sm primary" onClick={() => setModal(newEvent(selected))}>+ Event</button>
                </div>
            </div>
            <div className="cal-grid" role="grid">
                {DAYS.map(n => <div key={n} className="cal-dow" role="columnheader">{n.slice(0, 3)}</div>)}
                {cells.map(d => {
                    const key = iso(d)
                    const evs = byDate[key] || []
                    const past = key < todayKey
                    const active = stats.active.has(key)
                    return (
                        <button key={key} role="gridcell" onClick={() => setSelected(key)} onDoubleClick={() => setModal(newEvent(key))}
                            className={'cal-cell' + (d.getMonth() !== cursor.getMonth() ? ' out' : '') + (key === todayKey ? ' today' : '') + (key === selected ? ' sel' : '') + (past ? ' past' : '')}
                            aria-label={d.toLocaleDateString(undefined, { dateStyle: 'full' }) + (evs.length ? `, ${evs.length} events` : '')}>
                            <span className="cal-n">{d.getDate()}</span>
                            {(() => { const n = (((todos[iso(weekStart(d))] || [])[dayIndex(d)]) || []).length; return n > 0 ? <span className="cal-todo-n" title={`${n} todo${n > 1 ? 's' : ''}`}>☑ {n}</span> : null })()}
                            {past && <span className={'cal-check' + (active ? ' hot' : '')} title={active ? 'Day passed, you were active' : 'Day passed'}>✓</span>}
                            <span className="cal-evs">
                                {evs.slice(0, 2).map(e => <i key={e.id} style={{ '--c': tone(e.color) }}>{e.done ? '✓ ' : ''}{e.time ? fmt12(e.time) + ' ' : ''}{e.title}</i>)}
                                {evs.length > 2 && <em>+{evs.length - 2} more</em>}
                            </span>
                        </button>
                    )
                })}
            </div>
            <div className="cal-legend small muted">
                <span><span className="cal-check hot">✓</span> passed and active</span>
                <span><span className="cal-check">✓</span> passed</span>
                <span>Double-click a day to add an event</span>
            </div>

            <div className="cal-day">
                <div className="row">
                    <h3 className="grow">{selDate.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
                    <button className="btn sm" onClick={() => setModal(newEvent(selected))}>+ Event</button>
                </div>
                {selEvents.length === 0 && <p className="muted small">No events on this day.</p>}
                <ul className="cal-evlist">
                    {selEvents.map(e => (
                        <li key={e.id} style={{ '--c': tone(e.color) }}>
                            <span className="cal-dot" />
                            <input type="checkbox" checked={!!e.done} onChange={() => toggleEvent(e.id)} aria-label={`Mark ${e.title} done`} />
                            <span className="cal-time">{e.time ? fmt12(e.time) : 'All day'}</span>
                            <div className="grow"><b style={e.done ? { textDecoration: 'line-through', opacity: 0.6 } : undefined}>{e.title}</b>{e.gid && <span className="cal-g" title="Synced with Google Calendar">G</span>}{e.notes && <p className="muted small">{e.notes}</p>}</div>
                            {e.time && Number(e.remind) > 0 && <span className="small muted" title="Reminder">⏳ {e.remind >= 60 ? e.remind / 60 + 'h' : e.remind + 'm'}</span>}
                            <button className="btn sm ghost" onClick={() => setModal(e)}>Edit</button>
                            <button className="btn sm ghost danger" onClick={() => removeEvent(e)} aria-label={`Delete ${e.title}`}>Delete</button>
                        </li>
                    ))}
                </ul>
                <h4 className="cal-sub">Upcoming</h4>
                {upcoming.length === 0 && <p className="muted small" style={{ margin: 0 }}>No upcoming events. Add one and it will remind you.</p>}
                <ul className="cal-up">
                    {upcoming.map(e => (
                        <li key={e.id} style={{ '--c': tone(e.color) }}>
                            <span className="cal-up-when">
                                <b>{parseISO(e.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</b>
                                <small>{e.time ? fmt12(e.time) : 'all day'}</small>
                            </span>
                            <span className="grow cal-up-t">{e.title}</span>
                            <span className="small muted cal-up-in">{until(e.at - now.getTime())}</span>
                            <button className="icon-btn" onClick={() => removeEvent(e)} title="Delete event" aria-label={`Delete ${e.title}`}>×</button>
                        </li>
                    ))}
                </ul>
            </div>
            {modal && <EventModal initial={modal} onClose={() => setModal(null)} />}
        </section>
    )
}

function Upcoming() {
    const now = useNow(15000)
    const [events] = useStore('events', [])
    const list = events
        .map(e => ({ ...e, at: new Date(`${e.date}T${e.time || '23:59'}`).getTime() }))
        .filter(e => e.at >= now.getTime() && !e.done)
        .sort((a, b) => a.at - b.at)
        .slice(0, 5)

    return (
        <section className="card side-card" aria-label="Upcoming events">
            <h3>Upcoming</h3>
            {list.length === 0 && <p className="muted small">No upcoming events. Add one from the calendar and it will remind you.</p>}
            <ul className="up-list">
                {list.map(e => (
                    <li key={e.id} style={{ '--c': tone(e.color) }}>
                        <span className="cal-dot" />
                        <div className="grow">
                            <b>{e.title}</b>
                            <p className="muted small">{parseISO(e.date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}{e.time ? ' · ' + e.time : ' · all day'}</p>
                        </div>
                        <span className="small up-in">{e.time ? until(e.at - now.getTime()) : e.date === iso(now) ? 'today' : ''}</span>
                        <button className="icon-btn" onClick={() => removeEvent(e)} title="Delete event" aria-label={`Delete ${e.title}`}>×</button>
                    </li>
                ))}
            </ul>
        </section>
    )
}

/* ============================================================
   Focus timer
   ============================================================ */
function Pomodoro() {
    const [mins, setMins] = useState(25)
    const [mode, setMode] = useState('focus')
    const [left, setLeft] = useState(25 * 60)
    const [running, setRunning] = useState(false)
    const [focus, , updateFocus] = useStore('focus', {})
    const [todos, , updateTodos] = useStore('todos', {})
    const [taskId, setTaskId] = useState('')
    // second tab: the study timer that used to live in the left rail
    const [tab, setTab] = useState('study')
    const { user } = useSyncState()
    const [run] = useStore('studyrun', {})
    const [study] = useStore('studygroup', STUDY_DEFAULT)
    const [settings] = useStore('settings', { dailyGoal: 3 })
    const hideStudy = Boolean((settings.hide || {}).study)
    const studyActive = runActive(run)
    const studyRunning = runRunning(run)
    const studyNow = useNow(studyRunning ? 1000 : 60000)
    const studyElapsed = runElapsed(run, studyNow.getTime())
    const studyToday = todayISO()
    const studyMins = (study.days[studyToday] || 0) + Math.min(MAX_SESSION, Math.floor(studyElapsed / 60000))
    const { streak: studyStreak } = streakOf({ ...study.days, [studyToday]: studyMins }, studyToday)
    const endRef = useRef(0)
    const tickRef = useRef(0) // last moment the page was alive while the timer ran
    const total = (mode === 'focus' ? mins : 5) * 60

    useEffect(() => {
        if (!running) return
        const finish = () => {
            setRunning(false)
            if (mode === 'focus') {
                updateFocus(d => { d[todayISO()] = (d[todayISO()] || 0) + 1 })
                if (taskId) {
                    const nowD = new Date()
                    updateTodos(d => {
                        const t = (((d[iso(weekStart(nowD))] || [])[dayIndex(nowD)]) || []).find(x => x.id === taskId)
                        if (t) t.pomos = (t.pomos || 0) + 1
                    })
                }
                notify({ title: 'Focus session complete', body: `${mins} minutes done. Take a 5 minute break.`, icon: '🍅' })
                systemNotify('Focus session complete', 'Take a 5 minute break.')
                play('focus')
                setMode('break')
                setLeft(5 * 60)
            } else {
                notify({ title: 'Break is over', body: 'Ready for another session?', icon: '⏰' })
                systemNotify('Break is over', 'Ready for another session?')
                play('breakover')
                setMode('focus')
                setLeft(mins * 60)
            }
        }
        const id = setInterval(() => {
            const t = Date.now()
            if (t - tickRef.current > 90000) {
                // The device slept (a normal tab ticks at least every minute): freeze at the last moment we were alive
                setLeft(Math.max(0, Math.round((endRef.current - tickRef.current) / 1000)))
                setRunning(false)
                notify({ title: 'Focus timer paused', body: 'The device was asleep, so that time was not counted.', icon: '⏸' })
                return
            }
            tickRef.current = t
            const remain = Math.max(0, Math.round((endRef.current - t) / 1000))
            setLeft(remain)
            if (remain === 0) finish()
        }, 250)
        return () => clearInterval(id)
    }, [running, mode, mins, taskId]) // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        const base = document.title
        if (running) document.title = `${pad(Math.floor(left / 60))}:${pad(left % 60)} · ${mode === 'focus' ? 'Focus' : 'Break'}`
        return () => { document.title = base }
    }, [running, left, mode])

    const toggle = () => {
        setTab('focus')
        if (!running) {
            endRef.current = Date.now() + left * 1000
            tickRef.current = Date.now()
        }
        setRunning(!running)
    }
    const reset = () => {
        setRunning(false)
        setLeft((mode === 'focus' ? mins : 5) * 60)
    }
    const pickMins = m => {
        setMins(m)
        setMode('focus')
        setRunning(false)
        setLeft(m * 60)
    }
    const sessions = focus[todayISO()] || 0
    const nowD = new Date()
    const openToday = ((todos[iso(weekStart(nowD))] || [])[dayIndex(nowD)] || []).filter(t => !t.done)
    const toggleRef = useRef(toggle)
    useEffect(() => { toggleRef.current = toggle })   // runs after every render, keeps the ref current
    useEffect(() => {
    const onKey = e => {
            if (e.code !== 'Space' || e.ctrlKey || e.metaKey || e.altKey) return
            const el = e.target
            if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A'].includes(el.tagName))) return
            e.preventDefault()
            toggleRef.current()
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [])

    return (
        <section className="card side-card num-card" aria-label="Focus and study timer">
            <div className="row">
                <SlideSeg label="Timer">
                    <button className={'btn sm' + (tab === 'focus' ? ' on' : '')} onClick={() => setTab('focus')} aria-pressed={tab === 'focus'}>Focus</button>
                    {!hideStudy && <button className={'btn sm' + (tab === 'study' ? ' on' : '')} onClick={() => setTab('study')} aria-pressed={tab === 'study'}>Study</button>}
                </SlideSeg>
                <span className="grow" />
                <span className="small muted">{tab === 'study' ? `📚 ${studyStreak}d` : `🍅 ${sessions} today`}</span>
            </div>
            {tab === 'study' ? (
                <>
                    <div className={'pomo-time' + (studyRunning ? ' run' : '')}>{hms(studyElapsed)}</div>
                    <div className="bar"><i className={studyMins >= STREAK_MIN ? 'full' : ''} style={{ width: Math.min(100, (100 * studyMins) / STREAK_MIN) + '%' }} /></div>
                    <p className="muted small" style={{ textAlign: 'center', margin: 0 }}>{fmtMin(studyMins)} today · {studyMins >= STREAK_MIN ? 'streak day secured ✅' : `${STREAK_MIN - studyMins} min to keep the streak`}</p>
                    <div className="row" style={{ justifyContent: 'center' }}>
                        {!studyActive && <button className="btn primary" onClick={() => startSession(user)}>Start studying</button>}
                        {studyActive && (studyRunning
                            ? <button className="btn grow" onClick={() => pauseSession(user)}>Pause</button>
                            : <button className="btn primary grow" onClick={() => resumeSession(user)}>Resume</button>)}
                        {studyActive && <button className="btn danger grow" onClick={() => stopSession(user)}>Stop & Save</button>}
                    </div>
                </>
            ) : (
                <>
                <div className="seg" role="group" aria-label="Session length">
                    {[15, 25, 50].map(m => <button key={m} className={'btn sm' + (mins === m && mode === 'focus' ? ' on' : '')} onClick={() => pickMins(m)}>{m} min</button>)}
                </div>
                <select className="pomo-task" value={taskId} onChange={e => setTaskId(e.target.value)} aria-label="Todo to focus on">
                    <option value="">Focus on: no todo</option>
                    {openToday.map(t => <option key={t.id} value={t.id}>{t.text.slice(0, 40)}{t.pomos ? ` · 🍅${t.pomos}` : ''}</option>)}
                </select>
                <div className={'pomo-time' + (mode === 'break' ? ' brk' : '')} aria-live="off">{pad(Math.floor(left / 60))}:{pad(left % 60)}</div>
                <p className="muted small" style={{ textAlign: 'center' }}>{mode === 'focus' ? 'Focus' : 'Break'}</p>
                <div className="bar"><i style={{ width: (100 * (total - left)) / total + '%' }} /></div>
                <div className="row" style={{ justifyContent: 'center' }}>
                    <button className="btn primary" onClick={toggle}>{running ? 'Pause' : left < total ? 'Resume' : 'Start'}</button>
                    <button className="btn" onClick={reset}>Reset</button>
                </div>
                </>
            )}
        </section>
    )
}

/* ============================================================
   Page
   ============================================================ */
export default function Dashboard() {
    const jump = id => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    return (
        <div className="dash">
            <style>{CSS}</style>
            <div className="dash-top">
            <div className="dash-hero">
                <DayCard />
                <StreakCard />
                <Pomodoro />
                <MyGoalCard />
                <WeeklyReview />
            </div>
            </div>
            <nav className="dash-jump" aria-label="Jump to section">
                <button className="btn sm ghost" onClick={() => jump('section-week')}>Week</button>
                <button className="btn sm ghost" onClick={() => jump('section-activity')}>Activity</button>
                <button className="btn sm ghost" onClick={() => jump('section-database')}>Courses database</button>
            </nav>
            <WeekBoard />
            <div className="dash-pair">
                <div id="section-activity" className="dash-fit"><Contributions /></div>
                <TitleCard />
            </div>
            <div className="dash-tools">
                <Upcoming />
            </div>
            <section id="section-database" className="dash-fit"><Database /></section>
        </div>
    )
}

const CSS = `
/* ============================================================
   Dashboard
   Quiet paper surfaces, one accent, small type, borders over shadows.
   ============================================================ */
.dash{max-width:none;margin:auto;padding:20px 20px 96px;display:grid;gap:16px;overflow-x:clip}
.dash>*{min-width:0}
/* The top row follows the width the dashboard actually has, so the same rule holds whether the
   right rail is open or closed. One column, then two, then all five blocks side by side. */
.dash-top{container-type:inline-size}
.dash-hero{display:grid;grid-template-columns:minmax(0,1fr);gap:16px;align-items:stretch}
.dash-grid{display:grid;grid-template-columns:minmax(0,1fr) 320px;gap:16px;align-items:start}
.dash-side{display:grid;gap:16px}
.dash-fit{min-width:0;max-width:100%;overflow-x:auto;padding-bottom:20px;margin-bottom:-20px}
.dash-jump{display:flex;flex-wrap:wrap;gap:4px;margin:-6px 0 0}
.side-card{padding:16px;display:grid;gap:10px;align-content:start;min-width:0}
.side-card>.row{flex-wrap:wrap}
.side-card>.row>h3{min-width:0;overflow-wrap:break-word}
.side-card h3{font-size:14px;font-family:var(--ui);font-weight:600;letter-spacing:.01em;color:var(--tx2)}
.dash>.card,.dash-hero>.card,.dash-grid>.card,.side-card{animation:rise .3s both}

/* ---------- today ---------- */
/* Greeting, day, date and the running clock stack on the left; the percentage ring sits on the
   right, flush to the card's inset; the quote runs across the bottom. */
.dc{display:grid;grid-template-columns:minmax(0,1fr) auto;align-content:start;gap:6px 16px;padding:18px 20px;position:relative;overflow:hidden}
.dc-text{grid-column:1;grid-row:1;display:grid;align-content:start;gap:2px;min-width:0}
.dc-text>p:first-child{margin:0;font-size:12.5px;letter-spacing:.02em;color:var(--mu2)}
.dc h1{font-size:27px;line-height:1.15;margin:0}
.dc-date{margin:0;font-size:13px;color:var(--mu)}
.dc-clock{margin:8px 0 0;font:500 26px/1.2 var(--ui);font-variant-numeric:tabular-nums;letter-spacing:-.01em;color:var(--tx)}
.dc-meta{display:flex;gap:16px;flex-wrap:wrap;margin-top:4px;color:var(--mu2);font-size:12px}
.dc-meta b{color:var(--tx2);font-weight:500;font-variant-numeric:tabular-nums}
.dc-ring{grid-column:2;grid-row:1;justify-self:end;align-self:center;position:relative;width:128px;height:128px}
.dc-ring svg{width:100%;height:100%}
.dc-arc{fill:none;stroke:var(--ac);stroke-width:7;stroke-linecap:round;transform:rotate(-90deg);transform-origin:70px 70px;transition:stroke-dashoffset 1s linear}
.tick{stroke:var(--ln);stroke-width:2;stroke-linecap:round}
.tick.on{stroke:var(--mu2)}
.tick.now{stroke:var(--ac);animation:glow 1.6s ease-in-out infinite}
.dc-pct{position:absolute;inset:0;display:grid;place-content:center;text-align:center;gap:1px}
.dc-pct b{font:600 19px var(--serif);font-variant-numeric:tabular-nums;line-height:1}
.dc-pct>span{font-size:10.5px;letter-spacing:.04em;text-transform:uppercase;color:var(--mu2)}
.dc-quote{grid-column:1/-1;grid-row:2;margin:12px 0 0;padding-top:12px;border-top:1px solid var(--ln);display:flex;gap:6px;align-items:flex-start}
.dc-quote blockquote{margin:0;flex:1;font:400 italic 14px/1.5 var(--serif);color:var(--mu)}

/* ---------- streak ---------- */
.st{padding:16px 18px;display:grid;gap:12px;align-content:start}
.st-top{display:flex;gap:12px;align-items:center}
.flame{width:30px;height:38px;flex:none;filter:grayscale(1) opacity(.3)}
.flame.lit{filter:none;animation:flicker 1.6s ease-in-out infinite;transform-origin:50% 100%}
.st-num{font:500 13px var(--ui);color:var(--mu);display:flex;align-items:baseline;gap:5px;flex-wrap:wrap}
.st-num b{font:600 30px/1 var(--serif);color:var(--tx);font-variant-numeric:tabular-nums}
.st-top p{margin:2px 0 0;font-size:12px;line-height:1.4}
.st-week{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:5px}
.st-day{display:grid;justify-items:center;gap:3px}
.st-day span{width:24px;height:24px;border-radius:50%;border:1px solid var(--ln2);display:grid;place-items:center;
    font-size:11px;color:#fff;background:var(--sf2);transition:background .15s,border-color .15s}
.st-day.on span{background:var(--ok);border-color:var(--ok);animation:pop .3s both}
.st-day.today span{border-color:var(--ac);box-shadow:0 0 0 2px color-mix(in srgb,var(--ac) 18%,transparent)}
.st-day.on.today span{border-color:var(--ok)}
.st-day.future{opacity:.45}
.st-day small{font-size:10px;letter-spacing:.02em;color:var(--mu2)}
.st-badges{display:flex;gap:4px;flex-wrap:wrap}
.st-badge{width:24px;height:24px;display:grid;place-items:center;border-radius:6px;border:1px solid var(--ln);
    font-size:13px;filter:grayscale(1);opacity:.3;transition:opacity .2s,filter .2s,border-color .2s,background .2s}
.st-badge.got{filter:none;opacity:1;background:var(--sf2);border-color:var(--ln2)}
.st .bar{margin-top:5px}
.st .row>.small{font-size:12px}

/* ---------- monthly title ---------- */
.ttl{padding:16px 18px;display:grid;gap:12px}
.ttl-head{display:flex;gap:12px;align-items:center}
.ttl-head h2{margin:0;font-size:19px;line-height:1.2}
.ttl-head p{margin:1px 0 0;font-size:12px;line-height:1.4}
.ttl-badge{font-size:26px;line-height:1;width:44px;height:44px;display:grid;place-items:center;border-radius:12px;
    background:color-mix(in srgb,var(--tc,var(--ln2)) 12%,var(--sf2));border:1px solid color-mix(in srgb,var(--tc,var(--ln)) 40%,var(--ln))}
.ttl-tiers{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:6px}
.ttl-tier{display:grid;justify-items:center;gap:1px;padding:6px 2px;border-radius:8px;border:1px solid var(--ln);background:var(--sf2);opacity:.5;text-align:center}
.ttl-tier span{font-size:15px;filter:grayscale(1);display:grid;place-items:center;height:15px;line-height:1}
.ttl-tier b{font-size:11px;font-weight:500;color:var(--tx2)}
.ttl-tier small{color:var(--mu2);font-size:10px}
.ttl-tier.got{opacity:1;border-color:color-mix(in srgb,var(--tc) 45%,var(--ln));background:color-mix(in srgb,var(--tc) 10%,var(--sf2))}
.ttl-tier.got span{filter:none}
.ttl-days{display:flex;gap:3px;flex-wrap:wrap}
.ttl-days i{width:11px;height:11px;border-radius:3px;background:var(--sf3)}
.ttl-days i.on{background:var(--ok)}
.ttl-days i.today{outline:1.5px solid var(--ac);outline-offset:1px}
.ttl-shelf{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.ttl-trophy{font-size:11px;padding:2px 8px;border-radius:var(--pill);border:1px solid color-mix(in srgb,var(--tc) 45%,var(--ln));background:color-mix(in srgb,var(--tc) 8%,var(--sf2));color:var(--tx2)}

/* ---------- weekly review / recurring / goal ---------- */
.wr-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
.wr-grid div{display:grid;padding:8px 10px;border-radius:8px;background:var(--sf2);border:1px solid var(--ln)}
.wr-grid b{font:600 16px var(--serif);font-variant-numeric:tabular-nums}
.wr-grid span{font-size:11px;color:var(--mu2)}
.wr-bars{display:flex;gap:5px;align-items:flex-end;height:46px}
.wr-bars div{flex:1;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:2px}
.wr-bars i{display:block;width:100%;border-radius:3px 3px 0 0;background:color-mix(in srgb,var(--ac) 70%,var(--ln))}
.wr-bars small{font-size:10px;color:var(--mu2)}
.rc-list{list-style:none;margin:0;padding:0;display:grid;gap:5px}
.rc-list li{display:flex;gap:6px;align-items:center;padding:6px 8px;border-radius:8px;background:var(--sf2);border:1px solid var(--ln)}
.rc-list li span{display:grid;min-width:0}
.rc-list small{font-size:11px}
.rc-list b{font-size:12.5px;font-weight:500}

/* ---------- focus timer ---------- */
.pomo-task{height:30px}
.pomo-time{font:500 38px/1.1 var(--ui);font-variant-numeric:tabular-nums;text-align:center;letter-spacing:-.02em;margin:2px 0 0}
.pomo-time.brk,.pomo-time.run{color:var(--ok)}
.side-card p.muted.small[style*="center"]{margin:0}

/* ---------- week board ---------- */
.wk{padding:16px;display:grid;gap:12px;container-type:inline-size}
.wk-head{display:flex;gap:12px 20px;align-items:center;flex-wrap:wrap}
.wk-head h2{font-size:20px}
.wk-head p{margin:1px 0 0;font-size:12px}
.wk-prog{flex:1;min-width:180px;max-width:320px;display:grid;gap:4px}
.wk-prog .bar{margin:0}
.wk-head>.row{gap:4px}
.wk-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:10px;padding-bottom:6px}
.wk-col{background:var(--sf2);border:1px solid var(--ln);border-radius:10px;padding:10px 10px 8px;display:flex;flex-direction:column;gap:8px;min-height:0;container-type:inline-size;
    transition:border-color .15s,background .15s}
.wk-col.today{border-color:color-mix(in srgb,var(--ac) 55%,var(--ln));background:color-mix(in srgb,var(--ac) 4%,var(--sf2))}
.wk-col.past h3{color:var(--mu)}
.wk-col.over{border-style:dashed;border-color:var(--ac);background:var(--ac-soft)}
/* The day header is one line at every width: the name gives way first, the date and the
   counter never wrap, so all seven columns keep the same header height. */
.wk-col-head{display:flex;align-items:baseline;gap:6px;flex-wrap:nowrap;padding-bottom:2px;min-height:20px}
.wk-col-head h3{font-size:13px;font-family:var(--ui);font-weight:600;letter-spacing:.01em;color:var(--tx2);
    flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
/* A narrow column reads "Wed", not "Wednes...". The full name is swapped for the short one
   before it would have to be cut, so nothing is ever truncated mid-word. */
.wk-col-head h3 .dn-s{display:none}
@container (max-width:170px){
.wk-col-head h3 .dn-l{display:none}
.wk-col-head h3 .dn-s{display:inline}
}
.wk-col.today .wk-col-head h3{color:var(--ac)}
.wk-col-head .muted{font-size:11px;flex:0 0 auto;white-space:nowrap}
/* The two day arrows: same box as the other small controls, one stroke weight, 14px glyph. */
.wk-move{display:flex;gap:4px;align-items:center;margin-top:-2px}
.wk-arrow{width:22px;height:22px;padding:0;display:inline-grid;place-items:center;border:1px solid var(--ln);
    background:var(--sf);border-radius:6px;color:var(--mu);cursor:pointer;transition:background .12s,color .12s,border-color .12s}
.wk-arrow:hover:not(:disabled){color:var(--tx);background:var(--sf2);border-color:var(--ln2)}
.wk-arrow:focus-visible{outline:2px solid var(--ac);outline-offset:1px}
.wk-arrow:disabled{opacity:.38;cursor:not-allowed}
.wk-arrow svg{width:14px;height:14px;display:block}
.wk-count{margin-left:auto;flex:0 0 auto;white-space:nowrap;font-size:10.5px;font-weight:600;color:var(--mu2);background:var(--sf);border:1px solid var(--ln);border-radius:var(--pill);padding:0 6px;font-variant-numeric:tabular-nums}
.wk-count.all{color:var(--ok);border-color:color-mix(in srgb,var(--ok) 40%,var(--ln))}
.wk-list{list-style:none;margin:0;padding:0;display:grid;gap:5px}
.wk-empty{margin:2px 0;text-align:center;font-size:12px}
.wk-new{margin-top:auto;justify-content:flex-start;color:var(--mu2);height:26px;font-size:12.5px}
.wk-new:hover{color:var(--tx)}
.wk-add{display:grid;gap:5px;margin-top:auto}
.wk-add input,.wk-add select{height:29px;font-size:13px}
.wk-search{margin-left:auto;width:200px;height:25px;font-size:13px}
/* One height for the whole filter row: a chip and the search box are the same 25px box.
   The label is centred as a box (line-height 1, no baseline padding), and 25px leaves an even
   number of pixels above and below the 9px ink of a 12.5px label, so the gaps come out equal. */
.seg.wk-filters>.btn{height:25px;line-height:1;align-items:center;padding:0 9px}
.wk-ico{display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;flex:none;color:var(--mu)}
.wk-lbl{display:inline-block;line-height:1;transform:translateY(1px)}
.seg.wk-filters>.btn.on .wk-ico{color:var(--ac)}
.ttl-tier .crown{color:#c9922f}
.ttl-tier span svg{display:block;margin:0 auto}
.wk-keys{margin:0;font-size:11.5px;color:var(--mu2)}
.wk-keys kbd{font:500 10.5px var(--ui);padding:0 4px;border:1px solid var(--ln2);border-bottom-width:2px;border-radius:4px;background:var(--sf2)}
.wk .seg{align-self:flex-start}

/* one todo */
.td{display:grid;grid-template-columns:auto minmax(0,1fr);gap:8px;align-items:start;background:var(--sf);container-type:inline-size;
    border:1px solid var(--ln);border-radius:8px;padding:7px 8px;cursor:grab;transition:border-color .12s,box-shadow .12s,background .12s}
.td:hover{border-color:var(--ln2);box-shadow:0 1px 2px rgba(0,0,0,.04)}
.td:active{cursor:grabbing}
.td.drop-top{box-shadow:0 -2px 0 0 var(--ac)}
.td.drop-bottom{box-shadow:0 2px 0 0 var(--ac)}
.td input[type=checkbox]{margin-top:2px}
.td-main{min-width:0;display:grid;gap:4px}
.td-title{min-width:0}
.td-text{all:unset;cursor:text;font-size:13.5px;line-height:1.4;color:var(--tx);
    display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:break-word;word-break:normal;hyphens:none;max-width:100%}
.td-text:hover{color:var(--ac)}
.td-text:focus-visible{outline:2px solid var(--ac);outline-offset:2px;border-radius:3px}
.td.done .td-text{text-decoration:line-through;color:var(--mu2)}
.td-link{cursor:pointer;color:var(--tx);text-decoration:underline;text-decoration-color:color-mix(in srgb,var(--ac) 45%,transparent);text-underline-offset:2px}
.td-link:hover{color:var(--ac)}
.td-meta{display:flex;gap:4px;align-items:center;flex-wrap:wrap;min-width:0}
.td-type{appearance:none;border:1px solid transparent;background:color-mix(in srgb,var(--c) 12%,var(--sf2));
    color:color-mix(in srgb,var(--c) 72%,var(--tx));border-radius:var(--pill);padding:0 7px;font-size:10.5px;font-weight:600;
    cursor:pointer;width:auto;height:19px;line-height:17px;max-width:100%}
.td-type:hover{border-color:color-mix(in srgb,var(--c) 45%,var(--ln))}
.td-pomo{font-size:10.5px;color:var(--mu2);white-space:nowrap;font-variant-numeric:tabular-nums}
/* The action row is right-aligned to the card's text inset and never crosses the border:
   the buttons shrink in a narrow card instead of the row overflowing. */
.td-acts{display:flex;gap:0;align-items:center;justify-content:flex-end;margin-left:auto;min-width:0;max-width:100%;flex-wrap:nowrap;opacity:0;transition:opacity .12s}
@container (max-width:210px){
.td-act{width:20px;height:20px}
.td-act .td-ico{width:12px;height:12px}
}
.td:hover .td-acts,.td:focus-within .td-acts{opacity:1}
@media(hover:none){.td-acts{opacity:1}}
.td-act{width:24px;height:24px;flex:0 0 auto;display:grid;place-items:center;padding:0;border:1px solid transparent;border-radius:6px;
    background:none;color:var(--mu2);cursor:pointer;transition:color .12s,background .12s,border-color .12s}
.td-act:hover{color:var(--tx);background:var(--sf2);border-color:var(--ln)}
.td-act:focus-visible{outline:2px solid var(--ac);outline-offset:1px;color:var(--tx)}
.td-act .td-ico{width:14px;height:14px;display:block}
.td-edit{display:grid;gap:5px;width:100%}
.td-edit input{height:28px;font-size:13px}

/* ---------- page layout rows ---------- */
.dash-pair{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(0,1fr);gap:16px;align-items:start}
.dash-tools{display:grid;grid-template-columns:minmax(0,1fr);gap:16px;align-items:stretch}
.dash-tools>*{height:100%}
@media(max-width:1100px){.dash-pair{grid-template-columns:minmax(0,1fr)}}
@media(max-width:760px){.dash-tools{grid-template-columns:minmax(0,1fr)}}

/* one todo: title line, quiet actions, compact type pill */
.td-title{display:flex;flex-wrap:wrap;gap:3px 5px;align-items:baseline;min-width:0}
.td-type{max-width:104px}

/* ============================================================
   Responsive
   The week board follows the width it actually has, so the sidebars cannot squeeze it.
   Below 1180px of board the days stack: one day per row, same add, drag, edit and carry.
   ============================================================ */
@container (min-width:720px){
.wk-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
.wk-col{min-height:150px}
}
@container (min-width:1180px){
.wk-grid{grid-template-columns:repeat(7,minmax(0,1fr));gap:12px}
.wk-col{min-height:210px}
}
@container (max-width:719px){
.wk-head{display:grid;grid-template-columns:minmax(0,1fr);gap:8px}
.wk-head .seg{width:100%;max-width:100%;overflow-x:auto;flex-wrap:nowrap;scrollbar-width:thin;padding-bottom:2px}
.wk-search{margin-left:0;width:100%;max-width:100%}
.wk-head .row{flex-wrap:wrap}
.wk-col{padding:12px 12px 10px}
.wk-col-head{gap:8px}
.wk-col-head h3{font-size:14px}
.td-text{-webkit-line-clamp:4}
.wk-empty{text-align:left;padding:4px 2px;border:0}
}
@media(max-width:1100px){
.dash-grid,.dash-pair{grid-template-columns:minmax(0,1fr)}
}
@media(max-width:900px){
.dash{padding:14px 12px 88px;gap:14px}
.dash-hero{gap:14px}
.dc{padding:16px 18px}
.dash-jump{margin:0}
}
@media(max-width:700px){
.dc-ring{width:104px;height:104px;justify-self:end;margin-top:4px}
.dc h1{font-size:24px}
.ttl-tiers{grid-template-columns:repeat(3,minmax(0,1fr))}
.wr-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@media(max-width:640px){
.wk{padding:12px}
.wk-head{gap:10px}
.wk-head h2{font-size:18px}
.wk-prog{max-width:none;min-width:100%}
.wk .seg{flex-wrap:nowrap;overflow-x:auto;max-width:100%;-webkit-overflow-scrolling:touch}
.wk .seg>.btn{flex:none}
.wk-search{width:100%;margin-left:0}
.wk-keys{display:none}
.side-card{padding:14px}
.st-badge{width:22px;height:22px;font-size:12px}
.st-day span{width:22px;height:22px}
.ttl-head h2{font-size:17px}
.ttl-badge{width:38px;height:38px;font-size:22px}
}
@media(max-width:400px){
.dc h1{font-size:22px}
.dc-clock{font-size:22px}
.dc-meta{gap:10px;font-size:11.5px}
.pomo-time{font-size:32px}
}
/* Column counts are chosen so no block ever drops under 300px. That is the width where the
   Daily goal line stays on one line beside its label and the eleven badges stay on one row;
   below it the row drops a column instead of squeezing the card. */
@container (min-width:616px){
.dash-hero{grid-template-columns:repeat(2,minmax(0,1fr))}
.dash-hero>.wr{grid-column:1/-1}
}
@container (min-width:932px){
.dash-hero{grid-template-columns:repeat(3,minmax(0,1fr))}
.dash-hero>.wr{grid-column:span 2}
}
@container (min-width:1564px){
.dash-hero{grid-template-columns:repeat(5,minmax(0,1fr))}
.dash-hero>.wr{grid-column:auto}
}
@container (min-width:616px){
.dc{padding:14px 14px 12px;gap:6px 10px}
.dc h1{font-size:22px}
.dc-date{font-size:12px}
.dc-clock{font-size:20px;margin-top:6px}
.dc-meta{gap:10px;font-size:11.5px}
.dc-ring{width:88px;height:88px;justify-self:end}
.dc-pct b{font-size:16px}
.dc-pct>span{font-size:9.5px}
.dc-quote{margin-top:8px;padding-top:8px}
.dc-quote blockquote{font-size:12.5px;line-height:1.45}
.st{padding:14px;gap:10px}
.st-top{gap:9px}
.st-num b{font-size:24px}
.st-top p{font-size:11.5px}
.st-week{gap:3px}
.st-day span{width:20px;height:20px}
.st-day small{font-size:9.5px}
.st-badges{gap:3px}
.st-badge{width:21px;height:21px}
.pomo-time{font-size:30px}
.side-card{padding:14px;gap:8px}
.wr-grid div{padding:6px 8px}
.wr-grid b{font-size:14px}
.wr-grid span{font-size:10.5px}
.wr-bars{height:38px}
/* A card header never breaks a word: it may drop to the longest word, never below it. */
.side-card>.row>h3{min-width:min-content}
}

`
