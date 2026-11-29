# DESIGN.md — Sign Duel direction (antislop R-37)

Identity: a two player classroom duel, not a tech landing page. Visual language: warm paper scorecard plus ink, like a gym class whiteboard.

Palette (reason in one line each):
- Paper #F6F1E7: warm neutral so long camera sessions feel less harsh than pure white.
- Ink #17201D: near black green for 12+ contrast on paper, keeps text readable in daylight.
- Persimmon #C63D15 (P1): left side stamp, strong enough for large labels on paper.
- Pine #0F6A5E (P2): right side stamp, pairs with persimmon without rainbow noise.
- Sun #F2B705 (attention only): celebration and focus moments, never body text. Reason: one bright accent keeps wins and next moves exciting without a rainbow system.
- Letter inks: one fixed hue per game sign (A red orange through Y purple, full list in words.js). Reason: color codes the 12 signs so slots, tiles, pads, and the hold ring echo the same letter at a glance. The glyph is always present, so color never works alone.

Texture (reason in one line each):
- Hard offset shadows (4px 4px 0 ink): sticker scorecard feel, playful and tactile, distinct from soft AI blur shadows.
- Sticker tilts (stamp, score strip, headline marker): hand placed energy, kept to 1 degree so text stays readable.
- Confetti on wins: falling squares in system colors only, silent under reduced motion.

Typography:
- Display: "Archivo", 700-800, condensed grotesk. Reason: poster like duel scores, distinct from default Inter.
- Mono: "IBM Plex Mono" for predictions and scores. Reason: tabular figures keep confidence % from jittering layout.

Dials: ENERGY 2 / RHYTHM 2 / MOTION 1.
- ENERGY 2: the duel stage shouts, the setup rail stays quiet.
- RHYTHM 2: setup is a calm form, duel is an asymmetric split stage, results are a centered card. Three distinct compositions, no repeated card grid.
- MOTION 1: hover states plus the hold ring only. No scroll reveals. Honors prefers-reduced-motion.

Motif: the center split line. It appears once in the stage divider, once in the score strip, nowhere else. One focal point per screen: the stage during duel.
Sections never repeat a composition: setup is copy plus form, the stage is a split arena with a race strip, the guide is one wide card plus two stacked (room setup gets the big card because fair framing decides most duels).

What we refuse: gradients, glass panels, bento grids, logo bars, testimonials, fake stats, FAQ, em dashes, generic CTAs.
