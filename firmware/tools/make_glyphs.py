"""손목 장치 OLED(128x64)에 띄울 글자 그림을 만든다.

OLED 라이브러리의 한글 글꼴은 빠진 글자가 있어, 필요한 낱말만 PC에서 그림으로 바꿔 펌웨어에 넣는다.
카드 이름은 server/defaults/cards.json 에서 읽으므로, 이름을 바꾸면 이 도구를 다시 돌린다.

    python firmware/tools/make_glyphs.py                 # 두 펌웨어 폴더의 glyphs.h 를 새로 쓴다
    python firmware/tools/make_glyphs.py --preview a.png # 화면 미리보기 그림도 만든다

필요: Python 3, Pillow, 나눔고딕 Bold 글꼴 (SIL Open Font License)
"""
import argparse
import json
import os
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
TARGETS = [ROOT / 'firmware' / 'wrist-esp32' / 'glyphs.h', ROOT / 'firmware' / 'wrist-esp8266' / 'glyphs.h']
FONT_NAMES = ['NanumGothic-Bold.ttf', 'NanumGothicBold.ttf']
FONT_DIRS = [
    Path(os.environ.get('WINDIR', 'C:/Windows')) / 'Fonts',
    Path(os.environ.get('LOCALAPPDATA', '')) / 'Microsoft' / 'Windows' / 'Fonts',
    Path('/usr/share/fonts/truetype/nanum'),
    Path.home() / '.fonts',
]

# 글자 크기 세 가지: (상자 높이, 글꼴 크기). screen.h 의 배치가 이 높이에 맞춰져 있다.
SMALL = (16, 15)
BIG = (28, 25)
DIGIT = (30, 38)

SMALL_TEXT = {
    'BM_ID': 'ID:',
    'BM_DANGER_TAG': '위험',
    'BM_TO_BENCH': '대기석으로',
    'BM_HOLD': '기다리세요',
    'BM_SETUP_TITLE': 'ID 설정',
    'BM_SETUP_HINT': '길게 눌러 저장',
    'BM_CARD': '카드',
}
BIG_TEXT = {
    'BM_WAIT': '대기 중',
    'BM_MOVE': '로 이동',
    'BM_DEAD': '사망',
    'BM_PAUSED': '일시정지',
    'BM_NOLINK': '신호 없음',
    'BM_UNLISTED': '미등록',
}
SMALL_CHARS = '0123456789%'
TILE_CHARS = 'ABCD123456'
BIG_DIGITS = '0123456789'


def find_font(path):
    if path:
        return path
    for folder in FONT_DIRS:
        for name in FONT_NAMES:
            if (folder / name).is_file():
                return str(folder / name)
    sys.exit('나눔고딕 Bold 글꼴을 찾지 못했습니다. --font 로 글꼴 파일을 알려 주세요.')


class Face:
    """상자 높이가 같고 글자 밑선이 같은 그림을 만든다."""

    def __init__(self, font_path, box, size, sample):
        self.h = box
        self.font = ImageFont.truetype(font_path, size)
        probe = ImageDraw.Draw(Image.new('1', (8, 8)))
        probe.fontmode = '1'
        self.probe = probe
        _, top, _, bottom = probe.textbbox((0, 0), sample, font=self.font, anchor='ls')
        if bottom - top > box:
            sys.exit(f'글자 높이 {bottom - top}가 상자 {box}보다 큽니다: {sample}')
        self.base = (box - (bottom - top)) // 2 - top  # 밑선이 놓일 줄

    def render(self, text, width=None):
        left, _, right, _ = self.probe.textbbox((0, 0), text, font=self.font, anchor='ls')
        w = right - left
        img = Image.new('1', (width or w, self.h), 0)
        draw = ImageDraw.Draw(img)
        draw.fontmode = '1'
        draw.text(((img.width - w) // 2 - left, self.base), text, font=self.font, fill=1, anchor='ls')
        return img

    def same_width(self, chars):
        w = max(self.render(c).width for c in chars)
        return [self.render(c, w) for c in chars]


def xbm(img):
    """한 줄씩, 낮은 비트가 왼쪽인 바이트 목록."""
    px = img.load()
    out = []
    for y in range(img.height):
        for x0 in range(0, img.width, 8):
            byte = 0
            for bit in range(8):
                if x0 + bit < img.width and px[x0 + bit, y]:
                    byte |= 1 << bit
            out.append(byte)
    return out


def card_names():
    cards = json.loads((ROOT / 'server' / 'defaults' / 'cards.json').read_text(encoding='utf-8'))['cards']
    # 관리자 화면에서 JSON 파일로 추가한 캐릭터도 있으면 넣는다 (이 PC의 server/data 에만 있다)
    saved = ROOT / 'server' / 'data' / 'cards.json'
    if saved.exists():
        cards = cards + json.loads(saved.read_text(encoding='utf-8')).get('added', [])
    people = {c['no']: c.get('unitName') or c['name'] for c in cards if c['kind'] in ('unit', 'summon')}
    return [people.get(no) for no in range(max(people) + 1)]


def build(font_path):
    names = card_names()
    sample = ''.join(SMALL_TEXT.values()) + ''.join(BIG_TEXT.values()) + ''.join(n for n in names if n)
    small = Face(font_path, *SMALL, sample + SMALL_CHARS)
    big = Face(font_path, *BIG, sample + TILE_CHARS)
    digit = Face(font_path, *DIGIT, BIG_DIGITS)
    art = {
        'small': {k: small.render(v) for k, v in SMALL_TEXT.items()},
        'big': {k: big.render(v) for k, v in BIG_TEXT.items()},
        'small_chars': small.same_width(SMALL_CHARS[:10]) + [small.render('%')],
        'tile_chars': [big.render(c) for c in TILE_CHARS],
        'big_digits': digit.same_width(BIG_DIGITS),
        'names': [small.render(n) if n else None for n in names],
        'name_text': names,
    }
    for group in ('small', 'big'):
        for key, img in art[group].items():
            if img.width > 124:
                sys.exit(f'{key} 가 화면보다 넓습니다: {img.width}')
    return art


def header(art, font_path):
    lines = [
        '// 자동으로 만든 파일이다. 직접 고치지 말고 firmware/tools/make_glyphs.py 를 다시 돌린다.',
        f'// 글꼴: {Path(font_path).stem} (SIL Open Font License)',
        '// 그림 한 장은 한 줄씩 위에서 아래로, 한 바이트 안에서는 낮은 비트가 왼쪽이다.',
        '#pragma once',
        '#include <Arduino.h>',
        '',
        'struct Glyph {',
        '  const uint8_t *bits;',
        '  uint8_t w;',
        '  uint8_t h;',
        '};',
        '',
        f'constexpr uint8_t SMALL_H = {SMALL[0]};',
        f'constexpr uint8_t BIG_H = {BIG[0]};',
        f'constexpr uint8_t DIGIT_H = {DIGIT[0]};',
        '',
    ]
    count = 0

    def data(img, note):
        nonlocal count
        name = f'G{count:03d}'
        count += 1
        body = ', '.join(f'0x{b:02X}' for b in xbm(img))
        lines.append(f'static const uint8_t {name}[] PROGMEM = {{{body}}};  // {note}')
        return f'{{{name}, {img.width}, {img.height}}}'

    def table(name, items, note):
        refs = [data(img, text) if img else '{nullptr, 0, 0}' for img, text in items]
        lines.append(f'// {note}')
        lines.append(f'static const Glyph {name}[{len(refs)}] = {{{", ".join(refs)}}};')
        lines.append('')

    table('SMALL_CHARS', list(zip(art['small_chars'], SMALL_CHARS)), '작은 숫자 0~9, 그리고 %')
    table('TILE_CHARS', list(zip(art['tile_chars'], TILE_CHARS)), '칸 이름 글자: A B C D 1 2 3 4 5 6')
    table('BIG_DIGITS', list(zip(art['big_digits'], BIG_DIGITS)), 'HP에 쓰는 큰 숫자 0~9')
    table('CARD_NAMES', list(zip(art['names'], [n or '' for n in art['name_text']])), '카드 번호로 찾는 이름. 사람이 맡지 않는 카드는 비어 있다')
    lines.append(f'constexpr uint8_t CARD_NAME_COUNT = {len(art["names"])};')
    lines.append('')
    for group, texts in (('small', SMALL_TEXT), ('big', BIG_TEXT)):
        for key, img in art[group].items():
            ref = data(img, texts[key])
            lines.append(f'static const Glyph {key} = {ref};')
    lines.append('')
    return '\n'.join(lines)


# ───── 미리보기: screen.h 와 같은 배치를 파이썬으로 그린다 ─────

W, H = 128, 64


def number(canvas, table, value, digits, x, y, gap):
    for ch in str(value).zfill(digits):
        img = table[int(ch)]
        canvas.paste(img, (x, y), img)
        x += img.width + gap
    return x


def number_width(table, value, digits, gap):
    n = len(str(value).zfill(digits))
    return n * table[0].width + (n - 1) * gap


def screen(art, kind, card=1, tile=10, hp=756, pct=43, dev=3, battery=87, setup=7):
    c = Image.new('1', (W, H), 0)
    d = ImageDraw.Draw(c)
    S, B = art['small'], art['big']

    def put(img, x, y):
        c.paste(img, (x, y), img)

    def center(img, y):
        put(img, (W - img.width) // 2, y)

    def top_id():
        put(S['BM_ID'], 2, 1)
        number(c, art['small_chars'], dev, 3, 2 + S['BM_ID'].width + 4, 1, 1)
        if battery is not None:
            w = number_width(art['small_chars'], battery, 1, 1) + 1 + art['small_chars'][10].width
            x = number(c, art['small_chars'], battery, 1, 126 - w, 1, 1)
            put(art['small_chars'][10], x, 1)

    def top_name():
        img = art['names'][card] if card < len(art['names']) else None
        if img:
            put(img, 2, 1)
            return 2 + img.width
        put(S['BM_CARD'], 2, 1)
        return number(c, art['small_chars'], card, 1, 2 + S['BM_CARD'].width + 4, 1, 1)

    invert = False
    if kind == 'idle':
        top_id(); center(B['BM_WAIT'], 27)
    elif kind == 'deploy':
        top_name()
        invert = True
        if 1 <= tile <= 24:
            a, b = art['tile_chars'][(tile - 1) % 4], art['tile_chars'][4 + (tile - 1) // 4]
            w = a.width + 2 + b.width + 2 + B['BM_MOVE'].width
            x = (W - w) // 2
            put(a, x, 27); put(b, x + a.width + 2, 27); put(B['BM_MOVE'], x + a.width + b.width + 4, 27)
        else:
            center(B['BM_MOVE'], 27)
    elif kind in ('fight', 'danger'):
        end = top_name()
        tag = S['BM_DANGER_TAG']
        if kind == 'danger' and end + 4 + tag.width <= 126:
            put(tag, 126 - tag.width, 1)
        number(c, art['big_digits'], hp, 1, (W - number_width(art['big_digits'], hp, 1, 2)) // 2, 19, 2)
        d.rectangle((2, 52, 125, 61), outline=1)
        fill = (124 - 4) * pct // 100
        if fill:
            d.rectangle((4, 54, 4 + fill - 1, 59), fill=1)
        invert = kind == 'danger'
    elif kind == 'dead':
        put(S['BM_TO_BENCH'], 2, 1); center(B['BM_DEAD'], 27); invert = True
    elif kind == 'paused':
        put(S['BM_HOLD'], 2, 1); center(B['BM_PAUSED'], 27)
    elif kind == 'nolink':
        top_id(); center(B['BM_NOLINK'], 27)
    elif kind == 'unlisted':
        top_id(); center(B['BM_UNLISTED'], 27)
    elif kind == 'setup':
        put(S['BM_SETUP_TITLE'], 2, 1)
        number(c, art['big_digits'], setup, 3, (W - number_width(art['big_digits'], setup, 3, 2)) // 2, 17, 2)
        center(S['BM_SETUP_HINT'], 48)
    if invert:
        c = c.point(lambda v: 0 if v else 255)
    return c


def preview(art, path):
    shots = [screen(art, 'idle'), screen(art, 'idle', dev=14, battery=None), screen(art, 'nolink'), screen(art, 'unlisted'), screen(art, 'setup'),
             screen(art, 'dead'), screen(art, 'paused'), screen(art, 'fight', card=14, hp=3993, pct=100), screen(art, 'danger', card=23, hp=120, pct=11),
             screen(art, 'fight', card=20, hp=8, pct=1)]
    people = [no for no, n in enumerate(art['name_text']) if n]
    for i, no in enumerate(people):
        shots.append(screen(art, 'deploy', card=no, tile=1 + (i * 5) % 24))
        shots.append(screen(art, 'danger' if i % 2 else 'fight', card=no, hp=[756, 320, 1766, 64][i % 4], pct=[43, 18, 100, 6][i % 4]))
    cols, scale, pad = 6, 3, 8
    rows = (len(shots) + cols - 1) // cols
    sheet = Image.new('RGB', (cols * (W * scale + pad) + pad, rows * (H * scale + pad) + pad), (40, 44, 60))
    for i, shot in enumerate(shots):
        big = shot.convert('L').resize((W * scale, H * scale), Image.NEAREST)
        tinted = Image.merge('RGB', (big.point(lambda v: v * 174 // 255), big.point(lambda v: v * 233 // 255), big))
        sheet.paste(tinted, (pad + (i % cols) * (W * scale + pad), pad + (i // cols) * (H * scale + pad)))
    sheet.save(path)


def main():
    ap = argparse.ArgumentParser(description='손목 장치 글자 그림 만들기')
    ap.add_argument('--font', help='나눔고딕 Bold 글꼴 파일')
    ap.add_argument('--preview', help='화면 미리보기 PNG를 쓸 곳')
    ap.add_argument('--check', action='store_true', help='파일을 쓰지 않고, 지금 파일이 최신인지만 본다')
    args = ap.parse_args()
    font_path = find_font(args.font)
    art = build(font_path)
    text = header(art, font_path)
    if args.preview:
        preview(art, args.preview)
    stale = [str(t) for t in TARGETS if not t.is_file() or t.read_text(encoding='utf-8') != text]
    if args.check:
        sys.exit('다시 만들어야 합니다: ' + ', '.join(stale) if stale else 0)
    for target in TARGETS:
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text, encoding='utf-8', newline='\n')
    print(f'{len(text.encode("utf-8"))} 바이트, 그림 {text.count("PROGMEM")}장 -> ' + ', '.join(str(t.relative_to(ROOT)) for t in TARGETS))


if __name__ == '__main__':
    main()
