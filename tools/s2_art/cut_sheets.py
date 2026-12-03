import numpy as np, sys
from PIL import Image
from scipy import ndimage
sheets = {'sheet1':['coins','t-winter','xp','t-iceking'], 'sheet2':['b-s2','b-s2-gold','fireworks','em-snow'],
          'sheet3':['stones','promo','hat'], 'sheet4':['f-ice','f-king','f-wood','f-crown'],
          'sheet8':['st-flake','st-snowman','st-tree','st-deer'], 'sheet9':['gift','chest','bag','st-santa']}
for sh, names in sheets.items():
    im = Image.open(f'/home/claude/s2art/{sh}.png').convert('RGBA'); a = np.asarray(im)[...,3]
    m = a > 140
    m = ndimage.binary_dilation(m, iterations=6)
    lab, n = ndimage.label(m)
    sizes = ndimage.sum(np.ones_like(lab), lab, range(1, n+1))
    order = np.argsort(sizes)[::-1][:len(names)]
    boxes = []
    for i in order:
        sl = ndimage.find_objects((lab == i+1).astype(int))[0]
        boxes.append((sl[1].start, sl[0].start, sl[1].stop, sl[0].stop))
    # reading order: rows then columns
    boxes.sort(key=lambda b: (round(((b[1]+b[3])/2)/ (im.height/2.2)), (b[0]+b[2])/2))
    print(sh, n, boxes)
    for name, (x0,y0,x1,y1) in zip(names, boxes):
        lab_id = lab[(y0+y1)//2, (x0+x1)//2]
        crop = im.crop((x0,y0,x1,y1))
        # keep only this component's pixels (neighbours' glow away)
        keep = (lab[y0:y1, x0:x1] == lab[(y0+y1)//2,(x0+x1)//2]) if lab_id else np.ones((y1-y0,x1-x0),bool)
        arr = np.asarray(crop).copy(); arr[...,3] = np.where(keep, arr[...,3], 0)
        crop = Image.fromarray(arr)
        bb = crop.getbbox(); crop = crop.crop(bb)
        S = max(crop.size) + 24
        sq = Image.new('RGBA', (S, S), (0,0,0,0)); sq.paste(crop, ((S-crop.width)//2, (S-crop.height)//2))
        sq.save(f'/home/claude/s2art/cut/{name}.png')
