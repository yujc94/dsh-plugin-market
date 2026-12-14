"""Draw the two install routes as one image for docs/install-guide.md."""

from PIL import Image, ImageDraw, ImageFont

OUT = r"C:\Users\hnczt\Documents\dsh-plugin-market\docs\install-routes.png"
W, H = 1440, 560
BG = (23, 23, 28)
PANEL = (34, 34, 41)
BORDER = (72, 72, 84)
TEXT = (242, 242, 245)
MUTED = (154, 160, 166)
ACCENT = (255, 92, 92)
ACCENT_SOFT = (255, 190, 120)

TITLE = ImageFont.truetype(r"C:\Windows\Fonts\msyhbd.ttc", 28)
LANE = ImageFont.truetype(r"C:\Windows\Fonts\msyhbd.ttc", 22)
STEP = ImageFont.truetype(r"C:\Windows\Fonts\msyh.ttc", 19)
MONO = ImageFont.truetype(r"C:\Windows\Fonts\consola.ttf", 17)

image = Image.new("RGB", (W, H), BG)
draw = ImageDraw.Draw(image)


def text_width(text, font):
    box = draw.textbbox((0, 0), text, font=font)
    return box[2] - box[0]


def centred(box, text, font, fill):
    x0, y0, x1, y1 = box
    tw = text_width(text, font)
    box_h = draw.textbbox((0, 0), text, font=font)
    th = box_h[3] - box_h[1]
    draw.text((x0 + (x1 - x0 - tw) / 2, y0 + (y1 - y0 - th) / 2 - box_h[1]), text, font=font, fill=fill)


def arrow(x0, x1, y):
    draw.line([x0, y, x1 - 10, y], fill=MUTED, width=2)
    draw.polygon([(x1, y), (x1 - 12, y - 6), (x1 - 12, y + 6)], fill=MUTED)


def lane(y, title, steps, accent):
    draw.text((60, y), title, font=LANE, fill=accent)
    top = y + 44
    box_h = 84
    margin, gap = 60, 26
    available = W - margin * 2
    width = min(250, (available - gap * (len(steps) - 1)) // len(steps))
    total = width * len(steps) + gap * (len(steps) - 1)
    x = margin + (available - total) // 2
    for index, step in enumerate(steps):
        box = (x, top, x + width, top + box_h)
        draw.rounded_rectangle(box, radius=12, fill=PANEL, outline=BORDER, width=2)
        font = MONO if ("git+" in step or "http" in step) else STEP
        lines = step.split("\n")
        if len(lines) == 1:
            centred(box, lines[0], font, TEXT if index < len(steps) - 1 else accent)
        else:
            for line_index, line in enumerate(lines):
                centred(
                    (box[0], box[1] + line_index * 24, box[2], box[1] + (line_index + 1) * 24 + 24),
                    line,
                    STEP,
                    TEXT,
                )
        if index < len(steps) - 1:
            arrow(x + width + 4, x + width + gap - 4, top + box_h // 2)
        x += width + gap


draw.text((60, 34), "在另一台电脑上安装：两条路线", font=TITLE, fill=TEXT)

lane(
    104,
    "方式 A · 发现（推荐，索引里的 commit 自动固定）",
    ["插件页", "「发现」标签", "添加索引源", "粘贴索引地址", "点插件安装"],
    ACCENT,
)
lane(
    300,
    "方式 B · 添加插件（你截图里的两个框）",
    ["插件页", "添加插件", "粘贴地址\n一次一个插件", "安装源不变", "安装"],
    ACCENT_SOFT,
)

image.save(OUT)
print("wrote", OUT, image.size)
