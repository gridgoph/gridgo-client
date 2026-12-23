"""Check the 360 dp Docs screen at 2x text with the ₱2.90 test shop.

Run python3 scripts/check-docs-card.py light.png dark.png (requires Pillow).
Keep the full screen width. Jest checks the strings. This measures their
rendered lines on the yellow card in display-independent pixels.
"""

import sys
from itertools import groupby

from PIL import Image


def check(path):
    source = Image.open(path).convert("RGB")
    image = source.resize((360, round(source.height * 360 / source.width)))

    # Locate the first wide yellow field, clear of the header icons.
    def yellow(x, y):
        r, g, b = image.getpixel((x, y))
        return r > 220 and g > 180 and b < 135

    edges = [y for y in range(image.height) if yellow(22, y) and yellow(336, y)]
    assert edges, f"{path}: missing Express card"
    top, bottom = min(edges), max(edges)
    # At 2x the illustration moves out of the text column. Exclude the chevron.
    mask = image.convert("L").crop((26, top, 300, bottom)).point(lambda value: 255 if value < 130 else 0)
    lines = []
    y = 0
    for ink, group in groupby(mask.getprojection()[1]):
        height = len(list(group))
        if ink and height > 2:
            left, _, right, _ = mask.crop((0, y, mask.width, y + height)).getbbox()
            lines.append((left, right, y, height))
        y += height

    # Title, tag, two description lines, price with unit, optional availability.
    assert len(lines) >= 5, f"{path}: missing Express details"
    title, tag, _, _, price = lines[:5]
    assert title[1] - title[0] > 140, f"{path}: Documents split or clipped"
    assert tag[1] - tag[0] > 130, f"{path}: EXPRESS tag too narrow"
    label = mask.crop((tag[0] + 24, tag[2] + 3, tag[1] - 7, tag[2] + tag[3] - 3))
    bounds = label.point(lambda value: 255 - value).getbbox()
    assert bounds and bounds[2] - bounds[0] > 95, f"{path}: EXPRESS split or clipped"
    assert price[0] < 6 and 225 < price[1] < 270, f"{path}: price and unit must fit together"
    print(f"{path}: title, Express tag and full price with unit fit")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    for screenshot in sys.argv[1:]:
        check(screenshot)
