# Final Form prototype, iteration 2: review of the 4 Dec recording

Source: `Screen Recording 2026-12-04 at 12.38.47 PM.mov` (63 s, one full practice run). I watched it as frames: one per second for the whole run, and five per second around the Mythic, the counter and the K.O. I can't hear audio this way, so sound is not judged here. No code was changed for this review.

**What happens in the run:**

| Time | Round | What happens |
|---|---|---|
| 0–2 s | | Title screen |
| 8–14 s | 1 | **Mythic** K.O., then the next Oni enters |
| 18–20 s | 2 | Uncommon kick, then a counter |
| 24–26 s | 3 | Common jab, then a counter |
| 31–33 s | 4 | Epic serpent |
| 38–40 s | 5 | Common jab, then a counter |
| 46–48 s | 6 | Legendary |
| 54–57 s | 7 | Uncommon kick that K.O.s the rival, then a new Oni enters |
| 60 s | | Results: 315 points, Gold |

## Overall: 6.7 / 10 (the brief rated the previous version 6.2)

Scored with the brief's weights:

| Area | Weight | Score | In one line |
|---|---|---|---|
| Art direction and composition | 25% | 7.5 | A coherent, atmospheric ink shrine with real depth. Parts of it are empty or muddy. |
| Character art and physical animation | 25% | 6.0 | Two strong, distinct silhouettes. The hero is a black blob at play size, and some motion still floats, clips or teleports. |
| Combat feel and rarity payoff | 20% | 7.0 | The escalation from Common to Mythic is clear and satisfying. The K.O. is the weakest beat, and Epic and Legendary feel alike. |
| UX and readability | 15% | 6.0 | The HUD finally looks like a game. It is too small on a wide screen, and the answer panel is cut off in the recording. |
| Performance | 15% | 7.0* | No visible hitches. *Frame pacing can't be judged from sampled frames.* |

It now reads as a game rather than a website. The step up from 6.2 comes mostly from the arena, the HUD and the rarity escalation. To reach 8 or more, the K.O., the idle screen and the hero's design need to be at the level of the rare attacks.

---

## What works

- **Arena (all idle frames, e.g. 29 s).**
  - The torii frames the duel and the lanterns glow warmly.
  - Layered ridges, the pagoda and the mist give real depth.
  - The paper palette makes colour feel earned, so the first red, blue or gold hit lands.
- **Silhouettes.**
  - The Oni reads instantly: horns, mane, pelt pattern, studded club.
  - The hero's red scarf is the right single accent, and it moves the whole time.
- **Rarity escalation is legible without reading the label:**
  - Jab: a fast dash with speed lines (24 s).
  - Kick: a blue crescent (18.4 s).
  - Serpent: a large violet glyph and ring (31–32 s).
  - Legendary: letterbox and a gold ensō (46–47 s).
  - Mythic: the world turns negative (8.4–11 s).
- **The counter is telegraphed.** The Oni raises the club overhead (19.6 s) before it lands (19.8 s). You can see it coming.
- **HUD.**
  - Portraits, segmented bars and the centre timer ring finally read as a fighting game.
  - Each callout carries its tier icon.
- **Results (60–62 s).** The score counts up and the Gold stamp lands. It feels like a payoff rather than a form.

## What it lacks, most important first

### 1. Visible bugs and regressions (cheap to fix, high impact)
- **Damage numbers render in Times New Roman.** Look at "200", "25", "−10" and "75". The canvas still asks for Shippori Mincho, but iteration 2 removed that font from the page, so the browser falls back to Times. This is the single most "unfinished" thing on screen. Use Dela Gothic One for the numbers, or load the brush font again.
- **A new rival spawns after the last round (56.4 s).** The game is over, yet a fresh Oni drops in and the results screen shows a full 200-HP bar. Round 7 should end on the K.O. and the win.
- **The K.O. title arrives before the K.O. (54.6 s).** "K.O." stamps while the Oni is still standing. Then the old Oni dissolves while the new one is already landing (56.2–56.4 s), so the two overlap.
- **The club passes through the hero** during the counter (20.0–20.2 s).
- **Debug-looking shapes:**
  - A thin grey ellipse on the ground under counters and landings (20.0 s, 56.6 s) reads as a selection circle, not as dust.
  - The blue ring around the "25" (18.4 s) looks like a UI target.
- **The Mythic "200" is drawn twice,** with an offset ghost behind it (10.4–11.0 s).
- **The answer panel is cut off at the bottom of the recording.** Only half the question line shows, and the input never does. If that is only the recording area, ignore this. If it is what you saw on screen, it is the most serious UX bug in the build and needs checking at that window size.

### 2. The idle screen is half the game, and it is nearly static
About 30 of the 63 seconds are the question screen (3–7 s, 15–17 s, 21–23 s, 27–30 s, 33–37 s, 41–45 s, 49–53 s). In those frames only the scarf moves. The "last 8 seconds" tension never appears, because the player answered in 2–4 seconds every round. Ideas:
- **Breathing and weight shifts for both fighters.** The Oni should roll its shoulders, re-grip the club and drag it a step. The hero should adjust their footing and touch the hilt.
- **React to typing.**
  - The hero's hand moves toward the hilt as letters go in.
  - The Oni's head tracks the hero.
  - A wrong guess already gets a roar. A correct submit could get a half-beat of anticipation.
- **Ambient events in the world:** a lantern gust, a bird leaving the torii, mist rolling across the dais. One small event every few seconds keeps the frame alive without stealing focus.
- **Start the pressure earlier** (for example from 15 s), or show it from round 1 with something the player sees within 3 seconds.

### 3. The hero doesn't hold up at play size
- **At normal zoom the hero reads as a black blob** (29 s). The hakama, haori and wraps were drawn but are lost. The hero needs a **two-value design**, the way the Oni has its bone pelt and bracers:
  - a lighter haori or under-layer,
  - a bone face mask or headband,
  - pale forearm wraps big enough to read.
- **The fighters are small and far apart on a wide screen.** They fill about 40% of the frame height, and the middle third is empty paper. Frame them tighter on wide windows, so the camera adapts to the aspect ratio, and bring the resting stances closer.
- **Floaty or teleporting motion still shows:**
  - The hop home holds a tucked pose in mid-air (18.8–19.0 s) and reads as floating. Give it a shorter airtime and a landing squash.
  - The Mythic dash goes from the left side to past the Oni between two sampled frames (9.4–9.8 s) with no smear or afterimage that survives.
  - The post-Mythic backflip arcs over the whole torii (12.0–12.2 s), which is far bigger than the body could jump.

### 4. The K.O. is the weakest beat in the game
**What happens now (54.0–56.2 s):**
1. An ordinary kick lands.
2. "K.O." appears at once.
3. The Oni barely sinks.
4. The Oni dissolves into a column of round black dots.

The dots read as pixel noise, not ink. Defeating a rival should feel bigger than an Epic hit, whatever tier finished it.

**Proposal: a finisher layer on any hit that brings HP to 0:**
- the last frame freezes and slows (0.3–0.5 s),
- the Oni falls in two beats (knees, then face-down) with a dust burst,
- the hero exhales and sheathes,
- then "K.O." stamps on the silence,
- then an ink-brush dissolve (strokes and splatter, not circles).

### 5. The Mythic is spectacular but muddy (7.6–12.6 s)
- **The negative world is low-contrast grey and brown** (8.6–10.2 s). It doesn't read as an inverted sumi world. It wants near-black ground, bone-white figures, and the vermilion sun big and central as the focal point.
- **The pink wash on the eye close-up** (8.0 s) and **the cyan impact frame** (9.6 s) bring in colours that aren't part of the palette.
- **The camera crops both fighters at the bottom edge** for most of the sequence (9.0–11.0 s).
- **"Final Form" stamps over action that is still running** (the hero flipping behind the title at 12.0–12.2 s). The title should land on a held tableau, with the Oni down and the hero still, and nothing else moving.

### 6. Epic and Legendary share a template
Both play as a camera push, a big coloured glyph, then a number. Give Legendary its own staging, for example:
- a vertical, top-down composition,
- a held sky beat before the drop,
- the ensō drawn stroke by stroke rather than appearing,
- a held silhouette against gold.

That way the jump from Epic to Legendary feels as large as the jump from Common to Epic.

### 7. The counters get repetitive
Commons and Uncommons nearly always earn a counter: 3 of 7 rounds in this run, each ending in the same overhead club blow. Suggestions:
- Give the Oni **two or three counter variants:** a sweep, a shoulder charge, a ground slam.
- Have the hero **react by damage taken:** a guard block at −10, knocked off their feet at −20.

### 8. HUD and readability on wide screens
- **Text is too small for a full-width window.** The names, the HP numbers, "145 pts" and the round pips are small (29 s). The HUD is sized in pixels capped for a laptop, so scale it with the viewport height.
- **The callout is the same small tag for a Jab and for Final Form.** Scale its size and hold time with rarity.
- **The pine bough collides with the rival's portrait** in the top-right corner.
- **The floor stains read as red smears or blood** by mid-run (from 15 s onward). Use ink-coloured stains, and let them fade between rounds so the floor doesn't fill up.

### 9. Results
- There is no victory moment for the hero. The **win** pose isn't readable at this scale. Hold a beat with the hero sheathing and the defeated Oni kneeling or gone, and frame them tighter.
- Hide or dim the rival's HP bar on the results screen.

---

## Suggested order for the next pass
1. Fix the bugs in §1. They are mostly small and remove the most "unfinished" signals.
2. Build the K.O. finisher (§4) and stop the extra rival spawning after the final round.
3. Give the hero a two-value redesign and frame the fighters for the aspect ratio (§3).
4. Bring the idle screen to life (§2).
5. Clean up the Mythic (§5), then separate Epic from Legendary (§6) and add counter variety (§7).
6. Scale the HUD and callouts (§8), then the results victory beat (§9).

Doing 1–4 should take the build to roughly 7.5–8.

## What this review couldn't judge
- Sound. I can't hear the recording.
- True frame pacing. Sampling at 1–5 fps hides dropped frames.
- Whether the cut-off answer panel was the real screen or only the recording area.
