"""TicketRebel video pipeline (runs daily on GitHub Actions).

1. Fetch today's video-script drafts from the TicketRebel Worker.
2. Voice each script with ElevenLabs (with per-character timestamps).
3. Render a 1080x1920 video: scene templates + word-timed captions.
4. Upload the MP4 back to the Worker, which emails it to the founder.

Env: SITE_URL, ADMIN_TOKEN, ELEVENLABS_API_KEY, ELEVENLABS_VOICE_ID,
     optional ELEVENLABS_MODEL, ELEVENLABS_BASE_URL, ONLY_ID, DRY_RUN.
"""
import base64, json, os, re, subprocess, sys, tempfile, traceback, urllib.error, urllib.parse, urllib.request, uuid
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
FONT = lambda name: os.path.join(HERE, "fonts", name)
BLACK, BOLD, MED, SYMBOL = FONT("InterDisplay-Black.otf"), FONT("InterDisplay-Bold.otf"), FONT("InterDisplay-Medium.otf"), FONT("DejaVuSans-Bold.ttf")
W, H, FPS, TAIL = 1080, 1920, 30, 0.8
YEL, INK, RED, GREEN, BLUE, WHITE, MUTED, GREY = (255, 210, 63), (17, 17, 17), (215, 38, 61), (27, 138, 90), (35, 87, 168), (255, 255, 255), (90, 90, 90), (200, 200, 200)
COLORS = {"red": RED, "blue": BLUE, "green": GREEN, "ink": INK}
_fonts = {}
def F(path, size):
    key = (path, int(size))
    if key not in _fonts: _fonts[key] = ImageFont.truetype(path, int(size))
    return _fonts[key]

# ------------------------------------------------------------------ HTTP
SITE = os.environ.get("SITE_URL", "https://ticketrebel.co.uk").rstrip("/")
def http(method, url, headers=None, body=None, timeout=180):
    req = urllib.request.Request(url, data=body, method=method, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.read()
    except urllib.error.HTTPError as e:
        detail = e.read().decode("utf-8", "replace")[:400]
        host = urllib.parse.urlparse(url).netloc
        raise RuntimeError(f"HTTP {e.code} from {host}: {detail}") from None

def admin_headers(extra=None):
    h = {"authorization": f"Bearer {os.environ['ADMIN_TOKEN']}", "user-agent": "ticketrebel-video/1"}
    h.update(extra or {}); return h

def fetch_queue():
    return json.loads(http("GET", f"{SITE}/api/admin/video-queue", admin_headers()))["items"]

def report(item_id, status, note="", video_path=None):
    boundary = uuid.uuid4().hex
    parts = []
    for k, v in (("id", str(item_id)), ("status", status), ("note", note[:500])):
        parts.append(f"--{boundary}\r\nContent-Disposition: form-data; name=\"{k}\"\r\n\r\n{v}\r\n".encode())
    if video_path:
        data = open(video_path, "rb").read()
        parts.append(f"--{boundary}\r\nContent-Disposition: form-data; name=\"video\"; filename=\"{os.path.basename(video_path)}\"\r\nContent-Type: video/mp4\r\n\r\n".encode() + data + b"\r\n")
    parts.append(f"--{boundary}--\r\n".encode())
    return json.loads(http("POST", f"{SITE}/api/admin/video-done", admin_headers({"content-type": f"multipart/form-data; boundary={boundary}"}), b"".join(parts)))

# ------------------------------------------------------------------ voice
def tts(text):
    base = os.environ.get("ELEVENLABS_BASE_URL", "https://api.elevenlabs.io").rstrip("/")
    url = f"{base}/v1/text-to-speech/{os.environ['ELEVENLABS_VOICE_ID']}/with-timestamps?output_format=mp3_44100_128"
    body = json.dumps({"text": text, "model_id": os.environ.get("ELEVENLABS_MODEL") or "eleven_multilingual_v2",
                       "voice_settings": {"stability": 0.5, "similarity_boost": 0.75}}).encode()
    out = json.loads(http("POST", url, {"xi-api-key": os.environ["ELEVENLABS_API_KEY"], "content-type": "application/json"}, body, timeout=300))
    return base64.b64decode(out["audio_base64"]), out.get("alignment") or out.get("normalized_alignment")

def audio_duration(path):
    return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path], capture_output=True, text=True, check=True).stdout.strip())

def word_timings(text, alignment, duration):
    """[(word, start, end)] using ElevenLabs character timestamps; proportional fallback."""
    words = [(m.group(), m.start(), m.end()) for m in re.finditer(r"\S+", text)]
    chars = (alignment or {}).get("characters") or []
    if alignment and "".join(chars) == text:
        st, en = alignment["character_start_times_seconds"], alignment["character_end_times_seconds"]
        return [(w, st[a], en[b - 1]) for w, a, b in words]
    total = sum(len(w) + 2 for w, _, _ in words); t = 0.0; out = []
    for w, _, _ in words:
        d = duration * (len(w) + 2) / total; out.append((w, t, t + d)); t += d
    return out

def sentence_index_per_word(text):
    """Sentence number of each word (split after . ? !)."""
    idx, out = 0, []
    for m in re.finditer(r"\S+", text):
        out.append(idx)
        if re.search(r"[.?!][\"')\]]*$", m.group()): idx += 1
    return out

def caption_events(words, sent_of_word, end_time, max_chars=16, max_words=4):
    groups, cur = [], []
    for i, (w, a, b) in enumerate(words):
        if cur and (sent_of_word[i] != sent_of_word[cur[0]] or len(" ".join(words[j][0] for j in cur + [i])) > max_chars or len(cur) >= max_words):
            groups.append(cur); cur = []
        cur.append(i)
    if cur: groups.append(cur)
    ev = [[words[g[0]][1], words[g[-1]][2], " ".join(words[j][0] for j in g), sent_of_word[g[0]]] for g in groups]
    ev[0][0] = 0.0
    for j in range(len(ev) - 1): ev[j][1] = ev[j + 1][0]
    ev[-1][1] = end_time
    return ev

# ------------------------------------------------------------------ drawing helpers
def fit_font(d, text, path, size, max_w, min_size=24):
    while size > min_size and d.textbbox((0, 0), text, font=F(path, size))[2] > max_w: size -= 2
    return F(path, size)

def wrap(d, text, path, size, max_w, max_lines, min_size=26):
    while True:
        f = F(path, size); words = str(text).split(); lines, cur = [], ""
        for w in words:
            cand = (cur + " " + w).strip()
            if d.textbbox((0, 0), cand, font=f)[2] <= max_w or not cur: cur = cand
            else: lines.append(cur); cur = w
        if cur: lines.append(cur)
        if len(lines) <= max_lines or size <= min_size: return f, lines[:max_lines]
        size -= 2

def text_center(d, y, s, font, fill, cx=W / 2):
    bb = d.textbbox((0, 0), s, font=font)
    d.text((cx - (bb[2] - bb[0]) / 2 - bb[0], y), s, font=font, fill=fill)

def card(img, box, fill=WHITE, shadow=12, radius=28):
    d = ImageDraw.Draw(img); x0, y0, x1, y1 = box
    if shadow: d.rounded_rectangle((x0 + shadow, y0 + shadow, x1 + shadow, y1 + shadow), radius, fill=INK)
    d.rounded_rectangle(box, radius, fill=fill, outline=INK, width=5)

def stamp(img, cx, cy, s, size, color=RED, angle=-6, filled=False, max_w=780):
    d0 = ImageDraw.Draw(img); f = fit_font(d0, s, BLACK, size, max_w); bb = f.getbbox(s)
    padx, pady = int(f.size * 0.3), int(f.size * 0.2)
    layer = Image.new("RGBA", (bb[2] - bb[0] + padx * 2, bb[3] - bb[1] + pady * 2), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    if filled:
        d.rounded_rectangle((0, 0, layer.width - 1, layer.height - 1), 14, fill=color)
        d.text((padx - bb[0], pady - bb[1]), s, font=f, fill=YEL if color == INK else WHITE)
    else:
        d.rounded_rectangle((3, 3, layer.width - 4, layer.height - 4), 14, outline=color, width=8)
        d.text((padx - bb[0], pady - bb[1]), s, font=f, fill=color)
    layer = layer.rotate(-angle, expand=True, resample=Image.BICUBIC)
    img.alpha_composite(layer, (int(cx - layer.width / 2), int(cy - layer.height / 2)))

def logo(img, y=150):
    d = ImageDraw.Draw(img); f = F(BLACK, 54)
    bb = f.getbbox("TICKET"); tw = bb[2] - bb[0]; sb = f.getbbox("REBEL"); sw = sb[2] - sb[0] + 28
    x0 = (W - (tw + 14 + sw)) / 2
    d.text((x0 - bb[0], y - bb[1]), "TICKET", font=f, fill=INK)
    layer = Image.new("RGBA", (sw, (sb[3] - sb[1]) + 20), INK + (255,))
    ImageDraw.Draw(layer).text((14 - sb[0], 10 - sb[1]), "REBEL", font=f, fill=YEL)
    layer = layer.rotate(4, expand=True, resample=Image.BICUBIC)
    img.alpha_composite(layer, (int(x0 + tw + 14), int(y - 14)))

def caption(img, s, y=1330):
    d = ImageDraw.Draw(img); f = fit_font(d, s, BLACK, 84, 780)
    bb = d.textbbox((0, 0), s, font=f); tw, th = bb[2] - bb[0], bb[3] - bb[1]
    x0 = (W - tw) / 2 - 36
    d.rounded_rectangle((x0, y, x0 + tw + 72, y + th + 52), 22, fill=INK)
    d.text((x0 + 36 - bb[0], y + 26 - bb[1]), s, font=f, fill=YEL)

def color_of(spec, default):
    return COLORS.get(str(spec.get("color", "")).lower(), default)

# ------------------------------------------------------------------ scene templates
def scene_title(img, s):
    d = ImageDraw.Draw(img)
    lines = [str(x).upper() for x in (s.get("big") or ["TICKETREBEL"])][:3]
    size = 170 if len(lines) <= 2 else 130
    y = 420
    for ln in lines:
        f = fit_font(d, ln, BLACK, size, 820); text_center(d, y, ln, f, INK); y += int(f.size * 1.08)
    if s.get("stamp"): stamp(img, W / 2, y + 120, str(s["stamp"]).upper(), 78, color=color_of(s, RED))

def scene_card(img, s):
    col = color_of(s, RED)
    card(img, (130, 330, 950, 1170)); d = ImageDraw.Draw(img)
    d.rounded_rectangle((135, 335, 945, 450), 24, fill=col); d.rectangle((135, 420, 945, 450), fill=col)
    text_center(d, 360, str(s.get("head", "")).upper(), fit_font(d, str(s.get("head", "")).upper(), BLACK, 64, 760), WHITE)
    f, lines = wrap(d, s.get("title", ""), BLACK, 58, 740, 2)
    y = 480
    for ln in lines: text_center(d, y, ln, f, INK); y += int(f.size * 1.1)
    rows = (s.get("rows") or [])[:3]; y = max(y + 40, 610)
    step = min(175, (1130 - y) // max(1, len(rows)))
    for r in rows:
        d.text((190, y), str(r.get("label", "")), font=F(MED, 36), fill=MUTED)
        d.text((190, y + 46), str(r.get("value", "")), font=fit_font(d, str(r.get("value", "")), BOLD, 48, 700), fill=INK)
        y += step

def scene_compare(img, s):
    card(img, (110, 330, 950, 1170)); d = ImageDraw.Draw(img)
    heading = str(s.get("heading", "")).upper()
    if heading: text_center(d, 370, heading, fit_font(d, heading, BLACK, 60, 760), INK)
    hi = s.get("highlight")  # "left" | "right" | None
    for side, x, default in (("left", 150, BLUE), ("right", 550, RED)):
        spec = s.get(side) or {}; on = hi in (None, side)
        col = color_of(spec, default) if on else GREY; ink = INK if on else (170, 170, 170)
        d.rounded_rectangle((x, 470, x + 360, 550), 16, fill=col)
        head = str(spec.get("head", "")).upper(); text_center(d, 485, head, fit_font(d, head, BLACK, 44, 330), WHITE, cx=x + 180)
        y = 600
        for it in (spec.get("items") or [])[:4]:
            f, lines = wrap(d, it, BOLD, 38, 300, 2, min_size=28)
            d.ellipse((x + 10, y + 14, x + 30, y + 34), fill=col)
            for ln in lines: d.text((x + 45, y), ln, font=f, fill=ink); y += int(f.size * 1.3)
            y += 36
    if hi in ("left", "right"):
        spec = s.get(hi) or {}
        stamp(img, 330 if hi == "left" else 730, 1080, str(spec.get("head", "")).upper(), 64, color=color_of(spec, BLUE if hi == "left" else RED), angle=-5, max_w=340)

def scene_checklist(img, s):
    card(img, (130, 340, 950, 1160)); d = ImageDraw.Draw(img)
    heading = str(s.get("heading", "")).upper()
    text_center(d, 395, heading, fit_font(d, heading, BLACK, 70, 760), color_of(s, RED))
    items = (s.get("items") or [])[:4]; step = 170 if len(items) <= 3 else 140; y = 540
    for it in items:
        d.rounded_rectangle((200, y, 290, y + 90), 14, outline=INK, width=8)
        d.line([(218, y + 48), (240, y + 70), (276, y + 20)], fill=GREEN, width=12)
        f, lines = wrap(d, it, BOLD, 56, 600, 2, min_size=34)
        ty = y + 45 - (len(lines) * f.size * 1.1) / 2
        for ln in lines: d.text((330, ty), ln, font=f, fill=INK); ty += f.size * 1.1
        y += step

def scene_flow(img, s):
    card(img, (110, 330, 950, 1170)); d = ImageDraw.Draw(img)
    heading = str(s.get("heading", "")).upper()
    text_center(d, 370, heading, fit_font(d, heading, BLACK, 60, 760), INK)
    rows = (s.get("rows") or [])[:2]; ys = [500, 800] if len(rows) == 2 else [620]
    for r, y, default in zip(rows, ys, (RED, BLUE)):
        col = color_of(r, default)
        d.rounded_rectangle((160, y, 440, y + 110), 18, fill=col)
        a = str(r.get("from", "")).upper(); text_center(d, y + 30, a, fit_font(d, a, BLACK, 44, 250), WHITE, cx=300)
        d.line((450, y + 55, 580, y + 55), fill=INK, width=10); d.polygon([(580, y + 30), (620, y + 55), (580, y + 80)], fill=INK)
        d.rounded_rectangle((630, y, 910, y + 110), 18, outline=INK, width=6, fill=WHITE)
        f2, blines = wrap(d, str(r.get("to", "")), BLACK, 40, 250, 2, min_size=28)
        ty = y + 55 - len(blines) * f2.size * 1.1 / 2
        for ln in blines: text_center(d, ty, ln, f2, INK, cx=770); ty += f2.size * 1.1
        if r.get("note"): d.text((160, y + 130), str(r["note"]), font=fit_font(d, str(r["note"]), MED, 34, 740), fill=MUTED)

def scene_number(img, s):
    card(img, (130, 340, 950, 1160)); d = ImageDraw.Draw(img)
    f, lines = wrap(d, str(s.get("heading", "")).upper(), BLACK, 66, 760, 2)
    y = 395
    for ln in lines: text_center(d, y, ln, f, INK); y += int(f.size * 1.2)
    d.ellipse((370, 600, 710, 940), fill=YEL, outline=INK, width=8)
    num = str(s.get("number", ""))
    text_center(d, 660, num, fit_font(d, num, BLACK, 170, 300), INK)
    unit = str(s.get("unit", "")).upper()
    if unit: text_center(d, 855, unit, fit_font(d, unit, BLACK, 46, 280), INK)
    if s.get("note"):
        f, lines = wrap(d, s["note"], MED, 40, 760, 2); y = 990
        for ln in lines: text_center(d, y, ln, f, INK); y += int(f.size * 1.3)

def scene_cta(img, s):
    d = ImageDraw.Draw(img)
    text_center(d, 420, "FREE TICKET", F(BLACK, 120), INK)
    text_center(d, 560, "CHECK", F(BLACK, 120), INK)
    card(img, (120, 780, 960, 960), fill=INK, shadow=0)
    text_center(d, 822, "ticketrebel.co.uk", F(BLACK, 92), YEL)
    text_center(d, 1040, "Upload a photo. Our AI checks it.", F(BOLD, 44), INK)

TEMPLATES = {"title": scene_title, "card": scene_card, "compare": scene_compare, "checklist": scene_checklist,
             "flow": scene_flow, "number": scene_number, "cta": scene_cta}

def frame(scene, cap):
    img = Image.new("RGBA", (W, H), YEL + (255,)); logo(img)
    try:
        TEMPLATES.get(scene.get("type"), scene_title)(img, scene)
    except Exception:
        traceback.print_exc(); img = Image.new("RGBA", (W, H), YEL + (255,)); logo(img); scene_title(img, {"big": ["TICKETREBEL"]})
    if cap: caption(img, cap)
    text_center(ImageDraw.Draw(img), 1560, "Not legal advice · AI-generated voice", F(MED, 30), (110, 90, 20))
    return img.convert("RGB")

# ------------------------------------------------------------------ one video
def spoken_text(body):
    script, hook = (body.get("script") or "").strip(), (body.get("hook") or "").strip()
    if hook and not script.lower().startswith(hook.lower()[:20]): script = f"{hook} {script}"
    return re.sub(r"\s+", " ", script)

def plan_scenes(body, n_sentences):
    scenes = [s for s in (body.get("scenes") or []) if isinstance(s, dict)]
    for s in scenes:
        try: s["start_sentence"] = max(0, min(int(s.get("start_sentence", 0)), n_sentences - 1))
        except (TypeError, ValueError): s["start_sentence"] = 0
    scenes.sort(key=lambda s: s["start_sentence"])
    if not scenes or scenes[0]["start_sentence"] != 0:
        scenes.insert(0, {"type": "title", "big": (body.get("title") or "TicketRebel").upper().split()[:3], "start_sentence": 0})
    if scenes[-1].get("type") != "cta": scenes.append({"type": "cta", "start_sentence": n_sentences - 1})
    return scenes

def render_item(item, workdir):
    body = item["body"]; text = spoken_text(body)
    audio, alignment = tts(text)
    mp3 = os.path.join(workdir, "voice.mp3"); open(mp3, "wb").write(audio)
    dur = audio_duration(mp3)
    words = word_timings(text, alignment, dur)
    sent = sentence_index_per_word(text)
    events = caption_events(words, sent, dur + TAIL)
    scenes = plan_scenes(body, sent[-1] + 1)
    lines = []
    os.makedirs(os.path.join(workdir, "frames"), exist_ok=True)
    for k, (a, b, cap, si) in enumerate(events):
        sc = [s for s in scenes if s["start_sentence"] <= si][-1]
        p = os.path.join(workdir, "frames", f"f{k:03d}.png"); frame(sc, cap).save(p)
        lines += [f"file '{p}'", f"duration {b - a:.3f}"]
    lines.append(f"file '{p}'")
    lst = os.path.join(workdir, "list.txt"); open(lst, "w").write("\n".join(lines) + "\n")
    slug = re.sub(r"[^a-z0-9]+", "-", (body.get("title") or "video").lower()).strip("-")[:50] or "video"
    out = os.path.join(workdir, f"ticketrebel-{slug}.mp4"); tmp = out[:-4] + ".tmp.mp4"
    subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", lst, "-i", mp3,
                    "-vf", f"fps={FPS},format=yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
                    "-af", "apad", "-c:a", "aac", "-b:a", "160k", "-t", f"{dur + TAIL:.2f}", "-movflags", "+faststart", tmp], check=True)
    os.replace(tmp, out)
    return out, dur

def main():
    items = fetch_queue()
    only = os.environ.get("ONLY_ID")
    if only: items = [i for i in items if str(i["id"]) == only]
    print(f"{len(items)} script(s) to render")
    failures = 0
    for item in items:
        with tempfile.TemporaryDirectory() as wd:
            try:
                path, dur = render_item(item, wd)
                size_mb = os.path.getsize(path) / 1e6
                print(f"#{item['id']} rendered {os.path.basename(path)}: {dur:.1f}s, {size_mb:.1f} MB")
                if os.environ.get("DRY_RUN"):
                    os.makedirs("out", exist_ok=True); os.replace(path, os.path.join("out", os.path.basename(path))); continue
                print(report(item["id"], "rendered", f"{dur:.0f}s", path))
            except Exception as e:
                failures += 1; traceback.print_exc()
                try: report(item["id"], "failed", f"{type(e).__name__}: {e}")
                except Exception: traceback.print_exc()
    sys.exit(1 if failures else 0)

if __name__ == "__main__":
    main()
