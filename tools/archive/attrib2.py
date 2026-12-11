from PIL import Image, ImageFilter
def energy(n):
    im = Image.open(f"shots/attr-{n}.png").convert("L"); w,h = im.size
    im = im.crop((int(w*.30), int(h*.25), int(w*.72), int(h*.75)))
    e = im.filter(ImageFilter.FIND_EDGES); px = list(e.getdata()); return sum(px)/len(px)
base = energy("all")
print(f"新基线(全开,景深已关): {base:.2f}")
for n,l in [("nobloom","关泛光"),("raw","无后期链")]:
    v = energy(n)
    print(f"{l:10s} {v:8.2f} {(v-base)/base*100:+7.1f}%")
