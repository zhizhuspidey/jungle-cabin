# 验证景深真的按深度工作：比较前景与主体区域的边缘能量
from PIL import Image, ImageFilter

def edge_energy(im, box, label):
    r = im.crop(box).convert("L")
    lap = r.filter(ImageFilter.FIND_EDGES)
    px = list(lap.getdata())
    e = sum(px) / len(px)
    print(f"  {label:10s} 边缘能量={e:6.2f}")
    return e

W, H = 1600, 900
# 前景（画面下方两侧的叶丛）与主体（中间小屋）
regions = {
    "前景左下": (0, int(H*0.62), int(W*0.26), int(H*0.96)),
    "前景右下": (int(W*0.74), int(H*0.62), W, int(H*0.96)),
    "小屋主体": (int(W*0.35), int(H*0.30), int(W*0.65), int(H*0.72)),
    "天空远处": (int(W*0.05), int(H*0.03), int(W*0.35), int(H*0.20)),
}

for name, path in [("开景深", "shots/dof-on.png"), ("关景深(基准)", "shots/dof-off.png")]:
    print(f"=== {name} ===")
    im = Image.open(path)
    vals = {k: edge_energy(im, b, k) for k, b in regions.items()}
    ratio = (vals["前景左下"] + vals["前景右下"]) / 2 / max(vals["小屋主体"], .01)
    print(f"  前景/主体 边缘能量比 = {ratio:.2f}\n")