from PIL import Image
def lum(im, box):
    px = list(im.crop(box).convert("L").getdata()); return sum(px)/len(px)
def bl(img):
    w,h = img.size
    return {"上中(光柱区)":(int(.30*w),int(.10*h),int(.70*w),int(.55*h)),
            "下部地面":(int(.25*w),int(.70*h),int(.75*w),int(.98*h))}
base = Image.open("shots/ray-off-0.png")
print("基准(=无光柱) 上中: %.2f  下部: %.2f" % (lum(base, bl(base)["上中(光柱区)"]), lum(base, bl(base)["下部地面"])))
for g in [4,8]:
    im = Image.open(f"shots/god-{g}.png")
    r = bl(im)
    a, b = lum(im, r["上中(光柱区)"]), lum(im, r["下部地面"])
    print(f"gain={g}  上中: {a:.2f}  下部: {b:.2f}")
