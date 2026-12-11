from PIL import Image
im = Image.open("D:/projects/jungle-cabin/shots/depth-debug.png").convert("L")
# 只取画面中间区域，避开 UI 文字
w, h = im.size
box = im.crop((int(w*.15), int(h*.15), int(w*.85), int(h*.75)))
px = list(box.getdata())
px.sort()
n = len(px)
print(f"尺寸={im.size}  采样点={n}")
print(f"最小={px[0]}  5%={px[n//20]}  中位={px[n//2]}  95%={px[int(n*.95)]}  最大={px[-1]}")
print(f"标准差={ (sum((x - sum(px)/n)**2 for x in px)/n) ** .5 :.1f}")
