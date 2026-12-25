"""
Adds the app's custom taka sign (U+09F3) from the original transparent PNG.

The source artwork is assets/images/taka-symbol.png. Its largest silhouette and inner
counter are traced into TrueType outlines, then scaled to each font's digit height.
The mark therefore keeps its own design while inheriting the active text color and
aligning with the amount wherever the app displays a formatted BDT value.

Run:
    python scripts/add-taka-glyph.py
"""

import os

import cv2
import numpy as np
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOURCE = os.path.join(ROOT, "assets", "images", "taka-symbol.png")
FONTS = [
    "bricolage-grotesque/700Bold/BricolageGrotesque_700Bold.ttf",
    "bricolage-grotesque/800ExtraBold/BricolageGrotesque_800ExtraBold.ttf",
    "manrope/500Medium/Manrope_500Medium.ttf",
    "manrope/600SemiBold/Manrope_600SemiBold.ttf",
    "manrope/700Bold/Manrope_700Bold.ttf",
]
TAKA = 0x09F3


def signed_area(points):
    """Signed polygon area in font coordinates (y points upward)."""
    area = 0.0
    for i, (x1, y1) in enumerate(points):
        x2, y2 = points[(i + 1) % len(points)]
        area += x1 * y2 - x2 * y1
    return area / 2


def traced_contours():
    """Return the main symbol silhouette traced from the transparent PNG."""
    image = cv2.imread(SOURCE, cv2.IMREAD_UNCHANGED)
    if image is None:
        raise FileNotFoundError(f"Could not read taka source image: {SOURCE}")

    if image.ndim == 3 and image.shape[2] == 4:
        alpha = image[:, :, 3]
    elif image.ndim == 3:
        alpha = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    else:
        alpha = image

    # The source is a white mark on transparency. Thresholding alpha removes
    # antialias fringe noise while preserving the actual designed silhouette.
    mask = (alpha >= 128).astype(np.uint8) * 255
    contours, hierarchy = cv2.findContours(mask, cv2.RETR_TREE, cv2.CHAIN_APPROX_SIMPLE)
    if not contours or hierarchy is None:
        raise ValueError("The taka source image contains no visible symbol.")

    parents = hierarchy[0]
    roots = [i for i, h in enumerate(parents) if h[3] == -1]
    outer_index = max(roots, key=lambda i: abs(cv2.contourArea(contours[i])))
    outer = contours[outer_index]

    # Include all direct holes belonging to the main silhouette. Tiny isolated
    # specks and unrelated transparent-image noise are intentionally ignored.
    selected = [outer]
    selected.extend(
        contour
        for i, contour in enumerate(contours)
        if parents[i][3] == outer_index and abs(cv2.contourArea(contour)) > 20
    )

    x, y, width, height = cv2.boundingRect(outer)
    if width < 2 or height < 2:
        raise ValueError("The taka symbol has invalid dimensions.")

    return selected, (x, y, width, height)


def digit_height(font):
    """Height of the digit zero in the current font."""
    glyf = font["glyf"]
    name = font.getBestCmap()[ord("0")]
    glyph = glyf[name]
    glyph.recalcBounds(glyf)
    return glyph.yMax - glyph.yMin


def patch(src, dst, contours, bounds):
    font = TTFont(src)
    glyf = font["glyf"]
    cap = digit_height(font)
    xmin, ymin, width, height = bounds

    scale = cap / max(1, height - 1)
    left_bearing = round(cap * 0.05)
    right_bearing = round(cap * 0.05)

    pen = TTGlyphPen(None)
    point_total = 0

    for index, contour in enumerate(contours):
        # A small tolerance smooths pixel-level tracing noise without changing
        # the symbol's recognizable curves, flat bar, or terminal shapes.
        epsilon = max(0.75, min(width, height) * 0.0008)
        simplified = cv2.approxPolyDP(contour, epsilon, True).reshape(-1, 2)
        if len(simplified) < 3:
            continue

        points = [
            (
                round(left_bearing + (float(px) - xmin) * scale),
                round(cap - (float(py) - ymin) * scale),
            )
            for px, py in simplified
        ]

        # TrueType uses clockwise outer contours and counter-clockwise holes
        # in y-up coordinates, so the counter stays transparent.
        area = signed_area(points)
        want_negative = index == 0
        if (want_negative and area > 0) or (not want_negative and area < 0):
            points.reverse()

        pen.moveTo(points[0])
        for point in points[1:]:
            pen.lineTo(point)
        pen.closePath()
        point_total += len(points)

    glyph_name = "uni09F3"
    order = font.getGlyphOrder()
    if glyph_name not in order:
        font.setGlyphOrder(order + [glyph_name])
    glyf[glyph_name] = pen.glyph()

    scaled_width = (width - 1) * scale
    advance = round(left_bearing + scaled_width + right_bearing)
    font["hmtx"][glyph_name] = (advance, left_bearing)

    for table in font["cmap"].tables:
        if table.isUnicode():
            table.cmap[TAKA] = glyph_name

    # Keep the font's declared maximum advance consistent with the new glyph.
    font["hhea"].advanceWidthMax = max(
        advance,
        max((metric[0] for metric in font["hmtx"].metrics.values()), default=advance),
    )

    # Per-glyph device tables become stale when a new outline is introduced.
    for tag in ("hdmx", "LTSH", "VDMX"):
        if tag in font:
            del font[tag]

    os.makedirs(os.path.dirname(dst), exist_ok=True)
    font.save(dst)
    print(
        f"{os.path.basename(dst)}: digit height {cap}, "
        f"symbol {width}x{height}, {point_total} outline points, advance {advance}"
    )


if __name__ == "__main__":
    outlines, image_bounds = traced_contours()
    print(
        f"Tracing {os.path.basename(SOURCE)}: "
        f"{len(outlines)} contour(s), bounds {image_bounds}"
    )

    for relative in FONTS:
        source_font = os.path.join(ROOT, "node_modules", "@expo-google-fonts", relative)
        output_name = os.path.basename(relative).replace(".ttf", "_Taka.ttf")
        output_font = os.path.join(ROOT, "assets", "fonts", output_name)
        patch(source_font, output_font, outlines, image_bounds)
