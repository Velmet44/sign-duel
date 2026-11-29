import React, { useCallback, useEffect, useRef, useState } from 'react'
import { DEFAULT_MODEL_URL, SignRecognizer, getTf } from './lib/recognizer.js'
import { ALLOWED_LETTERS, LETTER_COLORS, parseCustomWords, pickWords } from './lib/words.js'
import { Bunting, ConfBar, Confetti, HoldRing, WordSlots, LetterPad } from './components/bits.jsx'

const HOLD_DEFAULT = 900
const ROUND_SECONDS = 75
const TICK_MS = 180

const STORED_PREFS = (() => {
  try {
    return JSON.parse(localStorage.getItem('sign-duel-prefs') || '{}')
  } catch {
    return {}
  }
})()
function statusFor(pred) {
  if (pred.presence === undefined) return null
  if (!pred.presence) return 'show your hand in your half'
  if (!pred.engaged) return 'wave a little, then hold steady'
  if (!pred.still) return 'hold your hand steady'
  return 'steady, locking'
}

const inkFor = (letter) => (LETTER_COLORS[letter] || {}).base

function freshPlayer() {
  return { locked: 0, history: [], hold: 0, pred: { letter: '…', confidence: 0 }, correctStreak: 0 }
}

export default function App() {
  const [model, setModel] = useState({ status: 'idle', detail: 'Model not loaded yet.', flavor: 'mock' })
  const [customUrl, setCustomUrl] = useState(DEFAULT_MODEL_URL)
  const [dlProgress, setDlProgress] = useState(null)
  const [uploadIsTM, setUploadIsTM] = useState(true)
  const [classOrder, setClassOrder] = useState('')
  const [uploadMsg, setUploadMsg] = useState('')
  const [camera, setCamera] = useState('off')
  const [cameraNote, setCameraNote] = useState('Camera is off. You can still practice with the key fallback below.')
  const [phase, setPhase] = useState('setup')
  const [roundsTotal, setRoundsTotal] = useState(3)
  const [wordLevel, setWordLevel] = useState(() => {
    try {
      return localStorage.getItem('sign-duel-source') || 'mixed'
    } catch {
      return 'mixed'
    }
  })
  const [savedLists, setSavedLists] = useState(() => {
    try {
      const raw = localStorage.getItem('sign-duel-lists')
      const parsed = raw ? JSON.parse(raw) : {}
      return parsed && typeof parsed === 'object' ? parsed : {}
    } catch {
      return {}
    }
  })
  const [listName, setListName] = useState('')
  const [customText, setCustomText] = useState('')
  const [customErrors, setCustomErrors] = useState([])
  const [customMsg, setCustomMsg] = useState('')
  const [holdMs, setHoldMs] = useState(STORED_PREFS.holdMs ?? HOLD_DEFAULT)
  const [assist, setAssist] = useState(STORED_PREFS.assist ?? true)
  const [mirror, setMirror] = useState(STORED_PREFS.mirror ?? true)
  const [showPads, setShowPads] = useState(STORED_PREFS.showPads ?? true)
  const [words, setWords] = useState(() => pickWords(3, 'mixed'))
  const [roundIndex, setRoundIndex] = useState(0)
  const [scores, setScores] = useState({ P1: 0, P2: 0 })
  const [p1, setP1] = useState(freshPlayer)
  const [p2, setP2] = useState(freshPlayer)
  const [winner, setWinner] = useState(null)
  const [log, setLog] = useState([])
  const [liveMsg, setLiveMsg] = useState('')
  const [roundWinner, setRoundWinner] = useState(null)
  const [secondsLeft, setSecondsLeft] = useState(ROUND_SECONDS)
  const [fps, setFps] = useState(0)

  const recogRef = useRef(null)
  const loadGen = useRef(0)
  const finishedRef = useRef(null)
  const videoRef = useRef(null)
  const leftRef = useRef(null)
  const rightRef = useRef(null)
  const streamRef = useRef(null)
  const stateRef = useRef({ p1, p2, phase, words, roundIndex, holdMs, assist, camera, secondsLeft })
  stateRef.current = { p1, p2, phase, words, roundIndex, holdMs, assist, camera, secondsLeft }

  if (!recogRef.current) recogRef.current = new SignRecognizer()

  const targetWord = words[roundIndex] || 'PLAY'

  const loadModel = useCallback(async (url) => {
    const gen = ++loadGen.current
    setModel({ status: 'loading', detail: 'Loading model.', flavor: 'mock' })
    setDlProgress(0)
    try {
      const snap = await recogRef.current.load(url || undefined, (frac) => {
        if (gen !== loadGen.current) return
        setDlProgress(frac)
        setModel((m) => (m.status === 'loading' ? { ...m, detail: `Downloading model ${Math.round(frac * 100)}%.` } : m))
      })
      if (gen !== loadGen.current) return
      setModel(snap)
    } catch (err) {
      if (gen !== loadGen.current) return
      const msg = err && err.message ? err.message : String(err)
      setModel(recogRef.current.toPlaceholder(`Model load failed (${msg}). Placeholder active.`))
    } finally {
      if (gen === loadGen.current) setDlProgress(null)
    }
  }, [])

  const usePlaceholder = useCallback(() => {
    loadGen.current++
    setModel(recogRef.current.toPlaceholder('Placeholder chosen. Paste a link any time to try again.'))
  }, [])

  useEffect(() => {
    try {
      if (window.matchMedia && window.matchMedia('(prefers-reduced-data: reduce)').matches) {
        setModel(recogRef.current.toPlaceholder('Saved-data mode: placeholder active. Load a model from Match setup any time.'))
        return () => recogRef.current.dispose()
      }
    } catch {
      /* fall through to normal load */
    }
    loadModel()
    return () => recogRef.current.dispose()
  }, [loadModel])

  const uploadModelFiles = useCallback(async (e) => {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    if (files.length === 0) return
    const json = files.find((f) => f.name.endsWith('.json'))
    const bins = files
      .filter((f) => !f.name.endsWith('.json'))
      .sort((a, b) => a.name.localeCompare(b.name))
    if (!json || bins.length === 0) {
      setUploadMsg('Pick the model.json plus its weight files together.')
      return
    }
    const order = String(classOrder || '').toUpperCase().split(/[\s,;]+/).filter(Boolean)
    const badOrder = order.filter((t) => !/^[A-Z]$/.test(t))
    const labels = badOrder.length === 0 && order.length > 0 ? order : ALLOWED_LETTERS
    setUploadMsg('Loading uploaded model.')
    try {
      const tf = await getTf()
      const mod = await tf.loadLayersModel(tf.io.browserFiles([json, ...bins]))
      const units = mod.outputs && mod.outputs[0] && mod.outputs[0].shape ? mod.outputs[0].shape.slice(-1)[0] : null
      const snap = recogRef.current.attachModel(mod, labels, `Uploaded model live: ${json.name} plus ${bins.length} weight file(s).`, uploadIsTM ? 'tm' : 'std')
      setModel(snap)
      setUploadMsg(
        units !== null && labels.length !== units
          ? `Uploaded, but class count (${labels.length}) does not match model outputs (${units}). Letters may be mislabeled, fix the class order and upload again.`
          : `Uploaded model live: ${json.name} plus ${bins.length} weight file(s).`
      )
    } catch {
      setUploadMsg('Those files did not load as a TensorFlow.js model. Check the model.json and weights match.')
    }
  }, [uploadIsTM, classOrder])

  const startCamera = useCallback(async () => {
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      setCamera('denied')
      setCameraNote('Camera needs a secure page. Open this machine via http://localhost:5173, or use the https:// address and accept the certificate warning, then try again. Keys work either way.')
      return
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCamera('denied')
      setCameraNote('This browser blocks camera access. Try Chrome or Edge on https:// or localhost, or use the key fallback to play.')
      return
    }
    setCamera('requesting')
    setCameraNote('Asking for camera permission.')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
      streamRef.current = stream
      const v = videoRef.current
      v.srcObject = stream
      await v.play()
      setCamera('live')
      setCameraNote('Camera live. Left half feeds Player 1, right half feeds Player 2.')
    } catch {
      setCamera('denied')
      setCameraNote('Camera permission was denied. Check the browser site icon, then try again, or play with keys.')
    }
  }, [])

  const stopCamera = useCallback(() => {
    if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    setCamera('off')
    setCameraNote('Camera is off. You can still practice with the key fallback below.')
  }, [])

  const resetRoundPlayers = useCallback(() => {
    recogRef.current.resetSmoothing()
    finishedRef.current = null
    setP1(freshPlayer())
    setP2(freshPlayer())
    setRoundWinner(null)
    setWinner(null)
    setSecondsLeft(ROUND_SECONDS)
  }, [])

  const startDuel = useCallback(() => {
    recogRef.current.resetSmoothing()
    finishedRef.current = null
    let list
    if (wordLevel.startsWith('custom:')) {
      const arr = savedLists[wordLevel.slice(7)] || []
      if (arr.length > 0) {
        const shuffled = [...arr].sort(() => Math.random() - 0.5)
        list = []
        for (let i = 0; i < roundsTotal; i++) list.push(shuffled[i % shuffled.length])
      } else {
        list = pickWords(roundsTotal, 'mixed')
      }
    } else {
      list = pickWords(roundsTotal, wordLevel)
    }
    setWords(list)
    setRoundIndex(0)
    setScores({ P1: 0, P2: 0 })
    setLog([])
    setP1(freshPlayer())
    setP2(freshPlayer())
    setRoundWinner(null)
    setWinner(null)
    setSecondsLeft(ROUND_SECONDS)
    setPhase('duel')
    document.getElementById('stage')?.scrollIntoView({ behavior: 'smooth' })
  }, [roundsTotal, wordLevel, savedLists])

  useEffect(() => {
    try {
      localStorage.setItem('sign-duel-lists', JSON.stringify(savedLists))
      localStorage.setItem('sign-duel-source', wordLevel)
      localStorage.setItem('sign-duel-prefs', JSON.stringify({ holdMs, assist, mirror, showPads }))
    } catch {
      return
    }
  }, [savedLists, wordLevel, holdMs, assist, mirror, showPads])

  const checkCustomWords = useCallback(() => {
    const { words, errors } = parseCustomWords(customText)
    setCustomErrors(errors)
    setCustomMsg(errors.length === 0 ? `${words.length} clean words ready to save.` : '')
  }, [customText])

  const saveCustomList = useCallback(() => {
    const name = listName.trim().slice(0, 24)
    if (!name) {
      setCustomMsg('Name the list first.')
      return
    }
    const { words, errors } = parseCustomWords(customText)
    setCustomErrors(errors)
    if (errors.length > 0) {
      setCustomMsg('Fix the words above, then save again.')
      return
    }
    if (words.length === 0) {
      setCustomMsg('Type some words first.')
      return
    }
    setSavedLists((prev) => ({ ...prev, [name]: words }))
    setWordLevel(`custom:${name}`)
    setCustomMsg(`Saved ${name} with ${words.length} words and selected it.`)
  }, [listName, customText])

  const deleteCustomList = useCallback((name) => {
    setSavedLists((prev) => {
      const next = { ...prev }
      delete next[name]
      return next
    })
    setWordLevel((cur) => (cur === `custom:${name}` ? 'mixed' : cur))
  }, [])

  const finishRound = useCallback((side) => {
    const s = stateRef.current
    if (s.phase !== 'duel' || finishedRef.current === s.roundIndex) return
    finishedRef.current = s.roundIndex
    setLog((prev) => [...prev, { word: s.words[s.roundIndex], winner: side, at: s.secondsLeft }])
    setRoundWinner(side)
    setScores((prev) => ({ ...prev, [side]: prev[side] + 1 }))
    setPhase('roundEnd')
  }, [])

  const lockLetter = useCallback((side, letter, conf) => {
    const s = stateRef.current
    if (s.phase !== 'duel') return
    const word = s.words[s.roundIndex]
    const me = side === 'P1' ? s.p1 : s.p2
    const need = word[me.locked]
    if (!need || letter !== need) return
    const entry = { ch: letter, conf }
    if (side === 'P1') {
      const locked = me.locked + 1
      setP1({ ...me, locked, history: [...me.history, entry], hold: 0, correctStreak: me.correctStreak + 1 })
      setLiveMsg(`Player 1 locked ${letter}, ${locked} of ${word.length}`)
      if (locked >= word.length) finishRound('P1')
    } else {
      const locked = me.locked + 1
      setP2({ ...me, locked, history: [...me.history, entry], hold: 0, correctStreak: me.correctStreak + 1 })
      setLiveMsg(`Player 2 locked ${letter}, ${locked} of ${word.length}`)
      if (locked >= word.length) finishRound('P2')
    }
  }, [])

  const timeoutRound = useCallback(() => {
    const s = stateRef.current
    const win = s.p1.locked === s.p2.locked ? 'tie' : s.p1.locked > s.p2.locked ? 'P1' : 'P2'
    setLog((prev) => [...prev, { word: s.words[s.roundIndex], winner: win, at: s.secondsLeft }])
    setRoundWinner(win)
    if (win === 'P1' || win === 'P2') setScores((prev) => ({ ...prev, [win]: prev[win] + 1 }))
    setPhase('roundEnd')
  }, [])

  const nextRound = useCallback(() => {
    const s = stateRef.current
    if (s.roundIndex + 1 >= s.words.length) {
      const champ = scores.P1 === scores.P2 ? 'tie' : scores.P1 > scores.P2 ? 'P1' : 'P2'
      setWinner(champ)
      setPhase('matchEnd')
      return
    }
    setRoundIndex(s.roundIndex + 1)
    resetRoundPlayers()
    setPhase('duel')
  }, [scores, resetRoundPlayers])

  const backToSetup = useCallback(() => {
    setPhase('setup')
    setWinner(null)
    setRoundWinner(null)
  }, [])

  // Tab title scoreboard. The duel stays visible from the tab bar.
  // Placed after nextRound: the shortcuts effect below reads it, and
  // effect dependency arrays evaluate during render, so every referenced
  // callback must already be initialized above this point.
  useEffect(() => {
    document.title = phase === 'setup'
      ? 'Sign Duel: two player signing race'
      : `P1 ${scores.P1} - ${scores.P2} P2 · Sign Duel`
  }, [phase, scores])

  // Keyboard shortcuts. Ignored while typing in a field.
  useEffect(() => {
    const onKey = (e) => {
      const t = e.target
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return
      if (e.code === 'Space') {
        e.preventDefault()
        if (phase === 'setup') startDuel()
        else if (phase === 'roundEnd') nextRound()
        else if (phase === 'matchEnd') startDuel()
      } else if (e.key === 'n' || e.key === 'N') {
        if (phase === 'roundEnd') nextRound()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [phase, startDuel, nextRound])

  // Preview loop: draw single stream into two halves
  useEffect(() => {
    let raf = 0
    let frames = 0
    let lastFps = performance.now()
    const draw = () => {
      raf = requestAnimationFrame(draw)
      const v = videoRef.current
      const L = leftRef.current
      const R = rightRef.current
      if (!v || !L || !R) return
      if (v.readyState < 2 || v.videoWidth === 0) return
      const vw = v.videoWidth
      const vh = v.videoHeight
      for (const [canvas, half] of [[L, 0], [R, 1]]) {
        const ctx = canvas.getContext('2d')
        const W = (canvas.width = 480)
        const H = (canvas.height = 360)
        ctx.save()
        if (mirror) {
          ctx.translate(W, 0)
          ctx.scale(-1, 1)
        }
        ctx.drawImage(v, (vw / 2) * half, 0, vw / 2, vh, 0, 0, W, H)
        ctx.restore()
      }
      frames += 1
      const now = performance.now()
      if (now - lastFps > 1000) {
        setFps(Math.round((frames * 1000) / (now - lastFps)))
        frames = 0
        lastFps = now
      }
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [mirror])

  // Prediction loop
  useEffect(() => {
    if (phase !== 'duel') return
    const id = setInterval(() => {
      const s = stateRef.current
      const word = s.words[s.roundIndex]
      if (!word) return
      for (const side of ['P1', 'P2']) {
        const canvas = side === 'P1' ? leftRef.current : rightRef.current
        const me = side === 'P1' ? s.p1 : s.p2
        if (me.locked >= word.length) continue
        const need = word[me.locked]
        const lockAt = s.assist ? 0.5 : 0.7
        let pred
        if (s.camera === 'live' && canvas && canvas.width > 0) {
          pred = recogRef.current.predictFromCanvas(canvas, side, need, s.assist)
        } else {
          pred = { letter: me.pred.letter, confidence: 0 }
        }
        const correct = pred.letter === need && pred.confidence > lockAt
        let hold = me.hold
        if (correct) hold = Math.min(1, hold + TICK_MS / s.holdMs)
        else hold = Math.max(0, hold - TICK_MS / (s.holdMs * 0.6))
        const update = { ...me, pred, hold }
        if (side === 'P1') setP1(update)
        else setP2(update)
        if (hold >= 1) lockLetter(side, need, pred.confidence)
      }
    }, TICK_MS)
    return () => clearInterval(id)
  }, [phase, roundIndex, lockLetter])

  // Round timer
  useEffect(() => {
    if (phase !== 'duel') return
    if (secondsLeft <= 0) {
      timeoutRound()
      return
    }
    const id = setTimeout(() => setSecondsLeft((s) => s - 1), 1000)
    return () => clearTimeout(id)
  }, [phase, secondsLeft, timeoutRound])

  const submitKey = (side, letter) => {
    const clean = letter.toUpperCase()
    if (!/^[A-Z]$/.test(clean)) return
    if (phase !== 'duel') return
    const s = stateRef.current
    const word = s.words[s.roundIndex]
    const me = side === 'P1' ? s.p1 : s.p2
    const need = word[me.locked]
    const pred = { letter: clean, confidence: clean === need ? 0.99 : 0.12 }
    if (side === 'P1') setP1({ ...me, pred, hold: clean === need ? 1 : 0 })
    else setP2({ ...me, pred, hold: clean === need ? 1 : 0 })
    if (clean === need) {
      setTimeout(() => lockLetter(side, clean, 0.99), 180)
    }
  }

  const champLabel = winner === 'tie' ? 'Tied match' : winner === 'P1' ? 'Player 1 takes the match' : winner === 'P2' ? 'Player 2 takes the match' : ''

  return (
    <div className="page">
      <a className="skip" href="#stage">Skip to duel stage</a>
      <header className="top">
        <div className="brand">
          <span className="stamp" aria-hidden="true">SD</span>
          <div>
            <p className="brand-name">Sign Duel</p>
            <p className="brand-sub">One camera, two signers, first to spell it wins</p>
          </div>
        </div>
        <nav aria-label="Sections">
          <a href="#setup">Setup</a>
          <a href="#stage">Stage</a>
          <a href="#guide">Guide</a>
        </nav>
        <p className={`model-pill is-${model.status}`} role="status">
          <span className="dot" aria-hidden="true" />
          {model.status === 'loading' ? 'Loading model' : model.status === 'ready-real' ? 'Live model' : model.status === 'ready-mock' ? 'Placeholder model' : 'Model idle'}
        </p>
      </header>

      <main>
        <section id="setup" className="setup" aria-labelledby="setup-h">
          <div className="setup-copy">
            <h1 id="setup-h">Spell the word with your hands <span className="hl">before the other side does.</span></h1>
            <p className="lede">
              Stand left and right in front of one webcam. The feed splits down the middle.
              Hold each needed letter steady until the ring closes and the letter locks.
            </p>
            <ol className="rules">
              <li><strong>Split.</strong> Player 1 owns the left half, Player 2 owns the right half.</li>
              <li><strong>Hold.</strong> Keep the sign for the glowing letter until the ring fills.</li>
              <li><strong>Finish.</strong> First side to lock every letter takes the round.</li>
            </ol>
            <div className="model-note">
              <h2>Model status</h2>
              <p>{model.detail}</p>
              {model.status === 'ready-real' && model.labels ? <p className="tiny">Model classes: {model.labels.join(' ')}. Game words only use A B C E F I L O U W X Y.</p> : null}
              {model.status === 'ready-real' && model.input ? <p className="tiny">Model input {model.input.shape ? model.input.shape.join('x') : 'unknown'}, pixel range {model.input.norm === 'tm' ? 'minus 1 to 1 (Teachable Machine)' : '0 to 1'}.</p> : null}
              <p className="tiny">TensorFlow.js runs on device. Nothing uploads. Train a 12 sign model on the Teachable Machine website, then link or upload the files here.</p>
            </div>
          </div>

          <form className="panel" onSubmit={(e) => { e.preventDefault(); startDuel() }}>
            <h2>Match setup</h2>
            <div className="field">
              <label htmlFor="rounds">Rounds in match</label>
              <select id="rounds" value={roundsTotal} onChange={(e) => setRoundsTotal(Number(e.target.value))}>
                <option value={3}>3 rounds</option>
                <option value={5}>5 rounds</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="level">Word source</label>
              <select id="level" value={wordLevel} onChange={(e) => setWordLevel(e.target.value)}>
                <option value="mixed">Mixed bag</option>
                <option value="short">Short (3 to 4)</option>
                <option value="medium">Medium (5 to 6)</option>
                <option value="long">Long (6 plus)</option>
                {Object.keys(savedLists).map((n) => (
                  <option key={n} value={`custom:${n}`}>My list: {n} ({savedLists[n].length})</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="customwords">Build your own list (12 signs only: A B C E F I L O U W X Y)</label>
              <textarea id="customwords" rows={3} placeholder="COWBOY, ICEBOX, WOW" value={customText} onChange={(e) => setCustomText(e.target.value)} />
              <div className="row">
                <input type="text" placeholder="List name" aria-label="Custom list name" value={listName} onChange={(e) => setListName(e.target.value)} maxLength={24} />
                <button type="button" className="btn ghost" onClick={checkCustomWords}>Check words</button>
                <button type="button" className="btn ghost" onClick={saveCustomList}>Save list</button>
              </div>
              {customErrors.length > 0 ? (
                <ul className="err" role="alert">
                  {customErrors.map((e, i) => <li key={i}>{e}</li>)}
                </ul>
              ) : null}
              {customMsg ? <p className="tiny" role="status">{customMsg}</p> : null}
              {Object.keys(savedLists).length > 0 ? (
                <div className="saved-lists">
                  {Object.keys(savedLists).map((n) => (
                    <span key={n} className="saved-list">
                      {n} ({savedLists[n].length})
                      <button type="button" className="link-btn" onClick={() => deleteCustomList(n)} aria-label={`Delete list ${n}`}>delete</button>
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
            <div className="field">
              <label htmlFor="hold">Hold to lock: {(holdMs / 1000).toFixed(1)}s</label>
              <input id="hold" type="range" min={500} max={1800} step={100} value={holdMs} onChange={(e) => setHoldMs(Number(e.target.value))} />
              <p className="tiny">Shorter holds suit kids and bright rooms. Longer holds punish shaky guesses.</p>
            </div>
            <div className="checks">
              <label><input type="checkbox" checked={assist} onChange={(e) => setAssist(e.target.checked)} /> Practice assist <span className="tiny">(forgiving lock while you learn)</span></label>
              <label><input type="checkbox" checked={mirror} onChange={(e) => setMirror(e.target.checked)} /> Mirror preview</label>
              <label><input type="checkbox" checked={showPads} onChange={(e) => setShowPads(e.target.checked)} /> Show practice controls</label>
            </div>
            <div className="field">
              <label htmlFor="tmurl">Teachable Machine model URL (optional)</label>
              <div className="row">
                <input id="tmurl" type="url" inputMode="url" placeholder="https://…/model.json" value={customUrl} onChange={(e) => setCustomUrl(e.target.value)} />
                <button type="button" className="btn ghost" onClick={() => loadModel(customUrl)} disabled={model.status === 'loading'}>
                  {model.status === 'loading' ? 'Loading' : 'Load model'}
                </button>
              </div>
              <p className="tiny">Your trained model is filled in and loads on its own. Paste a different Teachable Machine link to override it, or upload files below.</p>
              {model.status === 'loading' && dlProgress !== null ? (
                <div className="dl" role="status" aria-label={`Model download ${Math.round(dlProgress * 100)} percent`}>
                  <span className="dl-track" aria-hidden="true"><span className="dl-fill" style={{ width: `${Math.round(dlProgress * 100)}%` }} /></span>
                  <span className="tiny">{Math.round(dlProgress * 100)}%</span>
                </div>
              ) : null}
              {model.status === 'loading' ? (
                <div className="row">
                  <button type="button" className="btn small ghost" onClick={usePlaceholder}>Stop and use placeholder</button>
                </div>
              ) : null}
            </div>
            <div className="field">
              <label htmlFor="modelfiles">Upload a trained model (from the trainer app)</label>
              <input id="modelfiles" type="file" multiple accept=".json,.bin" onChange={uploadModelFiles} />
              <label><input type="checkbox" checked={uploadIsTM} onChange={(e) => setUploadIsTM(e.target.checked)} /> Files came from Teachable Machine</label>
              <label htmlFor="classorder">Model classes in order, as in your training tool (for example U I C Y A F E B O L X W)</label>
              <input id="classorder" type="text" placeholder="A B C E F I L O U W X Y" value={classOrder} onChange={(e) => setClassOrder(e.target.value)} maxLength={48} />
              <p className="tiny" role="status">{uploadMsg || 'Select the model.json plus its weight files together.'}</p>
            </div>
            <div className="row">
              {camera === 'live'
                ? <button type="button" className="btn ghost" onClick={stopCamera}>Stop camera</button>
                : <button type="button" className="btn ghost" onClick={startCamera} disabled={camera === 'requesting'}>{camera === 'requesting' ? 'Requesting' : 'Start camera'}</button>}
              <button type="submit" className="btn sun">Start duel</button>
            </div>
            <p className="tiny" role="status">{cameraNote} {camera === 'live' ? `Preview at ${fps} fps.` : ''}</p>
          </form>
        </section>

        <Bunting />

        <section id="stage" className="stage" aria-labelledby="stage-h">
          <div className="stage-head">
            <div>
              <h2 id="stage-h"><span className="round-chip">R{Math.min(roundIndex + 1, words.length)}/{words.length}</span>Spell {targetWord}</h2>
              <p className={`tiny duel-clock${phase === 'duel' && secondsLeft <= 10 ? ' clock-low' : ''}`}>Clock: {secondsLeft}s left. First to lock {targetWord.length} letters wins the round.</p>
            </div>
            <div className="score" aria-label={`Score, Player 1 ${scores.P1}, Player 2 ${scores.P2}`}>
              <span className="score-p1">P1 {scores.P1}</span>
              <span className="score-mid" aria-hidden="true" />
              <span className="score-p2">{scores.P2} P2</span>
            </div>
          </div>

          <WordSlots word={targetWord} lockedCount={Math.min(p1.locked, p2.locked)} active={phase === 'duel'} started={p1.locked > 0 || p2.locked > 0} />
          <div className="race" role="img" aria-label={`Race progress. Player 1 has ${p1.locked} of ${targetWord.length}, Player 2 has ${p2.locked} of ${targetWord.length}.`}>
            <div className="race-row rp1">
              <span className="race-who">P1</span>
              <span className="race-track" aria-hidden="true"><span className="race-fill" style={{ width: `${Math.round((p1.locked / targetWord.length) * 100)}%` }} /></span>
              <span className="race-n">{p1.locked}/{targetWord.length}</span>
            </div>
            <div className="race-row rp2">
              <span className="race-who">P2</span>
              <span className="race-track" aria-hidden="true"><span className="race-fill" style={{ width: `${Math.round((p2.locked / targetWord.length) * 100)}%` }} /></span>
              <span className="race-n">{p2.locked}/{targetWord.length}</span>
            </div>
          </div>
          <p className="sr">Target word {targetWord}. Player 1 has {p1.locked}, Player 2 has {p2.locked}.</p>
          <p className="sr" aria-live="polite">{liveMsg}</p>

          <div className="split">
            <article className="pane p1" aria-labelledby="p1-h">
              <div className="pane-top">
                <h3 id="p1-h">Player 1 <span>left half</span></h3>
                <span className="locked-pill">{p1.locked}/{targetWord.length} locked</span>
              </div>
              <div className="view">
                <canvas ref={leftRef} width={480} height={360} role="img" aria-label="Player 1 camera half" />
                <span className="ticks" aria-hidden="true"><i /><i /><i /><i /></span>
                {camera === 'live' && <span className="live-tag" aria-hidden="true"><i />LIVE</span>}
                {camera !== 'live' && <div className="view-empty"><p>No camera half yet</p><button type="button" className="btn ghost" onClick={startCamera}>Start camera</button></div>}
                <span className="side-tag">L</span>
              </div>
              <div className="readout">
                <div className="pred">
                  <span key={p1.pred.letter} className="pred-letter" style={inkFor(p1.pred.letter) ? { background: inkFor(p1.pred.letter), borderColor: inkFor(p1.pred.letter), color: '#fff' } : undefined}>{p1.pred.letter}</span>
                  <div className="pred-meta">
                    <span className="conf-num">{Math.round(p1.pred.confidence * 100)}% confidence</span>
                    <ConfBar value={p1.pred.confidence} />
                    <span className="tiny">Needs {targetWord[p1.locked] || 'done'} next</span>
                    {p1.pred.top3 ? <span className="tiny">also {p1.pred.top3.slice(1).map((t) => `${t.letter} ${Math.round(t.confidence * 100)}%`).join(' · ') || '…'}</span> : null}
                    {camera === 'live' && model.flavor !== 'real' && statusFor(p1.pred) ? <span className="tiny dim">{statusFor(p1.pred)}</span> : null}
                  </div>
                </div>
                <HoldRing progress={p1.hold} color={inkFor(targetWord[p1.locked])} />
              </div>
              <div className="mini-slots" aria-hidden="true">
                {targetWord.split('').map((ch, i) => <span key={i} className={`${i < p1.locked ? 'on' : ''}${phase === 'roundEnd' && roundWinner === 'P1' ? ' wave' : ''}`} style={{ ...(i < p1.locked && inkFor(ch) ? { background: inkFor(ch), borderColor: inkFor(ch) } : null), ...(phase === 'roundEnd' && roundWinner === 'P1' ? { animationDelay: `${i * 60}ms` } : null) }}>{i < p1.locked ? ch : ''}</span>)}
              </div>
              <div className="pane-actions">
                {showPads && <button type="button" className="btn small" onClick={() => targetWord[p1.locked] && submitKey('P1', targetWord[p1.locked])}>Simulate correct sign</button>}
              </div>
              {showPads && <LetterPad label="P1" need={targetWord[p1.locked]} onPick={(l) => submitKey('P1', l)} />}
            </article>

            <div className="divider" aria-hidden="true"><span /><b className="vs">VS</b></div>

            <article className="pane p2" aria-labelledby="p2-h">
              <div className="pane-top">
                <h3 id="p2-h">Player 2 <span>right half</span></h3>
                <span className="locked-pill">{p2.locked}/{targetWord.length} locked</span>
              </div>
              <div className="view">
                <canvas ref={rightRef} width={480} height={360} role="img" aria-label="Player 2 camera half" />
                <span className="ticks" aria-hidden="true"><i /><i /><i /><i /></span>
                {camera === 'live' && <span className="live-tag" aria-hidden="true"><i />LIVE</span>}
                {camera !== 'live' && <div className="view-empty"><p>No camera half yet</p><button type="button" className="btn ghost" onClick={startCamera}>Start camera</button></div>}
                <span className="side-tag">R</span>
              </div>
              <div className="readout">
                <div className="pred">
                  <span key={p2.pred.letter} className="pred-letter" style={inkFor(p2.pred.letter) ? { background: inkFor(p2.pred.letter), borderColor: inkFor(p2.pred.letter), color: '#fff' } : undefined}>{p2.pred.letter}</span>
                  <div className="pred-meta">
                    <span className="conf-num">{Math.round(p2.pred.confidence * 100)}% confidence</span>
                    <ConfBar value={p2.pred.confidence} />
                    <span className="tiny">Needs {targetWord[p2.locked] || 'done'} next</span>
                    {p2.pred.top3 ? <span className="tiny">also {p2.pred.top3.slice(1).map((t) => `${t.letter} ${Math.round(t.confidence * 100)}%`).join(' · ') || '…'}</span> : null}
                    {camera === 'live' && model.flavor !== 'real' && statusFor(p2.pred) ? <span className="tiny dim">{statusFor(p2.pred)}</span> : null}
                  </div>
                </div>
                <HoldRing progress={p2.hold} color={inkFor(targetWord[p2.locked])} />
              </div>
              <div className="mini-slots" aria-hidden="true">
                {targetWord.split('').map((ch, i) => <span key={i} className={`${i < p2.locked ? 'on' : ''}${phase === 'roundEnd' && roundWinner === 'P2' ? ' wave' : ''}`} style={{ ...(i < p2.locked && inkFor(ch) ? { background: inkFor(ch), borderColor: inkFor(ch) } : null), ...(phase === 'roundEnd' && roundWinner === 'P2' ? { animationDelay: `${i * 60}ms` } : null) }}>{i < p2.locked ? ch : ''}</span>)}
              </div>
              <div className="pane-actions">
                {showPads && <button type="button" className="btn small" onClick={() => targetWord[p2.locked] && submitKey('P2', targetWord[p2.locked])}>Simulate correct sign</button>}
              </div>
              {showPads && <LetterPad label="P2" need={targetWord[p2.locked]} onPick={(l) => submitKey('P2', l)} />}
            </article>
          </div>

          <video ref={videoRef} muted playsInline autoPlay width={640} height={360} className="hidden-video" aria-hidden="true" tabIndex={-1} />

          {phase === 'roundEnd' && (
            <div className="overlay" role="dialog" aria-modal="false" aria-labelledby="round-h">
              <div className="card">
                <span className="ticks" aria-hidden="true"><i /><i /><i /><i /></span>
                <Confetti />
                <h3 id="round-h">{roundWinner === 'tie' ? 'Round tied' : roundWinner ? `${roundWinner === 'P1' ? 'Player 1' : 'Player 2'} takes round ${roundIndex + 1}` : 'Round over'}</h3>
                <p>Word was {targetWord}. Score is {scores.P1} to {scores.P2}.</p>
                <div className="row">
                  <button type="button" className="btn ghost" onClick={backToSetup}>Change setup</button>
                  <button type="button" className="btn sun" onClick={nextRound} autoFocus>{roundIndex + 1 >= words.length ? 'See final result' : 'Play next round'}</button>
                </div>
              </div>
            </div>
          )}

          {phase === 'matchEnd' && (
            <div className="overlay" role="dialog" aria-modal="false" aria-labelledby="match-h">
              <div className="card">
                <span className="ticks" aria-hidden="true"><i /><i /><i /><i /></span>
                <Confetti count={40} />
                <h3 id="match-h">{champLabel}</h3>
                <p>Final score {scores.P1} to {scores.P2} across {words.length} rounds.</p>
                <p className="tiny">Played {new Date().toLocaleDateString()}.</p>
                {log.length > 0 && (
                  <ol className="recap">
                    {log.map((r, i) => <li key={i}><span>R{i + 1}</span>{r.word} — {r.winner === 'tie' ? 'tied' : r.winner} takes it · {r.at}s left</li>)}
                  </ol>
                )}
                <div className="row">
                  <button type="button" className="btn ghost" onClick={backToSetup}>Change setup</button>
                  <button type="button" className="btn ghost" onClick={() => window.print()}>Print scorecard</button>
                  <button type="button" className="btn sun" onClick={startDuel} autoFocus>Play again</button>
                </div>
              </div>
              <div className="print-sheet" aria-hidden="true">
                <p className="cut-here">cut here</p>
                <h3>Sign Duel scorecard</h3>
                <p>{words.length} rounds · final score P1 {scores.P1} to P2 {scores.P2}</p>
                <ol>
                  {log.map((r, i) => <li key={i}>Round {i + 1}: {r.word} — {r.winner === 'tie' ? 'tied' : r.winner}, {r.at}s left</li>)}
                </ol>
                <p>One webcam, two signers. Frames never leave the device.</p>
              </div>
            </div>
          )}

          {phase === 'setup' && (
            <p className="tiny center">Press Start duel above to arm the stage. The stage below previews the split live.</p>
          )}
        </section>

        <Bunting />

        <section id="guide" className="guide" aria-labelledby="guide-h">
          <h2 id="guide-h">How to run a fair duel</h2>
          <div className="guide-grid">
            <div>
              <h3>Room setup</h3>
              <p>Put the laptop 2 meters back so both torsos fit. Player 1 stands on the camera left (their right). Keep hands inside your half; crossing the center line feeds the other recognizer.</p>
            </div>
            <div>
              <h3>Signing</h3>
              <p>Shape the sign until the big letter matches the glowing slot, then freeze until the ring closes. Waving never locks. Only a steady, matching hand scores.</p>
            </div>
            <div>
              <h3>Replacing the placeholder</h3>
              <p>Your trained model loads by default, and Match setup lists its classes so you can check the order against the 12 game signs. To swap models, paste a different Teachable Machine share link and choose Load model, or download the files from TM and upload them (keep the Teachable Machine box ticked).</p>
            </div>
          </div>
        </section>
      </main>

      <footer>
        <p>Sign Duel runs fully on device with TensorFlow.js. Placeholder predictions are marked as practice assist.</p>
        <p className="tiny">Set in Archivo and IBM Plex Mono. Printed on pixels.</p>
        <p className="tiny">Keys: Space starts and advances, N plays the next round.</p>
        <p className="tiny">Camera frames never leave this page.</p>
      </footer>
    </div>
  )
}
