import { useEffect, useRef, useState } from 'react'

/* A number that counts to its new value instead of jumping.
   Display only: the value always comes from the caller, nothing is recomputed. */
export function Count({ value, decimals = 0, ms = 520 }) {
    const target = Number(value) || 0
    const [shown, setShown] = useState(target)
    const from = useRef(target)
    const raf = useRef(0)

    useEffect(() => {
        const start = from.current
        const delta = target - start
        if (!delta || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            from.current = target
            setShown(target)
            return
        }
        const t0 = performance.now()
        const step = t => {
            const p = Math.min(1, (t - t0) / ms)
            const eased = 1 - Math.pow(1 - p, 3)
            setShown(start + delta * eased)
            if (p < 1) raf.current = requestAnimationFrame(step)
            else from.current = target
        }
        raf.current = requestAnimationFrame(step)
        return () => cancelAnimationFrame(raf.current)
    }, [target, ms])

    // never show a negative zero while counting down to nothing
    const out = target >= 0 ? Math.max(0, shown) : shown
    return <span className="num">{out.toFixed(decimals)}</span>
}
