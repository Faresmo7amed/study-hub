import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react'
import { dayIndex, getStore, iso, pad, setStore, uid, useStore, weekStart } from './shared'

/* ============================================================
   In-app notifications
   - The list lives on this device only (not a synced key), so nothing here
     touches Firestore or the Worker.
   - It is checked once an hour while the app is open, and again when the
     tab comes back to the front. A closed tab cannot check anything.
   - The list is cleared at the start of every new week.
   ============================================================ */

// How soon before an event it counts as coming soon, in minutes.
// The hour, because the check runs hourly: a 15 minute window would be missed
// most of the time unless the check ran every few minutes.
export const SOON_MIN = 60

const KEY = 'notifs'
const EMPTY = { week: '', items: [] }
const MAX_ITEMS = 60

// ISO week key, so the list clears on Monday morning whatever the month
export function weekKey(d = new Date()) {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate())
    const day = (x.getDay() + 6) % 7
    x.setDate(x.getDate() - day + 3)
    const first = new Date(x.getFullYear(), 0, 4)
    const week = 1 + Math.round(((x - first) / 86400000 - 3 + ((first.getDay() + 6) % 7)) / 7)
    return `${x.getFullYear()}-W${pad(week)}`
}

/* ---------- the island (the notch that slides in) ---------- */
let islands = []
const islandSubs = new Set()
const emitIslands = () => islandSubs.forEach(fn => fn())
const subIslands = cb => {
    islandSubs.add(cb)
    return () => islandSubs.delete(cb)
}

export function dismissIsland(id) {
    islands = islands.filter(i => i.id !== id)
    emitIslands()
}

export function showIsland(item) {
    islands = [...islands, { ...item, at: Date.now() }]
    emitIslands()
}

export const useIslands = () => useSyncExternalStore(subIslands, () => islands)

/* ---------- reading and writing the list ---------- */
export const readNotifs = () => {
    const raw = getStore(KEY, EMPTY)
    return raw && Array.isArray(raw.items) ? raw : EMPTY
}

export const useNotifs = () => useStore(KEY, EMPTY)[0]

export function markRead(id) {
    const cur = readNotifs()
    setStore(KEY, { week: cur.week || weekKey(), items: cur.items.map(i => (i.id === id ? { ...i, read: true } : i)) }, EMPTY, true)
}

export function markAllRead() {
    const cur = readNotifs()
    setStore(KEY, { week: cur.week || weekKey(), items: cur.items.map(i => (i.read ? i : { ...i, read: true })) }, EMPTY, true)
}

export function clearNotifs() {
    setStore(KEY, { week: weekKey(), items: [] }, EMPTY, true)
}

/* ---------- the hourly check ----------
   Looks at today's open todos and at today's events that are close,
   and appends anything new. Returns the new items so the caller can show
   the island for them.
*/
export function checkNotifs(now = new Date()) {
    const cur = readNotifs()
    const wk = weekKey(now)
    const items = cur.week === wk ? cur.items : [] // new week, clean slate
    const today = iso(now)
    const fresh = []
    const seen = new Set(items.map(i => i.key))

    // 1. Today's tasks, once an hour.
    // Todos are stored per week (keyed by the week start) with seven day lists inside.
    const week = (getStore('todos', {}) || {})[iso(weekStart(now))] || []
    const todos = week[dayIndex(now)] || []
    const left = todos.filter(t => !t.done)
    if (left.length) {
        const key = `tasks:${today}T${pad(now.getHours())}`
        if (!seen.has(key)) {
            fresh.push({
                id: uid(),
                key,
                kind: 'tasks',
                title: left.length === 1 ? 'One task left today' : `${left.length} tasks left today`,
                body: left.slice(0, 3).map(t => t.text).join(' · ') + (left.length > 3 ? ` · +${left.length - 3} more` : ''),
                ts: now.getTime(),
                read: false,
            })
        }
    }

    // 2. Events that are coming soon
    const events = getStore('events', []) || []
    for (const e of events) {
        if (!e || !e.time || e.done || e.date !== today) continue
        const at = new Date(`${e.date}T${e.time}`).getTime()
        if (!Number.isFinite(at)) continue
        const mins = Math.round((at - now.getTime()) / 60000)
        if (mins < 0 || mins > SOON_MIN) continue
        const key = `event:${e.id}`
        if (seen.has(key)) continue
        fresh.push({
            id: uid(),
            key,
            kind: 'event',
            title: e.title,
            body: mins <= 1 ? `Starting now · ${e.time}` : `Starts in ${mins} min · ${e.time}`,
            ts: now.getTime(),
            read: false,
        })
    }

    const next = { week: wk, items: [...fresh, ...items].slice(0, MAX_ITEMS) }
    if (fresh.length || cur.week !== wk) setStore(KEY, next, EMPTY, true)
    return fresh
}

/* Mounts the hourly check. Runs once shortly after the app opens, then at the
   top of each hour, and again whenever the tab comes back to the front. */
export function useNotifEngine() {
    const last = useRef(0)
    const run = useCallback(() => {
        last.current = Date.now()
        const fresh = checkNotifs()
        if (fresh.length) showIsland(fresh[0])
    }, [])

    useEffect(() => {
        const first = setTimeout(run, 1500)
        const tick = setInterval(() => {
            const now = new Date()
            const hourChanged = new Date(last.current).getHours() !== now.getHours()
            if (hourChanged || Date.now() - last.current > 60 * 60000) run()
        }, 30000)
        const onVisible = () => {
            if (document.visibilityState === 'visible' && Date.now() - last.current > 5 * 60000) run()
        }
        document.addEventListener('visibilitychange', onVisible)
        return () => {
            clearTimeout(first)
            clearInterval(tick)
            document.removeEventListener('visibilitychange', onVisible)
        }
    }, [run])
}
