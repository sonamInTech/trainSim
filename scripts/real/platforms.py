"""Real number of platforms: platforms.json -> www/js/data/stations.json (key "platforms").

platforms.json: code -> [number, where it comes from]. Numbers come from the articles of the stations in Wikipedia, else from the names of the
platforms on OpenStreetMap, else from counting them there. Platforms with a letter (1A, 2A) that are only another part of the same track do
not count. A station that is not in the file keeps its number. After a change: town_map.py for that station, then pack_towns.py.
"""
import json, os, re

here = os.path.dirname(os.path.abspath(__file__))
real = json.load(open(os.path.join(here, 'platforms.json'), encoding='utf8'))
path = os.path.join(here, '../../www/js/data/stations.json')
text = open(path, encoding='utf8', newline='').read()
changed = []


def put(m):
    new = real.get(m[1], [int(m[3])])[0]
    if new != int(m[3]): changed.append((m[1], int(m[3]), new))
    return m[0][:m.start(3) - m.start(0)] + str(new)


text = re.sub(r'"code": "([A-Z]+)",((?:(?!"code")[\s\S])*?)"platforms": (\d+)', put, text)
json.loads(text)
open(path, 'w', encoding='utf8', newline='').write(text)
print(len(changed), 'changed', changed[:20])
