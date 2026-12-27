from PIL import Image, ImageDraw
for size in (180, 512):
    img = Image.new("RGB", (size, size), (35, 35, 40))
    d = ImageDraw.Draw(img)
    d.rectangle([size*0.10, size*0.34, size*0.42, size*0.66], fill=(255, 255, 255))
    d.rectangle([size*0.52, size*0.34, size*0.92, size*0.66], fill=(120, 120, 130))
    img.save(f"public/icon-{size}.png")
print("icons ok")
