"""Re-record the cutscene soundtracks (cut/snd/*.mp3) from each page's score.

Each cut page renders its soundtrack offline (window.__renderAudio); this script grabs that PCM in a headless
browser and encodes it with a light master:
  - high-pass at 45 Hz and a gentle bass shelf, so impacts knock instead of rumbling (no sub-bass boom),
  - trimmed to the file's current length (the game drives each clip's clock from the audio), with a short fade-in
    and a soft fade-out so nothing starts or stops with a click.

  python3 -m http.server 8765 &   then   python3 tools/record-sounds.py [ids...]
Give id=secs (e.g. a=18.5) to set a new length when a clip's timing has grown or shrunk.
Needs Playwright and ffmpeg. Set CHROME to a Chromium binary if Playwright's default isn't installed.
"""
import base64, os, subprocess, sys, tempfile
from playwright.sync_api import sync_playwright

BASE = os.environ.get('BASE', 'http://localhost:8765')
SND = os.path.join(os.path.dirname(__file__), '..', 'cut', 'snd')
# file -> (page, rival kind for the K.O. scene)
CLIPS = {i: (i, None) for i in ['a', 'b', 'b2', 'c', 'd', 'd2', 'e', 'e2', 'i', 's', 'x']}
CLIPS.update({'k': ('k', 'oni'), 'k_oni': ('k', 'oni'), 'k_warden': ('k', 'warden'), 'k_hollow': ('k', 'hollow')})
MASTER = 'highpass=f=45:poles=2,bass=g=-4:f=110:w=0.9'
# clips whose opening should swell in rather than start on an edge (seconds)
FADE_IN = {'a': .5, 's': .6, 'd': .35}


def duration(path):
    return float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path]).decode())


def main(ids):
    tmp = tempfile.mkdtemp()
    with sync_playwright() as pw:
        kw = {'executable_path': os.environ['CHROME']} if os.environ.get('CHROME') else {}
        b = pw.chromium.launch(**kw)
        for arg in ids:
            n, _, want = arg.partition('=')
            page_id, kind = CLIPS[n]
            out = os.path.join(SND, n + '.mp3')
            secs = float(want) if want else duration(out)
            pg = b.new_page()
            pg.goto(f'{BASE}/cut/{page_id}.html')
            pg.wait_for_function('typeof window.__renderAudio === "function"')
            pcm = base64.b64decode(pg.evaluate(f'window.__renderAudio({kind!r})' if kind else 'window.__renderAudio()'))
            pg.close()
            raw = os.path.join(tmp, n + '.pcm')
            open(raw, 'wb').write(pcm)
            af = f'{MASTER},atrim=0:{secs},afade=t=in:d={FADE_IN.get(n, .006)}:curve=qsin,afade=t=out:st={secs - 0.3:.3f}:d=0.3'
            subprocess.check_call(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', '44100', '-ac', '2', '-i', raw,
                                   '-af', af, '-codec:a', 'libmp3lame', '-b:a', '128k', out])
            print(n, f'{duration(out):.2f}s')
        b.close()


if __name__ == '__main__':
    main(sys.argv[1:] or list(CLIPS))
