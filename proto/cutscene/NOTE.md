# Mythic cutscene sample: "Ukenagashi"

One authored S-tier exchange, built to test whether hand-placed poses and deliberate timing fix the floating-puppet symptoms. It is standalone: the game, the lab and `proto/engine.js` are untouched.

- **Play it:** `npm run dev`, then http://localhost:8790/proto/cutscene/index.html. Space replays, M toggles motion only, S toggles ½×, the arrow keys step frames, and Pose board shows every drawing. `?f=41&mode=motion` opens on a single frame.
- **Comparison:** `export/comparison.mp4` runs four labelled clips: Current (gameplay footage), New direction, Motion only, and Motion only at half speed. The new direction and motion-only passes are also exported on their own as MP4s.
- **Re-export:** with the dev server running, `python3 tools/cutscene-export.py all proto/cutscene/export`. It needs ffmpeg with libx264 and Python Playwright.

## Method
- **Rig with hand-posed keys** (`scene.js`). Each key is one drawing: the hip, torso lean and head; both feet in world coordinates; both hands relative to the hip; and the weapon angle as its own channel.
  - Limbs are solved with two-bone IK (`rig.js`).
  - A foot that keeps its x between keys is planted, so it cannot slide.
  - `FFCut.check()` flags any key whose foot or hand can't reach its mark. It currently reports none.
- **Stepped exposure, no easing.** `SHEET` lists `[frame, key]` at 24 fps. A drawing holds until the next entry, and nothing is interpolated.
  - Fast actions get one-frame smear drawings.
  - Weight comes from hold lengths: stomp plants hold 3 frames, the club hangs for 6.
  - Hit-stops are authored holds (3 frames on the clash, 6 on the cut), so they survive in the motion-only pass.
- **Two presentations, one dataset.**
  - Motion only: flat value shapes, a locked camera, no effects, no sound.
  - New direction: the shrine arena, ink-on-paper art, held camera cuts (never drifting moves), the Mythic negative world and vermilion sun, two impact frames, one damage number, and synthesized sound fired on its frame.
  - Cloth, particles and shake run in a fixed-step sim from frame 0, so every frame renders the same way each time.
- **Reusable output.**
  - `export/fighters/NNN.png`: transparent 960×540 frames of the fighters and props, with the locked camera.
  - `export/timing.json`: for each frame, the key on screen and whether it falls in a hit-stop.
  - `export/board.png`: the pose board.

## Beats (24 fps, 94 frames, 3.9 s)
| Frames | Oni | Hero |
|---|---|---|
| 0–5 | Guard, club on shoulder | Iai stance, hand on hilt |
| 6–18 | Charges with two stomps, each planted and held 3f | Still. Grips at f16 |
| 19–26 | Winds up. The club hangs at the top for 6f and trembles | Sinks (anticipation) |
| 27–28 | Swing (smear), stepping in | Draws upward into an overhead "roof" guard |
| **29–31** | **Club hits the blade (3f hit-stop)** | **Knees buckle, cracks under both feet** |
| 32–35 | The club slides off the blade tip and slams the ground | Sheds the blow. The blade follows it down |
| 36–40 | Straightens up, hauling on the club | Brings the back foot up, raises the blade, steps onto the club head, cut smear |
| **41–46** | **The blade enters the neck and shoulder (6f hit-stop, 2 impact frames)** | **Kesa cut. One damage number at f43** |
| 47–58 | Driven to his knees (held 4f), falls, lands, bounces, settles face down | Follows through, steps back, zanshin |
| 57–93 | Still | Chiburi, noto, click at f69, stands, head turn at f80. Title at f71 |

Contact is always body or blade on body. No streak crosses the contact point, the hero stays inside the frame with margin, there is one number, and the scene ends on the defeated Oni and the hero's victory beat.

## Limits and what is unverified
- I judged the timing from filmstrips, single frames and the pose board, not by watching it in real time. Judge feel at 1× from the MP4 or the replay page.
- "Current" is gameplay footage, centre-cropped to 16:9 from the 4 Dec recording, because the lab has no effects-off export. Fighter scale is close but not exact. The export script reads that recording from `~/Desktop`; set `CURRENT_SRC` to point it elsewhere.
- The art is code-drawn and simplified. The fallen Oni reads as a mass rather than an anatomical pose. Display fonts load from Google Fonts, so exporting needs a network connection.
