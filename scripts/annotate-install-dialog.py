"""Annotate the DeepSeek Harness 「添加插件」 screenshot for the install guide.

Extends the canvas below the capture so nothing in the original is covered, then
marks the two red boxes with numbered badges and a legend.
"""

from PIL import Image, ImageDraw, ImageFont

SRC = r"C:\Users\hnczt\Documents\dsh-plugin-market\docs\add-plugin-dialog.png"
OUT = r"C:\Users\hnczt\Documents\dsh-plugin-market\docs\add-plugin-dialog-annotated.png"

BG = (23, 23, 28)
TEXT = (242, 242, 245)
MUTED = (154, 160, 166)
ACCENT = (255, 92, 92)
MONO = (255, 190, 120)

# Red frames already in the capture: (x0, y0, x1, y1)
BOX1 = (154, 277, 806, 410)      # package name / GitHub repo / local path
BOX2 = (386, 714, 1185, 812)     # custom registry URL

EXTRA = 300
TITLE_FONT = ImageFont.truetype(r"C:\Windows\Fonts\msyhbd.ttc", 32)
BODY_FONT = ImageFont.truetype(r"C:\Windows\Fonts\msyh.ttc", 25)
MONO_FONT = ImageFont.truetype(r"C:\Windows\Fonts\consola.ttf", 21)
BADGE_FONT = ImageFont.truetype(r"C:\Windows\Fonts\msyhbd.ttc", 26)

image = Image.open(SRC).convert("RGB")
width, height = image.size
canvas = Image.new("RGB", (width, height + EXTRA), BG)
canvas.paste(image, (0, 0))
draw = ImageDraw.Draw(canvas)

# Separator between the capture and the legend.
draw.rectangle([0, height, width, height + 3], fill=(60, 60, 68))


def badge(x, y, label):
    """A filled circle with a number, centred on (x, y)."""
    radius = 20
    draw.ellipse([x - radius, y - radius, x + radius, y + radius], fill=ACCENT)
    box = draw.textbbox((0, 0), label, font=BADGE_FONT)
    draw.text(
        (x - (box[2] - box[0]) / 2, y - (box[3] - box[1]) / 2 - box[1]),
        label,
        font=BADGE_FONT,
        fill=(255, 255, 255),
    )


# Badges sit on the top-left corner of each frame.
badge(BOX1[0] - 6, BOX1[1] - 6, "1")
badge(BOX2[0] - 6, BOX2[1] - 6, "2")

top = height + 26
draw.text((28, top), "这两格分别填什么", font=TITLE_FONT, fill=TEXT)

label_x, note_x = 44, 96
y = top + 62
draw.text((label_x, y), "①", font=TITLE_FONT, fill=ACCENT)
draw.text((note_x, y + 4), "第一个框：粘贴一条 git+ 地址（三个插件各一条）", font=BODY_FONT, fill=TEXT)

y += 50
draw.text((label_x, y), "②", font=TITLE_FONT, fill=ACCENT)
draw.text((note_x, y + 4), "第二个框：保持默认「npm 官方源」——GitHub 地址不经过安装源", font=BODY_FONT, fill=TEXT)

y += 56
draw.text((label_x, y + 6), "例", font=BODY_FONT, fill=MUTED)
draw.text((note_x, y), "git+https://github.com/yujc94/dsh-plugin-market.git#<commit>&path:/plugins/<dir>", font=MONO_FONT, fill=MONO)

y += 40
draw.text(
    (note_x, y),
    "三个插件的完整地址（含 commit）见 docs/install-guide.md；也可以改用「发现」标签 + 索引源一键安装。",
    font=ImageFont.truetype(r"C:\Windows\Fonts\msyh.ttc", 22),
    fill=MUTED,
)

canvas.save(OUT)
print("wrote", OUT, canvas.size)
