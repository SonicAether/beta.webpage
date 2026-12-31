"""The two small maps of the page (small.jpg, small-grey.jpg), cut from the coarsest tile: 32 m a pixel, one pixel a unit. python3 small.py x y width height pixels folder"""
import sys, numpy as np, cv2
from PIL import Image
J = np.array([[0,0,1],[.22,.51,1],[.161,.859,1],[.49,1,.788],[.765,1,.49],[1,.933,0],[1,.667,0],[1,.353,0],[1,.051,0]], 'f4')
x, y, w, h, n = map(int, sys.argv[1:6]); out = sys.argv[6]; tile = sys.argv[7] if len(sys.argv) > 7 else 'assets/femund/5/0-0.avif'
a = np.array(Image.open(tile).convert('L')).astype('f4') / 255; s = a[:2048]; g = cv2.resize(a[2048:3072, :1024], (2048, 2048), interpolation=cv2.INTER_LINEAR)
v = np.clip(.5 + (g - .5) * 1.4, 0, 1) * 8; i = np.minimum(v.astype(int), 7); f = (v - i)[..., None]; c = .18 * (J[i] * (1 - f) + J[i + 1] * f) + .82 * s[..., None]
cut = lambda m: np.clip(cv2.resize(m[y:y + h, x:x + w], (n, round(n * h / w)), interpolation=cv2.INTER_AREA if n < w else cv2.INTER_CUBIC), 0, 1) * 255
Image.fromarray(cut(c).round().astype('u1')).save(out + '/small.jpg', quality=82); Image.fromarray(np.clip(cut(c) @ np.array([.299, .587, .114]) * 1.38 + 2.3, 0, 255).round().astype('u1')).save(out + '/small-grey.jpg', quality=82)
