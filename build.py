"""Build Dawgboard.

  python3 build.py                        personal + shareable builds
  python3 build.py --host URL             also build the loader page for the hosted copy
  python3 build.py --host URL --beta      build ONLY the beta files, leaving the stable ones alone

Release routine: build --beta, upload the two beta files, check them with the beta bookmark,
then build without --beta and upload the stable files. The tests run first; a failure builds nothing.

Outputs
  install.html            your own copy, with the weights in schemes/ built in
  dist/install.html       shareable copy, no weights built in
  dist/dawgboard.js       the shareable script (what a hosted copy serves)
  dist/index.html         loader install page, only with --host
  dist/beta.html          beta loader page, only with --beta
  dist/dawgboard.beta.js  beta script, only with --beta
  build/dawgboard.js      your own script, for testing
"""
import json
import re
import subprocess
import sys
from pathlib import Path
from urllib.parse import quote

here = Path(__file__).parent
engine = (here / "src" / "engine.js").read_text(encoding="utf-8")
ui = (here / "src" / "ui.js").read_text(encoding="utf-8")
version = re.search(r"const VERSION = '([^']+)'", ui).group(1)

# Name the test files: older Node versions do not accept a folder here.
tests = sorted(str(p) for p in (here / "test").glob("*.test.js"))
result = subprocess.run(["node", "--test", *tests], capture_output=True, text=True) if tests else None
if result is None or result.returncode != 0:
    # Show what failed, so a build log is enough to see why.
    if result is not None:
        print((result.stdout + result.stderr)[-6000:])
    sys.exit("Tests failed, so nothing was built. Run: node --test test/*.test.js")


def bundle(seeds, channel="stable"):
    assert ui.count("/*SEEDS*/{}") == 1 and ui.count("const CHANNEL = 'stable';") == 1
    body = engine + "\n" + ui.replace("/*SEEDS*/{}", json.dumps(seeds, separators=(",", ":")))
    body = body.replace("const CHANNEL = 'stable';", f"const CHANNEL = '{channel}';")
    lines = []
    for line in body.splitlines():
        t = line.strip()
        if not t or (t.startswith("/*") and t.endswith("*/")):
            continue
        lines.append(t)
    return "(() => {\n" + "\n".join(lines) + "\n})();\n"


# The site icon: a red paw print on black. Embedded in each page, so there is no extra file to host.
ICON_SVG = (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
    '<rect width="64" height="64" rx="14" fill="#111113"/>'
    '<g fill="#E4002B">'
    '<ellipse cx="17.5" cy="27" rx="5" ry="7" transform="rotate(-22 17.5 27)"/>'
    '<ellipse cx="26.5" cy="17.5" rx="5.4" ry="7.6" transform="rotate(-8 26.5 17.5)"/>'
    '<ellipse cx="37.5" cy="17.5" rx="5.4" ry="7.6" transform="rotate(8 37.5 17.5)"/>'
    '<ellipse cx="46.5" cy="27" rx="5" ry="7" transform="rotate(22 46.5 27)"/>'
    '<path d="M32 30c-8 0-14.5 8-14.5 14.2 0 6 5 8 9.3 6.8 3.4-1 7-1 10.4 0 4.3 1.2 9.3-.8 9.3-6.8C46.5 38 40 30 32 30z"/>'
    '</g></svg>')
ICON = "data:image/svg+xml," + quote(ICON_SVG, safe="")


def page(href, note):
    return f"""<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Install Dawgboard</title>
<link rel="icon" type="image/svg+xml" href="{ICON}">
<style>
  :root {{ color-scheme: light dark; --bg:#f2f2f7; --card:#fff; --text:#1c1c1e; --sub:#8e8e93; --red:#BA0C2F; --link:#BA0C2F; }}
  @media (prefers-color-scheme: dark) {{ :root {{ --bg:#000; --card:#1c1c1e; --text:#fff; --sub:#98989f; --red:#BA0C2F; --link:#F0344F; }} }}
  body {{ margin:0; background:var(--bg); color:var(--text);
         font:17px/1.45 -apple-system,BlinkMacSystemFont,"SF Pro Text","Helvetica Neue",Arial,sans-serif; -webkit-font-smoothing:antialiased; }}
  main {{ max-width:560px; margin:0 auto; padding:72px 24px; }}
  .logo {{ display:block; border-radius:14px; margin-bottom:18px; }}
  h1 {{ font-size:40px; letter-spacing:-.02em; margin:0 0 6px; }}
  p.lead {{ color:var(--sub); margin:0 0 32px; }}
  .card {{ background:var(--card); border-radius:16px; padding:28px; text-align:center; }}
  a.mark {{ display:inline-block; background:var(--red); color:#fff; text-decoration:none; font-weight:600;
           padding:12px 26px; border-radius:999px; cursor:grab; }}
  .hint {{ color:var(--sub); font-size:14px; margin:14px 0 0; }}
  ol {{ padding-left:22px; margin:32px 0 0; }}
  li {{ margin:10px 0; }}
  kbd {{ font:inherit; font-size:14px; background:var(--card); border-radius:6px; padding:2px 7px; }}
  h2 {{ font-size:24px; letter-spacing:-.01em; margin:56px 0 6px; }}
  h3 {{ font-size:13px; font-weight:600; color:var(--sub); text-transform:uppercase; letter-spacing:.04em; margin:28px 0 8px; }}
  p.sub {{ color:var(--sub); margin:0 0 4px; }}
  .steps {{ background:var(--card); border-radius:16px; padding:8px 24px 8px 44px; margin:0; }}
  .steps li {{ margin:14px 0; }}
  ul.tips {{ padding-left:22px; margin:0; }}
  b {{ font-weight:600; }}
  details {{ margin-top:28px; }}
  summary {{ cursor:pointer; font-weight:600; color:var(--link); margin-bottom:12px; }}
</style>
<main>
  <img class="logo" src="{ICON}" alt="" width="56" height="56">
  <h1>Dawgboard</h1>
  <p class="lead">Your eLC grades and upcoming work on one page.</p>
  <div class="card">
    <a class="mark" href="{href}" onclick="alert('Drag this button to your bookmarks bar instead of clicking it.');return false;">Dawgboard</a>
    <p class="hint">Drag this button onto your bookmarks bar.</p>
  </div>
  <ol>
    <li>Show the bookmarks bar: <kbd>Cmd</kbd> <kbd>Shift</kbd> <kbd>B</kbd> in Chrome or Safari.</li>
    <li>Drag the red button onto the bar.</li>
    <li>Sign in to eLC, then click the Dawgboard bookmark. Click it again, or press <kbd>Esc</kbd>, to close.</li>
  </ol>
  <p class="hint">{note}</p>

  <h2>Get your real grades</h2>
  <p class="sub">Dawgboard starts with estimates from the eLC gradebook. One copy and paste switches every
  course to its syllabus weights and fills in credit hours for your GPA.</p>
  <ol class="steps">
    <li>Open Dawgboard, press <b>Set up my courses</b>, then <b>Copy prompt</b>.</li>
    <li>Paste it into any AI chat (Claude, ChatGPT, Gemini) and send it.</li>
    <li>Paste the AI's reply back into Dawgboard, press <b>Review</b>, then <b>Save</b>.</li>
  </ol>
  <p class="hint">The prompt holds the grading sections of your syllabi and your gradebook item names. It never
  includes your scores, and it goes only to the AI chat you paste it into. Dawgboard itself sends nothing.</p>

  <details>
    <summary>If something looks off</summary>
    <ul class="tips">
      <li><b>A syllabus could not be read.</b> Dawgboard names the course. Attach that syllabus to your AI message
      before sending.</li>
      <li><b>The reply is rejected.</b> Ask the AI: "Reply with only the JSON object, nothing else." Paste that.</li>
      <li><b>The review shows a warning,</b> such as weights that do not total 100. Tell the AI what the syllabus
      says and paste the new reply, or save and fix it with <b>Edit weights</b> on the course card.</li>
      <li><b>A rule does not fit,</b> like a final that replaces your lowest exam. Use the <b>What if %</b> box
      on the course card to see its effect.</li>
      <li><b>A placeholder zero</b> is dragging a grade down. Press <b>Exclude</b> next to it.</li>
      <li><b>No AI?</b> Type weights in by hand with <b>Edit weights</b>, or paste a classmate's export from the
      same section.</li>
    </ul>
  </details>
  <p class="hint">Version {version}. A student project, not affiliated with the University of Georgia or D2L.
  It only reads your own data, and nothing leaves your browser.</p>
</main>
</html>
"""


def inline(js):
    return "javascript:" + quote(js, safe="~()*!.'-_")


seeds = {}
for f in sorted((here / "schemes").glob("*.json")):
    for course_id, scheme in json.loads(f.read_text(encoding="utf-8")).items():
        seeds[course_id] = {k: v for k, v in scheme.items() if not k.startswith("_")}

(here / "build").mkdir(exist_ok=True)
(here / "dist").mkdir(exist_ok=True)

if "--beta" in sys.argv:
    assert "--host" in sys.argv, "--beta needs --host URL"
    base = sys.argv[sys.argv.index("--host") + 1].rstrip("/")
    assert base.startswith("https://"), "host must be an https URL"
    loader = ("(()=>{var s=document.createElement('script');s.src='" + base + "/dawgboard.beta.js?t='+Date.now();"
              "s.onerror=()=>alert('Dawgboard beta could not load.');document.body.appendChild(s)})()")
    (here / "dist" / "dawgboard.beta.js").write_text(bundle({}, "beta"), encoding="utf-8")
    (here / "dist" / "beta.html").write_text(
        page("javascript:" + quote(loader, safe="~()*!.'-_"),
             "BETA. This bookmark loads the test copy, which changes without warning. Use the main page unless you are testing."),
        encoding="utf-8")
    print(f"v{version} beta: wrote dist/dawgboard.beta.js and dist/beta.html for {base}. Stable files untouched.")
    sys.exit(0)

personal, shared = bundle(seeds), bundle({})
(here / "build" / "dawgboard.js").write_text(personal, encoding="utf-8")
(here / "dist" / "dawgboard.js").write_text(shared, encoding="utf-8")
(here / "install.html").write_text(
    page(inline(personal), f"This copy has syllabus weights built in for {len(seeds)} course sections."), encoding="utf-8")
(here / "dist" / "install.html").write_text(
    page(inline(shared), "Set up each course from its card: open it and choose Set up syllabus weights."), encoding="utf-8")
print(f"v{version}: personal bookmarklet {len(inline(personal)):,} chars, shareable {len(inline(shared)):,} chars")

if "--host" in sys.argv:
    base = sys.argv[sys.argv.index("--host") + 1].rstrip("/")
    assert base.startswith("https://"), "host must be an https URL"
    major = version.split(".")[0]
    loader = ("(()=>{var s=document.createElement('script');s.src='" + base + "/dawgboard.js?v=" + major +
              "&t='+Math.floor(Date.now()/36e5);s.onerror=()=>alert('Dawgboard could not load.');document.body.appendChild(s)})()")
    (here / "dist" / "index.html").write_text(
        page("javascript:" + quote(loader, safe="~()*!.'-_"),
             "This bookmark loads the latest Dawgboard each time, so it updates on its own."), encoding="utf-8")
    (here / "dist" / "README.md").write_text(f"""# Dawgboard

Your eLC (Brightspace) grades and upcoming work on one page, with your standing worked out from each
course's syllabus weights and a projected semester GPA.

**Install:** open {base}/ and drag the button to your bookmarks bar. Then click it on any eLC page
while signed in. That bookmark always loads the current version, so there is nothing to reinstall.

- It runs inside your own signed-in eLC tab and only reads your own data.
- Nothing is sent anywhere. Weights and settings you save stay in your browser.
- The whole program is `dawgboard.js` in this repository, unminified, so you can read what it does.
- `install.html` is a self-contained copy that never updates, if you would rather pin a version.

Version {version}. A student project, not affiliated with the University of Georgia or D2L.
""", encoding="utf-8")
    print(f"loader page written for {base}")
