# Xeno's Printshop Builder — quest art

The pixel art for the Founding User screen (gridgo-client#571, issue report
`8042EA98`), cropped from the report's two asset sheets at exact size. No
scaling happened during the crop.

Android and iOS smooth every picture they enlarge, so each file also ships as
`@2x` and `@3x` copies enlarged with nearest-neighbour. The phone picks the
copy for its screen density and draws it at about 1:1, so pixels stay sharp.
On web, `image-rendering: pixelated` does the same.

| File | Size (px) | Sheet | Crop box (left, top) | Notes |
|---|---|---|---|---|
| `stage0.png` | 390 × 420 | street sheet (1250 × 1000) | 20, 60 | Empty lot, SOON fence |
| `stage1.png` | 390 × 420 | street sheet | 430, 60 | Shop opens |
| `stage2.png` | 390 × 420 | street sheet | 840, 60 | Wide-format plotter |
| `stage3.png` | 390 × 420 | street sheet | 20, 540 | Delivery scooter |
| `stage4.png` | 390 × 420 | street sheet | 430, 540 | Rooftop sign |
| `stage5.png` | 390 × 420 | street sheet | 840, 540 | Stage 2 gate |
| `xeno.png` | 96 × 60 | sprite sheet (560 × 240) | 20, 50 | 2 frames, 48 × 60 each, transparent |
| `xeno-crown.png` | 96 × 60 | sprite sheet | 150, 50 | 2 frames, 48 × 60 each, transparent |
| `jeepney.png` | 141 × 63 | sprite sheet | 280, 50 | Transparent |
| `tricycle.png` | 66 × 42 | sprite sheet | 460, 50 | Transparent |
| `w1.png` … `w5.png` | 36 × 30 | sprite sheet | 20 / 90 / 160 / 230 / 300, 170 | 2 frames, 18 × 30 each, transparent |
| `trophy.png` | 24 × 36 | sprite sheet | 370, 170 | Transparent |
| `friend.png` | 63 × 33 | sprite sheet | 440, 170 | Transparent |

The streets are opaque; the sprite sheet is already transparent, so the
sprites keep its alpha unchanged.

## Redoing the crops

With ImageMagick, from any folder outside the app:

```sh
streets=street-sheet.png sprites=sprite-sheet.png out=assets/images/quest
for s in "stage0 20 60" "stage1 430 60" "stage2 840 60" "stage3 20 540" "stage4 430 540" "stage5 840 540"; do
  set -- $s
  convert "$streets" -crop "390x420+$2+$3" +repage -alpha off -strip "$out/$1.png"
done
while read -r n w h x y; do
  convert "$sprites" -crop "${w}x${h}+$x+$y" +repage -strip "$out/$n.png"
done <<LIST
xeno 96 60 20 50
xeno-crown 96 60 150 50
jeepney 141 63 280 50
tricycle 66 42 460 50
w1 36 30 20 170
w2 36 30 90 170
w3 36 30 160 170
w4 36 30 230 170
w5 36 30 300 170
trophy 24 36 370 170
friend 63 33 440 170
LIST
for f in "$out"/*.png; do
  case "$f" in *@*) continue ;; esac
  b=${f%.png}
  convert "$f" -filter point -resize 200% -strip "$b@2x.png"
  convert "$f" -filter point -resize 300% -strip "$b@3x.png"
done
```

The report's sheets are not kept in this repository.
