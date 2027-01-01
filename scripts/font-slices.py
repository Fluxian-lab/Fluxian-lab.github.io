"""Build small, same-family variable font ranges for common text.

The full Fontsource sheets stay in place for less frequent characters, user
searches, and dynamically generated content. No dependency on a download.
"""
from hashlib import sha256
from html.parser import HTMLParser
from io import BytesIO
from pathlib import Path
import re
import sys

import brotli  # Required by fontTools for WOFF2 decoding
from fontTools import subset
from fontTools.ttLib import TTFont


class Text(HTMLParser):
    def __init__(self):
        super().__init__()
        self.chars = set()

    def handle_starttag(self, tag, attrs):
        for key, value in attrs:
            if key == 'placeholder' and value:
                self.chars.update(map(ord, value))

    def handle_data(self, data):
        if self.lasttag not in ("script", "style"):
            self.chars.update(ord(c) for c in data if ord(c) > 127)


def points(value):
    for item in value.split(","):
        start, _, end = item.strip()[2:].partition("-")
        yield from range(int(start, 16), int(end or start, 16) + 1)


def build(root):
    directory = root / 'assets/fonts/serif/noto-serif-sc'
    css = directory / 'wght.css'
    original = css.read_text(encoding='utf-8').split('/* fluxian-core */')[0]
    text = Text()
    for page in ('', 'projects', 'resources', 'topics', 'labs/distillation',
                 'resources/practice/drying', 'resources/practice/english'):
        file = root / page / 'index.html'
        if file.is_file():
            text.feed(file.read_text(encoding='utf-8'))
    # Menus, live counts, and the first plate labels are populated by JS.
    # Include the model's localized strings, without the calculation appendix.
    for bundle in (root / '_astro').glob('lab-model.*.js'):
        source = bundle.read_text(encoding='utf-8')
        text.chars.update(int(c, 16) for c in re.findall(r'\\u([4-9][0-9a-f]{3})', source, re.I))
        text.chars.update(ord(c) for c in source if '一' <= c <= '龥')
    text.chars.update(map(ord, '门随讲随练份资料收藏清除筛选分享列表所有项目个文件打开目录已保存↗↘←→—–…·×＋、，。：（）　'))
    rules = []
    total = 0
    for rule in re.findall(r'@font-face\s*\{[^}]+\}', original):
        url = re.search(r'url\((.+?)\)', rule)[1]
        value = re.search(r'unicode-range:\s*([^;]+)', rule)[1]
        available = set(points(value))
        common = text.chars & available
        if not common or len(common) >= .8 * len(available):
            continue
        source = directory / url
        font = TTFont(source, recalcTimestamp=False)
        keep = sorted(common & font.getBestCmap().keys())
        if not keep:
            continue
        sub = subset.Subsetter()
        sub.populate(unicodes=keep)
        sub.subset(font)
        stream = BytesIO()
        font.save(stream)
        data = stream.getvalue()
        if len(data) >= .85 * source.stat().st_size:
            continue
        dest = 'files/core-' + sha256(data).hexdigest()[:16] + '.woff2'
        (directory / dest).write_bytes(data)
        ranges = ','.join('U+%X' % code for code in keep)
        rules.append(rule.replace(url, './' + dest).replace(value, ranges))
        total += len(data)
    if rules:
        # Keep stylesheet parsing bounded even as the corpus grows.
        original = re.sub(r'/\*[^*]*\*/|\s*([:;,{}])\s*', lambda m: m[1] or '', original)
        css.write_text(original + '/* fluxian-core */\n' + '\n'.join(rules) + '\n', encoding='utf-8')
    print(f'[typography] {len(rules)} variable font slices, {total} bytes')


if __name__ == '__main__':
    build(Path(sys.argv[1]))
