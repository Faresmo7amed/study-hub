/* ============================================================
   Small line icons drawn as inline SVG instead of emoji.

   Why: an emoji is a font glyph, so its ink sits on the font baseline and its width
   changes with the emoji font the device has. Inside a fixed box that reads as "off
   centre", and no amount of padding fixes it. These are drawn in a 16x16 box with one
   stroke weight, so they centre the same way everywhere and never depend on a font.

   Usage: <FilterIcon type="book" /> next to a label, <CrownIcon /> for a reward badge.
   Both take currentColor, so the surrounding CSS owns the colour.
   ============================================================ */

const box = { width: 16, height: 16, viewBox: '0 0 16 16', focusable: 'false', 'aria-hidden': 'true' }
const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' }

const PATHS = {
    // Course: a graduation cap
    course: <><path d="M8 3.1 14 5.9 8 8.7 2 5.9z" {...line} /><path d="M4.4 7.2v3.3c0 1.2 1.6 2.1 3.6 2.1s3.6-.9 3.6-2.1V7.2" {...line} /></>,
    // Video: a screen with a play mark
    video: <><rect x="1.9" y="4.1" width="12.2" height="8" rx="1.4" {...line} /><path d="M6.7 6.4 9.9 8.1l-3.2 1.7z" {...line} /></>,
    // Book: an open book
    book: <><path d="M8 5.2C6.9 4.4 5.3 4 3.3 4v8.1c2 0 3.6.4 4.7 1.2 1.1-.8 2.7-1.2 4.7-1.2V4c-2 0-3.6.4-4.7 1.2z" {...line} /><path d="M8 5.2v8.1" {...line} /></>,
    // Article: a newspaper page
    article: <><path d="M2.6 4.6h8.6v7.1H3.6a1 1 0 0 1-1-1z" {...line} /><path d="M11.2 6.5h1.7a.5.5 0 0 1 .5.5v4a1 1 0 0 1-1 1h-.4" {...line} /><path d="M4.6 6.9h4.4M4.6 9.1h4.4" {...line} /></>,
    // Task: a tick in a circle
    task: <><circle cx="8" cy="8" r="5.4" {...line} /><path d="m5.7 8.2 1.7 1.7 3-3.2" {...line} /></>,
    // Project: a spanner
    project: <><path d="M10.3 3.2a3.1 3.1 0 0 0-3.9 3.9l-3 3a1.2 1.2 0 0 0 1.7 1.7l3-3a3.1 3.1 0 0 0 3.9-3.9L10.2 6.7 8.7 6.3l-.4-1.5z" {...line} /></>,
    // Practice: a dumbbell
    practice: <><path d="M4.4 6.1v3.8M11.6 6.1v3.8M2.4 7v2M13.6 7v2M4.4 8h7.2" {...line} /></>,
}

export function FilterIcon({ type, size = 16, className = '' }) {
    const p = PATHS[type]
    if (!p) return null
    return <svg {...box} width={size} height={size} className={className}>{p}</svg>
}

// Crown: solid, so it keeps the warm gold look of the emoji it replaces.
export function CrownIcon({ size = 16, className = '' }) {
    return (
        <svg {...box} width={size} height={size} className={className}>
            <path d="M2.3 5.1 5.5 7.2 8 3.3l2.5 3.9 3.2-2.1-1.2 6.4H3.5z" fill="currentColor" />
            <rect x="3.5" y="11.3" width="9" height="1.7" rx=".6" fill="currentColor" />
        </svg>
    )
}
