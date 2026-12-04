"""Export the Mythic cutscene (proto/cutscene/) to frames, audio and a labelled comparison MP4.

Usage (dev server running: npm run dev):
  python3 tools/cutscene-export.py board  OUT_DIR           pose board + reach warnings
  python3 tools/cutscene-export.py frames OUT_DIR [f ...]   styled + motion PNGs for chosen frames
  python3 tools/cutscene-export.py all    OUT_DIR           everything below, then the MP4s

`all` writes: styled/, motion/, fighters/ (transparent, 24 fps), timing.json, audio.wav, label PNGs,
new-direction.mp4, motion-only.mp4 and comparison.mp4. The 'Current' clip is cut from the 4 Dec gameplay recording
(override with CURRENT_SRC=path, CURRENT_START=seconds). Needs ffmpeg with libx264 and Python Playwright.
"""
import base64, glob, json, os, subprocess, sys
from playwright.sync_api import sync_playwright

URL = os.environ.get('CUT_URL', 'http://localhost:8790/proto/cutscene/index.html')
CHROME = os.environ.get('CHROME')


def page_of(p):
    b = p.chromium.launch(executable_path=CHROME) if CHROME else p.chromium.launch()
    pg = b.new_page(viewport={'width': 1200, 'height': 900})
    pg.on('console', lambda m: print('  [page]', m.text) if m.type in ('warning', 'error') else None)
    pg.goto(URL); pg.wait_for_function('window.FFCut && document.fonts.status === "loaded"')
    pg.evaluate('document.fonts.load(\'52px "Dela Gothic One"\')')
    return b, pg


def shot(pg, js):
    return base64.b64decode(pg.evaluate(js).split(',')[1])


def grab(pg, fn, f, transparent=False):
    return shot(pg, f"""(() => {{ const c = document.createElement('canvas'); c.width = 960; c.height = 540;
      FFCut.{fn}(c.getContext('2d'), {f}); return c.toDataURL('image/png'); }})()""")


def label(pg, text, sub):
    # a caption strip burned into the comparison, drawn by the browser so the game's display font is used
    return shot(pg, f"""(() => {{ const c = document.createElement('canvas'); c.width = 960; c.height = 540; const x = c.getContext('2d');
      x.fillStyle = 'rgba(13,11,9,.82)'; x.fillRect(0, 0, 960, 30); x.fillStyle = '#d23a2a'; x.fillRect(0, 0, 6, 30);
      x.font = '17px "Dela Gothic One"'; x.fillStyle = '#f4ecdc'; x.textBaseline = 'middle'; x.fillText({json.dumps(text)}, 16, 16);
      const w = x.measureText({json.dumps(text)}).width; x.font = '500 13px "Zen Kaku Gothic New", system-ui'; x.fillStyle = 'rgba(244,236,220,.7)';
      x.fillText({json.dumps(sub)}, 30 + w, 16); return c.toDataURL('image/png'); }})()""")


def write(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as fh: fh.write(data)


def ff(*args):
    subprocess.run(['ffmpeg', '-y', '-hide_banner', '-loglevel', 'error', *args], check=True)


def main():
    cmd, out = sys.argv[1], os.path.abspath(sys.argv[2])
    with sync_playwright() as p:
        b, pg = page_of(p)
        warn = pg.evaluate('FFCut.check()')
        print('reach warnings:', warn or 'none')
        n = pg.evaluate('FFCut.N')
        if cmd == 'board':
            write(f'{out}/board.png', shot(pg, "(() => { const c = document.createElement('canvas'); FFCut.board(c.getContext('2d')); return c.toDataURL('image/png'); })()"))
        elif cmd == 'frames':
            for f in [int(x) for x in sys.argv[3:]]:
                write(f'{out}/styled-{f:02d}.png', grab(pg, 'drawStyled', f)); write(f'{out}/motion-{f:02d}.png', grab(pg, 'drawMotion', f))
        elif cmd == 'all':
            for f in range(n):
                write(f'{out}/styled/{f:03d}.png', grab(pg, 'drawStyled', f))
                write(f'{out}/motion/{f:03d}.png', grab(pg, 'drawMotion', f))
                write(f'{out}/fighters/{f:03d}.png', grab(pg, 'drawFighters', f))
            write(f'{out}/board.png', shot(pg, "(() => { const c = document.createElement('canvas'); FFCut.board(c.getContext('2d')); return c.toDataURL('image/png'); })()"))
            with open(f'{out}/timing.json', 'w') as fh:
                json.dump({'fps': 24, 'frames': pg.evaluate('FFCut.timing()'), 'note': 'fighters/NNN.png are transparent 960x540 frames, one per 1/24 s; each frame names the authored key on screen and whether it is inside a hit-stop.'}, fh, indent=1)
            write(f'{out}/audio.wav', base64.b64decode(pg.evaluate('FFCut.renderAudio()')))
            labels = {'current': ('Current', 'gameplay footage, Mythic, 4 Dec recording'), 'new': ('New direction', 'authored keys, styled'),
                      'motion': ('Motion only', 'same keys and timing, locked camera, no effects'), 'half': ('Motion only, half speed', 'readability check')}
            for k, (t, s) in labels.items(): write(f'{out}/label-{k}.png', label(pg, t, s))
        b.close()
    if cmd != 'all': return
    enc = ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '16', '-r', '24']
    ff('-framerate', '24', '-i', f'{out}/styled/%03d.png', '-i', f'{out}/audio.wav', '-af', 'apad', '-shortest', *enc, '-c:a', 'aac', '-b:a', '192k', f'{out}/new-direction.mp4')
    ff('-framerate', '24', '-i', f'{out}/motion/%03d.png', *enc, f'{out}/motion-only.mp4')
    # comparison: Current, New direction, Motion only, Motion only at half speed; each with its caption, one second of black between
    src = os.environ.get('CURRENT_SRC') or (glob.glob(os.path.expanduser('~/Desktop/Screen Recording 2026-12-04 at 12.38.47*.mov')) or [None])[0]
    start = os.environ.get('CURRENT_START', '7.6')
    crop = os.environ.get('CURRENT_CROP', 'min(iw\,ih*16/9):min(ih\,iw*9/16)')   # centre 16:9; the game fills the recorded window
    parts = []
    if src:
        vf = (f'crop={crop},' if crop else '') + 'scale=960:540:force_original_aspect_ratio=decrease,pad=960:540:(ow-iw)/2:(oh-ih)/2,fps=24'
        ff('-ss', start, '-t', '6.2', '-i', src, '-i', f'{out}/label-current.png', '-filter_complex', f'[0:v]{vf}[v];[v][1:v]overlay=0:0', '-an', *enc, f'{out}/_c.mp4')
        parts.append(('_c.mp4', False))
    ff('-i', f'{out}/new-direction.mp4', '-i', f'{out}/label-new.png', '-filter_complex', '[0:v][1:v]overlay=0:0', '-c:a', 'copy', *enc, f'{out}/_n.mp4'); parts.append(('_n.mp4', True))
    ff('-i', f'{out}/motion-only.mp4', '-i', f'{out}/label-motion.png', '-filter_complex', '[0:v][1:v]overlay=0:0', *enc, f'{out}/_m.mp4'); parts.append(('_m.mp4', False))
    ff('-i', f'{out}/motion-only.mp4', '-i', f'{out}/label-half.png', '-filter_complex', '[0:v]setpts=2*PTS[v];[v][1:v]overlay=0:0', *enc, f'{out}/_h.mp4'); parts.append(('_h.mp4', False))
    ff('-f', 'lavfi', '-i', 'color=c=black:s=960x540:r=24:d=0.7', *enc, f'{out}/_gap.mp4')
    # concat: give every clip a stereo track (silence where it has none) so the streams line up
    seq = []
    for name, has_audio in parts: seq += [(name, has_audio), ('_gap.mp4', False)]
    seg = []
    for i, (name, has_audio) in enumerate(seq[:-1]):
        o = f'{out}/_s{i}.mp4'
        if has_audio: ff('-i', f'{out}/{name}', '-c:v', 'copy', '-c:a', 'aac', '-ar', '44100', '-ac', '2', o)
        else: ff('-i', f'{out}/{name}', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo', '-shortest', '-c:v', 'copy', '-c:a', 'aac', '-ar', '44100', '-ac', '2', o)
        seg.append(o)
    with open(f'{out}/_list.txt', 'w') as fh: fh.writelines(f"file '{s}'\n" for s in seg)
    ff('-f', 'concat', '-safe', '0', '-i', f'{out}/_list.txt', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '16', '-r', '24', '-c:a', 'aac', '-b:a', '192k', f'{out}/comparison.mp4')
    for f in glob.glob(f'{out}/_*'): os.remove(f)
    print('wrote', f'{out}/comparison.mp4')


if __name__ == '__main__':
    main()
