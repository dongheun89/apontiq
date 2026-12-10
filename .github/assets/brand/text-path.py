"""Print one line of text as an SVG <path>, centered on x, with its baseline on y.

Usage: python text-path.py FONT WEIGHT SIZE CENTER_X BASELINE_Y FILL TEXT
Needs fonttools and uharfbuzz (pip install fonttools uharfbuzz).
"""

import sys

import uharfbuzz as hb
from fontTools.pens.basePen import BasePen
from fontTools.pens.transformPen import TransformPen


def number(value: float) -> str:
    text = f"{value:.2f}".rstrip("0").rstrip(".")
    return "0" if text == "-0" else text


class PathData(BasePen):
    def __init__(self) -> None:
        super().__init__(None)
        self.parts: list[str] = []

    def _point(self, point: tuple[float, float]) -> str:
        return f"{number(point[0])} {number(point[1])}"

    def _moveTo(self, point):
        self.parts.append(f"M{self._point(point)}")

    def _lineTo(self, point):
        self.parts.append(f"L{self._point(point)}")

    def _qCurveToOne(self, control, point):
        self.parts.append(f"Q{self._point(control)} {self._point(point)}")

    def _curveToOne(self, first, second, point):
        self.parts.append(f"C{self._point(first)} {self._point(second)} {self._point(point)}")

    def _closePath(self):
        self.parts.append("Z")


def text_path(font_file: str, weight: float, size: float, text: str) -> tuple[str, float]:
    face = hb.Face(hb.Blob.from_file_path(font_file))
    font = hb.Font(face)
    font.set_variations({"wght": weight})
    buffer = hb.Buffer()
    buffer.add_str(text)
    buffer.guess_segment_properties()
    hb.shape(font, buffer, {"kern": True, "liga": True})
    scale = size / face.upem
    pen = PathData()
    x = 0
    for info, position in zip(buffer.glyph_infos, buffer.glyph_positions):
        offset_x = (x + position.x_offset) * scale
        offset_y = -position.y_offset * scale
        font.draw_glyph_with_pen(info.codepoint, TransformPen(pen, (scale, 0, 0, -scale, offset_x, offset_y)))
        x += position.x_advance
    return "".join(pen.parts), x * scale


def main() -> None:
    font_file, weight, size, center_x, baseline_y, fill, text = sys.argv[1:8]
    data, width = text_path(font_file, float(weight), float(size), text)
    left = float(center_x) - width / 2
    print(f'<path transform="translate({left:.2f} {float(baseline_y):.2f})" d="{data}" fill="{fill}"/>')


if __name__ == "__main__":
    main()
