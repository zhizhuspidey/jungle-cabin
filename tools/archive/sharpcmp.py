from PIL import Image, ImageFilter
def energy(path, box=None):
    im = Image.open(path).convert("L")
    if box: im = im.crop(box)
    e = im.filter(ImageFilter.FIND_EDGES)
    px = list(e.getdata()); return sum(px)/len(px)
w,h = Image.open("shots/soft-default.png").size
box = (int(w*.30), int(h*.25), int(w*.72), int(h*.75))   # 小屋与植被主体
old = energy("shots/soft-default.png", box)
new = energy("shots/msaa-scene.png", box)
print(f"改前: {old:.2f}   改后: {new:.2f}   {(new-old)/old*100:+.1f}%")
