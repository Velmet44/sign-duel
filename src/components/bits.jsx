import React from 'react'
import { ALLOWED_LETTERS, LETTER_COLORS } from '../lib/words.js'

export function ConfBar({ value }) {
  const pct = Math.round((value || 0) * 100)
  return (
    <div className="conf" aria-hidden="true">
      <div className="conf-track">
        <div className="conf-fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

export function HoldRing({ progress, color }) {
  const r = 26
  const c = 2 * Math.PI * r
  const done = Math.min(1, Math.max(0, progress || 0))
  const hot = done >= 0.8 && done < 1
  return (
    <svg className={`ring${hot ? ' hot' : ''}`} width="72" height="72" viewBox="0 0 72 72" role="img" aria-label={`Hold progress ${Math.round(done * 100)} percent`}>
      <circle cx="36" cy="36" r={r} className="ring-bg" />
      <circle
        cx="36" cy="36" r={r} className="ring-fg"
        strokeDasharray={`${c}`}
        strokeDashoffset={`${c * (1 - done)}`}
        style={color ? { stroke: color } : undefined}
      />
    </svg>
  )
}

export function WordSlots({ word, lockedCount, active, started }) {
  return (
    <div className="slots" aria-label={`Target word ${word}, ${lockedCount} of ${word.length} locked`}>
      {word.split('').map((ch, i) => {
        const col = LETTER_COLORS[ch] || null
        const locked = i < lockedCount
        const next = i === lockedCount && active && !started
        const cls = locked ? 'slot done' : next ? 'slot next' : 'slot ahead'
        const style = !col ? undefined : locked
          ? { background: col.base, borderColor: col.base, color: '#fff' }
          : { borderColor: next ? col.base : undefined, background: next ? col.tint : undefined, color: col.base }
        return (
          <span key={i} className={cls} style={style}>
            <span className="slot-ch">{ch}</span>
            <span className="slot-hint" style={locked ? { color: '#fff' } : undefined}>{locked ? 'locked' : next ? 'sign this' : 'ahead'}</span>
          </span>
        )
      })}
    </div>
  )
}

export function LetterPad({ label, onPick, need }) {
  return (
    <div className="pad">
      <p className="pad-label" id={`${label}-pad`}>{label} key fallback</p>
      <div className="pad-grid" role="group" aria-labelledby={`${label}-pad`}>
        {ALLOWED_LETTERS.map((l) => {
          const col = LETTER_COLORS[l]
          const isNeed = l === need
          return (
            <button
              key={l} type="button" className={`pad-key${isNeed ? ' need' : ''}`} onClick={() => onPick(l)} aria-label={`Submit ${l}`}
              style={col ? { background: isNeed ? undefined : col.tint, color: col.base, borderColor: col.base } : undefined}
            >
              {l}
            </button>
          )
        })}
      </div>
    </div>
  )
}

export function Bunting() {
  const order = ['A', 'B', 'C', 'E', 'F', 'I', 'L', 'O', 'U', 'W', 'X', 'Y']
  return (
    <div className="bunting" aria-hidden="true">
      <span className="bunt-string" />
      {order.map((l) => (
        <span key={l} className="bunt-flag" style={{ borderTopColor: (LETTER_COLORS[l] || {}).base }} />
      ))}
    </div>
  )
}

const CONFETTI_COLORS = ['#c63d15', '#0f6a5e', '#f2b705', '#17201d', '#f8ddcf', '#d2e6e0', '#fbe9a7']

export function Confetti({ count = 26 }) {
  const pieces = []
  for (let i = 0; i < count; i++) {
    pieces.push({
      left: `${(i * 37 + 11) % 100}%`,
      delay: `${((i * 137) % 900) / 1000}s`,
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      wide: i % 3 === 0
    })
  }
  return (
    <div className="confetti" aria-hidden="true">
      {pieces.map((p, i) => (
        <i key={i} style={{ left: p.left, animationDelay: p.delay, background: p.color, width: p.wide ? 14 : 9 }} />
      ))}
    </div>
  )
}
