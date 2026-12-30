#!/usr/bin/env python3
"""Film curve of the game (www/js/world/look.js): prints what greys and typical colours become on the screen, for choosing GAIN, CONTRAST,
SATURATION and BLACK. Second row: the calm curve of the game before 31 Dec 2026, which the greys follow. Needs numpy."""
import re, pathlib
import numpy as np
SRC = (pathlib.Path(__file__).parent / '../www/js/world/look.js').read_text()
K = {k: float(re.search(k + r' = ([\d.]+)', SRC).group(1)) for k in ('GAIN', 'CONTRAST', 'SATURATION', 'BLACK', 'GREY')}
W = np.array([.2126, .7152, .0722])
INTO = np.array([[.59719, .07600, .02840], [.35458, .90834, .13383], [.04823, .01566, .83777]]).T
BACK = np.array([[1.60475, -.10208, -.00327], [-.53108, 1.10813, -.07276], [-.07367, -.00605, 1.07602]]).T
BEFORE = [1, 3, 13, 32, 59, 97, 132, 160, 185, 205, 220, 233, 245]
GREYS = [.005, .01, .02, .04, .08, .18, .35, .6, 1, 1.6, 2.5, 4, 8]
def film(c):
    v = np.maximum(INTO @ np.array(c, float), 1e-6); v = K['GAIN'] * K['GREY'] * (v / K['GREY']) ** K['CONTRAST']
    v = BACK @ np.maximum((v * (v + .0245786) - .000090537) / (v * (.983729 * v + .4329510) + .238081), 0); l = W @ v; v = l + K['SATURATION'] * (v - l)
    v = np.clip((v - K['BLACK']) / (1 - K['BLACK']), 0, 1); return np.where(v <= .0031308, v * 12.92, 1.055 * np.maximum(v, 1e-9) ** (1 / 2.4) - .055) * 255
print('light ', *['%5.3g' % g for g in GREYS]); print('before', *['%5d' % b for b in BEFORE]); print('now   ', *['%5.0f' % film([g] * 3)[1] for g in GREYS])
for n, c in {'leaf': (.05, .09, .02), 'leaf in the sun': (.16, .28, .06), 'grass': (.22, .3, .09), 'red paint': (.5, .03, .03), 'blue coach': (.02, .06, .3), 'soil': (.3, .2, .12), 'low sun': (1.6, .8, .3)}.items(): print('%-16s' % n, *film(c).round().astype(int))
