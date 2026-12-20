"""Check a Redmi Docs screenshot at 360 dp, 2x, from the ₱2.90 test shop.

Run python3 scripts/check-docs-card.py light.png dark.png (requires Pillow).
Keep the full screen width and both card borders. Jest checks the strings.
This measures the rendered lines, including the pill, in display-independent pixels.
"""

import sys
from itertools import groupby

from PIL import Image


def check(path):
    source = Image.open(path).convert("RGB")
    image = source.resize((360, round(source.height * 360 / source.width)))
    gray = image.convert("L")

    # Locate the card and tag by their yellow spans, independent of the header.
    def yellow(x, y):
        r, g, b = image.getpixel((x, y))
        return r > 220 and g > 180 and b < 135

    edges = [y for y in range(image.height) if yellow(60, y) and yellow(300, y)]
    assert edges, f"{path}: missing card border"
    top, bottom = min(edges) + 5, max(edges) - 5
    # The content starts at 84 dp. Sample two columns in the pill so a
    # letter crossing one column doesn't erase the top or bottom of the tag.
    tag = [y for y in range(top, bottom) if yellow(113, y) or yellow(128, y)]
    assert tag, f"{path}: missing EXPRESS tag"
    dark = gray.getpixel((45, top)) < 128

    def lines(start, end, left=82, right=332, on_yellow=False):
        # Group consecutive rows of ink. Ignore the icon and the bolt.
        region = gray.crop((left, start, right, end))
        if dark and not on_yellow:
            mask = region.point(lambda value: 255 if value > 140 else 0)
        else:
            mask = region.point(lambda value: 255 if value < 130 else 0)
        rows = mask.getprojection()[1]
        y = 0
        result = []
        for ink, group in groupby(rows):
            height = len(list(group))
            if ink and height > 2:
                x1, _, x2, _ = mask.crop((0, y, mask.width, y + height)).getbbox()
                result.append((x1 + left, x2 + left))
            y += height
        return result

    title = lines(top, min(tag))
    assert len(title) == 1 and title[0][1] - title[0][0] > 145, f"{path}: Documents split or clipped"
    # At 2x the label needs about 102 dp inside the pill, past the bolt.
    mid = (min(tag) + max(tag)) // 2
    end = max(x for x in range(84, 330) if yellow(x, mid))
    assert end >= 214, f"{path}: EXPRESS pill too narrow"
    label = lines(min(tag) + 3, max(tag) - 3, 106, end - 7, on_yellow=True)
    assert len(label) == 1 and label[0][1] - label[0][0] > 95, f"{path}: EXPRESS split or clipped"
    details = lines(max(tag) + 1, bottom)
    assert len(details) >= 3, f"{path}: missing details or price"
    price, unit = details[-2:]
    assert 165 < price[0] < 195 and price[1] > 320, f"{path}: expected a separate full price line"
    assert unit[0] > price[0] and unit[1] > 320, f"{path}: expected unit below price"
    print(f"{path}: single-line title and tag, separate price and unit")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    for screenshot in sys.argv[1:]:
        check(screenshot)
