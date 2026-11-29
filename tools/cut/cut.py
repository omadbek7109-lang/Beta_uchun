import json, os
from PIL import Image
from rembg import remove, new_session
sheet = Image.open('tools/cut/sheet.png').convert('RGB')
boxes = json.load(open('tools/cut/boxes.json'))
os.makedirs('out', exist_ok=True)
sess = new_session('isnet-general-use')
for name, (x0, y0, x1, y1) in boxes.items():
    crop = sheet.crop((x0, y0, x1, y1))
    cut = remove(crop, session=sess, post_process_mask=True)
    bb = cut.getbbox()
    if bb: cut = cut.crop(bb)
    cut.save(f'out/{name}.png')
    print(name, cut.size)
