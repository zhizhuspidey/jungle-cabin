from PIL import Image

# 夜间亮部检查：灯笼/窗户附近有没有被烧白
im = Image.open("D:/projects/jungle-cabin/shots/night-clear.png").convert("RGB")
W, H = im.size

def stat(box, label):
    r = im.crop(box)
    px = list(r.getdata()); n = len(px)
    luma = [0.299*p[0]+0.587*p[1]+0.114*p[2] for p in px]
    mean = sum(luma)/n
    blown = sum(1 for l in luma if l > 245)/n*100
    hot = sum(1 for l in luma if l > 210)/n*100
    print(f"  {label:12s} 亮度={mean:5.1f}  过白(>245)={blown:5.2f}%  高光(>210)={hot:5.2f}%")
    return mean, blown

print("=== night-clear 分区 ===")
stat((0, 0, W, int(H*0.18)), "天空")
stat((int(W*0.28), int(H*0.28), int(W*0.72), int(H*0.80)), "小屋及灯")
stat((int(W*0.40), int(H*0.34), int(W*0.62), int(H*0.66)), "门廊/窗")
stat((0, int(H*0.55), W, int(H*0.95)), "地面")
m, blown = stat((0, 0, W, H), "全画面")
print()
print("PASS 夜间亮部克制" if blown < 2.0 else f"FAIL 夜间过白面积 {blown:.2f}% 偏大")