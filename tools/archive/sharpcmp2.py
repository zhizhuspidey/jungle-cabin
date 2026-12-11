from PIL import Image, ImageFilter
def energy(path, box):
    im = Image.open(path).convert("L").crop(box)
    e = im.filter(ImageFilter.FIND_EDGES); px = list(e.getdata()); return sum(px)/len(px)
w,h = Image.open("shots/soft-old.png").size
box = (int(w*.30), int(h*.25), int(w*.72), int(h*.75))
a, b = energy("shots/soft-old.png", box), energy("shots/soft-default.png", box)
print(f"改前(无锐化 0.73): {a:.2f}")
print(f"改后(锐化 0.72):   {b:.2f}   {(b-a)/a*100:+.1f}%")
