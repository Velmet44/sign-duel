# Sign Duel

Two player sign language typing duel. One webcam splits vertically: left half is Player 1, right half is Player 2. Hold each needed letter steady to lock it. First side to spell the word takes the round.

## Train your own model

The game uses only the 12 signs A B C E F I L O U W X Y. Train an image classifier for exactly those classes, in that order, on the Teachable Machine website:

1. Create 12 classes named after the signs.
2. Export TensorFlow.js format and host the files, or download them.
3. In Match setup, paste the share link and choose Load model, or upload the `model.json` plus weights (enter your class order if it differs from A B C E F I L O U W X Y).
4. Match setup lists the loaded classes so you can check the order before playing.

## Run

```bash
npm install
npm run dev
```

Open http://localhost:5173

## How it works

- Single `getUserMedia` stream renders to a hidden video element.
- Each animation frame crops the left and right halves into two canvases (`App.jsx` preview loop).
- Every 180ms `SignRecognizer.predictFromCanvas` runs per half. The placeholder reads hand shape with plain pixel code; a real model runs through TensorFlow.js with Teachable Machine normalization when detected.
- Hold logic: matching the needed letter above the lock threshold (0.5 with Practice assist, 0.7 without) fills the ring. At 100 percent the letter locks. A majority vote steadies the placeholder; real models report instantly with top 3 diagnostics.
- Keyboard pads and Simulate buttons give a full fallback path with no camera.

## Replace the placeholder model

1. Train a 12 sign fingerspelling image model (Teachable Machine works).
2. Export TensorFlow.js format, copy `model.json` plus weight bins into `public/model/`.
3. Or paste the hosted link in Match setup and choose Load model. The share page URL works, `model.json` gets added on its own.
4. `SignRecognizer.load()` picks the real layers or graph model when fetch succeeds, otherwise keeps the clearly labeled placeholder.

## Design

See `DESIGN.md`. Dials ENERGY 2 / RHYTHM 2 / MOTION 1. Palette is paper, ink, persimmon (P1), pine (P2) with written reasons per decision.
