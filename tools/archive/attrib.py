from PIL import Image, ImageFilter
def energy(path):
    im = Image.open(path).convert("L")
    w,h = im.size
    im = im.crop((int(w*.30), int(h*.25), int(w*.72), int(h*.75)))
    e = im.filter(ImageFilter.FIND_EDGES); px = list(e.getdata()); return sum(px)/len(px)
base = energy("shots/attr-all.png")
print(f"{'配置':12s} {'细节能量':>8s} {'相对全开':>9s}")
for n in ['all','nobloom','nodof','nosharpen','raw']:
    v = energy(f"shots/attr-{n}.png")
    label = {'all':'全开','nobloom':'关泛光','nodof':'关景深','nosharpen':'关锐化','raw':'无后期链'}[n]
    print(f"{label:12s} {v:8.2f} {(v-base)/base*100:+8.1f}%")
