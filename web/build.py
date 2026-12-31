#!/usr/bin/env python3
"""Builds web/petal-garland.html: one self-contained file (CSS, JS, levels, art as data URIs)."""
import base64, glob, os, re
here = os.path.dirname(os.path.abspath(__file__))
def rd(n): return open(os.path.join(here, n), encoding='utf-8').read()
art = {}
for f in sorted(glob.glob(os.path.join(here, 'art', '*.png')) + glob.glob(os.path.join(here, 'art', '*.jpg'))):
    ext = f.rsplit('.', 1)[1]
    art[os.path.basename(f)[:-len(ext) - 1]] = 'data:image/' + ('jpeg' if ext == 'jpg' else 'png') + ';base64,' + base64.b64encode(open(f, 'rb').read()).decode()
def inline_art(text):
    return re.sub(r'art/([A-Za-z0-9_-]+)\.(?:png|jpg)', lambda m: art[m.group(1)], text)
html = rd('index.html')
css = inline_art(rd('style.css'))
html = html.replace('<link rel="stylesheet" href="style.css">', '<style>\n' + css + '\n</style>')
artjs = 'window.PG_ART=' + '{' + ','.join('"%s":"%s"' % (k, v) for k, v in art.items() if not k.startswith('bg-')) + '};'
for tag, name in (('engine.js', 'engine.js'), ('levels.js', 'levels.js'), ('placards.js', 'placards.js'), ('game.js', 'game.js')):
    body = rd(name)
    if name == 'engine.js': body = artjs + '\n' + body
    html = html.replace('<script src="%s"></script>' % tag, '<script>\n' + body.replace('</script>', '<\\/script>') + '\n</script>')
html = inline_art(html)
open(os.path.join(here, 'petal-garland.html'), 'w', encoding='utf-8').write(html)
print('petal-garland.html', len(html) // 1024, 'KB')
