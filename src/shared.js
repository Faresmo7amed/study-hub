import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'

/* ============================================================
   Persistent store
   - Every key lives in memory and in localStorage
   - useStore(key, initial) re-renders every component that reads the same key,
     so the Dashboard, Notes and Roadmap pages always agree with each other
   ============================================================ */
const PREFIX = 'studyhub.v1.'
const cache = new Map()
const listeners = new Map()

const resolveInitial = initial => (typeof initial === 'function' ? initial() : initial)

function read(key, initial) {
    if (!cache.has(key)) {
        let value = resolveInitial(initial)
        try {
            const raw = localStorage.getItem(PREFIX + key)
            if (raw !== null) value = JSON.parse(raw)
        } catch {return null}
        cache.set(key, value)
    }
    return cache.get(key)
}

function emit(key) {
    const subs = listeners.get(key)
    if (subs) subs.forEach(fn => fn())
}

function subscribe(key, fn) {
    if (!listeners.has(key)) listeners.set(key, new Set())
    listeners.get(key).add(fn)
    return () => listeners.get(key).delete(fn)
}

export const getStore = (key, initial) => read(key, initial)

/*
  Keys that belong to the user and are synced to the cloud.
  Everything else (theme, backup reminder, fired reminders, the sync bookkeeping itself) stays on the device.
*/
// 'roadmap' is the old single-roadmap key. It is still synced so that other devices can migrate it to 'roadmaps'.
export const SYNC_KEYS = ['todos', 'activity', 'focus', 'events', 'game', 'settings', 'database', 'notes', 'labels', 'roadmap', 'roadmaps', 'studygroup', 'titles', 'recurring']

// Default of the synced "studygroup" key. It lives here so every file that reads the key agrees on its shape.
export const STUDY_DEFAULT = { name: '', groups: [], active: '', days: {}, total: 0, profile: {}, celebrated: {}, shared: [], subjects: [], log: [], goalMin: 0 }

const changeHooks = new Set()
export const onStoreChange = fn => {
    changeHooks.add(fn)
    return () => changeHooks.delete(fn)
}

export function setStore(key, next, initial, silent = false) {
    const value = typeof next === 'function' ? next(read(key, initial)) : next
    cache.set(key, value)
    try { localStorage.setItem(PREFIX + key, JSON.stringify(value)) } catch {return null}
    emit(key)
    if (!silent) changeHooks.forEach(fn => fn(key))
}

// Used by the sync layer: write a value that came from the cloud without marking it as a local change
export const applyRemote = (key, value) => setStore(key, value, undefined, true)

export function removeKey(key) {
    try { localStorage.removeItem(PREFIX + key) } catch {return null}
    cache.delete(key)
    emit(key)
}

// Keys that have really been saved on this device (the built-in example data is not saved until you change it)
export function storedKeys() {
    try {
        return SYNC_KEYS.filter(k => localStorage.getItem(PREFIX + k) !== null)
    } catch {
        return []
    }
}
export const hasLocalData = () => storedKeys().length > 0

// Has this key ever been saved on this device? (example data is not saved until you change something)
export function isStored(key) {
    try {
        return localStorage.getItem(PREFIX + key) !== null
    } catch {
        return false
    }
}

export function clearLocalData() {
    try {
        const doomed = []
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i)
            if (k && k.startsWith(PREFIX) && k !== PREFIX + 'theme') doomed.push(k)
        }
        doomed.forEach(k => localStorage.removeItem(k))
    } catch {return null}
    cache.clear()
}

if (typeof window !== 'undefined') {
    // Keep several open tabs in sync
    window.addEventListener('storage', e => {
        if (!e.key || !e.key.startsWith(PREFIX)) return
        const key = e.key.slice(PREFIX.length)
        cache.delete(key)
        emit(key)
    })
}

/* Backup: every key of the app in one object, and the way back */
export function exportAll() {
    const data = {}
    try {
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i)
            if (key && key.startsWith(PREFIX)) data[key.slice(PREFIX.length)] = JSON.parse(localStorage.getItem(key))
        }
    } catch {return null}
    cache.forEach((value, key) => { if (!(key in data)) data[key] = value })
    delete data.sync // account bookkeeping, never part of a backup
    delete data.gcal // holds a Google access token: it never leaves this device
    return { app: 'studyhub', version: 1, exportedAt: new Date().toISOString(), data }
}

export function downloadBackup() {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(exportAll(), null, 2)], { type: 'application/json' }))
    a.download = `studyhub-backup-${todayISO()}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    setStore('meta', cur => ({ ...cur, lastBackup: Date.now() }), {})
}

export function checkBackup(obj) {
    if (!obj || obj.app !== 'studyhub' || typeof obj.data !== 'object' || obj.data === null) {
        throw new Error('This file is not a Study Hub backup.')
    }
    return obj
}

export function importAll(obj) {
    checkBackup(obj)
    Object.entries(obj.data).forEach(([key, value]) => { if (key !== 'sync') setStore(key, value) })
}

/*
  const [value, set, update] = useStore('todos', {})
  set(next)           replace the value
  update(draft => {}) mutate a clone of the value (the store keeps it immutable)
*/
export function useStore(key, initial) {
    const sub = useCallback(cb => subscribe(key, cb), [key])
    const value = useSyncExternalStore(sub, () => read(key, initial))
    const set = useCallback(next => setStore(key, next, initial), [key]) // eslint-disable-line react-hooks/exhaustive-deps
    const update = useCallback(fn => setStore(key, cur => {
        const draft = structuredClone(cur)
        const out = fn(draft)
        return out === undefined ? draft : out
    }, initial), [key]) // eslint-disable-line react-hooks/exhaustive-deps
    return [value, set, update]
}

/* Colours stored in a user's data before the redesign are shown in the new palette.
   Display only: nothing in storage is rewritten. */
const LEGACY_TONES = {
    '#7c6cff': '#b4552f', '#8c7dff': '#de8a66', '#a99dff': '#c4703f',
    '#3ddc97': '#4a7d63', '#ffb454': '#9c7b3a', '#ff6b8b': '#8a4f63',
    '#4cc9f0': '#3f6a86', '#a3a3b8': '#8b8478', '#5b4bdb': '#b4552f',
    '#3b9dff': '#3f6a86', '#f5a524': '#9c7b3a', '#2fbfa8': '#4a7d63', '#e255a1': '#8a4f63',
    '#44c08a': '#4a7d63', '#17b8a6': '#3f7a7a', '#ff5d5d': '#a8503f', '#ffd24a': '#b4552f',
}
export const tone = c => LEGACY_TONES[String(c || '').toLowerCase()] || c

/* ============================================================
   Small helpers
   ============================================================ */
export const uid = () => Math.random().toString(36).slice(2, 9)
export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))
export const pad = n => String(n).padStart(2, '0')

// "14:05" -> "2:05 PM". Storage stays 24-hour; only the display changes.
export const fmt12 = t => {
    if (!t) return ''
    const [h, m] = t.split(':').map(Number)
    return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`
}

// Links typed by the user: only web links are ever shown or opened, so a link can never run code
export const isHttp = v => /^https?:\/\//i.test(v)
export const normalizeUrl = v => {
    const s = String(v || '').trim()
    return !s ? '' : isHttp(s) ? s : 'https://' + s.replace(/^[a-z]+:\/\//i, '')
}

export function useNow(ms = 1000) {
    const [now, setNow] = useState(() => new Date())
    useEffect(() => {
        const id = setInterval(() => setNow(new Date()), ms)
        return () => clearInterval(id)
    }, [ms])
    return now
}

/* ============================================================
   Dates (weeks run Saturday -> Friday)
   ============================================================ */
export const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const todayISO = () => iso(new Date())
export const parseISO = s => {
    const [y, m, d] = s.split('-').map(Number)
    return new Date(y, m - 1, d)
}
export const startOfDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate())
export const addDays = (d, n) => {
    const x = new Date(d)
    x.setDate(x.getDate() + n)
    return x
}

// getDay(): Sun 0 ... Fri 5, Sat 6  ->  Sat 0, Sun 1 ... Fri 6
export const dayIndex = d => (d.getDay() + 1) % 7
export const weekStart = (d = new Date()) => addDays(startOfDay(d), -dayIndex(d))

export const hms = ms => {
    const s = Math.max(0, Math.floor(ms / 1000))
    return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`
}

export const until = ms => {
    if (ms <= 0) return 'now'
    const m = Math.round(ms / 60000)
    if (m < 1) return 'in under a minute'
    if (m < 60) return `in ${m} min`
    const h = Math.floor(m / 60)
    if (h < 24) return `in ${h}h ${m % 60 ? pad(m % 60) + 'm' : ''}`.trim()
    const d = Math.floor(h / 24)
    return `in ${d} day${d > 1 ? 's' : ''}`
}

/* ============================================================
   Todo types, XP, levels, badges, streaks
   ============================================================ */
export const TYPES = {
    course: { label: 'Course', icon: '🎓', xp: 20, color: '#8c6b3e' },
    video: { label: 'Video', icon: '🎬', xp: 10, color: '#a8503f' },
    book: { label: 'Book', icon: '📚', xp: 20, color: '#9c7b3a' },
    article: { label: 'Article', icon: '📰', xp: 10, color: '#3f6a86' },
    task: { label: 'Task', icon: '✅', xp: 10, color: '#4a7d63' },
    project: { label: 'Project', icon: '🛠️', xp: 30, color: '#8a4f63' },
    practice: { label: 'Practice', icon: '💪', xp: 15, color: '#3f7a7a' },
}
export const TYPE_KEYS = Object.keys(TYPES)

export const emptyWeek = () => Array.from({ length: 7 }, () => [])

const threshold = level => 40 * (level - 1) * level
const TITLES = ['Newcomer', 'Learner', 'Explorer', 'Builder', 'Craftsperson', 'Architect', 'Mentor', 'Master']

export function levelInfo(xp) {
    let level = 1
    while (xp >= threshold(level + 1)) level += 1
    const base = threshold(level)
    const next = threshold(level + 1)
    return {
        level,
        title: TITLES[Math.min(level - 1, TITLES.length - 1)],
        into: xp - base,
        span: next - base,
        pct: Math.round((100 * (xp - base)) / (next - base)),
    }
}

export function computeStats(todos, activity, focus) {
    let done = 0
    let xp = 0
    const byType = {}
    for (const week of Object.values(todos)) {
        for (const day of week) {
            for (const t of day) {
                if (!t.done) continue
                done += 1
                byType[t.type] = (byType[t.type] || 0) + 1
                xp += (TYPES[t.type] || TYPES.task).xp
            }
        }
    }
    const active = new Set([
        ...Object.keys(activity).filter(k => activity[k] > 0),
        ...Object.keys(focus).filter(k => focus[k] > 0),
    ])
    const sessions = Object.values(focus).reduce((a, b) => a + b, 0)
    xp += active.size * 5 + sessions * 8

    // Current streak: today counts if done, otherwise the streak survives until the day ends
    let cursor = startOfDay(new Date())
    if (!active.has(iso(cursor))) cursor = addDays(cursor, -1)
    let streak = 0
    while (active.has(iso(cursor))) {
        streak += 1
        cursor = addDays(cursor, -1)
    }

    // Best streak ever
    let best = 0
    let run = 0
    const sorted = [...active].sort()
    sorted.forEach(day => {
        const prev = iso(addDays(parseISO(day), -1))
        run = active.has(prev) ? run + 1 : 1
        best = Math.max(best, run)
    })

    return { done, byType, xp, active, sessions, streak, best: Math.max(best, streak), level: levelInfo(xp) }
}

export function useStats() {
    const [todos] = useStore('todos', {})
    const [activity] = useStore('activity', {})
    const [focus] = useStore('focus', {})
    return useMemo(() => computeStats(todos, activity, focus), [todos, activity, focus])
}

export const BADGES = [
    { id: 'first', icon: '🌱', name: 'First step', desc: 'Complete your first todo', test: s => s.done >= 1 },
    { id: 'ten', icon: '⚡', name: 'Momentum', desc: 'Complete 10 todos', test: s => s.done >= 10 },
    { id: 'hundred', icon: '💯', name: 'Centurion', desc: 'Complete 100 todos', test: s => s.done >= 100 },
    { id: 's3', icon: '🔥', name: 'On fire', desc: 'Reach a 3-day streak', test: s => s.best >= 3 },
    { id: 's7', icon: '🗓️', name: 'Week warrior', desc: 'Reach a 7-day streak', test: s => s.best >= 7 },
    { id: 's30', icon: '👑', name: 'Unstoppable', desc: 'Reach a 30-day streak', test: s => s.best >= 30 },
    { id: 'book', icon: '📚', name: 'Bookworm', desc: 'Finish 3 books', test: s => (s.byType.book || 0) >= 3 },
    { id: 'course', icon: '🎓', name: 'Graduate', desc: 'Finish 3 courses', test: s => (s.byType.course || 0) >= 3 },
    { id: 'project', icon: '🛠️', name: 'Builder', desc: 'Finish 3 projects', test: s => (s.byType.project || 0) >= 3 },
    { id: 'focus', icon: '🍅', name: 'Deep focus', desc: 'Complete 10 focus sessions', test: s => s.sessions >= 10 },
    { id: 'lvl5', icon: '🚀', name: 'Level 5', desc: 'Reach level 5', test: s => s.level.level >= 5 },
]

/* ============================================================
   Monthly titles
   - a day is "active" when you finished a todo, finished a focus session, or studied at least `minStudy` minutes
   - the number of active days in a month (they do not have to be consecutive) decides the title
   - the top title needs 30 active days (every day, in a month shorter than 30 days)
   ============================================================ */
export const MONTH_TIERS = [
    { need: 5, icon: '✨', name: 'Spark', color: '#3f6a86' },
    { need: 10, icon: '🧗', name: 'Climber', color: '#4a7d63' },
    { need: 15, icon: '⚙️', name: 'Grinder', color: '#9c7b3a' },
    { need: 20, icon: '🛡️', name: 'Veteran', color: '#8c6b3e' },
    { need: 25, icon: '🏆', name: 'Champion', color: '#8a4f63' },
    { need: 30, icon: '👑', name: 'Legend', color: '#b4552f' },
]
export const monthKey = d => iso(d).slice(0, 7)
export const monthLength = ym => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate()

export function activeDaysIn(ym, activity, focus, studyDays, minStudy = 30) {
    const days = new Set()
    Object.keys(activity || {}).forEach(k => { if (k.startsWith(ym) && activity[k] > 0) days.add(k) })
    Object.keys(focus || {}).forEach(k => { if (k.startsWith(ym) && focus[k] > 0) days.add(k) })
    Object.keys(studyDays || {}).forEach(k => { if (k.startsWith(ym) && studyDays[k] >= minStudy) days.add(k) })
    return days.size
}

// tier 0 = no title yet. need is capped by the length of the month, so February can still reach Legend.
export function tierState(count, ym) {
    const cap = monthLength(ym)
    const needs = MONTH_TIERS.map(t => Math.min(t.need, cap))
    let tier = 0
    needs.forEach((n, i) => { if (count >= n) tier = i + 1 })
    const next = tier < MONTH_TIERS.length ? MONTH_TIERS[tier] : null
    const nextNeed = next ? needs[tier] : null
    const prevNeed = tier > 0 ? needs[tier - 1] : 0
    return {
        tier, count, cur: tier > 0 ? MONTH_TIERS[tier - 1] : null, next, nextNeed, left: next ? nextNeed - count : 0,
        pct: next ? Math.round((100 * (count - prevNeed)) / Math.max(1, nextNeed - prevNeed)) : 100, needs,
    }
}

// Every past and current month that earned a title, newest first
export function monthTrophies(activity, focus, studyDays, minStudy = 30) {
    const months = new Set()
    ;[activity, focus, studyDays].forEach(o => Object.keys(o || {}).forEach(k => months.add(k.slice(0, 7))))
    return [...months].sort().reverse()
        .map(ym => ({ ym, ...tierState(activeDaysIn(ym, activity, focus, studyDays, minStudy), ym) }))
        .filter(t => t.tier > 0)
}

// Open a note in the Notes page (used by the linked-notes list of a roadmap topic). The Notes page reads the id when it mounts.
export function openNote(id) {
    window.__openNoteId = id
    window.location.hash = '/notes'
}

// A game-style reward card. The host that shows it lives in Rewards.jsx (mounted once for the whole app).
export function reward({ icon = '🎯', title, body = '', kind = 'goal', color = '' }) {
    window.dispatchEvent(new CustomEvent('studyhub:reward', { detail: { id: uid(), icon, title, body, kind, color } }))
}

/* ============================================================
   Todos from anywhere in the app (used by the Roadmap page)
   ============================================================ */
export function addTodoToday({ text, type = 'task', link = '' }) {
    const now = new Date()
    const key = iso(weekStart(now))
    const day = dayIndex(now)
    setStore('todos', cur => {
        const week = (cur[key] || emptyWeek()).map(list => [...list])
        week[day].push({ id: uid(), text, type, ...(link ? { link } : {}), done: false, doneOn: null })
        return { ...cur, [key]: week }
    }, {})
}

/* ============================================================
   Motivation
   ============================================================ */
export const QUOTES = [
    'Small steps, taken daily, beat big plans left for tomorrow.',
    'You do not need to feel ready. You need to open the file.',
    'Progress is quiet. Keep showing up and let the streak speak.',
    'Understanding arrives after repetition, not before it.',
    'Today you only have to do the next small thing.',
    'Every expert once sat where you are, confused and curious.',
    'Consistency turns an ordinary hour into a skill.',
    'Do not compare your chapter one to their chapter twenty.',
    'Build the thing. The tutorial will make sense afterwards.',
    'A bug is just the computer teaching you something specific.',
    'Rest is part of the plan. Come back and keep the chain alive.',
    'Finish the page, then decide if it needs to be perfect.',
    'The best time to start was last week. The second best is now.',
    'Hard today means easy next month.',
    'Curiosity is the only motivation that never runs out.',
    'You are one focused hour away from a better day.',
    'Write the code you will be proud to read in a year.',
    'Done is better than perfect, and shipped beats both.',
    'Slow is smooth, and smooth becomes fast.',
    'Your future self is cheering for the version of you that starts.',
    'Ask the question. Someone else is quietly wondering the same thing.',
    'A journey of a thousand miles begins with a single step.',
    'Focus on the next checkbox, not the whole mountain.',
    'You are allowed to be a beginner for as long as it takes.',
]

export const quoteOfDay = (date = new Date()) => {
    const n = Math.floor(startOfDay(date) / 86400000)
    return QUOTES[((n % QUOTES.length) + QUOTES.length) % QUOTES.length]
}

/* ============================================================
   Toasts (in-memory, not persisted)
   ============================================================ */
let toasts = []
const toastSubs = new Set()
const emitToasts = () => toastSubs.forEach(fn => fn())
const subToasts = cb => {
    toastSubs.add(cb)
    return () => toastSubs.delete(cb)
}

export function dismissToast(id) {
    toasts = toasts.filter(t => t.id !== id)
    emitToasts()
}

export function notify({ title, body = '', icon = '🔔', sticky = false, actions = [] }) {
    const id = uid()
    toasts = [...toasts, { id, title, body, icon, sticky, actions }]
    emitToasts()
    if (!sticky) setTimeout(() => dismissToast(id), 5000)
    return id
}

export const useToasts = () => useSyncExternalStore(subToasts, () => toasts)

/* ============================================================
   Sound, system notifications, confetti
   ============================================================ */
// Registers the small service worker (public/sw.js). Phones only show notifications through a service worker.
export async function registerWorker() {
    try {
        if (!('serviceWorker' in navigator) || !window.isSecureContext) return null
        return await navigator.serviceWorker.register('/sw.js')
    } catch {
        return null
    }
}

// A real system notification (like any other app). opts: { tag, sticky, url }.
// It goes through the service worker when there is one, because Chrome on Android refuses `new Notification()`.
export async function systemNotify(title, body, opts = {}) {
    try {
        if (!('Notification' in window) || Notification.permission !== 'granted') return false
        const options = {
            body: body || '',
            tag: opts.tag || undefined,
            icon: '/icon-192-v2.png',
            badge: '/icon-192-v2.png',
            requireInteraction: Boolean(opts.sticky),
            vibrate: [200, 100, 200],
            data: { url: opts.url || '/#/dashboard' },
        }
        const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null
        if (reg && reg.showNotification) await reg.showNotification(title, options)
        else new Notification(title, options)
        return true
    } catch {
        return false
    }
}

export function confetti(x, y) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const colors = ['#b4552f', '#4a7d63', '#9c7b3a', '#8a4f63', '#3f6a86']
    for (let i = 0; i < 18; i++) {
        const p = document.createElement('i')
        const angle = Math.random() * Math.PI * 2
        const dist = 40 + Math.random() * 70
        p.className = 'confetti'
        p.style.cssText = `left:${x}px;top:${y}px;background:${colors[i % colors.length]};--dx:${Math.cos(angle) * dist}px;--dy:${Math.sin(angle) * dist - 30}px;--r:${Math.random() * 720}deg`
        document.body.appendChild(p)
        setTimeout(() => p.remove(), 900)
    }
}

/* ============================================================
   Global CSS: design tokens + shared components
   ============================================================ */
export const GLOBAL_CSS = `
@import url('https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Source+Serif+4:opsz,wght@8..60,400;8..60,500;8..60,600&display=swap');
/* ============================================================
   Study Hub design system
   Quiet, paper-like surfaces (Notion) with a warm, editorial voice (Claude).
   One accent, no gradients, borders instead of shadows.
   ============================================================ */
:root{
    /* surfaces */
    --bg:#faf9f5;--bg2:#f3f1ea;--sf:#ffffff;--sf2:#f5f3ed;--sf3:#eceae2;
    --ln:#e7e4da;--ln2:#d8d4c7;
    /* text */
    --tx:#1c1b19;--tx2:#3f3d38;--mu:#6b675e;--mu2:#918c81;
    /* one accent: clay */
    --ac:#b4552f;--ac2:#8f3f22;--ac-soft:#f6eae3;
    /* meaning */
    --ok:#3f7d53;--ok-soft:#e8f0e9;--wip:#a8721b;--wip-soft:#f7eedd;--bad:#b23a3a;--bad-soft:#f7e7e5;
    /* ink button */
    --ink:#1c1b19;--ink-tx:#ffffff;
    /* shape */
    --r1:6px;--r2:10px;--r3:14px;--r4:18px;--pill:999px;
    --shadow:0 1px 2px rgba(28,27,25,.05),0 10px 24px -14px rgba(28,27,25,.18);
    --shadow-lg:0 18px 50px -20px rgba(28,27,25,.35);
    /* type */
    --ui:"Geist",ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;
    --serif:"Source Serif 4",Georgia,"Times New Roman",serif;
    --head:var(--serif);--body:var(--ui);
    color-scheme:light;
}
@media(prefers-color-scheme:dark){:root:not([data-theme="light"]){
    --bg:#151412;--bg2:#1a1917;--sf:#1d1c19;--sf2:#242320;--sf3:#2b2a25;
    --ln:#2f2d28;--ln2:#3d3a33;
    --tx:#edeae3;--tx2:#d3cfc6;--mu:#a39e93;--mu2:#7d786e;
    --ac:#de8a66;--ac2:#c4703f;--ac-soft:#3a2a22;
    --ok:#79b98f;--ok-soft:#22302a;--wip:#d8a75e;--wip-soft:#322a1d;--bad:#e08578;--bad-soft:#3a2422;
    --ink:#edeae3;--ink-tx:#171614;
    --shadow:0 1px 2px rgba(0,0,0,.35),0 12px 28px -16px rgba(0,0,0,.7);
    --shadow-lg:0 20px 56px -22px rgba(0,0,0,.8);
    color-scheme:dark}}
:root[data-theme="dark"]{
    --bg:#151412;--bg2:#1a1917;--sf:#1d1c19;--sf2:#242320;--sf3:#2b2a25;
    --ln:#2f2d28;--ln2:#3d3a33;
    --tx:#edeae3;--tx2:#d3cfc6;--mu:#a39e93;--mu2:#7d786e;
    --ac:#de8a66;--ac2:#c4703f;--ac-soft:#3a2a22;
    --ok:#79b98f;--ok-soft:#22302a;--wip:#d8a75e;--wip-soft:#322a1d;--bad:#e08578;--bad-soft:#3a2422;
    --ink:#edeae3;--ink-tx:#171614;
    --shadow:0 1px 2px rgba(0,0,0,.35),0 12px 28px -16px rgba(0,0,0,.7);
    --shadow-lg:0 20px 56px -22px rgba(0,0,0,.8);
    color-scheme:dark}

*{box-sizing:border-box}
html{scroll-behavior:smooth;-webkit-tap-highlight-color:transparent}
body{display:block;margin:0;min-width:320px;background:var(--bg);color:var(--tx);
    font:400 15px/1.5 var(--ui);-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility;
    font-feature-settings:"cv11","ss01"}
#root{max-width:none;margin:0;padding:0;text-align:left;width:auto}
h1,h2,h3,h4{font-family:var(--serif);font-weight:600;margin:0;letter-spacing:-.012em;color:var(--tx);text-wrap:balance}
h1{font-size:28px;line-height:1.2}
h2{font-size:21px;line-height:1.25}
h3{font-size:16px;line-height:1.3}
h4{font-size:14px;line-height:1.35}
p{margin:0 0 10px}
a{color:var(--ac);text-underline-offset:2px}
button{font:inherit;color:inherit}
::selection{background:color-mix(in srgb,var(--ac) 22%,transparent)}
:focus-visible{outline:2px solid var(--ac);outline-offset:2px;border-radius:4px}
*{scrollbar-width:thin;scrollbar-color:var(--ln2) transparent}
::-webkit-scrollbar{width:10px;height:10px}
::-webkit-scrollbar-thumb{background:var(--ln2);border-radius:99px;border:3px solid transparent;background-clip:content-box}
::-webkit-scrollbar-track{background:transparent}

/* ---------- forms ---------- */
:where(input:not([type=checkbox]):not([type=radio]):not([type=range]),select,textarea){
    font:inherit;font-size:14px;color:var(--tx);background:var(--sf);border:1px solid var(--ln2);
    border-radius:var(--r1);padding:0 10px;height:32px;width:100%;min-width:0;transition:border-color .12s,box-shadow .12s,background .12s}
textarea{height:auto;padding:8px 10px;line-height:1.5;resize:vertical}
:where(input:not([type=checkbox]):not([type=radio]):not([type=range]),select,textarea)::placeholder{color:var(--mu2)}
:where(input:not([type=checkbox]):not([type=radio]):not([type=range]),select,textarea):hover{border-color:color-mix(in srgb,var(--ln2) 60%,var(--mu2))}
:where(input:not([type=checkbox]):not([type=radio]):not([type=range]),select,textarea):focus{
    border-color:var(--ac);box-shadow:0 0 0 3px color-mix(in srgb,var(--ac) 16%,transparent);outline:none;background:var(--sf)}
select{cursor:pointer;padding-right:6px}
:where(input[type=checkbox]){accent-color:var(--ac);width:16px;height:16px;margin:0;cursor:pointer;flex:none}
input[type=time],input[type=date]{font-variant-numeric:tabular-nums}
input[type=file]{height:auto;padding:6px;font-size:13px}

/* ---------- buttons ---------- */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:32px;padding:0 12px;
    font-size:13.5px;font-weight:500;letter-spacing:-.002em;color:var(--tx);background:var(--sf);
    border:1px solid var(--ln2);border-radius:var(--r1);cursor:pointer;white-space:nowrap;
    transition:background .12s,border-color .12s,color .12s,box-shadow .12s,transform .06s}
.btn:hover{background:var(--sf2);border-color:var(--mu2)}
.btn:active{transform:translateY(.5px)}
.btn.primary{background:var(--ink);border-color:var(--ink);color:var(--ink-tx);font-weight:500}
.btn.primary:hover{background:color-mix(in srgb,var(--ink) 86%,var(--ac));border-color:transparent}
.btn.danger{color:var(--bad);border-color:color-mix(in srgb,var(--bad) 30%,var(--ln2))}
.btn.danger:hover{background:var(--bad-soft);border-color:var(--bad)}
.btn.ghost{background:transparent;border-color:transparent;color:var(--mu)}
.btn.ghost:hover{background:var(--sf2);border-color:transparent;color:var(--tx)}
.btn.on{border-color:var(--ac);color:var(--ac);background:var(--ac-soft);box-shadow:none}
.btn:disabled{opacity:.45;cursor:not-allowed}
.btn:disabled:hover{background:var(--sf);border-color:var(--ln2)}
.btn.sm{height:26px;padding:0 9px;font-size:12.5px;border-radius:5px}
.btn.sm.primary{padding:0 10px}
.icon-btn{display:inline-grid;place-items:center;width:26px;height:26px;border:1px solid transparent;background:none;
    color:var(--mu);cursor:pointer;border-radius:var(--r1);font-size:15px;line-height:1;transition:background .12s,color .12s,border-color .12s}
.icon-btn:hover{background:var(--sf2);color:var(--tx)}
.icon-btn:active{background:var(--sf3)}

/* ---------- surfaces ---------- */
.card{background:var(--sf);border:1px solid var(--ln);border-radius:var(--r3);box-shadow:var(--shadow);transition:box-shadow .2s}
.card-flat{background:var(--sf);border:1px solid var(--ln);border-radius:var(--r3)}
.bar{height:6px;border-radius:99px;background:var(--sf3);overflow:hidden;margin-top:6px}
.bar i{display:block;height:100%;border-radius:99px;background:var(--ac);transition:width .45s cubic-bezier(.2,.7,.3,1)}
.bar i.full{background:var(--ok)}
.divider{height:1px;background:var(--ln);margin:0}

/* ---------- layout helpers ---------- */
.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.row .grow{flex:1;min-width:0}
.grow{flex:1;min-width:0}
.muted{color:var(--mu)}
.small{font-size:12.5px}
.tiny{font-size:11px;letter-spacing:.02em}
.num{font-variant-numeric:tabular-nums}
.seg{display:inline-flex;gap:2px;padding:2px;background:var(--sf2);border:1px solid var(--ln);border-radius:var(--r1)}
.seg>.btn{height:24px;border-color:transparent;background:transparent;box-shadow:none;color:var(--mu);padding:0 9px;font-size:12.5px}
.seg>.btn:hover{background:var(--sf3);color:var(--tx)}
.seg>.btn.on{background:var(--sf);color:var(--tx);border-color:var(--ln2);box-shadow:0 1px 2px rgba(0,0,0,.06)}
.stack{display:grid;gap:10px}
.kbd{font:500 11px var(--ui);padding:1px 5px;border:1px solid var(--ln2);border-bottom-width:2px;border-radius:4px;background:var(--sf2);color:var(--tx2)}
.empty{padding:14px;text-align:center;color:var(--mu2);font-size:13px;border:1px dashed var(--ln2);border-radius:var(--r2)}

/* section header used at the top of every card */
.sec{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.sec>.sec-t{font:600 13px var(--ui);letter-spacing:.02em;text-transform:none;color:var(--tx2)}
.sec>.sec-m{font-size:12.5px;color:var(--mu2);margin-left:auto;display:inline-flex;gap:8px;align-items:center}

/* small pills */
.chip{display:inline-flex;align-items:center;gap:5px;height:22px;padding:0 8px;border-radius:var(--pill);
    border:1px solid var(--ln2);background:var(--sf);font-size:12px;font-weight:500;color:var(--tx2);white-space:nowrap;font-variant-numeric:tabular-nums}
.chip.soft{background:var(--sf2);border-color:transparent}
.chip.ac{color:var(--ac);border-color:color-mix(in srgb,var(--ac) 35%,var(--ln2));background:var(--ac-soft)}
.chip.ok{color:var(--ok);border-color:color-mix(in srgb,var(--ok) 35%,var(--ln2));background:var(--ok-soft)}
.chip.wip{color:var(--wip);border-color:color-mix(in srgb,var(--wip) 35%,var(--ln2));background:var(--wip-soft)}
.chip i{display:block;width:6px;height:6px;border-radius:50%;background:currentColor}

/* ---------- modal ---------- */
.modal-back{position:fixed;inset:0;background:color-mix(in srgb,#12100e 55%,transparent);backdrop-filter:blur(4px);
    z-index:60;display:grid;place-items:center;padding:24px;animation:fade .14s ease-out}
.modal{background:var(--sf);border:1px solid var(--ln);border-radius:var(--r4);width:min(560px,100%);
    max-height:calc(100vh - 48px);overflow:auto;padding:22px;box-shadow:var(--shadow-lg);animation:rise .18s cubic-bezier(.2,.8,.3,1)}
.modal h2{font-size:20px;margin-bottom:14px}
.modal .field>span,.field>span{font-size:12.5px;color:var(--mu);font-weight:500}
.field{display:grid;gap:5px;margin-bottom:12px}

/* ---------- toasts ---------- */
.toasts{position:fixed;right:20px;bottom:20px;z-index:100;display:grid;gap:8px;width:min(372px,calc(100vw - 32px));justify-items:stretch}
.toast{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:11px;align-items:start;
    background:color-mix(in srgb,var(--sf) 94%,var(--bg2));border:1px solid var(--ln2);border-radius:14px;
    padding:11px 12px;box-shadow:var(--shadow-lg);animation:toast-in .24s cubic-bezier(.16,.84,.44,1) both}
.toast.sticky{border-color:color-mix(in srgb,var(--wip) 38%,var(--ln2))}
.toast .ico{display:grid;place-items:center;width:26px;height:26px;border-radius:8px;background:var(--sf2);
    border:1px solid var(--ln);font-size:14px;line-height:1}
.toast.sticky .ico{background:color-mix(in srgb,var(--wip) 13%,var(--sf2));border-color:color-mix(in srgb,var(--wip) 30%,var(--ln))}
.toast .tx{min-width:0;display:grid;gap:2px}
.toast b{font-size:13px;font-weight:600;letter-spacing:-.005em;color:var(--tx)}
.toast p{margin:0;color:var(--mu);font-size:12.5px;line-height:1.45;overflow-wrap:anywhere}
.toast .row{gap:6px;margin-top:7px}
.toast .row:empty{display:none}
.toast .toast-x{width:22px;height:22px;font-size:14px;border-radius:6px;color:var(--mu2);margin:-2px -2px 0 0}
.toast .toast-x:hover{background:var(--sf2);color:var(--tx)}
.toast.out{animation:toast-out .2s ease-in forwards}
@keyframes toast-in{from{opacity:0;transform:translateY(10px) scale(.985)}to{opacity:1;transform:none}}
@keyframes toast-out{to{opacity:0;transform:translateY(6px) scale(.99)}}
@media(prefers-reduced-motion:reduce){.toast,.toast.out{animation-duration:.01ms}}

/* ---------- icons in text ---------- */
.ic-img{object-fit:contain;border-radius:4px;display:inline-block;vertical-align:middle;flex:none}
.ic-em{line-height:1;display:inline-block;vertical-align:middle}
.ic-picker{display:grid;gap:8px}
.ic-grid{display:flex;flex-wrap:wrap;gap:4px;max-height:190px;overflow:auto}
.ic-btn{width:32px;height:32px;border:1px solid var(--ln2);background:var(--sf);border-radius:var(--r1);cursor:pointer;font-size:17px;padding:0;transition:border-color .12s,background .12s}
.ic-btn:hover{background:var(--sf2)}
.ic-btn.on{border-color:var(--ac);box-shadow:0 0 0 1px var(--ac)}

/* ---------- misc ---------- */
.confetti{position:fixed;width:6px;height:6px;border-radius:2px;pointer-events:none;z-index:200;animation:burst .85s ease-out forwards}
.fadein{animation:fade .4s}
.dot-pop{animation:pop .32s cubic-bezier(.2,.9,.3,1.35)}
.flame-on{display:inline-block;animation:flicker 1.4s ease-in-out infinite}
/* loading */
.sk{position:relative;overflow:hidden;background:var(--sf2);border-radius:var(--r1);color:transparent!important}
.sk::after{content:'';position:absolute;inset:0;transform:translateX(-100%);
    background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--sf) 70%,transparent),transparent);animation:shimmer 1.4s infinite}
.btn[aria-busy="true"]{color:transparent;position:relative;pointer-events:none}
.btn[aria-busy="true"]::after{content:'';position:absolute;width:13px;height:13px;border-radius:50%;
    border:2px solid currentColor;border-top-color:transparent;color:var(--mu);animation:spin .7s linear infinite}

/* ---------- notifications ---------- */
.nf-wrap{position:relative;display:inline-flex;align-items:center}
.nf-bell{position:relative}
.nf-bell.has-unread{color:var(--tx)}
.nf-dot{position:absolute;top:-3px;right:-4px;min-width:15px;height:15px;padding:0 4px;border-radius:99px;
    background:var(--ac);color:#fff;font:600 9.5px/15px var(--ui);font-style:normal;text-align:center;
    box-shadow:0 0 0 2px var(--bg);animation:pop .3s cubic-bezier(.2,.9,.3,1.35)}
.nf-panel{position:absolute;top:calc(100% + 8px);right:0;width:min(340px,calc(100vw - 24px));
    background:var(--sf);border:1px solid var(--ln);border-radius:var(--r3);box-shadow:var(--shadow-lg);
    z-index:70;overflow:hidden;animation:rise .16s cubic-bezier(.2,.7,.3,1)}
.nf-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;border-bottom:1px solid var(--ln)}
.nf-head b{font:600 13.5px var(--ui)}
.nf-link{background:none;border:0;padding:0;cursor:pointer;color:var(--ac);font:500 12px var(--ui);border-radius:4px}
.nf-link:hover{text-decoration:underline}
.nf-empty{margin:0;padding:16px 12px;color:var(--mu);font-size:12.5px;line-height:1.5}
.nf-list{list-style:none;margin:0;padding:4px;max-height:min(420px,60vh);overflow:auto}
.nf-item{display:flex;align-items:flex-start;gap:9px;width:100%;text-align:left;background:none;border:0;
    padding:8px;border-radius:var(--r2);cursor:pointer;transition:background .12s}
.nf-item:hover{background:var(--sf2)}
.nf-list li.read .nf-item{opacity:.6}
.nf-ico{display:inline-grid;place-items:center;width:20px;height:20px;border-radius:6px;font-size:11px;flex:none;
    background:var(--ac-soft);color:var(--ac)}
.nf-ico.event{background:color-mix(in srgb,var(--wip) 16%,var(--sf));color:var(--wip)}
.nf-body{display:grid;gap:1px;min-width:0;flex:1}
.nf-body b{font:600 12.8px var(--ui);color:var(--tx)}
.nf-body em{font:400 11.8px var(--ui);color:var(--mu);font-style:normal;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.nf-time{font:500 10.5px var(--ui);color:var(--mu2);font-variant-numeric:tabular-nums;flex:none;padding-top:2px}
.nf-list li:not(.read) .nf-time{color:var(--ac)}

/* ---------- the island (a new notification, notch style) ---------- */
.island{position:fixed;left:50%;top:8px;z-index:90;width:min(400px,calc(100vw - 20px));
    background:color-mix(in srgb,var(--sf) 88%,#000);border:1px solid var(--ln2);border-radius:24px;
    box-shadow:var(--shadow-lg);overflow:hidden;animation:island-in .52s cubic-bezier(.2,.9,.25,1) both}
.island.open{border-radius:18px}
@media(min-width:721px){.island{top:56px}}
.island.out{animation:island-out .3s ease-in forwards}
.island-tap{display:flex;align-items:center;gap:9px;width:100%;background:none;border:0;padding:9px 12px;cursor:pointer;text-align:left}
.island-title{flex:1;min-width:0;font:600 12.8px var(--ui);color:var(--tx);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.island-chev{color:var(--mu2);font-size:12px;line-height:1}
.island-more{max-height:0;opacity:0;overflow:hidden;transition:max-height .3s cubic-bezier(.2,.7,.3,1),opacity .2s}
.island.open .island-more{max-height:170px;opacity:1}
.island-more p{margin:0;padding:0 14px 8px;color:var(--mu);font-size:12px;line-height:1.5}
.island-acts{display:flex;gap:12px;padding:0 14px 11px}
@keyframes island-in{from{transform:translate(-50%,-150%) scale(.94);opacity:0}to{transform:translate(-50%,0) scale(1);opacity:1}}
@keyframes island-out{to{transform:translate(-50%,-150%) scale(.94);opacity:0}}

/* ---------- motion: the same quiet language, never bouncy ---------- */
@property --spin{syntax:'<angle>';initial-value:0deg;inherits:false}
.btn{transition:background .16s,border-color .16s,color .16s,box-shadow .16s,transform .16s cubic-bezier(.2,.7,.3,1)}
.btn:hover{transform:translateY(-1px);box-shadow:0 3px 12px -7px rgba(28,27,25,.55),0 0 0 1px color-mix(in srgb,var(--ac) 16%,transparent)}
.btn:active{transform:translateY(0) scale(.985);box-shadow:none}
.btn:disabled,.btn[disabled]{opacity:.4;filter:saturate(.3);box-shadow:none;transform:none;cursor:not-allowed}
.btn:disabled:hover{transform:none;box-shadow:none;background:var(--sf);border-color:var(--ln2)}
.icon-btn,.ic-btn,.rm-thb button,.rm-act button,.rm-zoombar button{transition:background .16s,color .16s,border-color .16s,transform .16s cubic-bezier(.2,.7,.3,1),box-shadow .16s}
.icon-btn:hover,.ic-btn:hover{transform:translateY(-1px);box-shadow:0 3px 10px -7px rgba(28,27,25,.6)}
.icon-btn:active,.ic-btn:active{transform:translateY(0) scale(.94)}
.icon-btn:disabled,.ic-btn:disabled{opacity:.38;filter:saturate(.3);transform:none;cursor:not-allowed}

/* progress bars: the fill eases to its new width, with a slow light travelling along it */
.bar i{position:relative;overflow:hidden;transition:width .55s cubic-bezier(.2,.7,.3,1)}
.bar i::after{content:'';position:absolute;inset:0;pointer-events:none;
    background:linear-gradient(100deg,transparent 22%,rgba(255,255,255,.34) 50%,transparent 78%);
    transform:translateX(-100%);animation:bar-sheen 2.6s ease-in-out infinite}
@keyframes bar-sheen{0%{transform:translateX(-100%)}55%,100%{transform:translateX(100%)}}

/* the number cards carry a slow border light, masked so the card face stays clean */
.num-card{position:relative;isolation:isolate}
.num-card::before{content:'';position:absolute;inset:0;z-index:-1;border-radius:inherit;padding:1px;pointer-events:none;
    background:conic-gradient(from var(--spin),
        color-mix(in srgb,var(--ac) 48%,transparent) 0deg,
        color-mix(in srgb,var(--ac) 34%,transparent) 80deg,
        color-mix(in srgb,var(--ac) 48%,transparent) 180deg,
        color-mix(in srgb,var(--ac) 34%,transparent) 260deg,
        color-mix(in srgb,var(--ac) 48%,transparent) 360deg);
    -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;
    mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);mask-composite:exclude;
    animation:card-spin 7s linear infinite}
@keyframes card-spin{to{--spin:360deg}}

/* segmented controls: the active highlight slides instead of cutting */
.seg-slide{position:relative}
.seg-pill{position:absolute;top:0;left:0;width:var(--pw,0);height:var(--ph,0);transform:translate(var(--px,0),var(--py,0));
    border-radius:calc(var(--r1) - 1px);background:var(--sf);border:1px solid var(--ln2);
    box-shadow:0 1px 2px rgba(0,0,0,.06);pointer-events:none;z-index:0;
    transition:transform .2s cubic-bezier(.2,.7,.3,1),width .2s cubic-bezier(.2,.7,.3,1),height .2s cubic-bezier(.2,.7,.3,1)}
.seg-slide>.btn{position:relative;z-index:1;background:transparent!important;border-color:transparent!important;box-shadow:none!important}
.seg-slide>.btn:hover{background:color-mix(in srgb,var(--sf3) 70%,transparent)!important}
.seg-slide>.btn.on{color:var(--tx)}
.num{font-variant-numeric:tabular-nums}

@keyframes fade{from{opacity:0}to{opacity:1}}
@keyframes rise{from{opacity:0;transform:translateY(8px) scale(.99)}to{opacity:1;transform:none}}
@keyframes slide{from{opacity:0;transform:translateX(28px)}to{opacity:1;transform:none}}
@keyframes pop{from{transform:scale(.5);opacity:0}to{transform:none;opacity:1}}
@keyframes burst{to{transform:translate(var(--dx),var(--dy)) rotate(var(--r));opacity:0}}
@keyframes flicker{0%,100%{transform:scale(1) rotate(-1.5deg)}25%{transform:scale(1.06,.97) rotate(1.5deg)}50%{transform:scale(.97,1.04)}75%{transform:scale(1.04,.99) rotate(2deg)}}
@keyframes glow{0%,100%{opacity:.55}50%{opacity:1}}
@keyframes shimmer{to{transform:translateX(100%)}}
@keyframes spin{to{transform:rotate(360deg)}}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important;scroll-behavior:auto!important}}
`
