from PIL import Image
for n in ["dof-on", "dof-off"]:
    im = Image.open(f"D:/projects/jungle-cabin/shots/{n}.png").convert("RGB")
    px = list(im.resize((160, 90)).getdata())
    mean = tuple(round(sum(c[i] for c in px)/len(px)) for i in range(3))
    print(f"{n}: size={im.size} 平均色={mean} 左上角像素={im.getpixel((10,10))} 中心={im.getpixel((800,450))}")
