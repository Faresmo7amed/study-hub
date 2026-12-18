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

    // never show a negative zero while counting down to nothing.
    // No wrapper element: the number has to inherit the styling of whatever it sits in,
    // and a span here was picking up rules meant for the label next to it.
    const out = target >= 0 ? Math.max(0, shown) : shown
    return <>{out.toFixed(decimals)}</>
}


/* A segmented control whose active highlight slides to the newly chosen chip.
   The pill is measured from the active button, so it follows any label width. */
export function SlideSeg({ className = 'seg', label, children }) {
    const ref = useRef(null)

    useEffect(() => {
        const el = ref.current
        if (!el) return
        const place = () => {
            const on = el.querySelector('button.on')
            if (!on) return
            el.style.setProperty('--px', on.offsetLeft + 'px')
            el.style.setProperty('--py', on.offsetTop + 'px')
            el.style.setProperty('--pw', on.offsetWidth + 'px')
            el.style.setProperty('--ph', on.offsetHeight + 'px')
        }
        place()
        const ro = new ResizeObserver(place)
        ro.observe(el)
        return () => ro.disconnect()
    })

    return (
        <div className={className + ' seg-slide'} role="group" aria-label={label} ref={ref}>
            <i className="seg-pill" aria-hidden="true" />
            {children}
        </div>
    )
}
