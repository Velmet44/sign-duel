// Allowed sign set: A B C E F I L O U W X Y.
// Every word below uses only these letters so the placeholder
// recognizer and the key fallback pads stay in sync.
export const ALLOWED_LETTERS = ['A', 'B', 'C', 'E', 'F', 'I', 'L', 'O', 'U', 'W', 'X', 'Y']

// One fixed color per game sign. Used for word slots, prediction
// tiles, key pads, and the hold ring, so color always echoes the
// letter glyph and never carries meaning alone.
export const LETTER_COLORS = {
  A: { base: 'hsl(14, 78%, 40%)', tint: 'hsl(14, 85%, 92%)' },
  B: { base: 'hsl(168, 70%, 30%)', tint: 'hsl(168, 60%, 90%)' },
  C: { base: 'hsl(222, 78%, 46%)', tint: 'hsl(222, 85%, 92%)' },
  E: { base: 'hsl(268, 65%, 47%)', tint: 'hsl(268, 80%, 93%)' },
  F: { base: 'hsl(322, 78%, 43%)', tint: 'hsl(322, 85%, 92%)' },
  I: { base: 'hsl(200, 85%, 40%)', tint: 'hsl(200, 85%, 91%)' },
  L: { base: 'hsl(100, 60%, 34%)', tint: 'hsl(100, 55%, 90%)' },
  O: { base: 'hsl(36, 88%, 40%)', tint: 'hsl(36, 90%, 91%)' },
  U: { base: 'hsl(185, 78%, 34%)', tint: 'hsl(185, 60%, 90%)' },
  W: { base: 'hsl(348, 72%, 43%)', tint: 'hsl(348, 80%, 92%)' },
  X: { base: 'hsl(55, 82%, 34%)', tint: 'hsl(55, 75%, 90%)' },
  Y: { base: 'hsl(288, 62%, 44%)', tint: 'hsl(288, 75%, 93%)' }
}

export const WORD_SETS = {
  short: ['ACE', 'CAB', 'BOX', 'FOX', 'ICE', 'BEE', 'OWL', 'COW', 'CUB', 'OIL', 'LIE', 'EWE', 'OWE', 'WAX', 'AXE', 'LAW', 'COB', 'WEB', 'LOW', 'BOW', 'FIB', 'FLU', 'CLUE', 'BLUE', 'OX', 'EX', 'BOB', 'LOB', 'WOO', 'BOO'],
  medium: ['BELOW', 'CABLE', 'FABLE', 'FACIAL', 'LOCAL', 'FOCAL', 'EXILE', 'BELLY', 'BULLY', 'FOLLY', 'AWFUL', 'ALIBI', 'COFFEE', 'BUBBLE', 'WOBBLE', 'YELLOW', 'FELLOW', 'WILLOW', 'WALLOW', 'BELLOW', 'COWBOY', 'ICEBOX', 'BOWEL', 'WIFE', 'LIFE', 'FILE', 'FOIL', 'BOIL'],
  long: ['YELLOW', 'FELLOW', 'WILLOW', 'WALLOW', 'BELLOW', 'COWBOY', 'ICEBOX', 'FACIAL', 'WOBBLE', 'WOBBLY', 'WOOLLY', 'CUBICLE', 'COFFEE', 'BUBBLE', 'FALLOW', 'ALLOW', 'OXBOW', 'WOWIE']
}

export function pickWords(count, level = 'mixed') {
  const pool =
    level === 'short' ? WORD_SETS.short
    : level === 'medium' ? WORD_SETS.medium
    : level === 'long' ? WORD_SETS.long
    : [...WORD_SETS.short, ...WORD_SETS.medium, ...WORD_SETS.long]
  const shuffled = [...pool].sort(() => Math.random() - 0.5)
  const out = []
  for (let i = 0; i < count; i++) out.push(shuffled[i % shuffled.length])
  return out
}

export const ALPHABET = [...ALLOWED_LETTERS]

/**
 * Parse free typed words into a clean custom list.
 * Returns { words, errors }. Only the 12 game signs pass,
 * length 2 to 8, duplicates dropped.
 */
export function parseCustomWords(text) {
  const tokens = String(text || '').toUpperCase().split(/[\s,;]+/).filter(Boolean)
  const seen = new Set()
  const words = []
  const errors = []
  for (const t of tokens) {
    if (seen.has(t)) continue
    seen.add(t)
    if (t.length < 2) {
      errors.push(`${t}: too short, use 2 to 8 letters.`)
      continue
    }
    if (t.length > 8) {
      errors.push(`${t}: too long, use 2 to 8 letters.`)
      continue
    }
    const bad = [...new Set([...t].filter((ch) => !ALLOWED_LETTERS.includes(ch)))]
    if (bad.length > 0) {
      errors.push(`${t}: only A B C E F I L O U W X Y allowed, remove ${bad.join(' ')}.`)
      continue
    }
    words.push(t)
  }
  return { words, errors }
}
