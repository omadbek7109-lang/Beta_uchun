import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFilter
R = '/home/claude/s2art/out/boards'
SPEC = {
  's2-castle': ('board-castle.png', (220, 197, 1037, 992), (185, 190, 195, 235), 30, (3, 3), (3, 4)),
  's2-wood':   ('board-wood.png',   (211, 177, 1045, 997), (175, 170, 180, 215), 34, (3, 3), (3, 4)),
}
for name, (fn, (gx0, gy0, gx1, gy1), mg, rad, lsq, dsq) in SPEC.items():
    im = np.asarray(Image.open(fn).convert('RGB')); H, W = im.shape[:2]
    m = np.full((H, W), cv2.GC_PR_BGD, np.uint8)
    l, t, r, b = mg
    m[max(gy0-t,0):min(gy1+b,H), max(gx0-l,0):min(gx1+r,W)] = cv2.GC_PR_FGD
    m[gy0-30:gy1+30, gx0-30:gx1+30] = cv2.GC_FGD
    m[:6,:] = m[-6:,:] = cv2.GC_BGD; m[:,:6] = m[:,-6:] = cv2.GC_BGD
    bgd, fgd = np.zeros((1,65)), np.zeros((1,65))
    cv2.grabCut(cv2.cvtColor(im, cv2.COLOR_RGB2BGR), m, None, bgd, fgd, 6, cv2.GC_INIT_WITH_MASK)
    fg = np.isin(m, (cv2.GC_FGD, cv2.GC_PR_FGD)).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(fg, 8)
    big = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA])); fg = (lab == big).astype(np.uint8)
    ff = fg.copy(); cv2.floodFill(ff, None, (0, 0), 2); fg[ff == 0] = 1
    fg = cv2.morphologyEx(fg, cv2.MORPH_OPEN, np.ones((5,5), np.uint8))
    a = cv2.GaussianBlur(fg.astype(np.float32), (0,0), 1.6); a = np.clip((a-0.15)/0.7, 0, 1)
    op = Image.new('L', (W, H), 0); ImageDraw.Draw(op).rounded_rectangle((gx0+3, gy0+3, gx1-3, gy1-3), radius=rad, fill=255)
    op = np.asarray(op.filter(ImageFilter.GaussianBlur(0.8)))/255.0
    a = a * (1 - op)
    ys, xs = np.where(a > 0.03)
    cx0, cy0, cx1, cy1 = max(xs.min()-2,0), max(ys.min()-2,0), min(xs.max()+3,W), min(ys.max()+3,H)
    rgba = Image.fromarray(np.dstack([im, (a*255).astype(np.uint8)]), 'RGBA').crop((cx0, cy0, cx1, cy1))
    CW, CH = cx1-cx0, cy1-cy0
    fi = [(gx0-cx0)/CW, (gy0-cy0)/CH, (gx1-cx0)/CW, (gy1-cy0)/CH]
    sy = (gx1-gx0)/(gy1-gy0)
    W2 = 640; s = W2/CW; H2 = round(CH*s*sy)
    frame = rgba.resize((W2, H2), Image.LANCZOS); frame.save(f'{R}/{name}-frame.webp', 'WEBP', quality=88, method=6)
    sq = (gx1-gx0)/8, (gy1-gy0)/8; src = Image.fromarray(im)
    for tag, (rr, cc) in (('l', lsq), ('d', dsq)):
        bx, by = gx0+cc*sq[0], gy0+rr*sq[1]
        src.crop((round(bx+7), round(by+7), round(bx+sq[0]-7), round(by+sq[1]-7))).resize((128,128), Image.LANCZOS).save(f'{R}/{name}-{tag}.webp', 'WEBP', quality=88, method=6)
    L = Image.open(f'{R}/{name}-l.webp').convert('RGB'); D = Image.open(f'{R}/{name}-d.webp').convert('RGB')
    bx0, by0 = fi[0]*W2, fi[1]*H2; side = (fi[2]-fi[0])*W2; q = side/8
    canvas = Image.new('RGBA', (W2, H2), (14,10,34,255))
    Ls, Ds = L.resize((round(q)+1,)*2), D.resize((round(q)+1,)*2)
    for rr in range(8):
        for cc in range(8):
            canvas.paste(Ds if (rr+cc)%2 else Ls, (round(bx0+cc*q), round(by0+rr*q)))
    canvas.alpha_composite(frame)
    M = max(W2, H2); pv = Image.new('RGBA', (M, M), (14,10,34,255)); pv.alpha_composite(canvas, ((M-W2)//2, (M-H2)//2)); pv = pv.convert('RGB')
    pv.resize((512,512), Image.LANCZOS).save(f'{R}/{name}.webp', 'WEBP', quality=86, method=6)
    pv.resize((256,256), Image.LANCZOS).save(f'{R}/{name}-sm.webp', 'WEBP', quality=84, method=6)
    pv.resize((420,420), Image.LANCZOS).save(f'/tmp/pv-{name}.png')
    tl, td = np.asarray(L).reshape(-1,3).mean(0), np.asarray(D).reshape(-1,3).mean(0)
    print(name, dict(fi=[round(v,4) for v in fi], size=(W2,H2), light='#%02x%02x%02x'%tuple(int(v) for v in tl), dark='#%02x%02x%02x'%tuple(int(v) for v in td)))
