"""Give the Listening Shrines' own files a version in their addresses, so that browsers load a new
release at once instead of a cached older one (GitHub Pages lets browsers keep files for 10 minutes,
and a reload does not always ask again). Run from the site's root before a release:
    python3 tools/stamp.py
The version is the time of the run."""
import re, time
v = time.strftime("%Y%m%d%H%M")
f = "fieldrec.html"; s = open(f).read()
for name in ("assets/shrines.css", "assets/shrines.js", "assets/aether-transmission.js"):
    s, n = re.subn(re.escape(name) + r'(\?v=[0-9]+)?"', f'{name}?v={v}"', s)
    assert n == 1, name
open(f, "w").write(s)
f = "assets/shrines.js"; s = open(f).read()
s, n = re.subn(r'from "\./shrines-data\.js(\?v=[0-9]+)?"', f'from "./shrines-data.js?v={v}"', s)
assert n == 1
open(f, "w").write(s)
f = "index.html"; s = open(f).read()
s = re.sub(r'assets/aether-transmission\.js(\?v=[0-9]+)?"', f'assets/aether-transmission.js?v={v}"', s)
open(f, "w").write(s)
# Quinta (the land of the Aron Stadler pages)
f = "quinta.html"; s = open(f).read()
for name in ("assets/quinta.css", "assets/quinta.js"):
    s, n = re.subn(re.escape(name) + r'(\?v=[0-9]+)?"', f'{name}?v={v}"', s)
    assert n == 1, name
open(f, "w").write(s)
f = "assets/quinta.js"; s = open(f).read()
s, n = re.subn(r'from "\./quinta-data\.js(\?v=[0-9]+)?"', f'from "./quinta-data.js?v={v}"', s)
assert n == 1
open(f, "w").write(s)
print(v)
