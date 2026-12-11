from PIL import Image, ImageFilter
import statistics
def lum(im, box):
    r = im.crop(box).convert("L")
    px = list(r.getdata()); return sum(px)/len(px)
regions = {"上中(光柱区)": (0.30,0.10,0.70,0.55), "下部地面": (0.25,0.70,0.75,0.98), "全画面": (0,0,1,1)}
def avg(tag):
    ims = [Image.open(f"shots/ray-{tag}-{i}.png") for i in range(2)]
    out = {}
    for k,(x0,y0,x1,y1) in regions.items():
        vals = []
        for im in ims:
            w,h = im.size
            vals.append(lum(im, (int(x0*w),int(y0*h),int(x1*w),int(y1*h))))
        out[k] = statistics.mean(vals)
    return out
on, off = avg("on"), avg("off")
print("区域            关光柱   开光柱    增量")
for k in regions:
    a,b = off[k], on[k]
    print(f"{k:12s} {a:7.2f}  {b:7.2f}  {(b-a):+6.2f}  ({(b-a)/max(a,.001)*100:+.1f}%)")
