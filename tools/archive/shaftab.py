from PIL import Image
import statistics
def lum(im):
    px = list(im.convert("L").getdata()); return sum(px)/len(px)
def avg(tag):
    ims = [Image.open(f"shots/shaft-{tag}-{i}.png") for i in range(2)]
    w,h = ims[0].size
    regs = {"全画面": ims, "上1/3": [im.crop((0,0,w,h//3)) for im in ims], "中1/3": [im.crop((0,h//3,w,2*h//3)) for im in ims]}
    return {k: statistics.mean(lum(x) for x in v) for k,v in regs.items()}
on, off = avg("on"), avg("off")
for k in on:
    a,b = off[k], on[k]
    print(f"{k:6s} 关{a:7.2f}  开{b:7.2f}  {(b-a):+6.2f} ({(b-a)/max(a,.001)*100:+.1f}%)")
