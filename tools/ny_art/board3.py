"""Three more New Year boards from the owner's 30 Nov art (castle, gift, crystal) — expected in /home/claude/work/src/.
Like board2.py: frame with a transparent opening (rounded, square in pixels), square textures, shop previews; the
background scene around the frame is cut away with GrabCut. The castle art is drawn in slight perspective, so it is
first warped so its 8x8 grid becomes a rectangle. Prints `fi` and the frame size for newYear.ts."""
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFilter
R = '/home/claude/beta_uchun/public/boards'
S = '/home/claude/work/src'
SPEC = {
  # name: (grid corners TL TR BR BL, frame margin around the grid for GrabCut, inner radius px, light sq (r,c), dark sq (r,c))
  'castle':  ([(245, 250), (1009, 250), (1049, 976), (205, 976)], (190, 245, 210, 280), 40, (3, 3), (3, 4)),
  'gift':    ([(217, 182), (1038, 182), (1038, 986), (217, 986)], (165, 185, 165, 205), 46, (3, 3), (3, 4)),
  'crystal': ([(230, 178), (1025, 178), (1025, 983), (230, 983)], (110, 110, 110, 125), 44, (3, 3), (3, 4)),
}
# glassy frames: (solid band l t r b radius), (outer limit x0 y0 x1 y1 radius)
KEEP = {'crystal': ((70, 68, 70, 76, 64), (120, 82, 1134, 1100, 70))}
out_fi = {}
for name, (pts, mg, rad, lsq, dsq) in SPEC.items():
    im = np.asarray(Image.open(f'{S}/{name}.png').convert('RGB'))
    H, W = im.shape[:2]
    (x0, y0), (x1, y1), (x2, y2), (x3, y3) = pts
    gx0, gx1 = round((x0 + x3) / 2), round((x1 + x2) / 2)
    gy0, gy1 = round((y0 + y1) / 2), round((y2 + y3) / 2)
    alpha_in = np.full((H, W), 255, np.uint8)
    if x0 != x3 or x1 != x2:  # perspective: warp the grid to a rectangle
        Hm = cv2.getPerspectiveTransform(np.float32(pts), np.float32([(gx0, gy0), (gx1, gy0), (gx1, gy1), (gx0, gy1)]))
        im = cv2.warpPerspective(im, Hm, (W, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
        alpha_in = cv2.warpPerspective(alpha_in, Hm, (W, H), flags=cv2.INTER_LINEAR, borderValue=0)
    # GrabCut: border = background, the grid = foreground, the band around it = probably the frame
    m = np.full((H, W), cv2.GC_PR_BGD, np.uint8)
    l, t, r, b = mg
    m[max(gy0 - t, 0):min(gy1 + b, H), max(gx0 - l, 0):min(gx1 + r, W)] = cv2.GC_PR_FGD
    m[gy0 - 30:gy1 + 30, gx0 - 30:gx1 + 30] = cv2.GC_FGD
    m[:6, :] = m[-6:, :] = cv2.GC_BGD; m[:, :6] = m[:, -6:] = cv2.GC_BGD
    bgd, fgd = np.zeros((1, 65), np.float64), np.zeros((1, 65), np.float64)
    bgr = cv2.cvtColor(im, cv2.COLOR_RGB2BGR)
    cv2.grabCut(bgr, m, None, bgd, fgd, 6, cv2.GC_INIT_WITH_MASK)
    fg = np.isin(m, (cv2.GC_FGD, cv2.GC_PR_FGD)).astype(np.uint8)
    # keep the main blob, fill holes, smooth the edge
    n, lab, st, _ = cv2.connectedComponentsWithStats(fg, 8)
    big = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))
    fg = (lab == big).astype(np.uint8)
    ff = fg.copy(); cv2.floodFill(ff, None, (0, 0), 2); fg[ff == 0] = 1
    fg = cv2.morphologyEx(fg, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    a = cv2.GaussianBlur(fg.astype(np.float32), (0, 0), 1.6)
    a = np.clip((a - 0.15) / 0.7, 0, 1) * (alpha_in / 255.0)
    if name in KEEP:  # glassy frame: GrabCut misses parts of it — keep a solid band round the grid, drop stray bits outside
        (bl, bt, br, bb, brad), (ol, ot, orr, ob, orad) = KEEP[name]
        band = Image.new('L', (W, H), 0); ImageDraw.Draw(band).rounded_rectangle((gx0 - bl, gy0 - bt, gx1 + br, gy1 + bb), radius=brad, fill=255)
        outer = Image.new('L', (W, H), 0); ImageDraw.Draw(outer).rounded_rectangle((ol, ot, orr, ob), radius=orad, fill=255)
        band = np.asarray(band.filter(ImageFilter.GaussianBlur(1.2))) / 255.0
        outer = np.asarray(outer.filter(ImageFilter.GaussianBlur(1.2))) / 255.0
        a = np.maximum(a * outer, band)
    # opening: transparent rounded rectangle 3 px inside the grid (the frame's own rounded corners stay)
    op = Image.new('L', (W, H), 0)
    ImageDraw.Draw(op).rounded_rectangle((gx0 + 3, gy0 + 3, gx1 - 3, gy1 - 3), radius=rad, fill=255)
    op = np.asarray(op.filter(ImageFilter.GaussianBlur(0.8))) / 255.0
    a = a * (1 - op)
    ys, xs = np.where(a > 0.03)
    cx0, cy0, cx1, cy1 = max(xs.min() - 2, 0), max(ys.min() - 2, 0), min(xs.max() + 3, W), min(ys.max() + 3, H)
    rgba = Image.fromarray(np.dstack([im, (a * 255).astype(np.uint8)]), 'RGBA').crop((cx0, cy0, cx1, cy1))
    CW, CH = cx1 - cx0, cy1 - cy0
    fi = [(gx0 - cx0) / CW, (gy0 - cy0) / CH, (gx1 - cx0) / CW, (gy1 - cy0) / CH]
    sy = (gx1 - gx0) / (gy1 - gy0)  # make the opening square in pixels
    W2 = 640; s = W2 / CW; H2 = round(CH * s * sy)
    frame = rgba.resize((W2, H2), Image.LANCZOS)
    frame.save(f'{R}/ny-{name}-frame.webp', 'WEBP', quality=88, method=6)
    sq = (gx1 - gx0) / 8, (gy1 - gy0) / 8
    src = Image.fromarray(im)
    for tag, (rr, cc) in (('l', lsq), ('d', dsq)):
        bx, by = gx0 + cc * sq[0], gy0 + rr * sq[1]
        src.crop((round(bx + 6), round(by + 6), round(bx + sq[0] - 6), round(by + sq[1] - 6))).resize((128, 128), Image.LANCZOS).save(f'{R}/ny-{name}-{tag}.webp', 'WEBP', quality=88, method=6)
    # shop preview
    L = Image.open(f'{R}/ny-{name}-l.webp').convert('RGB'); D = Image.open(f'{R}/ny-{name}-d.webp').convert('RGB')
    bx0, by0 = fi[0] * W2, fi[1] * H2; side = (fi[2] - fi[0]) * W2; q = side / 8
    canvas = Image.new('RGBA', (W2, H2), (14, 10, 34, 255))
    Ls, Ds = L.resize((round(q) + 1,) * 2), D.resize((round(q) + 1,) * 2)
    for rr in range(8):
        for cc in range(8):
            canvas.paste(Ds if (rr + cc) % 2 else Ls, (round(bx0 + cc * q), round(by0 + rr * q)))
    canvas.alpha_composite(frame)
    M = max(W2, H2); pv = Image.new('RGBA', (M, M), (14, 10, 34, 255)); pv.alpha_composite(canvas, ((M - W2) // 2, (M - H2) // 2))
    pv = pv.convert('RGB')
    pv.resize((512, 512), Image.LANCZOS).save(f'{R}/ny-{name}.webp', 'WEBP', quality=86, method=6)
    pv.resize((256, 256), Image.LANCZOS).save(f'{R}/ny-{name}-sm.webp', 'WEBP', quality=84, method=6)
    pv.resize((400, 400), Image.LANCZOS).save(f'/home/claude/work/pv3-{name}.png')
    tl, td = np.asarray(L).reshape(-1, 3).mean(0), np.asarray(D).reshape(-1, 3).mean(0)
    out_fi[name] = dict(fi=[round(v, 4) for v in fi], size=(W2, H2), crop=(cx0, cy0, cx1, cy1), sy=sy,
                        light='#%02x%02x%02x' % tuple(int(v) for v in tl), dark='#%02x%02x%02x' % tuple(int(v) for v in td))
for k, v in out_fi.items():
    print(k, v)
