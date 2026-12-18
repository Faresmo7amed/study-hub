import PresenceCard from './PresenceSidebar'
import { CalendarCard } from './Dashboard'
import { useState } from 'react'
import {
    DAYS, STUDY_DEFAULT, TYPES, TYPE_KEYS, addDays, addTodoToday, dayIndex, hms, isHttp, iso, normalizeUrl, parseISO, quoteOfDay,
    todayISO, until, useNow, useStats, useStore, weekStart
} from './shared'
import { openTodoDetails, toggleTodo } from './todoActions'
import { loadRoadmaps, nextUp, openRoadmap, roadmapList } from './Roadmap'
import { MAX_SESSION, STREAK_MIN, fmtMin, pauseSession, resumeSession, runActive, runElapsed, runRunning, startSession, stopSession, streakOf } from './StudyGroup'
import { useSyncState } from './sync'
import { play } from './sound'
import { Icon } from './Icons'

const useHidden = key => {
    const [settings] = useStore('settings', { dailyGoal: 3 })
    return Boolean((settings.hide || {})[key])
}

// Parent: LeftRail. Start and stop a study session from any page. Minutes count for the streak and the Study Group.
function StudyCard() {
    const { user } = useSyncState()
    const [run] = useStore('studyrun', {})
    const [study] = useStore('studygroup', STUDY_DEFAULT)
    const active = runActive(run)
    const running = runRunning(run)
    const now = useNow(running ? 1000 : 60000)
    const hidden = useHidden('study')
    if (hidden) return null
    const today = todayISO()
    const elapsed = runElapsed(run, now.getTime())
    const mins = (study.days[today] || 0) + Math.min(MAX_SESSION, Math.floor(elapsed / 60000))
    const { streak } = streakOf({ ...study.days, [today]: mins }, today)
    return (
        <section className={'card rail-card rail-study' + (running ? ' on' : '')}>
            <div className="row"><h3 className="grow">Study timer</h3><span className="app-chip" title={`${STREAK_MIN} minutes a day keep the study streak`}>📚 {streak}d</span></div>
            <div className="rail-clock">{hms(elapsed)}</div>
            <div className="bar"><i className={mins >= STREAK_MIN ? 'full' : ''} style={{ width: Math.min(100, (100 * mins) / STREAK_MIN) + '%' }} /></div>
            <p className="muted small" style={{ margin: 0 }}>{fmtMin(mins)} today · {mins >= STREAK_MIN ? 'streak day secured ✅' : `${STREAK_MIN - mins} min to keep the streak`}</p>
            {!active && <button className="btn primary" onClick={() => startSession(user)}>Start studying</button>}
            {active && (
                <div className="row" style={{ gap: 6 }}>
                    {running ? <button className="btn grow" onClick={() => pauseSession(user)}>Pause</button> : <button className="btn primary grow" onClick={() => resumeSession(user)}>Resume</button>}
                    <button className="btn danger grow" onClick={() => stopSession(user)}>Stop & Save</button>
                </div>
            )}
        </section>
    )
}

// What it does: shows today's todos with checkboxes, a quick-add box, the study timer and the scratchpad.
// When to use it: mounted once in App, on the left side. sheet=true shows it inside the phone panel.
export function LeftRail({ sheet = false }) {
    const now = useNow(30000)
    const [todos] = useStore('todos', {})
    const [text, setText] = useState('')
    const [type, setType] = useState('task')
    const [link, setLink] = useState('')
    const key = iso(weekStart(now))
    const day = dayIndex(now)
    const list = (todos[key] || [])[day] || []
    const done = list.filter(t => t.done).length

    const add = e => {
        e.preventDefault()
        const v = text.trim()
        if (!v) return
        addTodoToday({ text: v, type, link: normalizeUrl(link) })
        play('add')
        setText('')
        setLink('')
    }

    return (
        <aside className={'rail l' + (sheet ? ' sheet' : '')} aria-label="Today">
            <section className="card rail-card">
                <div className="row"><h3 className="grow">Today</h3><span className="small muted">{done}/{list.length}</span></div>
                {list.length > 0 && <div className="bar"><i className={done === list.length ? 'full' : ''} style={{ width: (100 * done) / list.length + '%' }} /></div>}
                <ul className="rail-todos">
                    {list.map(t => (
                        <li key={t.id} className={t.done ? 'done' : ''}>
                            <input type="checkbox" checked={t.done} onChange={e => toggleTodo(key, day, t.id, e.currentTarget)} aria-label={`Mark "${t.text}" as done`} />
                            <span>{(TYPES[t.type] || TYPES.task).icon} {isHttp(t.link || '')
                                ? <a className="rail-link" href={t.link} target="_blank" rel="noopener noreferrer" title={t.link}>{t.text}</a>
                                : t.text}</span>
                            <button className="icon-btn rail-open" onClick={() => openTodoDetails(t.id)} aria-label={`Open details of ${t.text}`} title="Open details">⤢</button>
                        </li>
                    ))}
                </ul>
                {!list.length && <p className="muted small" style={{ margin: 0 }}>Nothing planned today.</p>}
                <form className="rail-add" onSubmit={add}>
                    <input value={text} onChange={e => setText(e.target.value)} placeholder="Quick add for today" aria-label="Quick add todo" />
                    <input value={link} onChange={e => setLink(e.target.value)} placeholder="Link (optional)" aria-label="Quick add link, optional" inputMode="url" maxLength={500} />
                    <div className="row">
                        <select value={type} onChange={e => setType(e.target.value)} aria-label="Type" style={{ flex: 1 }}>
                            {TYPE_KEYS.map(k => <option key={k} value={k}>{TYPES[k].icon} {TYPES[k].label}</option>)}
                        </select>
                        <button className="btn sm primary" type="submit">Add</button>
                    </div>
                </form>
            </section>
            <StudyCard />
        </aside>
    )
}

/* ---------- roadmap progress ---------- */
// Parent: RightRail. Every roadmap with its percentage. Click one to open it.
function RoadmapCard() {
    const [store] = useStore('roadmaps', loadRoadmaps)
    const list = roadmapList(store)
    const next = nextUp(store)
    if (useHidden('roadmaps') || !list.length) return null
    return (
        <section className="card rail-card">
            <h3>Roadmaps</h3>
            <ul className="rail-up">
                {list.slice(0, 5).map(r => (
                    <li key={r.id}>
                        <button className="rail-rm" onClick={() => openRoadmap(r.id)} title={`Open ${r.title}`}>
                            <span className="grow">{r.title}</span><b>{r.pct}%</b>
                        </button>
                        <div className="bar"><i className={r.pct === 100 ? 'full' : ''} style={{ width: r.pct + '%' }} /></div>
                    </li>
                ))}
            </ul>
            {next && (
                <p className="small muted" style={{ margin: 0 }}>
                    Next up: <button className="rail-link" onClick={() => openRoadmap(store.active)}>{next.icon && <Icon value={next.icon} size={14} />} {next.title}</button>
                </p>
            )}
        </section>
    )
}

// What it does: shows streak, week progress, a mini calendar, upcoming events, roadmap progress, your links and a quote.
// When to use it: mounted once in App, on the right side. sheet=true shows it inside the phone panel.
export function RightRail({ sheet = false }) {
    const now = useNow(30000)
    const stats = useStats()
    const [events] = useStore('events', [])
    const [todos] = useStore('todos', {})
    const week = (todos[iso(weekStart(now))] || []).flat()
    const done = week.filter(t => t.done).length
    const lvl = stats.level
    const ws = weekStart(now)
    const upcoming = events
        .map(e => ({ ...e, at: new Date(`${e.date}T${e.time || '23:59'}`).getTime() }))
        .filter(e => e.at >= now.getTime() && !e.done)
        .sort((a, b) => a.at - b.at)
        .slice(0, 3)
    const hideQuote = useHidden('quote')

    return (
        <aside className={'rail r' + (sheet ? ' sheet' : '')} aria-label="Overview">
            <section className="card rail-card">
                <h3>Your week</h3>
                <div className="row">
                    <span className="app-chip">🔥 {stats.streak}d</span>
                    <span className="app-chip">Lv {lvl.level}</span>
                    <span className="small muted grow" style={{ textAlign: 'right' }}>{done}/{week.length} todos</span>
                </div>
                <div className="rail-days" role="list" aria-label="Active days this week">
                    {DAYS.map((name, i) => {
                        const key = iso(addDays(ws, i))
                        return <span key={key} role="listitem" title={`${name}${stats.active.has(key) ? ': active' : ''}`} className={(stats.active.has(key) ? 'on' : '') + (key === iso(now) ? ' now' : '')}>{name[0]}</span>
                    })}
                </div>
                <div className="bar"><i className={week.length && done === week.length ? 'full' : ''} style={{ width: (week.length ? (100 * done) / week.length : 0) + '%' }} /></div>
                <p className="small muted" style={{ margin: 0 }}>{lvl.into}/{lvl.span} XP to level {lvl.level + 1}</p>
            </section>
            <CalendarCard />
            <PresenceCard />
            <section className="card rail-card">
                <h3>Upcoming</h3>
                {!upcoming.length && <p className="muted small" style={{ margin: 0 }}>No upcoming events.</p>}
                <ul className="rail-up">
                    {upcoming.map(e => (
                        <li key={e.id}>
                            <b>{e.title}</b>
                            <span className="small muted">{parseISO(e.date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}{e.time ? ` · ${e.time} · ${until(e.at - now.getTime())}` : ' · all day'}</span>
                        </li>
                    ))}
                </ul>
            </section>
            <RoadmapCard />
            {!hideQuote && <section className="card rail-card"><blockquote className="rail-quote">{quoteOfDay(now)}</blockquote></section>}
        </aside>
    )
}

export const RAIL_CSS = `
/* ---------- calendar (used in the right sidebar) ---------- */
.cal{padding:14px;display:grid;gap:10px}
.cal-head{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
.cal-head h2{font-size:15px;font-family:var(--ui);font-weight:600;letter-spacing:0}
.cal-head .row{gap:2px}
.cal-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:2px}
.cal-dow{text-align:center;font-size:10px;font-weight:600;color:var(--mu2);padding:2px 0;letter-spacing:.02em}
.cal-cell{position:relative;height:34px;min-width:0;border:1px solid transparent;background:none;border-radius:7px;padding:0;
    cursor:pointer;display:flex;align-items:center;justify-content:center;color:var(--tx);font-size:12px;
    font-variant-numeric:tabular-nums;transition:background .12s,color .12s,border-color .12s}
.cal-cell:hover{background:var(--sf2)}
.cal-cell.out{opacity:.32}
.cal-cell.past .cal-n{color:var(--mu)}
.cal-cell.today{border-color:var(--ac);font-weight:600}
.cal-cell.sel{background:var(--ink);color:var(--ink-tx);border-color:var(--ink)}
.cal-cell.sel .cal-n{color:var(--ink-tx)}
.cal-n{font-weight:500;font-size:12px;line-height:1}
.cal-check{position:absolute;top:2px;right:3px;width:4px;height:4px;border-radius:50%;background:var(--ln2);font-size:0;overflow:hidden;color:transparent}
.cal-check.hot{background:var(--ok)}
.cal-evs{position:absolute;bottom:3px;left:50%;transform:translateX(-50%);display:flex;gap:2px;max-width:100%;overflow:hidden}
.cal-evs i{width:4px;height:4px;border-radius:50%;background:var(--c);font-size:0;line-height:0;padding:0;border:0;overflow:hidden;color:transparent}
.cal-cell.sel .cal-evs i{box-shadow:0 0 0 1px rgba(255,255,255,.5)}
.cal-evs em{display:none}
.cal-todo-n{position:absolute;top:1px;left:3px;font-size:9px;color:var(--mu2);font-weight:600}
.cal-cell.sel .cal-todo-n,.cal-cell.sel .cal-check{color:rgba(255,255,255,.75)}
.cal-legend{display:none}
.cal-day{border-top:1px solid var(--ln);padding-top:10px;display:grid;gap:7px}
.cal-day .row{gap:6px}
.cal-day h3{font-size:13px;font-family:var(--ui);font-weight:600}
.cal-evlist,.up-list{list-style:none;margin:0;padding:0;display:grid;gap:5px}
.cal-evlist li{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:6px;align-items:center;
    background:var(--sf2);border:1px solid var(--ln);border-left:2px solid var(--c);border-radius:7px;padding:6px 7px}
.cal-evlist li>.grow{min-width:0;display:grid;gap:1px}
.cal-evlist li b{font-size:12.5px;font-weight:500;overflow-wrap:anywhere}
.cal-evlist li p{font-size:11px;margin:0}
.cal-evlist .btn{height:22px;padding:0 6px;font-size:11.5px}
.cal-dot{display:none}
.cal-time{font-variant-numeric:tabular-nums;font-weight:600;font-size:11px;color:var(--mu)}
.cal-evlist input[type=checkbox]{width:14px;height:14px}
.cal-sub{margin:2px 0 0;font-size:11px;letter-spacing:.04em;text-transform:uppercase;color:var(--mu2)}
.cal-todos{list-style:none;margin:0;padding:0;display:grid;gap:3px}
.cal-todos li{display:flex;gap:6px;align-items:center;padding:4px 6px;border-radius:6px;background:var(--sf2);font-size:12.5px}
.cal-todos li.done .grow{text-decoration:line-through;color:var(--mu2)}
.cal-todos .btn{height:20px;padding:0 5px;font-size:11px;color:var(--mu2)}
.cal-g{display:inline-grid;place-items:center;width:13px;height:13px;border-radius:50%;margin-left:4px;font-size:8px;font-weight:700;background:#4285f4;color:#fff;vertical-align:middle}
.up-list li{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:6px;align-items:center;
    background:var(--sf2);border:1px solid var(--ln);border-left:2px solid var(--c);border-radius:7px;padding:6px 8px}
.up-list li>.grow{min-width:0;display:grid;gap:1px}
.up-list li b{font-size:12.5px;font-weight:500;overflow-wrap:anywhere}
.up-list li p{font-size:11px;margin:0}
.up-in{color:var(--ac);font-weight:600;white-space:nowrap;font-size:11px}
.ev-swatch{width:22px;height:22px;border-radius:50%;border:2px solid transparent;cursor:pointer;transition:transform .12s}
.ev-swatch:hover{transform:scale(1.1)}
.ev-swatch.on{border-color:var(--tx);box-shadow:0 0 0 2px var(--sf) inset}

@media(max-width:1560px){
.wk-grid{grid-template-columns:repeat(7,minmax(198px,1fr));overflow-x:auto}
}
@media(max-width:1100px){.dash-hero,.dash-grid{grid-template-columns:minmax(0,1fr)}}
@media(max-width:640px){
.dash{padding:14px 12px 90px}
.dc{grid-template-columns:1fr}.dc-ring{justify-self:start;width:104px;height:104px}
.dc h1{font-size:23px}
.ttl-tiers{grid-template-columns:repeat(3,minmax(0,1fr))}
.wk-search{width:100%;margin-left:0}
}


.rail>*{min-width:0}
.rail-card{padding:14px;display:grid;gap:10px;animation:rise .3s both;min-width:0}
.rail-card .row{flex-wrap:nowrap;gap:6px}
.rail-card h3{font-size:13px;font-family:var(--ui);font-weight:600;letter-spacing:.01em;color:var(--tx2)}
.rail .bar{margin-top:0}
.rail-todos,.rail-up{list-style:none;margin:0;padding:0;display:grid;gap:5px}
.rail-todos li{display:flex;gap:7px;align-items:flex-start;overflow-wrap:anywhere;font-size:13px;line-height:1.4}
.rail-todos li.done span{text-decoration:line-through;color:var(--mu2)}
.rail-todos input{margin-top:2px;flex:none}
.rail-todos li>span{flex:1;min-width:0}
.rail-open{flex:none;width:20px;height:20px;padding:0;font-size:11px;opacity:0;color:var(--mu2)}
.rail-todos li:hover .rail-open,.rail-open:focus-visible{opacity:1}
@media(hover:none){.rail-open{opacity:.7}}
.rail-link{all:unset;cursor:pointer;color:var(--ac);font-weight:500;font-size:12.5px}
.rail-link:hover{text-decoration:underline;text-underline-offset:2px}
.rail-add{display:grid;gap:5px}
.rail-add input,.rail-add select{height:29px;font-size:12.5px}
.rail textarea{min-height:84px;font-size:13px}
.rail-up li{display:grid;gap:3px}
.rail-quote{margin:0;font:400 italic 13.5px/1.5 var(--serif);color:var(--mu)}
.rail-days{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px}
.rail-days span{display:grid;place-items:center;height:21px;border-radius:6px;font-size:10.5px;font-weight:600;color:var(--mu2);background:var(--sf2);border:1px solid var(--ln)}
.rail-days span.on{background:var(--ok);border-color:var(--ok);color:#fff}
.rail-days span.now{box-shadow:0 0 0 2px color-mix(in srgb,var(--ac) 45%,transparent)}
.rail-study.on{border-color:color-mix(in srgb,var(--ok) 55%,var(--ln));box-shadow:0 0 0 1px color-mix(in srgb,var(--ok) 40%,transparent)}
.rail-clock{font:500 30px/1.1 var(--ui);font-variant-numeric:tabular-nums;text-align:center;letter-spacing:-.02em;color:var(--tx)}
.rail-study.on .rail-clock{color:var(--ok)}
.rail-rm{all:unset;cursor:pointer;display:flex;gap:8px;width:100%;font-size:12.5px;border-radius:5px;color:var(--tx2)}
.rail-rm:hover{color:var(--ac)}
.rail-rm:focus-visible{outline:2px solid var(--ac);outline-offset:2px}
.rail-rm b{font-weight:500;font-variant-numeric:tabular-nums;color:var(--mu)}
.sl-list{display:flex;gap:5px;flex-wrap:wrap}
.sl-chip{display:inline-flex;gap:5px;align-items:center;border:1px solid var(--ln2);background:var(--sf);border-radius:var(--pill);
    padding:2px 10px;font-size:12.5px;font-weight:500;color:var(--tx);text-decoration:none;transition:border-color .12s,background .12s}
.sl-chip:hover{border-color:var(--mu2);background:var(--sf2)}
@media(min-width:641px){
.app-shell{max-width:none!important}
.app-top-in,.dash,.kp,.sg,.rm,.sg-fullbody{max-width:none!important}
.dash,.kp,.sg,.rm{padding-left:16px!important;padding-right:16px!important}
.rail{padding-left:14px!important}
.rail.r{padding-right:14px!important;padding-left:0!important}
}
.rail-study{overflow:hidden}
.rail-study .row{flex-wrap:wrap;min-width:0}
.rail-study .row>h3{min-width:0}
.rail-study .btn{min-width:0;padding-left:9px;padding-right:9px;white-space:normal}
.rail-study .row>.btn.grow{flex:1 1 80px}
.rail-study .bar,.rail-study p{max-width:100%}
.rail.sheet{display:grid!important;position:static;width:auto;max-height:none;overflow:visible;padding:0}
`
