const LETTERS = ['A', 'B', 'C', 'E', 'F', 'I', 'L', 'O', 'U', 'W', 'X', 'Y']

// Default trained model. Used on startup and whenever Match setup
// loads with an empty URL field. A pasted link always overrides it,
// and bundled public/model files stay as the last fallback.
export const DEFAULT_MODEL_URL = 'https://teachablemachine.withgoogle.com/models/Y5t-ClJh3/'

function mapLabel(l) {
  const upper = String(l).toUpperCase()
  const m = upper.match(/\b[A-Z]\b/)
  return m ? m[0] : upper.charAt(0)
}

function withTimeout(promise, ms, label) {
  let id = 0
  const timeout = new Promise((_, reject) => {
    id = setTimeout(() => reject(new Error(label)), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(id))
}

async function timedFetch(url, ms = 15000) {
  const ctrl = new AbortController()
  const id = setTimeout(() => ctrl.abort(), ms)
  try {
    return await fetch(url, { method: 'GET', signal: ctrl.signal })
  } finally {
    clearTimeout(id)
  }
}

let tfCache = null
export async function getTf() {
  if (!tfCache) tfCache = await import('@tensorflow/tfjs')
  return tfCache
}

/**
 * Crude hand shape reader on a 48x48 RGB frame. Segments skin,
 * keeps the largest blob, then maps finger runs, holes, and
 * proportions to one of the 12 game signs. It is often wrong,
 * which is the point: the letter now depends on the actual hand
 * instead of being assumed, so the game cannot play itself.
 * Returns { letter, strength } or null when no hand is found.
 */
export function analyzeHand(color, W = 48, H = 48) {
  const N = W * H
  const mask = new Uint8Array(N)
  let n = 0
  for (let i = 0; i < N; i++) {
    const r = color[i * 3]
    const g = color[i * 3 + 1]
    const b = color[i * 3 + 2]
    if (r > 50 && r > g && r > b && r - g > 6) {
      mask[i] = 1
      n++
    }
  }
  if (n < N * 0.02) return null
  const seen = new Uint8Array(N)
  const stack = []
  let best = []
  for (let s = 0; s < N; s++) {
    if (!mask[s] || seen[s]) continue
    seen[s] = 1
    stack.length = 0
    stack.push(s)
    const comp = []
    while (stack.length > 0) {
      const c = stack.pop()
      comp.push(c)
      const x = c % W
      const y = (c / W) | 0
      if (x > 0 && mask[c - 1] && !seen[c - 1]) { seen[c - 1] = 1; stack.push(c - 1) }
      if (x < W - 1 && mask[c + 1] && !seen[c + 1]) { seen[c + 1] = 1; stack.push(c + 1) }
      if (y > 0 && mask[c - W] && !seen[c - W]) { seen[c - W] = 1; stack.push(c - W) }
      if (y < H - 1 && mask[c + W] && !seen[c + W]) { seen[c + W] = 1; stack.push(c + W) }
    }
    if (comp.length > best.length) best = comp
  }
  if (best.length < N * 0.02) return null
  let x0 = W
  let x1 = 0
  let y0 = H
  let y1 = 0
  const inBest = new Uint8Array(N)
  for (const c of best) {
    inBest[c] = 1
    const x = c % W
    const y = (c / W) | 0
    if (x < x0) x0 = x
    if (x > x1) x1 = x
    if (y < y0) y0 = y
    if (y > y1) y1 = y
  }
  const bw = x1 - x0 + 1
  const bh = y1 - y0 + 1
  const outside = new Uint8Array(N)
  stack.length = 0
  for (let x = x0; x <= x1; x++) {
    const a = y0 * W + x
    const b = y1 * W + x
    if (!inBest[a] && !outside[a]) { outside[a] = 1; stack.push(a) }
    if (!inBest[b] && !outside[b]) { outside[b] = 1; stack.push(b) }
  }
  for (let y = y0; y <= y1; y++) {
    const a = y * W + x0
    const b = y * W + x1
    if (!inBest[a] && !outside[a]) { outside[a] = 1; stack.push(a) }
    if (!inBest[b] && !outside[b]) { outside[b] = 1; stack.push(b) }
  }
  while (stack.length > 0) {
    const c = stack.pop()
    const x = c % W
    const y = (c / W) | 0
    const next = []
    if (x > x0) next.push(c - 1)
    if (x < x1) next.push(c + 1)
    if (y > y0) next.push(c - W)
    if (y < y1) next.push(c + W)
    for (const d of next) {
      if (!inBest[d] && !outside[d]) { outside[d] = 1; stack.push(d) }
    }
  }
  let holes = 0
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const c = y * W + x
      if (!inBest[c] && !outside[c]) holes++
    }
  }
  const topY = new Array(bw).fill(-1)
  for (let x = x0; x <= x1; x++) {
    for (let y = y0; y <= y1; y++) {
      if (inBest[y * W + x]) { topY[x - x0] = y; break }
    }
  }
  const line = y0 + bh * 0.38
  const runs = []
  let cur = null
  for (let i = 0; i < bw; i++) {
    const t = topY[i]
    if (t >= 0 && t < line) {
      if (!cur) cur = { s: i, e: i }
      else cur.e = i
    } else if (cur) {
      if (cur.e - cur.s + 1 >= 2) runs.push(cur)
      cur = null
    }
  }
  if (cur && cur.e - cur.s + 1 >= 2) runs.push(cur)
  let left = 0
  let right = 0
  const mid = x0 + bw / 2
  for (const c of best) {
    if (c % W < mid) left++
    else right++
  }
  if (holes >= 8) return { letter: 'O', strength: 0.8 }
  if (runs.length >= 4) return { letter: 'B', strength: 0.8 }
  if (runs.length === 3) return { letter: 'W', strength: 0.8 }
  if (runs.length === 2) {
    const sep = runs[1].s - runs[0].e
    if (sep >= 12) return { letter: 'Y', strength: 0.65 }
    if (bw > bh * 1.02) return { letter: 'L', strength: 0.65 }
    return { letter: 'U', strength: 0.65 }
  }
  if (runs.length === 1) {
    const w = runs[0].e - runs[0].s + 1
    if (w <= 4) return { letter: 'I', strength: 0.65 }
    return { letter: 'X', strength: 0.55 }
  }
  if (left > right * 1.8 || right > left * 1.8) return { letter: 'C', strength: 0.55 }
  const third = Math.max(1, Math.floor(bw / 3))
  let midTop = H
  let sideTop = -1
  for (let i = 0; i < bw; i++) {
    const t = topY[i]
    if (t < 0) continue
    if (i >= third && i < bw - third) {
      if (t < midTop) midTop = t
    } else if (t > sideTop) sideTop = t
  }
  if (midTop - sideTop >= 4) return { letter: 'F', strength: 0.55 }
  if (bh >= bw * 1.08) return { letter: 'A', strength: 0.65 }
  return { letter: 'E', strength: 0.55 }
}

/**
 * Placeholder recognizer.
 * Tries layers model, then graph model with optional metadata labels,
 * then falls back to a deterministic on device heuristic so the game
 * stays playable before a real ASL model is connected.
 * TensorFlow.js loads lazily on first use to keep the first paint fast.
 */
export class SignRecognizer {
  constructor() {
    this.status = 'idle'
    this.detail = 'Model not loaded yet.'
    this.flavor = 'mock'
    this.labels = LETTERS
    this.realModel = null
    this.realKind = null
    this.tf = null
    this.inputNorm = 'std'
    this.loadRun = 0
    this.lastLetter = { P1: 'A', P2: 'A' }
    this.stableFrames = { P1: 0, P2: 0 }
    this.prev = { P1: null, P2: null }
    this.lastMotion = { P1: 0, P2: 0 }
    this.windows = { P1: [], P2: [] }
    this.WINDOW = 7
  }

  resetSmoothing() {
    this.windows = { P1: [], P2: [] }
    this.stableFrames = { P1: 0, P2: 0 }
    this.prev = { P1: null, P2: null }
    this.lastMotion = { P1: 0, P2: 0 }
  }

  /**
   * Majority vote over the last WINDOW raw predictions.
   * The shown letter only flips when a new letter wins the
   * window, which stops the flicker between similar hands.
   */
  smooth(side, letter, confidence, extra) {
    const w = this.windows[side]
    w.push({ letter, confidence })
    if (w.length > this.WINDOW) w.shift()
    const tallies = {}
    for (const p of w) {
      if (!tallies[p.letter]) tallies[p.letter] = { n: 0, sum: 0 }
      tallies[p.letter].n += 1
      tallies[p.letter].sum += p.confidence
    }
    let best = w[w.length - 1].letter
    let bestN = 0
    let bestSum = 0
    for (const l of Object.keys(tallies)) {
      if (tallies[l].n > bestN) {
        best = l
        bestN = tallies[l].n
        bestSum = tallies[l].sum
      }
    }
    const agree = bestN / w.length
    const avgConf = bestSum / Math.max(1, bestN)
    return { letter: best, confidence: avgConf * (0.35 + 0.65 * agree), ...(extra || {}) }
  }

  toPlaceholder(detail) {
    this.loadRun++
    if (this.realModel) {
      try { this.realModel.dispose() } catch { /* already gone */ }
      this.realModel = null
    }
    this.realKind = null
    this.inputNorm = 'std'
    this.flavor = 'mock'
    this.status = 'ready-mock'
    this.detail = detail || 'Placeholder model active.'
    return this.snapshot()
  }

  async load(customUrl, onProgress) {
    const run = ++this.loadRun
    const alive = () => run === this.loadRun
    this.status = 'loading'
    this.detail = 'Preparing TensorFlow.js runtime.'
    try {
      this.tf = await withTimeout(getTf(), 20000, 'TensorFlow.js download timed out after 20 seconds.')
      if (!alive()) return this.snapshot()
      await withTimeout(this.tf.ready(), 15000, 'TensorFlow.js backend timed out after 15 seconds.')
      if (!alive()) return this.snapshot()
      const candidates = []
      if (customUrl) candidates.push(customUrl.trim())
      else candidates.push(DEFAULT_MODEL_URL)
      candidates.push(`${import.meta.env.BASE_URL}model/model.json`)

      for (const url of candidates) {
        const hit = await this.tryUrl(url, onProgress, run)
        if (!alive()) return this.snapshot()
        if (hit) return this.snapshot()
      }
      this.flavor = 'mock'
      this.status = 'ready-mock'
      this.detail = customUrl
        ? `Could not load a model from ${customUrl}. Check the link and try again. Placeholder active.`
        : 'Default and local models both failed to load. Placeholder active: paste a Teachable Machine link or upload files to try again.'
      return this.snapshot()
    } catch (err) {
      if (!alive()) return this.snapshot()
      const msg = err && err.message ? err.message : String(err)
      this.flavor = 'mock'
      this.status = 'ready-mock'
      this.detail = `Model load failed (${msg}). Placeholder active.`
      return this.snapshot()
    }
  }

  async tryUrl(url, onProgress, run) {
    const variants = [url]
    if (!url.endsWith('.json')) {
      const base = url.endsWith('/') ? url : `${url}/`
      variants.push(`${base}model.json`)
    }
    for (const v of variants) {
      if (await this.tryVariant(v, onProgress, run)) return true
    }
    return false
  }

  async tryVariant(url, onProgress, run) {
    try {
      const res = await timedFetch(url)
      if (!res.ok) return false
      const head = (await res.clone().text()).slice(0, 400)
      if (head.includes('"placeholder"')) return false
      if (head.includes('teachablemachine') || url.includes('teachablemachine')) {
        const ok = await this.tryTeachable(url, onProgress, run)
        if (ok) return true
      }
      try {
        const mod = await withTimeout(
          this.tf.loadLayersModel(url, onProgress ? { onProgress } : {}),
          90000,
          'Model download timed out after 90 seconds.'
        )
        if (run !== this.loadRun) {
          try { mod.dispose() } catch { /* already gone */ }
          return false
        }
        if (this.realModel) {
          try { this.realModel.dispose() } catch { /* already gone */ }
        }
        this.realModel = mod
        this.realKind = 'layers'
        this.labels = LETTERS
        await this.tryLoadLabels(url)
        this.flavor = 'real'
        this.status = 'ready-real'
        this.detail = `Live layers model loaded from ${url}.`
        return true
      } catch (err) {
        if (run !== this.loadRun) return false
        if (err && err.message && err.message.includes('timed out')) throw err
        const mod = await withTimeout(
          this.tf.loadGraphModel(url, onProgress ? { onProgress } : {}),
          90000,
          'Model download timed out after 90 seconds.'
        )
        if (run !== this.loadRun) {
          try { mod.dispose() } catch { /* already gone */ }
          return false
        }
        if (this.realModel) {
          try { this.realModel.dispose() } catch { /* already gone */ }
        }
        this.realModel = mod
        this.realKind = 'graph'
        await this.tryLoadLabels(url)
        this.flavor = 'real'
        this.status = 'ready-real'
        this.detail = `Live graph model loaded from ${url}.`
        return true
      }
    } catch (err) {
      if (err && err.message && err.message.includes('timed out')) throw err
      return false
    }
  }

  async tryTeachable(modelUrl, onProgress, run) {
    try {
      const base = modelUrl.slice(0, modelUrl.lastIndexOf('/') + 1)
      const metaRes = await timedFetch(`${base}metadata.json`)
      if (metaRes.ok) {
        const meta = await metaRes.json()
        if (meta && Array.isArray(meta.labels) && meta.labels.length > 0) {
          this.labels = meta.labels.map(mapLabel)
        }
      }
      if (run !== this.loadRun) return false
      const mod = await withTimeout(
        this.tf.loadLayersModel(modelUrl, onProgress ? { onProgress } : {}),
        90000,
        'Model download timed out after 90 seconds.'
      )
      if (run !== this.loadRun) {
        try { mod.dispose() } catch { /* already gone */ }
        return false
      }
      if (this.realModel) {
        try { this.realModel.dispose() } catch { /* already gone */ }
      }
      this.realModel = mod
      this.realKind = 'layers-tm'
      this.inputNorm = 'tm'
      this.flavor = 'real'
      this.status = 'ready-real'
      this.detail = `Live Teachable Machine model loaded from ${base}.`
      return true
    } catch (err) {
      if (err && err.message && err.message.includes('timed out')) throw err
      return false
    }
  }

  async tryLoadLabels(modelUrl) {
    try {
      const base = modelUrl.slice(0, modelUrl.lastIndexOf('/') + 1)
      const metaRes = await timedFetch(`${base}metadata.json`)
      if (!metaRes.ok) return false
      const meta = await metaRes.json()
      if (!meta || !Array.isArray(meta.labels) || meta.labels.length === 0) return false
      this.labels = meta.labels.map(mapLabel)
      const tm = String(meta.packageName || '').includes('teachablemachine') || !!meta.tmVersion
      if (tm) this.inputNorm = 'tm'
      return true
    } catch {
      return false
    }
  }

  snapshot() {
    let input = null
    if (this.realModel) {
      try {
        const shape = (this.realModel.inputs && this.realModel.inputs[0] && this.realModel.inputs[0].shape) || null
        input = { shape, norm: this.inputNorm }
      } catch {
        input = { shape: null, norm: this.inputNorm }
      }
    }
    return { status: this.status, detail: this.detail, flavor: this.flavor, labels: this.labels, input }
  }

  attachModel(model, labels, detail, norm) {
    if (this.realModel) {
      try { this.realModel.dispose() } catch { /* already gone */ }
      this.realModel = null
    }
    this.realModel = model
    this.realKind = 'attached'
    if (Array.isArray(labels) && labels.length > 0) this.labels = labels
    if (norm === 'tm' || norm === 'std') this.inputNorm = norm
    this.flavor = 'real'
    this.status = 'ready-real'
    this.detail = detail || 'Custom trained model attached from this browser.'
    return this.snapshot()
  }

  predictReal(canvas) {
    const tf = this.tf
    const shape = (this.realModel.inputs && this.realModel.inputs[0] && this.realModel.inputs[0].shape) || [null, 224, 224, 3]
    const h = shape[1] || 224
    const w = shape[2] || 224
    const c = shape[3] || 3
    return tf.tidy(() => {
      let t = tf.browser.fromPixels(canvas).resizeBilinear([h, w])
      if (c === 1) t = t.mean(2).expandDims(2)
      const input = this.inputNorm === 'tm' && c === 3
        ? t.toFloat().div(127.5).sub(1).expandDims(0)
        : t.expandDims(0).div(255)
      const out = this.realModel.predict(input)
      const probs = Array.isArray(out) ? out[0] : out
      const data = probs.dataSync()
      const order = []
      for (let i = 0; i < data.length; i++) order.push(i)
      order.sort((a, b) => data[b] - data[a])
      const clamp = (v) => Math.min(0.99, Math.max(0, v))
      const top3 = order.slice(0, 3).map((i) => ({
        letter: this.labels[i % this.labels.length] || '?',
        confidence: clamp(data[i])
      }))
      return { letter: top3[0].letter, confidence: top3[0].confidence, top3 }
    })
  }

  /**
   * Demo heuristic with honest gating. The letter comes from the
   * hand shape reader, never assumed. A lock needs all three:
   * a hand in frame, recent motion (wave to wake, so a static
   * empty room can never arm the lock), and current stillness.
   * Waving shows live guesses below lock confidence. Only a
   * steady, matching hand fills the ring.
   */
  predictMock(canvas, side, needLetter, assist) {
    const tf = this.tf
    if (!tf) return { letter: this.lastLetter[side], confidence: 0, presence: false, still: false, engaged: false }
    const packed = tf.tidy(() => {
      const full = tf.browser.fromPixels(canvas)
      const gray = full.resizeBilinear([24, 24]).mean(2)
      const color = full.resizeBilinear([48, 48])
      return { gray: Array.from(gray.dataSync()), color: Array.from(color.dataSync()) }
    })
    const frame = packed.gray
    const prev = this.prev[side]
    let diff = 0
    if (prev) {
      for (let i = 0; i < frame.length; i++) diff += Math.abs(frame[i] - prev[i])
      diff /= frame.length
    }
    this.prev[side] = frame
    if (prev && diff > 10) this.lastMotion[side] = Date.now()
    const engaged = Date.now() - this.lastMotion[side] < 4000
    const still = !!prev && diff < 6
    const hand = analyzeHand(packed.color)
    if (!hand) {
      return { letter: this.lastLetter[side], confidence: 0.08, presence: false, still: false, engaged }
    }
    if (!still || !engaged) {
      return { letter: hand.letter, confidence: 0.4, presence: true, still: false, engaged }
    }
    return { letter: hand.letter, confidence: hand.strength, presence: true, still: true, engaged: true }
  }

  predictFromCanvas(canvas, side, needLetter, assist) {
    if (!canvas || canvas.width === 0) {
      return this.smooth(side, this.lastLetter[side], 0)
    }
    let raw
    let usedReal = false
    if (this.realModel && this.tf) {
      try {
        raw = this.predictReal(canvas)
        usedReal = true
      } catch {
        raw = null
      }
      if (!raw || !/^[A-Z?]$/.test(raw.letter)) {
        raw = this.predictMock(canvas, side, needLetter, assist)
        usedReal = false
      }
    } else {
      raw = this.predictMock(canvas, side, needLetter, assist)
    }
    if (raw.letter === this.lastLetter[side]) {
      this.stableFrames[side] = Math.min(12, this.stableFrames[side] + 1)
    } else {
      this.stableFrames[side] = 0
    }
    this.lastLetter[side] = raw.letter
    if (usedReal) {
      return {
        letter: raw.letter,
        confidence: raw.confidence,
        top3: raw.top3 || null,
        presence: true,
        still: true,
        engaged: true
      }
    }
    const extra = { presence: !!raw.presence, still: !!raw.still, engaged: !!raw.engaged }
    return this.smooth(side, raw.letter, raw.confidence, extra)
  }

  dispose() {
    if (this.realModel) {
      this.realModel.dispose()
      this.realModel = null
    }
  }
}
