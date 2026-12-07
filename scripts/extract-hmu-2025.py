#!/usr/bin/env python3
"""Extract bilingual Vietnamese-English anatomical terms from the local HMU 2025 PDF.

Default mode ('hybrid') combines:
  1. Tesseract 5.4.0 ('vie+eng' TSV) for 100% accurate English parentheticals and
     word/line bounding boxes.
  2. VietOCR ('vgg_seq2seq' on CPU) run strictly on cropped Vietnamese spans
     preceding English parentheticals and section heading lines.

All OCR caches, model weights, and extracted JSONLs remain strictly inside
.local-sources/ (gitignored).
"""

from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import csv
from dataclasses import dataclass
import gc
import io
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time
import unicodedata
from typing import Any

from PIL import Image
import pypdf
import pypdfium2 as pdfium


# Pillow 10+/11 compatibility shim for vietocr 0.3.13
if not hasattr(Image, "ANTIALIAS"):
    Image.ANTIALIAS = Image.Resampling.LANCZOS  # type: ignore[attr-defined]


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_LOCAL_SOURCES = ROOT / ".local-sources"
DEFAULT_CACHE_DIR = DEFAULT_LOCAL_SOURCES / "ocr-cache"
DEFAULT_TESSDATA_DIR = DEFAULT_LOCAL_SOURCES / "tessdata"
DEFAULT_VIETOCR_DIR = DEFAULT_LOCAL_SOURCES / "models" / "vietocr"
DEFAULT_VIETOCR_WEIGHTS = DEFAULT_VIETOCR_DIR / "vgg_seq2seq.pth"
DEFAULT_OUTPUT_PATH = DEFAULT_LOCAL_SOURCES / "hmu-2025-glossary.jsonl"

VI_DIACRITIC_CHARS = set(
    "ăâđêôơưĂÂĐÊÔƠƯ"
    "áàảãạấầẩẫậắằẳẵặ"
    "éèẻẽẹếềểễệ"
    "íìỉĩị"
    "óòỏõọốồổỗộớờởỡợ"
    "úùủũụứừửữự"
    "ýỳỷỹỵ"
    "ÁÀẢÃẠẤẦẨẪẬẮẰẲẴẶ"
    "ÉÈẺẼẸẾỀỂỄỆ"
    "ÍÌỈĨỊ"
    "ÓÒỎÕỌỐỒỔỖỘỚỜỞỠỢ"
    "ÚÙỦŨỤỨỪỬỮỰ"
    "ÝỲỶỸỴ"
)

CHAPTER_RANGES: list[tuple[int, int, str]] = [
    (1, 8, "Phần mở đầu / Mục lục"),
    (9, 16, "Giới thiệu môn Giải phẫu người"),
    (17, 28, "Chương 1: Da"),
    (29, 43, "Chương 2: Hệ Xương - Khớp / Bài 1: Đại cương về hệ xương - khớp"),
    (44, 62, "Chương 2: Hệ Xương - Khớp / Bài 2: Xương và khớp của chi trên"),
    (63, 87, "Chương 2: Hệ Xương - Khớp / Bài 3: Xương và khớp của chi dưới"),
    (88, 103, "Chương 2: Hệ Xương - Khớp / Bài 4: Xương và khớp của thân"),
    (104, 116, "Chương 2: Hệ Xương - Khớp / Bài 5: Xương và khớp của sọ"),
    (117, 125, "Chương 3: Hệ Cơ / Bài 1: Đại cương về hệ cơ"),
    (126, 141, "Chương 3: Hệ Cơ / Bài 2: Cơ và mạc của chi trên"),
    (142, 155, "Chương 3: Hệ Cơ / Bài 3: Cơ và mạc của chi dưới"),
    (156, 176, "Chương 3: Hệ Cơ / Bài 4: Cơ và mạc của đầu, cổ và thân"),
    (177, 201, "Chương 3: Hệ Cơ / Bài 5: Bụng và phúc mạc"),
    (202, 215, "Chương 4: Hệ Tim mạch / Bài 1: Đại cương về hệ tim mạch và hệ bạch huyết"),
    (216, 231, "Chương 4: Hệ Tim mạch / Bài 2: Tim"),
    (232, 243, "Chương 4: Hệ Tim mạch / Bài 3: Mạch máu ở ngực - bụng"),
    (244, 276, "Chương 4: Hệ Tim mạch / Bài 4: Mạch máu đầu - cổ"),
    (277, 290, "Chương 4: Hệ Tim mạch / Bài 5: Mạch máu chi trên"),
    (291, 307, "Chương 4: Hệ Tim mạch / Bài 6: Mạch máu chi dưới"),
    (308, 321, "Chương 5: Hệ Thần kinh / Bài 1: Đại cương về hệ thần kinh"),
    (322, 338, "Chương 5: Hệ Thần kinh / Bài 2: Tủy sống"),
    (339, 351, "Chương 5: Hệ Thần kinh / Bài 3: Thân não"),
    (352, 360, "Chương 5: Hệ Thần kinh / Bài 4: Tiểu não"),
    (361, 369, "Chương 5: Hệ Thần kinh / Bài 5: Gian não"),
    (370, 382, "Chương 5: Hệ Thần kinh / Bài 6: Đại não"),
    (383, 393, "Chương 5: Hệ Thần kinh / Bài 7: Hệ viền"),
    (394, 439, "Chương 5: Hệ Thần kinh / Bài 8: Các thần kinh sọ"),
    (440, 453, "Chương 5: Hệ Thần kinh / Bài 9: Thần kinh sống: thần kinh của cổ và chi trên"),
    (454, 464, "Chương 5: Hệ Thần kinh / Bài 10: Thần kinh sống: thần kinh của chi dưới"),
    (465, 477, "Chương 5: Hệ Thần kinh / Bài 11: Hệ thần kinh tự chủ"),
    (478, 490, "Chương 5: Hệ Thần kinh / Bài 12: Tai"),
    (491, 507, "Chương 5: Hệ Thần kinh / Bài 13: Mắt và các cấu trúc mắt phụ"),
    (508, 520, "Chương 6: Hệ Nội tiết"),
    (521, 530, "Chương 7: Hệ Tiết niệu / Bài 1: Thận"),
    (531, 535, "Chương 7: Hệ Tiết niệu / Bài 2: Niệu quản"),
    (536, 540, "Chương 7: Hệ Tiết niệu / Bài 3: Bàng quang"),
    (541, 546, "Chương 7: Hệ Tiết niệu / Bài 4: Niệu đạo"),
    (547, 561, "Chương 8: Hệ Sinh dục / Bài 1: Hệ sinh dục nam"),
    (562, 584, "Chương 8: Hệ Sinh dục / Bài 2: Hệ sinh dục nữ"),
    (585, 596, "Chương 9: Hệ Hô hấp / Bài 1: Mũi"),
    (597, 609, "Chương 9: Hệ Hô hấp / Bài 2: Hầu"),
    (610, 622, "Chương 9: Hệ Hô hấp / Bài 3: Thanh quản"),
    (623, 639, "Chương 9: Hệ Hô hấp / Bài 4: Khí quản, phế quản và phổi"),
    (640, 648, "Chương 10: Hệ Tiêu hóa / Bài 1: Miệng và các cấu trúc phụ thuộc miệng"),
    (649, 655, "Chương 10: Hệ Tiêu hóa / Bài 2: Thực quản"),
    (656, 669, "Chương 10: Hệ Tiêu hóa / Bài 3: Dạ dày"),
    (670, 682, "Chương 10: Hệ Tiêu hóa / Bài 4: Ruột non"),
    (683, 695, "Chương 10: Hệ Tiêu hóa / Bài 5: Gan"),
    (696, 699, "Chương 10: Hệ Tiêu hóa / Bài 6: Tụy"),
    (700, 728, "Chương 10: Hệ Tiêu hóa / Bài 7: Ruột già"),
    (729, 730, "Danh mục tài liệu tham khảo"),
]

WATERMARK_LINE_RE = re.compile(
    r"^\s*(?:GMHS\.vn(?:\s*Thư\s*Viện\s*Ebook\s*Y\s*Khoa)?|Thư\s*Viện\s*Ebook\s*Y\s*Khoa|Y\s*Khoa?)\s*$",
    re.IGNORECASE,
)

VI_INTRODUCER_PHRASES: tuple[str, ...] = (
    "hay còn được gọi là",
    "còn được gọi là",
    "được gọi là",
    "hay còn gọi là",
    "còn gọi là",
    "được xem như là",
    "được coi là",
    "nối tiếp với",
    "tạo thành bởi",
    "hình thành nên",
    "tạo nên bởi",
    "để tạo nên",
    "để tạo thành",
    "tạo thành",
    "tạo nên",
    "tạo ra",
    "hình thành",
    "mang tên",
    "gọi là",
    "tên là",
    "hay là",
    "hoặc là",
    "tức là",
    "tức",
    "hay",
    "hoặc",
    "như",
    "gồm có",
    "bao gồm",
    "gồm",
    "có một",
    "có các",
    "có hai",
    "có ba",
    "là một",
    "với",
    "và",
    "có",
    "là",
)

EN_HEAD_TO_VI_HEADS: dict[str, tuple[str, ...]] = {
    "epicondyle": ("mỏm trên lồi cầu",),
    "condyle": ("lồi cầu",),
    "supracondylar": ("trên lồi cầu", "mào trên lồi cầu"),
    "tuberosity": ("lồi củ",),
    "tubercle": ("củ",),
    "acromion": ("mỏm cùng vai",),
    "process": ("mỏm",),
    "crest": ("mào",),
    "ridge": ("mào", "gờ"),
    "sulcus": ("rãnh",),
    "groove": ("rãnh",),
    "fossa": ("hố",),
    "notch": ("khuyết",),
    "incisura": ("khuyết",),
    "spine": ("gai",),
    "spina": ("gai",),
    "border": ("bờ",),
    "margin": ("bờ",),
    "angle": ("góc",),
    "facet": ("diện khớp", "mặt khớp", "diện"),
    "surface": ("mặt", "diện"),
    "neck": ("cổ",),
    "capitulum": ("chỏm con",),
    "trochlea": ("ròng rọc",),
    "head": ("chỏm", "đầu"),
    "caput": ("chỏm", "đầu"),
    "lip": ("mép",),
    "shaft": ("thân",),
    "body": ("thân",),
    "fontanelle": ("thóp", "điểm thóp"),
    "fonticulus": ("thóp",),
    "suture": ("đường khớp", "khớp"),
    "joint": ("khớp",),
    "articulation": ("khớp",),
    "bone": ("xương",),
    "os": ("xương",),
    "humerus": ("xương cánh tay",),
    "scapula": ("xương vai",),
    "clavicle": ("xương đòn",),
    "radius": ("xương quay",),
    "ulna": ("xương trụ",),
    "femur": ("xương đùi",),
    "tibia": ("xương chày",),
    "fibula": ("xương mác",),
    "sternum": ("xương ức",),
    "rib": ("xương sườn",),
    "vertebra": ("đốt sống",),
    "muscle": ("cơ",),
    "musculus": ("cơ",),
    "tendon": ("gân",),
    "fascia": ("mạc",),
    "aponeurosis": ("cân",),
    "ligament": ("dây chằng",),
    "membrane": ("màng",),
    "capsule": ("bao khớp", "bao"),
    "bursa": ("túi thanh mạc", "túi hoạt dịch"),
    "artery": ("động mạch",),
    "arteria": ("động mạch",),
    "vein": ("tĩnh mạch",),
    "vena": ("tĩnh mạch",),
    "sinus": ("xoang",),
    "plexus": ("đám rối",),
    "nerve": ("thần kinh", "dây thần kinh"),
    "nervus": ("thần kinh",),
    "ganglion": ("hạch",),
    "node": ("hạch",),
    "nodes": ("các hạch", "hạch"),
    "tract": ("dải", "bó"),
    "fasciculus": ("bó",),
    "fasciculi": ("các bó", "bó"),
    "fibres": ("các sợi", "sợi"),
    "fibers": ("các sợi", "sợi"),
    "cortex": ("vỏ", "vỏ não"),
    "gyrus": ("hồi",),
    "peduncle": ("cuống",),
    "skeleton": ("khung sợi", "bộ xương"),
    "enlargement": ("phình",),
    "utricle": ("túi bầu dục",),
    "sphincter": ("cơ thắt",),
    "bronchus": ("phế quản",),
    "anatomy": ("giải phẫu học", "giải phẫu"),
    "plane": ("mặt phẳng",),
    "planes": ("các mặt phẳng", "mặt phẳng"),
    "nucleus": ("nhân",),
    "foramen": ("lỗ",),
    "aperture": ("lỗ",),
    "ostium": ("lỗ",),
    "orifice": ("lỗ",),
    "canal": ("ống",),
    "canaliculus": ("tiểu quản", "ống"),
    "meatus": ("ngách", "ống"),
    "fissure": ("khe",),
    "hiatus": ("lỗ", "khe"),
    "cleft": ("khe",),
    "cavity": ("ổ", "khoang", "hốc"),
    "cavum": ("ổ",),
    "arch": ("cung",),
    "wing": ("cánh",),
    "horn": ("sừng",),
    "lobe": ("thùy",),
    "lobule": ("tiểu thùy",),
    "segment": ("phân thùy", "đoạn"),
    "gland": ("tuyến",),
    "duct": ("ống",),
    "valve": ("van",),
    "septum": ("vách",),
    "wall": ("thành",),
    "fold": ("nếp",),
    "pouch": ("túi",),
    "recess": ("ngách",),
    "space": ("khoang",),
    "triangle": ("tam giác",),
    "region": ("vùng",),
    "part": ("phần",),
    "portion": ("phần",),
    "root": ("rễ",),
    "trunk": ("thân",),
    "branch": ("nhánh",),
    "ramus": ("nhánh",),
    "division": ("ngành", "nhánh"),
    "fracture": ("gãy",),
    "fractures": ("gãy",),
    "dislocation": ("trật khớp",),
    "line": ("đường",),
    "crests": ("các mào", "mào"),
    "eminence": ("gò", "lồi"),
    "protuberance": ("ụ",),
    "impression": ("ấn", "vết ấn"),
    "depression": ("chỗ lõm", "hố"),
}

UNACCENTED_VI_BLOCKLIST = {
    "va", "cua", "hay", "hoac", "la", "duoc", "goi", "xem", "hinh", "bang",
    "cac", "nhung", "khong", "nhu", "bo truoc", "bo sau", "bo trong", "bo ngoai",
    "da cat", "khuyet vai", "xuong don", "xuong vai", "trang", "phan", "dinh",
    "cham", "trong", "ngoai", "tren", "duoi", "truoc", "sau", "giua", "ben",
    "phai", "trai", "mot", "hai", "ba", "bon", "nam", "bay", "tam", "chin", "muoi",
    "cat", "cit", "quay", "chom", "giang", "tuy", "hinh", "bai", "chuong", "co",
}

ROMAN_OR_OCR_ROMAN_RE = re.compile(
    r"^(?:[IVXLCDM]+|[ivxlcdm]+|[IVX]{1,4}[HJIl1])$"
)

VERTEBRAL_OR_FIG_CODE_RE = re.compile(
    r"^(?:(?:[CTLSN]\d+|C[IVXIl]+)(?:\s*(?:[-–]|va|và)\s*(?:[CTLSN]?\d+|C?[IVXIl]+|NI|N\d+))*|(?:(?:các|cac)\s+)?H\.?\s*\d+(?:\s*(?:va|và|[-–,])\s*(?:H\.?\s*)?\d+)*)$",
    re.IGNORECASE,
)

NON_ENGLISH_PAREN_RE = re.compile(
    r"^(?:(?:các|cac)?\s*h\.?\s*\d+|hình\s*\d+|bảng\s*\d+|trang\s*\d+|\d+(?:[.,–-]\d+)?(?:\s*(?:cm|mm|ml|g|kg|%))?)$",
    re.IGNORECASE,
)

INLINE_NAMING_RE = re.compile(
    r"^.*\b(?:hay còn được gọi là|còn được gọi là|được gọi là|hay còn gọi là|còn gọi là|gọi là|tên là|tức là|hay là|hoặc là|tức|là)\s+((?:thần kinh|thân kinh|động mạch|tĩnh mạch|cơ|xương|dây chằng|ống|lỗ|hồi|rãnh|mỏm|nhánh|phần|đoạn|mặt|bờ|góc|vùng|tuyến|màng|khoang|túi|nếp|khuyết|mặt phẳng|giải phẫu|vỏ|tủy|hạch|nhân|bó|dải|xoang|khớp|sụn|gân|mạc)\b.+)$",
    re.IGNORECASE,
)

FIGURE_REF_TAIL_RE = re.compile(
    r"\s*\((?:Các\s+)?H\.?\s*\d+[^)]*\)\s*$",
    re.IGNORECASE,
)


@dataclass
class TsvWord:
    block_num: int
    par_num: int
    line_num: int
    word_num: int
    left: int
    top: int
    width: int
    height: int
    conf: float
    text: str

    @property
    def right(self) -> int:
        return self.left + self.width

    @property
    def bottom(self) -> int:
        return self.top + self.height


@dataclass
class TsvLine:
    block_num: int
    par_num: int
    line_num: int
    words: list[TsvWord]
    left: int
    top: int
    right: int
    bottom: int
    text: str

    @property
    def height(self) -> int:
        return max(1, self.bottom - self.top)


def chapter_for_page(page: int) -> str:
    for start, end, title in CHAPTER_RANGES:
        if start <= page <= end:
            return title
    return f"Trang {page}"


def top_level_chapter(chapter: str) -> str:
    return chapter.split(" / ", 1)[0].strip()


VALID_ANATOMICAL_WORDS: set[str] = {
    "đỉnh", "mỏm", "chỏm", "hố", "lồi", "cầu", "củ", "mào", "rãnh", "khuyết",
    "bờ", "mặt", "diện", "góc", "cổ", "thân", "đầu", "gần", "xa", "xương",
    "khớp", "đường", "sụn", "cơ", "gân", "mạc", "cân", "dây", "chằng", "động",
    "tĩnh", "mạch", "bạch", "huyết", "hạch", "thần", "kinh", "đám", "rối",
    "nhánh", "rễ", "nhân", "thùy", "tiểu", "phân", "đoạn", "phần", "ống", "lỗ",
    "khe", "xoang", "túi", "bao", "màng", "vách", "thành", "nếp", "ngách",
    "khoang", "vùng", "cung", "vòng", "cánh", "sừng", "trụ", "bó", "dải",
    "hồi", "thể", "van", "tâm", "nhĩ", "thất", "phổi", "khí", "phế", "thanh",
    "thực", "hầu", "mũi", "miệng", "quản", "dạ", "dày", "ruột", "tá", "hỗng",
    "manh", "kết", "đại", "trực", "tràng", "gan", "mật", "tụy", "lách", "thận",
    "niệu", "bàng", "quang", "đạo", "tử", "buồng", "trứng", "hoàn", "tuyến",
    "não", "tủy", "sống", "chẩm", "trán", "thái", "dương", "bướm", "sàng",
    "lệ", "gò", "má", "hàm", "đòn", "vai", "quay", "chậu", "đùi", "chày",
    "mác", "gót", "sên", "thuyền", "hộp", "chêm", "ức", "sườn", "đốt", "ngực",
    "bụng", "lưng", "chũm", "trâm", "vẹt", "quạ", "khuỷu", "ròng", "rọc",
    "mép", "gai", "phẫu", "giải", "gãy", "mắt", "tai", "ốc", "tiền", "giác",
    "võng", "củng", "giáp", "nhẫn", "phễu", "nắp", "lưỡi", "răng", "nướu",
    "vòm", "amidan", "hạnh", "nhũ", "rốn", "bẹn", "đáy", "nền", "ổ", "chảo",
    "cối", "mấu", "chuyển", "gian", "trước", "sau", "trên", "dưới", "trong",
    "ngoài", "giữa", "bên", "phải", "trái", "lớn", "bé", "nhỏ", "dài", "ngắn",
    "rộng", "hẹp", "nông", "sâu", "thẳng", "chéo", "ngang", "dọc", "tròn",
    "vuông", "tam", "tứ", "nhị", "bán", "nguyệt", "nhất", "hai", "ba", "bốn",
}

PRESERVE_UPPER_WORDS_RE = re.compile(
    r"^(?:[IVXLCDM]+|(?:C|T|L|S|N|TL)\d+|AV|SA|DNA|RNA|CNS|PNS|CSF|ATP)$"
)


def fold_vi_skeleton(s: str) -> str:
    s = s.replace("đ", "d").replace("Đ", "D")
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn").lower()


def preserve_word_case(original: str, replacement_lower: str) -> str:
    if original.isupper() and len(original) > 1:
        return replacement_lower.upper()
    if original and original[0].isupper():
        return replacement_lower[0].upper() + replacement_lower[1:]
    return replacement_lower


def post_correct_vietnamese(
    vi_raw: str,
    vi_tesseract: str | None,
    en_term: str,
    is_heading: bool = False,
) -> tuple[str, bool]:
    """Deterministically normalize single-tone OCR slips using English context and TSV consensus."""
    cur = normalize_spaces(unicodedata.normalize("NFC", vi_raw))
    if not cur:
        return cur, False

    words = cur.split()
    tess_words = normalize_spaces(unicodedata.normalize("NFC", vi_tesseract)).split() if vi_tesseract else []

    # Layer A: normalize errant ALL-CAPS non-acronym words in mixed-case phrases (e.g., "CỦ delta" -> "củ delta")
    has_lower_word = any(any(ch.islower() for ch in w) for w in words)
    if has_lower_word and len(words) >= 2:
        new_words: list[str] = []
        for idx, w in enumerate(words):
            if w.isupper() and len(w) >= 2 and not PRESERVE_UPPER_WORDS_RE.match(w):
                if idx == 0 and tess_words and len(tess_words) == len(words) and tess_words[0] and tess_words[0][0].isupper():
                    new_words.append(w[0] + w[1:].lower())
                else:
                    new_words.append(w.lower())
            else:
                new_words.append(w)
        words = new_words

    # Layer B1: unambiguous single-word anatomical OCR fixes
    unambiguous_single = {
        "móm": "mỏm",
        "mòm": "mỏm",
        "môm": "mỏm",
        "chóm": "chỏm",
        "chòm": "chỏm",
        "chôm": "chỏm",
        "khuyu": "khuỷu",
        "khuỳu": "khuỷu",
        "rdnh": "rãnh",
        "rảnh": "rãnh",
    }
    for i, w in enumerate(words):
        wl = w.lower()
        if wl in unambiguous_single:
            words[i] = preserve_word_case(w, unambiguous_single[wl])

    # Layer B2: unambiguous multi-word fixes
    bigram_fixes = [
        (("lôi", "cầu"), ("lồi", "cầu")),
        (("lối", "cầu"), ("lồi", "cầu")),
        (("lòi", "cầu"), ("lồi", "cầu")),
        (("lôi", "củ"), ("lồi", "củ")),
        (("lối", "củ"), ("lồi", "củ")),
        (("lòi", "củ"), ("lồi", "củ")),
        (("thân", "kinh"), ("thần", "kinh")),
        (("giải", "phầu"), ("giải", "phẫu")),
        (("giải", "phâu"), ("giải", "phẫu")),
        (("đâu", "xa"), ("đầu", "xa")),
        (("đâu", "gần"), ("đầu", "gần")),
        (("xương", "châm"), ("xương", "chẩm")),
        (("nhị", "đâu"), ("nhị", "đầu")),
        (("tam", "đâu"), ("tam", "đầu")),
        (("tứ", "đâu"), ("tứ", "đầu")),
        (("nhỉ", "đầu"), ("nhị", "đầu")),
        (("khớp", "bit", "động"), ("khớp", "bất", "động")),
        (("đông", "mạch"), ("động", "mạch")),
        (("tính", "mạch"), ("tĩnh", "mạch")),
        (("tỉnh", "mạch"), ("tĩnh", "mạch")),
        (("dây", "chăng"), ("dây", "chằng")),
        (("dây", "chẳng"), ("dây", "chằng")),
        (("tiền", "định"), ("tiền", "đình")),
        (("tiên", "đình"), ("tiền", "đình")),
        (("mặt", "phăng"), ("mặt", "phẳng")),
        (("mặt", "phắng"), ("mặt", "phẳng")),
        (("năm", "ngang"), ("nằm", "ngang")),
        (("phế", "quân"), ("phế", "quản")),
        (("phế", "quán"), ("phế", "quản")),
        (("bám", "tận"), ("bám", "tận")),
    ]
    for src_seq, dst_seq in bigram_fixes:
        n = len(src_seq)
        for i in range(len(words) - n + 1):
            if tuple(words[i + j].lower() for j in range(n)) == src_seq:
                for j in range(n):
                    words[i + j] = preserve_word_case(words[i + j], dst_seq[j])

    # Layer B3: English-context-gated fixes (preserving skeleton)
    en_lower = en_term.lower()
    en_words = set(re.findall(r"[a-z]+", en_lower))
    if ("đầu", "gân") == tuple(w.lower() for w in words[:2]) and (is_heading or "proximal" in en_words) and "tendon" not in en_words:
        words[1] = preserve_word_case(words[1], "gần")

    context_rules: list[tuple[set[str], tuple[str, ...], str]] = [
        ({"hồ", "hỗ", "hổ"}, ("fossa", "fovea", "pit", "depression"), "hố"),
        ({"hôi"}, ("gyrus", "gyri"), "hồi"),
        ({"đinh"}, ("parietal", "apex", "vertex", "apical"), "đỉnh"),
        ({"mật"}, ("facet", "articular", "surface", "surfaces"), "mặt"),
        ({"mao"}, ("crest", "crests", "ridge"), "mào"),
        ({"gây"}, ("fracture", "fractures"), "gãy"),
        ({"tru"}, ("ulnar", "ulna", "crus", "crura", "pillar"), "trụ"),
        ({"qua"}, ("coracoid", "coraco"), "quạ"),
        ({"vet"}, ("coronoid",), "vẹt"),
        ({"cu", "cù"}, ("tubercle", "tuberosity", "tuber", "tuberculum"), "củ"),
        ({"bo", "bơ"}, ("border", "margin"), "bờ"),
        ({"châm", "cham"}, ("occipital",), "chẩm"),
        ({"bươm", "buom"}, ("sphenoid",), "bướm"),
        ({"sang"}, ("ethmoid",), "sàng"),
        ({"tran"}, ("frontal",), "trán"),
        ({"don"}, ("clavicle", "clavicular"), "đòn"),
        ({"khuyêt", "khuyet"}, ("notch", "incisura"), "khuyết"),
        ({"chăng", "chang"}, ("ligament",), "chằng"),
        ({"tinh", "tình"}, ("vein", "venous", "vena"), "tĩnh"),
        ({"đông", "dộng"}, ("artery", "arterial", "arteria"), "động"),
        ({"gan"}, ("tendon", "tendo", "tendinous"), "gân"),
        ({"chu"}, ("common", "aort", "cava", "caval", "main", "chief", "principal", "major"), "chủ"),
        ({"định"}, ("vestibul",), "đình"),
        ({"tuy", "tùy"}, ("pancrea",), "tụy"),
        ({"tùy"}, ("spinal", "medull", "cord"), "tủy"),
        ({"mảng"}, ("membran", "mening", "pleur", "periton", "pericard", "fascia", "tunica", "sheath"), "màng"),
        ({"cánh"}, ("carotid",), "cảnh"),
        ({"nào"}, ("cereb", "brain", "enceph"), "não"),
        ({"mia"}, ("vomer",), "mía"),
        ({"chom"}, ("head", "caput", "capitulum"), "chỏm"),
        ({"phái"}, ("right",), "phải"),
        ({"thắng"}, ("straight", "rectus"), "thẳng"),
        ({"ngôi"}, ("ischi",), "ngồi"),
        ({"ta"}, ("descriptive",), "tả"),
    ]
    for src_set, en_prefixes, target_vi in context_rules:
        if any(any((p in ew if len(p) >= 4 else ew.startswith(p)) for p in en_prefixes) for ew in en_words):
            for i, w in enumerate(words):
                if w.lower() in src_set:
                    words[i] = preserve_word_case(w, target_vi)

    # Layer C: Tesseract/VietOCR same-skeleton consensus using VALID_ANATOMICAL_WORDS
    if tess_words and len(tess_words) == len(words):
        for i, (wc, wt) in enumerate(zip(words, tess_words)):
            if wc.lower() != wt.lower() and fold_vi_skeleton(wc) == fold_vi_skeleton(wt):
                if wt.lower() in VALID_ANATOMICAL_WORDS and wc.lower() not in VALID_ANATOMICAL_WORDS:
                    words[i] = preserve_word_case(wc, wt.lower())

    final = normalize_spaces(" ".join(words))
    return final, (final != cur)


def post_correct_heading(heading_text: str, tsv_heading_text: str | None = None) -> str:
    m = re.match(r"^(.*?)(\s*\([^()]+\)\s*)$", heading_text)
    if m:
        vi_part, en_suffix = m.group(1).strip(), m.group(2)
        en_inner = en_suffix.strip()[1:-1]
    else:
        vi_part, en_suffix, en_inner = heading_text.strip(), "", ""
    tsv_vi = None
    if tsv_heading_text:
        tm = re.match(r"^(.*?)(?:\s*\([^()]+\)\s*)?$", tsv_heading_text.strip())
        tsv_vi = tm.group(1).strip() if tm else None
    corrected_vi, _ = post_correct_vietnamese(vi_part, tsv_vi, en_inner, is_heading=True)
    return f"{corrected_vi}{en_suffix}".strip()


def find_pdf_path(explicit_pdf: str | None) -> Path:
    if explicit_pdf:
        p = Path(explicit_pdf)
        if not p.is_absolute():
            p = ROOT / p
        if not p.exists():
            raise FileNotFoundError(f"PDF not found: {p}")
        return p
    if not DEFAULT_LOCAL_SOURCES.exists():
        raise FileNotFoundError(f"Missing directory: {DEFAULT_LOCAL_SOURCES}")
    pdfs = sorted(DEFAULT_LOCAL_SOURCES.glob("*.pdf"))
    if not pdfs:
        raise FileNotFoundError(f"No PDF found in {DEFAULT_LOCAL_SOURCES}")
    for candidate in pdfs:
        norm = unicodedata.normalize("NFC", candidate.name).lower()
        if "yhn 2025" in norm or "giai phau" in norm or "giải phẫu" in norm:
            return candidate
    return pdfs[0]


def find_tesseract_cmd(explicit_cmd: str | None) -> str:
    if explicit_cmd:
        if Path(explicit_cmd).exists() or shutil.which(explicit_cmd):
            return explicit_cmd
        raise FileNotFoundError(f"Tesseract executable not found: {explicit_cmd}")
    local_portable = DEFAULT_LOCAL_SOURCES / "tesseract" / "tesseract.exe"
    if local_portable.exists():
        return str(local_portable)
    found = shutil.which("tesseract")
    if found:
        return found
    candidates = [
        Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe"),
        Path(r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe"),
        Path(os.environ.get("LOCALAPPDATA", "")) / "Programs" / "Tesseract-OCR" / "tesseract.exe",
    ]
    for cand in candidates:
        if cand.exists():
            return str(cand)
    raise FileNotFoundError("Could not locate tesseract.exe on PATH or standard install paths.")


def parse_pages_spec(spec: str, total_pages: int) -> list[int]:
    pages: list[int] = []
    seen: set[int] = set()
    for part in spec.split(","):
        token = part.strip()
        if not token:
            continue
        if "-" in token:
            left, right = token.split("-", 1)
            start = int(left.strip())
            end = int(right.strip())
            if start < 1 or end > total_pages or start > end:
                raise ValueError(f"Invalid page range '{token}' for 1..{total_pages}")
            for pg in range(start, end + 1):
                if pg not in seen:
                    seen.add(pg)
                    pages.append(pg)
        else:
            pg = int(token)
            if pg < 1 or pg > total_pages:
                raise ValueError(f"Invalid page number {pg} for 1..{total_pages}")
            if pg not in seen:
                seen.add(pg)
                pages.append(pg)
    return pages


def score_vietnamese_text(raw_text: str) -> dict[str, Any]:
    cleaned = raw_text.replace("GMHS.vn Thư Viện Ebook Y Khoa", "")
    alpha = sum(1 for ch in cleaned if ch.isalpha())
    vi_chars = sum(1 for ch in cleaned if ch in VI_DIACRITIC_CHARS)
    replacement_chars = cleaned.count("\ufffd")
    garbage_matches = re.findall(
        r"[\ufffd€§¢°£¥<>]|(?<=[a-zA-Z])[0-9?()](?=[a-zA-Z])",
        cleaned,
    )
    vi_ratio = vi_chars / max(alpha, 1)
    garbage_ratio = len(garbage_matches) / max(alpha, 1)
    is_clean = alpha >= 50 and vi_ratio >= 0.12 and replacement_chars == 0 and garbage_ratio < 0.01
    return {
        "alpha_chars": alpha,
        "vi_diacritic_chars": vi_chars,
        "vi_ratio": round(vi_ratio, 4),
        "replacement_chars": replacement_chars,
        "garbage_count": len(garbage_matches),
        "garbage_ratio": round(garbage_ratio, 4),
        "is_clean": is_clean,
    }


def clean_ocr_text(text: str) -> str:
    text = unicodedata.normalize("NFC", text)
    lines: list[str] = []
    for raw_line in text.splitlines():
        line = raw_line.rstrip()
        if WATERMARK_LINE_RE.match(line):
            continue
        line = re.sub(r"\s*GMHS\.vn\s*Thư\s*Viện\s*Ebook\s*Y\s*Khoa\s*", " ", line, flags=re.IGNORECASE).rstrip()
        lines.append(line)
    out: list[str] = []
    blank_run = 0
    for line in lines:
        if not line.strip():
            blank_run += 1
            if blank_run <= 1:
                out.append("")
        else:
            blank_run = 0
            out.append(line)
    return "\n".join(out).strip() + "\n"


def run_tesseract_cmd(
    png_bytes: bytes,
    tesseract_cmd: str,
    tessdata_dir: Path,
    dpi: int,
    tsv: bool = False,
) -> str:
    cmd = [
        tesseract_cmd,
        "stdin",
        "stdout",
        "--tessdata-dir",
        str(tessdata_dir),
        "-l",
        "vie+eng",
        "--oem",
        "1",
        "--psm",
        "3",
        "--dpi",
        str(dpi),
    ]
    if tsv:
        cmd.extend(["-c", "tessedit_create_tsv=1", "-c", "tessedit_create_txt=0"])
    proc = subprocess.run(
        cmd,
        input=png_bytes,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=False,
    )
    if proc.returncode != 0:
        err = proc.stderr.decode("utf-8", errors="replace")
        raise RuntimeError(f"Tesseract failed (exit {proc.returncode}): {err}")
    return proc.stdout.decode("utf-8", errors="replace")


def has_vietnamese_diacritics(text: str) -> bool:
    return any(ch in VI_DIACRITIC_CHARS for ch in text)


def normalize_spaces(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def is_clean_en_term(phrase: str) -> bool:
    phrase = normalize_spaces(phrase).strip("., ")
    if not phrase or len(phrase) > 100:
        return False
    if has_vietnamese_diacritics(phrase):
        return False
    if NON_ENGLISH_PAREN_RE.match(phrase):
        return False
    if ROMAN_OR_OCR_ROMAN_RE.match(phrase):
        return False
    if VERTEBRAL_OR_FIG_CODE_RE.match(phrase):
        return False
    if not re.fullmatch(r"[A-Za-z0-9\s\-',.]+", phrase):
        return False
    words = phrase.split()
    if not (1 <= len(words) <= 12):
        return False
    alpha_count = sum(1 for ch in phrase if ch.isalpha())
    if alpha_count < 3:
        return False
    if not any(len(re.sub(r"[^A-Za-z]", "", w)) >= 3 for w in words):
        return False
    if re.fullmatch(r"(?:[A-Z]\.?\s*\d+|\d+|[A-Za-z])", phrase):
        return False
    # Reject single short token <= 3 chars unless it's a genuine anatomical noun (e.g., ear, eye, rib, hip, jaw, lip, arm, leg, gum, sac)
    GENUINE_3LETTER_EN = {"ear", "eye", "rib", "hip", "jaw", "lip", "arm", "leg", "gum", "sac", "os"}
    if len(words) == 1 and len(phrase) <= 3 and phrase.lower() not in GENUINE_3LETTER_EN:
        return False
    lowered_words = [w.strip(".,'").lower() for w in words]
    joined = " ".join(lowered_words)
    if joined in UNACCENTED_VI_BLOCKLIST:
        return False
    if len(lowered_words) >= 2 and all(w in UNACCENTED_VI_BLOCKLIST for w in lowered_words):
        return False
    if len(lowered_words) == 1 and lowered_words[0] in UNACCENTED_VI_BLOCKLIST:
        return False
    return True


def split_en_and_alt(raw_inner: str) -> tuple[str, str | None] | None:
    inner = normalize_spaces(raw_inner)
    if not inner or len(inner) > 100:
        return None
    if has_vietnamese_diacritics(inner):
        return None
    if NON_ENGLISH_PAREN_RE.match(inner):
        return None

    parts = [normalize_spaces(p) for p in re.split(r"\s*[;/]\s*", inner) if normalize_spaces(p)]
    if not parts:
        return None

    if not is_clean_en_term(parts[0]):
        return None
    en = parts[0].strip("., ")
    alt: str | None = None
    if len(parts) > 1 and is_clean_en_term(parts[1]):
        alt = parts[1].strip("., ")
    return en, alt


CHAPTER_LESSON_PREFIX_RE = re.compile(
    r"^(?:Chương\s+\d+\s+[^()]*?Bài\s+\d+\s+|Hệ\s+[^()]*?Bài\s+\d+\s+|Bài\s+\d+\s+|Chương\s+\d+\s+)",
    re.IGNORECASE,
)


def strip_leading_introducers(span: str) -> str:
    s = span.strip(" \t\r\n.,;:!?\"'“”‘’•·-–—(")
    s = re.sub(r"^(?:\d+(?:\.\d+)*\.?|[a-zA-Z]\))\s+", "", s).strip()
    s = CHAPTER_LESSON_PREFIX_RE.sub("", s).strip()
    changed = True
    while changed and s:
        changed = False
        lower = s.lower()
        for phrase in VI_INTRODUCER_PHRASES:
            prefix = phrase + " "
            if lower.startswith(prefix):
                s = s[len(prefix) :].strip(" \t.,;:!?-–—")
                changed = True
                break
    return s.strip()


def anchor_by_english_head(vi_span: str, en_term: str) -> tuple[str, bool]:
    """Use the English anatomical head noun to find the exact Vietnamese head start."""
    head_phrase = re.split(r"\b(?:of|for|on|in|to|at|from)\b", en_term, maxsplit=1, flags=re.IGNORECASE)[0]
    head_words = [w.strip(".,'").lower() for w in re.split(r"[\s\-]+", head_phrase) if w.strip(".,'")]
    all_words = [w.strip(".,'").lower() for w in re.split(r"[\s\-]+", en_term) if w.strip(".,'")]
    ordered_words = list(reversed(head_words)) + [w for w in reversed(all_words) if w not in head_words]

    def fold_vi(s: str) -> str:
        s = s.replace("đ", "d").replace("Đ", "D")
        return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")

    orig_indices = [idx for idx, ch in enumerate(vi_span) if unicodedata.category(ch) != "Mn"]
    folded_span = "".join(fold_vi(vi_span[idx]) for idx in orig_indices)

    def match_head_group(heads: tuple[str, ...]) -> tuple[str, bool] | None:
        lower = vi_span.lower()
        for h in heads:
            if lower.startswith(h + " ") or lower == h:
                return vi_span, True
        best_tail: str | None = None
        best_start = -1
        for h in heads:
            pattern = re.compile(rf"(?<!\w){re.escape(h)}(?:\s|$)", re.IGNORECASE)
            for m in reversed(list(pattern.finditer(vi_span))):
                tail = vi_span[m.start() :].strip()
                if len(tail.split()) <= 9 and m.start() > best_start:
                    best_start = m.start()
                    best_tail = tail
                    break
        for h in heads:
            fh = fold_vi(h)
            pattern = re.compile(rf"(?<!\w){re.escape(fh)}(?:\s|$)", re.IGNORECASE)
            for m in reversed(list(pattern.finditer(folded_span))):
                orig_start = orig_indices[m.start()]
                tail = vi_span[orig_start:].strip()
                if len(tail.split()) <= 9 and orig_start > best_start:
                    best_start = orig_start
                    best_tail = tail
                    break
        if best_tail is not None:
            return best_tail, True
        return None

    for w in ordered_words:
        if w in EN_HEAD_TO_VI_HEADS:
            res = match_head_group(EN_HEAD_TO_VI_HEADS[w])
            if res is not None:
                return res

    return vi_span, False


def clean_vietnamese_term(raw_left: str, en_term: str) -> tuple[str, float] | None:
    # Split only on punctuation, em-dash, or clause-boundary list-bullet, NEVER on intra-phrase " - " / " – "
    normalized_raw = normalize_spaces(raw_left)
    parts = re.split(r"(?:[.;:!?()]|\s+—\s+|,\s+)", normalized_raw)
    clause = normalize_spaces(parts[-1] if parts else normalized_raw)
    if not clause:
        return None

    # Reject OCR digit-garbage / blank-box artifacts like "001000000114 cap"
    if re.search(r"\d{5,}", clause):
        return None

    inline_match = INLINE_NAMING_RE.match(clause)
    if inline_match:
        clause = inline_match.group(1).strip()

    term = strip_leading_introducers(clause)
    if not term:
        return None

    anchored, head_matched = anchor_by_english_head(term, en_term)
    term = strip_leading_introducers(anchored)
    if not term:
        return None

    words = term.split()
    if len(words) > 7 and not head_matched:
        m = re.search(
            r"^.*\b(?:là|có|gồm|tạo nên|tạo thành|ở|trên|dưới|trong|giữa)\s+(.+)$",
            term,
            flags=re.IGNORECASE,
        )
        if m:
            term = strip_leading_introducers(m.group(1).strip())
            words = term.split()

    if not term or len(words) > 10 or len(term) < 2:
        return None
    if not any(ch.isalpha() for ch in term):
        return None
    if term.lower() == en_term.lower():
        return None
    # Reject single unaccented short junk tokens for multi-word English concepts (e.g. "cap" for "secondary olfactory cortex")
    if len(words) == 1 and len(en_term.split()) >= 2 and not has_vietnamese_diacritics(term) and len(term) <= 4:
        return None

    term = term.strip(" \t.,;:!?\"'“”‘’•·-–—(")
    confidence = 0.92 if head_matched else 0.85
    if has_vietnamese_diacritics(term):
        confidence += 0.04
    if 1 <= len(term.split()) <= 5:
        confidence += 0.02
    if len(term.split()) > 6:
        confidence -= 0.08
    confidence = round(min(max(confidence, 0.5), 0.99), 2)
    return term, confidence


def extract_pairs_from_text(
    text: str,
    pdf_page: int,
    printed_page: int | None,
    chapter: str,
    extraction_method: str,
) -> list[dict[str, Any]]:
    paragraphs: list[str] = []
    buf: list[str] = []
    for raw_line in text.splitlines():
        stripped = raw_line.strip()
        if not stripped:
            if buf:
                paragraphs.append(" ".join(buf))
                buf = []
        else:
            if buf and buf[-1].endswith("-") and not buf[-1].endswith(" -") and re.match(r"^[A-Za-z]", stripped):
                buf[-1] = buf[-1][:-1] + stripped
            else:
                buf.append(stripped)
    if buf:
        paragraphs.append(" ".join(buf))

    results: list[dict[str, Any]] = []
    seen_keys: set[tuple[str, str, str | None, int]] = set()

    for para in paragraphs:
        for match in re.finditer(r"\(([^()]{2,120})\)", para):
            parsed = split_en_and_alt(match.group(1))
            if not parsed:
                continue
            en_term, alt_term = parsed
            left_context = para[max(0, match.start() - 180) : match.start()]
            cleaned = clean_vietnamese_term(left_context, en_term)
            if not cleaned:
                continue
            vi_term, confidence = cleaned
            key = (vi_term.lower(), en_term.lower(), alt_term.lower() if alt_term else None, pdf_page)
            if key in seen_keys:
                continue
            seen_keys.add(key)
            results.append(
                {
                    "vi": vi_term,
                    "en": en_term,
                    "latin_or_alt": alt_term,
                    "chapter": chapter,
                    "section_heading": None,
                    "pdf_page": pdf_page,
                    "printed_page": printed_page,
                    "extraction_method": extraction_method,
                    "confidence": confidence,
                }
            )
    return results


# ---------------------------------------------------------------------------
# Hybrid TSV + VietOCR pipeline
# ---------------------------------------------------------------------------


def load_vietocr_predictor(weights_path: Path, torch_threads: int) -> Any:
    import torch
    import yaml
    from vietocr.tool.config import Cfg
    from vietocr.tool.predictor import Predictor

    torch.set_num_threads(max(1, torch_threads))

    base_yml = weights_path.parent / "base.yml"
    model_yml = weights_path.parent / "vgg-seq2seq.yml"
    if not base_yml.exists() or not model_yml.exists():
        raise FileNotFoundError(
            f"Missing VietOCR YAML configs in {weights_path.parent}. Expected base.yml and vgg-seq2seq.yml."
        )
    if not weights_path.exists():
        raise FileNotFoundError(f"Missing VietOCR weights: {weights_path}")

    with base_yml.open(encoding="utf-8") as f:
        cfg_dict = yaml.safe_load(f)
    with model_yml.open(encoding="utf-8") as f:
        cfg_dict.update(yaml.safe_load(f))

    cfg = Cfg(cfg_dict)
    cfg["weights"] = str(weights_path)
    cfg["cnn"]["pretrained"] = False
    cfg["device"] = "cpu"
    cfg["predictor"]["beamsearch"] = False
    return Predictor(cfg)


def parse_tsv_lines(tsv_text: str, img_w: int, img_h: int) -> tuple[list[TsvLine], int | None]:
    words_by_line: dict[tuple[int, int, int], list[TsvWord]] = {}
    reader = csv.DictReader(io.StringIO(tsv_text), delimiter="\t", quoting=csv.QUOTE_NONE)
    for row in reader:
        if row.get("level") != "5":
            continue
        txt = unicodedata.normalize("NFC", (row.get("text") or "").strip())
        if not txt:
            continue
        w = TsvWord(
            block_num=int(row["block_num"]),
            par_num=int(row["par_num"]),
            line_num=int(row["line_num"]),
            word_num=int(row["word_num"]),
            left=int(row["left"]),
            top=int(row["top"]),
            width=int(row["width"]),
            height=int(row["height"]),
            conf=float(row["conf"]),
            text=txt,
        )
        key = (w.block_num, w.par_num, w.line_num)
        words_by_line.setdefault(key, []).append(w)

    all_lines: list[TsvLine] = []
    for key, wlist in words_by_line.items():
        wlist.sort(key=lambda x: (x.left, x.word_num))
        line_text = " ".join(w.text for w in wlist)
        left = min(w.left for w in wlist)
        top = min(w.top for w in wlist)
        right = max(w.right for w in wlist)
        bottom = max(w.bottom for w in wlist)
        all_lines.append(
            TsvLine(
                block_num=key[0],
                par_num=key[1],
                line_num=key[2],
                words=wlist,
                left=left,
                top=top,
                right=right,
                bottom=bottom,
                text=line_text,
            )
        )

    # Sort reading order roughly by block_num, par_num, line_num
    all_lines.sort(key=lambda ln: (ln.block_num, ln.par_num, ln.line_num))

    # Detect printed page number in bottom or top margin
    printed_page: int | None = None
    margin_candidates: list[tuple[int, int]] = []
    filtered_lines: list[TsvLine] = []
    for ln in all_lines:
        stripped = ln.text.strip()
        if WATERMARK_LINE_RE.match(stripped):
            continue
        if ln.top > 0.93 * img_h and re.search(r"(?:GMHS|Thư\s*Viện|Ebook|Y\s*Kho)", stripped, re.IGNORECASE):
            continue
        if (ln.top > 0.88 * img_h or ln.bottom < 0.10 * img_h) and re.fullmatch(r"\d{1,3}", stripped):
            val = int(stripped)
            if 1 <= val <= 730:
                margin_candidates.append((val, ln.top))
                continue
        filtered_lines.append(ln)

    if margin_candidates:
        # Prefer bottom margin if present
        bottom_cands = [val for val, top in margin_candidates if top > 0.88 * img_h]
        printed_page = bottom_cands[0] if bottom_cands else margin_candidates[0][0]

    return filtered_lines, printed_page


def vietocr_predict_words_group(
    pil_img: Image.Image,
    group_words: list[TsvWord],
    predictor: Any,
    clamp_right_px: int | None = None,
    clamp_left_px: int | None = None,
) -> str:
    """Crop a single-line sequence of TsvWords with padding & aspect-ratio safety, run VietOCR."""
    if not group_words:
        return ""

    img_w, img_h = pil_img.size
    line_h = max(16, max(w.bottom for w in group_words) - min(w.top for w in group_words))
    pad_y = min(5, max(3, int(0.12 * line_h)))
    pad_x = 4

    # Split into chunks if aspect ratio is too wide for VietOCR's max_width=512
    chunks: list[list[TsvWord]] = []
    current: list[TsvWord] = []
    for w in group_words:
        candidate = current + [w]
        span_w = (candidate[-1].right - candidate[0].left) + 2 * pad_x
        span_h = line_h + 2 * pad_y
        if current and ((span_w / max(span_h, 1)) > 11.0 or len(candidate) > 5):
            chunks.append(current)
            current = [w]
        else:
            current = candidate
    if current:
        chunks.append(current)

    texts: list[str] = []
    for idx, chunk in enumerate(chunks):
        x1 = max(0, chunk[0].left - pad_x)
        x2 = min(img_w, chunk[-1].right + pad_x)
        if idx > 0:
            prev_w = chunks[idx - 1][-1]
            x1 = max(x1, (prev_w.right + chunk[0].left) // 2)
        if idx + 1 < len(chunks):
            next_w = chunks[idx + 1][0]
            x2 = min(x2, (chunk[-1].right + next_w.left) // 2)
        if idx == 0 and clamp_left_px is not None:
            x1 = max(x1, clamp_left_px)
        if idx == len(chunks) - 1 and clamp_right_px is not None:
            x2 = min(x2, clamp_right_px)

        y1 = max(0, min(w.top for w in chunk) - pad_y)
        y2 = min(img_h, max(w.bottom for w in chunk) + pad_y)
        if x2 <= x1 + 4 or y2 <= y1 + 4:
            continue

        crop = pil_img.crop((x1, y1, x2, y2))
        pred = unicodedata.normalize("NFC", predictor.predict(crop).strip())
        if pred:
            texts.append(pred)

    return normalize_spaces(" ".join(texts))


def detect_headings_and_run_vietocr(
    pil_img: Image.Image,
    lines: list[TsvLine],
    predictor: Any,
) -> list[dict[str, Any]]:
    """Detect section headings on the page and refine Vietnamese text with VietOCR."""
    img_w, img_h = pil_img.size

    # Group lines by (block_num, par_num)
    paragraphs: dict[tuple[int, int], list[TsvLine]] = {}
    for ln in lines:
        paragraphs.setdefault((ln.block_num, ln.par_num), []).append(ln)

    heights = sorted(ln.height for ln in lines)
    median_h = heights[len(heights) // 2] if heights else 28

    par_meta: list[dict[str, Any]] = []
    for par_lines in paragraphs.values():
        par_meta.append(
            {
                "top": min(l.top for l in par_lines),
                "bottom": max(l.bottom for l in par_lines),
                "left": min(l.left for l in par_lines),
                "right": max(l.right for l in par_lines),
                "width": max(l.right for l in par_lines) - min(l.left for l in par_lines),
                "word_count": sum(len(l.words) for l in par_lines),
                "text": normalize_spaces(" ".join(l.text for l in par_lines)),
            }
        )

    # Estimate body left margin from paragraphs with >= 2 lines
    multi_line_lefts = [
        ln.left for par_lines in paragraphs.values() if len(par_lines) >= 2 for ln in par_lines
    ]
    body_left = min(multi_line_lefts) if multi_line_lefts else int(0.08 * img_w)

    headings: list[dict[str, Any]] = []
    for line_idx, ln in enumerate(lines):
        par_lines = paragraphs[(ln.block_num, ln.par_num)]
        txt = normalize_spaces(ln.text)
        if not txt or len(txt) > 120:
            continue
        if re.match(r"^(?:Hình|Bảng|Các\s+H\.)\s*\d*", txt, re.IGNORECASE):
            continue

        is_numbered = bool(re.match(r"^\d+(?:\.\d+)*\.?\s+\S", txt))
        if is_numbered and re.match(r"^\d+(?:,\d+)?\s*(?:cm|mm|ml|g|kg|%|\d+)$", txt, re.IGNORECASE):
            is_numbered = False

        has_body_below = any(
            pm["top"] > ln.bottom
            and (pm["top"] - ln.bottom) <= 2.2 * median_h
            and pm["width"] >= 0.65 * img_w
            and pm["word_count"] >= 10
            and not re.match(r"^(?:Hình|Bảng|Các\s+H\.)", pm["text"], re.IGNORECASE)
            for pm in par_meta
        )

        is_subheading = (
            not is_numbered
            and len(par_lines) == 1
            and 1 <= len(txt.split()) <= 5
            and 4 <= len(txt) <= 45
            and not txt.endswith((".", ",", ";", ":", "!", "?"))
            and "(" not in txt
            and ")" not in txt
            and abs(ln.left - body_left) <= int(0.08 * img_w)
            and ln.top > 0.06 * img_h
            and ln.bottom < 0.90 * img_h
            and txt[0].isalpha()
            and txt[0].isupper()
            and has_body_below
        )

        if not is_numbered and not is_subheading:
            continue

        if is_numbered:
            # Strip trailing figure ref like "(Các H.2 và 3)" from TSV words before OCRing Vietnamese
            paren_m = re.search(r"\(([^()]{2,80})\)", txt)
            en_suffix = ""
            vi_words = list(ln.words)
            clamp_r: int | None = None
            if paren_m:
                parsed = split_en_and_alt(paren_m.group(1))
                # Find the word index of '('
                cum = 0
                open_idx = len(ln.words)
                for wi, w in enumerate(ln.words):
                    if cum <= paren_m.start() < cum + len(w.text) + 1:
                        open_idx = wi
                        break
                    cum += len(w.text) + 1
                if open_idx < len(ln.words):
                    vi_words = ln.words[:open_idx]
                    if ln.words[open_idx].text.startswith("("):
                        clamp_r = ln.words[open_idx].left - 2
                if parsed:
                    en_suffix = f" ({parsed[0]})"

            vi_part = vietocr_predict_words_group(pil_img, vi_words, predictor, clamp_right_px=clamp_r)
            clean_heading = FIGURE_REF_TAIL_RE.sub("", f"{vi_part}{en_suffix}").strip()
            if clean_heading:
                headings.append({"line_idx": line_idx, "level": "major", "text": clean_heading, "tsv_text": txt})
        else:
            vi_part = vietocr_predict_words_group(pil_img, ln.words, predictor)
            if vi_part and has_vietnamese_diacritics(vi_part):
                headings.append({"line_idx": line_idx, "level": "sub", "text": vi_part, "tsv_text": txt})

    return headings


def extract_hybrid_page_hits(
    pil_img: Image.Image,
    lines: list[TsvLine],
    predictor: Any,
) -> list[dict[str, Any]]:
    """Find every English parenthetical in TSV paragraphs and run VietOCR on its preceding Vietnamese span."""
    # Compute median line height for vertical-gap discontinuity checks
    heights = sorted(ln.height for ln in lines)
    median_h = heights[len(heights) // 2] if heights else 28

    # Group lines into paragraphs preserving global line_idx
    paragraphs: list[list[tuple[int, TsvLine]]] = []
    current_key: tuple[int, int] | None = None
    for line_idx, ln in enumerate(lines):
        key = (ln.block_num, ln.par_num)
        if key != current_key:
            paragraphs.append([(line_idx, ln)])
            current_key = key
        else:
            paragraphs[-1].append((line_idx, ln))

    hits: list[dict[str, Any]] = []

    for par_items in paragraphs:
        # Build flat character string + per-word spans (char_start, char_end, line_idx, word_obj)
        word_entries: list[tuple[int, int, int, TsvWord]] = []
        buf: list[str] = []
        cursor = 0
        for line_idx, ln in par_items:
            for w in ln.words:
                if buf:
                    buf.append(" ")
                    cursor += 1
                start = cursor
                buf.append(w.text)
                cursor += len(w.text)
                word_entries.append((start, cursor, line_idx, w))
        para_text = "".join(buf)

        for match in re.finditer(r"\(([^()]{2,120})\)", para_text):
            parsed = split_en_and_alt(match.group(1))
            if not parsed:
                continue
            en_term, alt_term = parsed

            # Locate the word index containing '('
            open_wi: int | None = None
            for wi, (cs, ce, _lidx, _w) in enumerate(word_entries):
                if cs <= match.start() < ce:
                    open_wi = wi
                    break
            if open_wi is None:
                continue

            open_cs, _open_ce, open_line_idx, open_word = word_entries[open_wi]

            # Collect up to 14 preceding Vietnamese words
            collected: list[tuple[int, TsvWord]] = []
            # If '(' is attached to a prefix inside open_word (e.g. "trụ(ulnar"), include open_word
            if match.start() > open_cs:
                collected.append((open_line_idx, open_word))

            prev_line_idx = open_line_idx
            for wi in range(open_wi - 1, -1, -1):
                if len(collected) >= 12:
                    break
                _cs, _ce, lidx, w = word_entries[wi]
                # Stop at clause/sentence boundaries (preserve intra-phrase hyphens; stop only on em-dash or bullet hyphen)
                if w.text.endswith((",", ".", ";", ":", "!", "?", ")")):
                    break
                if ")" in w.text or w.text == "—" or (w.text in ("-", "–") and w.word_num == 1):
                    break
                # Stop if line jump is a huge non-contiguous diagram jump
                if lidx != prev_line_idx:
                    cur_ln = lines[lidx]
                    nxt_ln = lines[prev_line_idx]
                    if nxt_ln.top - cur_ln.bottom > int(2.2 * median_h) or nxt_ln.top < cur_ln.top - median_h:
                        break
                    prev_line_idx = lidx
                collected.append((lidx, w))

            if not collected:
                continue
            collected.reverse()

            # Pre-crop introducer trimming so VietOCR only crops the tight anatomical term
            tsv_tokens = [w.text.strip(".,;:!?\"'").lower() for _lidx, w in collected]
            introducer_seqs = (
                ("còn", "được", "gọi", "là"),
                ("hay", "còn", "gọi", "là"),
                ("được", "gọi", "là"),
                ("còn", "gọi", "là"),
                ("gọi", "là"),
                ("tên", "là"),
                ("tức", "là"),
                ("hay", "là"),
                ("hoặc", "là"),
                ("tạo", "thành"),
                ("tạo", "nên"),
                ("tạo", "ra"),
                ("hình", "thành"),
            )
            best_cut = 0
            for seq in introducer_seqs:
                slen = len(seq)
                for idx in range(len(tsv_tokens) - slen):
                    if tuple(tsv_tokens[idx : idx + slen]) == seq and idx + slen < len(collected):
                        if idx + slen > best_cut:
                            best_cut = idx + slen
            if best_cut > 0:
                collected = collected[best_cut:]

            # Group collected words by line_idx and run VietOCR on each line segment
            by_line: list[tuple[int, list[TsvWord]]] = []
            for lidx, w in collected:
                if not by_line or by_line[-1][0] != lidx:
                    by_line.append((lidx, [w]))
                else:
                    by_line[-1][1].append(w)

            vi_segments: list[str] = []
            for seg_idx, (lidx, seg_words) in enumerate(by_line):
                is_last_seg = seg_idx == len(by_line) - 1
                clamp_r: int | None = None
                if is_last_seg and lidx == open_line_idx:
                    if open_word.text.startswith("("):
                        clamp_r = open_word.left - 2
                    else:
                        # Proportional clamp before '(' inside attached token
                        frac = (match.start() - open_cs) / max(len(open_word.text), 1)
                        clamp_r = open_word.left + int(open_word.width * frac)
                seg_text = vietocr_predict_words_group(pil_img, seg_words, predictor, clamp_right_px=clamp_r)
                if seg_text:
                    vi_segments.append(seg_text)

            vietocr_left = normalize_spaces(" ".join(vi_segments))
            # Strip trailing '(' if any leaked
            vietocr_left = re.sub(r"\s*\($", "", vietocr_left).strip()

            hits.append(
                {
                    "line_idx": open_line_idx,
                    "en": en_term,
                    "latin_or_alt": alt_term,
                    "tsv_left": para_text[max(0, match.start() - 180) : match.start()],
                    "vietocr_left": vietocr_left,
                }
            )

    return hits


CONTEXT_DEPENDENT_GENERIC_HEADS: set[str] = {
    "head", "neck", "body", "base", "apex", "root", "trunk", "shaft", "border", "margin",
    "surface", "facet", "angle", "crest", "spine", "notch", "fossa", "groove", "sulcus",
    "canal", "foramen", "hiatus", "fissure", "lobe", "lobule", "segment", "part", "portion",
    "wall", "cavity", "arch", "wing", "horn", "ala", "crus", "crura", "lip", "pole", "hilum",
    "fundus", "capsule", "cortex", "medulla", "sinus", "bulb", "tail", "roof", "floor",
    "septum", "fold", "pouch", "recess", "valve", "cusp", "ring", "plate", "lamina", "layer",
    "line", "ridge", "tubercle", "tuberosity", "condyle", "epicondyle", "process", "end",
    "extremity", "branch", "ramus", "division", "tributary", "tract", "nucleus", "dens",
    "crux", "insertion", "origin", "pars", "pars posterior", "pars anterior", "pars distalis",
    "pars intermedia", "pars nervosa", "pars tuberalis", "pars squamosa", "pars petrosa",
    "pars tympanica", "pars orbitalis", "pars opercularis", "pars triangularis",
}

CONTEXT_DEPENDENT_MODIFIERS: set[str] = {
    "right", "left", "superior", "inferior", "anterior", "posterior", "medial", "lateral",
    "internal", "external", "proximal", "distal", "superficial", "deep", "upper", "lower",
    "middle", "central", "peripheral", "vertical", "horizontal", "transverse", "oblique",
    "longitudinal", "ascending", "descending", "first", "second", "third", "fourth",
    "greater", "lesser", "major", "minor", "true", "false", "free", "attached",
    "scrotal", "prostatic", "preprostatic", "membranous", "spongy", "pelvic", "abdominal",
    "thoracic", "cervical", "lumbar", "sacral", "cranial", "caudal", "acromial", "sternal",
    "anatomical", "surgical", "articular", "fibrous", "serous", "muscular", "bony",
    "pars",
}


def is_context_dependent_term(en_term: str) -> bool:
    """Flag short/generic sub-part terms that depend on a parent organ/structure context."""
    words = [w.strip(".,'").lower() for w in re.split(r"[\s\-]+", en_term) if w.strip(".,'")]
    if not words:
        return True
    joined = " ".join(words)
    if joined in CONTEXT_DEPENDENT_GENERIC_HEADS:
        return True
    if len(words) == 1:
        return words[0] in CONTEXT_DEPENDENT_GENERIC_HEADS or words[0] in CONTEXT_DEPENDENT_MODIFIERS
    if words[0] == "pars" and len(words) <= 3:
        return True
    if len(words) <= 3:
        # e.g. "right crus", "scrotal part", "prostatic part", "medial border", "anatomical neck"
        if words[-1] in CONTEXT_DEPENDENT_GENERIC_HEADS and all(
            w in CONTEXT_DEPENDENT_MODIFIERS or w in CONTEXT_DEPENDENT_GENERIC_HEADS for w in words[:-1]
        ):
            return True
    return False


def stitch_hyphenated_vietocr_left(tsv_left: str, vietocr_left: str) -> str:
    """Recover the left half of hyphenated Vietnamese compounds when VietOCR stopped at '-'."""
    if not tsv_left or not vietocr_left or "-" in vietocr_left or "–" in vietocr_left:
        return vietocr_left
    tsv_norm = normalize_spaces(tsv_left)
    # Check if tsv_left ends with "... <left> - <right_words>" where <right_words> matches vietocr_left
    v_words = vietocr_left.split()
    if not v_words or len(v_words) > 4:
        return vietocr_left
    m = re.search(r"(.+?)\s*[-–]\s*([^\s.,;:!?()]+(?:\s+[^\s.,;:!?()]+){0,3})\s*$", tsv_norm)
    if not m:
        return vietocr_left
    left_all, right_tsv = m.group(1), m.group(2)
    r_words = right_tsv.split()
    if len(r_words) != len(v_words):
        return vietocr_left
    # Verify skeleton similarity between tsv right part and vietocr_left
    r_fold = fold_vi_skeleton(right_tsv)
    v_fold = fold_vi_skeleton(vietocr_left)
    if r_fold != v_fold:
        # Allow minor OCR 1-char diff (e.g. "mui" vs "mũi", "don" vs "đòn", "try" vs "trụ")
        if abs(len(r_fold) - len(v_fold)) > 2 or r_fold[:1] != v_fold[:1]:
            return vietocr_left
    # Trim left_all back to the nearest punctuation boundary
    left_parts = re.split(r"(?:[.;:!?()]|\s+—\s+|,\s+)", left_all)
    left_clause = normalize_spaces(left_parts[-1] if left_parts else left_all)
    if not left_clause:
        return vietocr_left
    # Clean light Tesseract OCR artifacts in stitched left_clause
    left_clause = re.sub(r"\bDdy\b", "dây", left_clause)
    left_clause = re.sub(r"\b(?:chăng|chẳng)\b", "chằng", left_clause, flags=re.IGNORECASE)
    left_clause = re.sub(r"\bKhóp\b", "Khớp", left_clause)
    left_clause = re.sub(r"\bdot\b", "đốt", left_clause, flags=re.IGNORECASE)
    left_clause = re.sub(r"\bngôi\b", "ngồi", left_clause, flags=re.IGNORECASE)
    left_clause = re.sub(r"\blô\b", "lỗ", left_clause, flags=re.IGNORECASE)
    left_clause = re.sub(r"\btùy\b", "tủy", left_clause, flags=re.IGNORECASE)
    left_clause = re.sub(r"\b(động mạch|tĩnh mạch|khớp|dây chằng|ống|phình|tiền đình|mỏm|rãnh|dải|khuyết)\s+(.+)$", r"\1 \2", left_clause, flags=re.IGNORECASE)
    return f"{left_clause} - {vietocr_left}"


def strip_heading_bleed(raw_left: str, tsv_left: str, page_heading_prefixes: list[str]) -> str:
    """Remove preceding section/subsection heading text when it bled into vietocr_left."""
    s = normalize_spaces(raw_left)
    for ht in page_heading_prefixes:
        if len(ht) < 4:
            continue
        if s.lower().startswith(ht.lower() + " "):
            rest = s[len(ht) :].strip()
            # Never strip if the whole string is ALL-CAPS (that's a wrapped heading itself, e.g. THẦN KINH TIỀN ĐÌNH ỐC TAI)
            if s.isupper():
                continue
            # Strip if the rest starts with an uppercase word (new sentence/bullet/heading) or numbered marker
            if rest and (rest[0].isupper() or rest[0].isdigit()):
                s = rest
                break
    # Also detect inline numbered heading prefix in tsv_left when s starts with it
    if tsv_left and not s.isupper():
        m = re.search(r"(?:^|[.;:!?]\s*)\d+(?:\.\d+)*\.?\s+([^\d.!?()]{3,45}?)\s+([^\d.!?()]+)$", normalize_spaces(tsv_left))
        if m:
            hdr_part = m.group(1).strip()
            if hdr_part and hdr_part[0].isupper() and s.lower().startswith(hdr_part.lower() + " "):
                rest = s[len(hdr_part) :].strip()
                if rest and rest[0].isupper():
                    s = rest
    return s


def build_records_from_hybrid_pages(
    pages_data: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], dict[str, int], dict[str, int]]:
    all_records: list[dict[str, Any]] = []
    chapter_counts: dict[str, int] = {}
    top_chapter_counts: dict[str, int] = {}

    prev_page: int | None = None
    prev_chapter: str | None = None
    major_heading: str | None = None
    sub_heading: str | None = None

    for page_obj in sorted(pages_data, key=lambda p: p["pdf_page"]):
        pg = page_obj["pdf_page"]
        printed_page = page_obj.get("printed_page")
        chapter = page_obj["chapter"]
        method = page_obj["extraction_method"]

        # Inherit running section_heading across consecutive pages in the same chapter/lesson
        if prev_page is None or chapter != prev_chapter or (pg - prev_page) > 3:
            major_heading = None
            sub_heading = None
        prev_page = pg
        prev_chapter = chapter

        page_heading_prefixes: list[str] = []
        for h in page_obj.get("headings", []):
            hc = post_correct_heading(h["text"], h.get("tsv_text"))
            ht = re.sub(r"^\d+(?:\.\d+)*\.?\s*", "", re.sub(r"\s*\([^()]+\)\s*$", "", hc)).strip()
            if ht:
                page_heading_prefixes.append(ht)
        page_heading_prefixes.sort(key=len, reverse=True)

        events: list[tuple[int, int, str, Any]] = []
        for h in page_obj.get("headings", []):
            events.append((h["line_idx"], 0, "heading", h))
        for hit in page_obj.get("raw_hits", []):
            events.append((hit["line_idx"], 1, "hit", hit))
        events.sort(key=lambda e: (e[0], e[1]))

        seen_keys: set[tuple[str, str, str | None, int]] = set()
        for _lidx, _prio, kind, payload in events:
            if kind == "heading":
                heading_clean = post_correct_heading(payload["text"], payload.get("tsv_text"))
                if payload["level"] == "major":
                    major_heading = heading_clean
                    sub_heading = None
                else:
                    sub_heading = heading_clean
                continue

            en_term = normalize_spaces(payload["en"]).strip("., ")
            if not is_clean_en_term(en_term):
                continue
            alt_raw = payload.get("latin_or_alt")
            alt_term = normalize_spaces(alt_raw).strip("., ") if alt_raw and is_clean_en_term(alt_raw) else None

            tsv_left = payload.get("tsv_left") or ""
            raw_left = payload.get("vietocr_left") or tsv_left or ""
            raw_left = stitch_hyphenated_vietocr_left(tsv_left, raw_left)
            raw_left = strip_heading_bleed(raw_left, tsv_left, page_heading_prefixes)

            cleaned_raw = clean_vietnamese_term(raw_left, en_term)
            if not cleaned_raw:
                continue
            vi_raw, confidence = cleaned_raw

            cleaned_tess = clean_vietnamese_term(tsv_left, en_term) if tsv_left else None
            vi_tesseract = cleaned_tess[0] if cleaned_tess else None

            vi_final, post_corrected = post_correct_vietnamese(vi_raw, vi_tesseract, en_term)

            key = (vi_final.lower(), en_term.lower(), alt_term.lower() if alt_term else None, pg)
            if key in seen_keys:
                continue
            seen_keys.add(key)

            if major_heading and sub_heading:
                section_heading: str | None = f"{major_heading} > {sub_heading}"
            else:
                section_heading = major_heading or sub_heading

            all_records.append(
                {
                    "vi": vi_final,
                    "vi_raw": vi_raw,
                    "vi_tesseract": vi_tesseract,
                    "post_corrected": post_corrected,
                    "en": en_term,
                    "latin_or_alt": alt_term,
                    "is_context_dependent": is_context_dependent_term(en_term),
                    "chapter": chapter,
                    "section_heading": section_heading,
                    "pdf_page": pg,
                    "printed_page": printed_page,
                    "extraction_method": method,
                    "confidence": confidence,
                }
            )
            chapter_counts[chapter] = chapter_counts.get(chapter, 0) + 1
            top_ch = top_level_chapter(chapter)
            top_chapter_counts[top_ch] = top_chapter_counts.get(top_ch, 0) + 1

    return all_records, chapter_counts, top_chapter_counts


def process_pages(args: argparse.Namespace) -> dict[str, Any]:
    pdf_path = find_pdf_path(args.pdf)
    cache_dir = Path(args.cache_dir)
    if not cache_dir.is_absolute():
        cache_dir = ROOT / cache_dir
    cache_dir.mkdir(parents=True, exist_ok=True)

    output_path = Path(args.output)
    if not output_path.is_absolute():
        output_path = ROOT / output_path
    output_path.parent.mkdir(parents=True, exist_ok=True)

    tessdata_dir = Path(args.tessdata_dir)
    if not tessdata_dir.is_absolute():
        tessdata_dir = ROOT / tessdata_dir

    vietocr_weights = Path(args.vietocr_weights)
    if not vietocr_weights.is_absolute():
        vietocr_weights = ROOT / vietocr_weights

    pypdf_reader = pypdf.PdfReader(str(pdf_path))
    total_pages = len(pypdf_reader.pages)
    target_pages = parse_pages_spec(args.pages, total_pages)

    if args.mode == "tesseract":
        return process_pages_tesseract_only(
            args=args,
            pdf_path=pdf_path,
            pypdf_reader=pypdf_reader,
            total_pages=total_pages,
            target_pages=target_pages,
            cache_dir=cache_dir,
            output_path=output_path,
            tessdata_dir=tessdata_dir,
        )

    # Hybrid mode (chunked streaming batches so RAM stays bounded across 700+ pages)
    hybrid_pages: dict[int, dict[str, Any]] = {}
    failed_pages: list[dict[str, Any]] = []
    cache_hits = 0
    embedded_clean_hits = 0
    ocr_pages_run = 0
    tesseract_wall_sec = 0.0
    vietocr_load_sec = 0.0
    vietocr_infer_sec = 0.0
    page_timings: list[dict[str, Any]] = []

    pending_pages: list[int] = []
    for pg in target_pages:
        hybrid_path = cache_dir / f"page_{pg:04d}.hybrid.json"
        if not args.force and hybrid_path.exists():
            hybrid_pages[pg] = json.loads(hybrid_path.read_text(encoding="utf-8"))
            cache_hits += 1
        else:
            if args.extract_only:
                raise FileNotFoundError(
                    f"--extract-only specified but hybrid cache missing for page {pg}: {hybrid_path}"
                )
            pending_pages.append(pg)

    if pending_pages:
        tesseract_cmd = find_tesseract_cmd(args.tesseract_cmd)
        for lang_file in ("vie.traineddata", "eng.traineddata"):
            if not (tessdata_dir / lang_file).exists():
                raise FileNotFoundError(f"Missing tessdata file: {tessdata_dir / lang_file}")

        t_load0 = time.perf_counter()
        predictor = load_vietocr_predictor(vietocr_weights, args.torch_threads)
        vietocr_load_sec = time.perf_counter() - t_load0

        method_name = f"hybrid_tesseract_tsv_vietocr_{args.vietocr_config}"
        batch_size = max(1, int(args.batch_size))
        total_batches = (len(pending_pages) + batch_size - 1) // batch_size
        run_start = time.perf_counter()

        for b_idx in range(total_batches):
            batch_pages = pending_pages[b_idx * batch_size : (b_idx + 1) * batch_size]
            tsv_jobs: list[tuple[int, bytes, Image.Image, dict[str, Any]]] = []
            tsv_results: dict[int, tuple[str, Image.Image, float, dict[str, Any]]] = {}

            pdfium_doc = pdfium.PdfDocument(str(pdf_path))
            try:
                for pg in batch_pages:
                    try:
                        embedded_raw = pypdf_reader.pages[pg - 1].extract_text() or ""
                        score = score_vietnamese_text(embedded_raw)
                        t_render0 = time.perf_counter()
                        bmp = pdfium_doc[pg - 1].render(scale=args.dpi / 72.0)
                        pil_img = bmp.to_pil().convert("RGB")
                        score["render_sec"] = round(time.perf_counter() - t_render0, 3)

                        tsv_path = cache_dir / f"page_{pg:04d}.tsv"
                        if not args.force and tsv_path.exists():
                            tsv_content = tsv_path.read_text(encoding="utf-8")
                            if tsv_content.startswith("level\tpage_num\t"):
                                tsv_results[pg] = (tsv_content, pil_img, float(score["render_sec"]), score)
                                continue

                        buf = io.BytesIO()
                        pil_img.save(buf, format="PNG")
                        tsv_jobs.append((pg, buf.getvalue(), pil_img, score))
                    except Exception as exc:
                        failed_pages.append({"page": pg, "stage": "render", "error": str(exc)})
            finally:
                pdfium_doc.close()

            # Pass 1: Tesseract TSV for current batch
            t_t0 = time.perf_counter()
            if tsv_jobs:
                def run_tsv_job(
                    job: tuple[int, bytes, Image.Image, dict[str, Any]],
                ) -> tuple[int, str, Image.Image, float, dict[str, Any]]:
                    pg, png_bytes, pil_img, score = job
                    t0 = time.perf_counter()
                    tsv_text = run_tesseract_cmd(png_bytes, tesseract_cmd, tessdata_dir, args.dpi, tsv=True)
                    elapsed = time.perf_counter() - t0 + float(score.get("render_sec", 0.0))
                    return pg, tsv_text, pil_img, elapsed, score

                if args.workers <= 1:
                    for job in tsv_jobs:
                        pg = job[0]
                        try:
                            pg, tsv_text, pil_img, tsv_sec, score = run_tsv_job(job)
                            (cache_dir / f"page_{pg:04d}.tsv").write_text(tsv_text, encoding="utf-8")
                            tsv_results[pg] = (tsv_text, pil_img, tsv_sec, score)
                        except Exception as exc:
                            failed_pages.append({"page": pg, "stage": "tesseract_tsv", "error": str(exc)})
                else:
                    with ThreadPoolExecutor(max_workers=args.workers) as pool:
                        futures = {pool.submit(run_tsv_job, job): job[0] for job in tsv_jobs}
                        for fut in as_completed(futures):
                            pg = futures[fut]
                            try:
                                pg, tsv_text, pil_img, tsv_sec, score = fut.result()
                                (cache_dir / f"page_{pg:04d}.tsv").write_text(tsv_text, encoding="utf-8")
                                tsv_results[pg] = (tsv_text, pil_img, tsv_sec, score)
                            except Exception as exc:
                                failed_pages.append({"page": pg, "stage": "tesseract_tsv", "error": str(exc)})
            tesseract_wall_sec += time.perf_counter() - t_t0

            # Pass 2: Targeted VietOCR in main thread for current batch
            t_v_batch0 = time.perf_counter()
            for pg in sorted(tsv_results.keys()):
                tsv_text, pil_img, tsv_sec, score = tsv_results[pg]
                try:
                    t_v0 = time.perf_counter()
                    lines, printed_page = parse_tsv_lines(tsv_text, pil_img.width, pil_img.height)
                    headings = detect_headings_and_run_vietocr(pil_img, lines, predictor)
                    raw_hits = extract_hybrid_page_hits(pil_img, lines, predictor)
                    vietocr_sec = time.perf_counter() - t_v0

                    page_obj = {
                        "pdf_page": pg,
                        "printed_page": printed_page,
                        "chapter": chapter_for_page(pg),
                        "extraction_method": method_name,
                        "dpi": args.dpi,
                        "headings": headings,
                        "raw_hits": raw_hits,
                        "tsv_sec": round(tsv_sec, 3),
                        "vietocr_sec": round(vietocr_sec, 3),
                        "total_page_sec": round(tsv_sec + vietocr_sec, 3),
                        "embedded_text_score": score,
                    }
                    (cache_dir / f"page_{pg:04d}.hybrid.json").write_text(
                        json.dumps(page_obj, ensure_ascii=False, indent=2) + "\n",
                        encoding="utf-8",
                    )
                    hybrid_pages[pg] = page_obj
                    ocr_pages_run += 1
                    page_timings.append(
                        {
                            "page": pg,
                            "tsv_sec": round(tsv_sec, 2),
                            "vietocr_sec": round(vietocr_sec, 2),
                            "total_sec": round(tsv_sec + vietocr_sec, 2),
                            "hits": len(raw_hits),
                            "headings": len(headings),
                        }
                    )
                except Exception as exc:
                    failed_pages.append({"page": pg, "stage": "vietocr", "error": str(exc)})
            vietocr_infer_sec += time.perf_counter() - t_v_batch0

            # Free batch images before next batch
            tsv_jobs.clear()
            tsv_results.clear()
            gc.collect()

            done_so_far = min((b_idx + 1) * batch_size, len(pending_pages))
            elapsed_run = time.perf_counter() - run_start
            rate = elapsed_run / max(done_so_far, 1)
            eta_min = (len(pending_pages) - done_so_far) * rate / 60.0
            print(
                f"[batch {b_idx + 1}/{total_batches}] pages {batch_pages[0]}-{batch_pages[-1]} | "
                f"ocr={ocr_pages_run}/{len(pending_pages)} | failed={len(failed_pages)} | "
                f"elapsed={elapsed_run/60:.1f}m | eta={eta_min:.1f}m",
                file=sys.stderr,
                flush=True,
            )

    ordered_pages = [hybrid_pages[pg] for pg in sorted(hybrid_pages.keys())]
    all_records, chapter_counts, top_chapter_counts = build_records_from_hybrid_pages(ordered_pages)

    with output_path.open("w", encoding="utf-8") as f:
        for rec in all_records:
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")

    unique_en = len({rec["en"].lower() for rec in all_records})
    post_corrected_count = sum(1 for rec in all_records if rec["post_corrected"])
    context_dependent_count = sum(1 for rec in all_records if rec.get("is_context_dependent"))
    steady_wall = tesseract_wall_sec + vietocr_infer_sec
    total_wall = steady_wall + vietocr_load_sec

    summary = {
        "mode": "hybrid",
        "pdf": str(pdf_path),
        "total_pdf_pages": total_pages,
        "processed_pages": len(target_pages),
        "succeeded_pages": len(hybrid_pages),
        "failed_pages_count": len(failed_pages),
        "failed_pages": failed_pages,
        "cache_hits": cache_hits,
        "embedded_clean_hits": embedded_clean_hits,
        "ocr_pages_run": ocr_pages_run,
        "workers": args.workers,
        "batch_size": args.batch_size,
        "tesseract_wall_seconds": round(tesseract_wall_sec, 2),
        "vietocr_model_load_seconds": round(vietocr_load_sec, 2),
        "vietocr_inference_seconds": round(vietocr_infer_sec, 2),
        "steady_state_wall_seconds": round(steady_wall, 2),
        "total_wall_seconds": round(total_wall, 2),
        "steady_state_sec_per_page": round(steady_wall / ocr_pages_run, 2) if ocr_pages_run else 0.0,
        "avg_wall_sec_per_page": round(total_wall / ocr_pages_run, 2) if ocr_pages_run else 0.0,
        "extracted_pairs": len(all_records),
        "unique_en_pairs": unique_en,
        "post_corrected_count": post_corrected_count,
        "context_dependent_count": context_dependent_count,
        "top_level_chapter_counts": top_chapter_counts,
        "chapter_counts": chapter_counts,
        "output_path": str(output_path),
    }

    summary_path = (
        Path(args.summary_out)
        if args.summary_out
        else (
            DEFAULT_LOCAL_SOURCES / "hmu-2025-run-summary.json"
            if output_path.name == "hmu-2025-glossary.jsonl"
            else output_path.with_suffix(".summary.json")
        )
    )
    if not summary_path.is_absolute():
        summary_path = ROOT / summary_path
    summary_path.parent.mkdir(parents=True, exist_ok=True)
    summary_path.write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return summary


def process_pages_tesseract_only(
    args: argparse.Namespace,
    pdf_path: Path,
    pypdf_reader: pypdf.PdfReader,
    total_pages: int,
    target_pages: list[int],
    cache_dir: Path,
    output_path: Path,
    tessdata_dir: Path,
) -> dict[str, Any]:
    ocr_jobs: list[tuple[int, bytes, dict[str, Any]]] = []
    page_texts: dict[int, tuple[str, str]] = {}
    ocr_timings: list[float] = []
    cache_hits = 0
    embedded_clean_hits = 0

    tesseract_cmd: str | None = None
    if not args.extract_only:
        tesseract_cmd = find_tesseract_cmd(args.tesseract_cmd)

    pdfium_doc = None
    try:
        for pg in target_pages:
            txt_path = cache_dir / f"page_{pg:04d}.txt"
            meta_path = cache_dir / f"page_{pg:04d}.meta.json"
            if not args.force and txt_path.exists():
                cached_text = txt_path.read_text(encoding="utf-8")
                method = "ocr_cached"
                if meta_path.exists():
                    try:
                        meta = json.loads(meta_path.read_text(encoding="utf-8"))
                        method = meta.get("extraction_method", method)
                    except json.JSONDecodeError:
                        pass
                page_texts[pg] = (cached_text, method)
                cache_hits += 1
                continue

            if args.extract_only:
                raise FileNotFoundError(f"--extract-only specified but cache missing for page {pg}: {txt_path}")

            embedded_raw = pypdf_reader.pages[pg - 1].extract_text() or ""
            score = score_vietnamese_text(embedded_raw)
            if score["is_clean"]:
                cleaned = clean_ocr_text(embedded_raw)
                txt_path.write_text(cleaned, encoding="utf-8")
                page_texts[pg] = (cleaned, "embedded_text")
                embedded_clean_hits += 1
                continue

            if pdfium_doc is None:
                pdfium_doc = pdfium.PdfDocument(str(pdf_path))
            t_render0 = time.perf_counter()
            bmp = pdfium_doc[pg - 1].render(scale=args.dpi / 72.0)
            pil_img = bmp.to_pil()
            buf = io.BytesIO()
            pil_img.save(buf, format="PNG")
            score["render_sec"] = round(time.perf_counter() - t_render0, 3)
            ocr_jobs.append((pg, buf.getvalue(), score))
    finally:
        if pdfium_doc is not None:
            pdfium_doc.close()

    wall_t0 = time.perf_counter()
    if ocr_jobs:
        assert tesseract_cmd is not None

        def run_one(job: tuple[int, bytes, dict[str, Any]]) -> tuple[int, str, float, dict[str, Any]]:
            pg, png_bytes, score = job
            t0 = time.perf_counter()
            raw_ocr = run_tesseract_cmd(png_bytes, tesseract_cmd, tessdata_dir, args.dpi, tsv=False)
            cleaned = clean_ocr_text(raw_ocr)
            elapsed = time.perf_counter() - t0 + float(score.get("render_sec", 0.0))
            return pg, cleaned, elapsed, score

        if args.workers <= 1:
            for job in ocr_jobs:
                pg, cleaned, elapsed, score = run_one(job)
                (cache_dir / f"page_{pg:04d}.txt").write_text(cleaned, encoding="utf-8")
                page_texts[pg] = (cleaned, "tesseract_vie_eng_300dpi")
                ocr_timings.append(elapsed)
        else:
            with ThreadPoolExecutor(max_workers=args.workers) as pool:
                futures = [pool.submit(run_one, job) for job in ocr_jobs]
                for fut in as_completed(futures):
                    pg, cleaned, elapsed, score = fut.result()
                    (cache_dir / f"page_{pg:04d}.txt").write_text(cleaned, encoding="utf-8")
                    page_texts[pg] = (cleaned, "tesseract_vie_eng_300dpi")
                    ocr_timings.append(elapsed)
    wall_elapsed = time.perf_counter() - wall_t0

    all_records: list[dict[str, Any]] = []
    chapter_counts: dict[str, int] = {}
    for pg in target_pages:
        text, method = page_texts[pg]
        chapter = chapter_for_page(pg)
        pairs = extract_pairs_from_text(text, pg, None, chapter, method)
        all_records.extend(pairs)
        chapter_counts[chapter] = chapter_counts.get(chapter, 0) + len(pairs)

    with output_path.open("w", encoding="utf-8") as f:
        for rec in all_records:
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")

    return {
        "mode": "tesseract",
        "pdf": str(pdf_path),
        "total_pdf_pages": total_pages,
        "processed_pages": len(target_pages),
        "cache_hits": cache_hits,
        "embedded_clean_hits": embedded_clean_hits,
        "ocr_pages_run": len(ocr_jobs),
        "ocr_wall_seconds": round(wall_elapsed, 2),
        "avg_sec_per_page": round(sum(ocr_timings) / len(ocr_timings), 2) if ocr_timings else 0.0,
        "extracted_pairs": len(all_records),
        "chapter_counts": chapter_counts,
        "output_path": str(output_path),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Extract Vietnamese-English anatomical glossary from HMU 2025 PDF.")
    parser.add_argument("--pdf", default=None, help="Path to local HMU 2025 PDF (defaults to auto-detect in .local-sources/)")
    parser.add_argument("--pages", default="1-730", help="Page ranges to process, e.g. '46-49,106' or '1-730'")
    parser.add_argument("--mode", choices=["hybrid", "tesseract"], default="hybrid", help="OCR mode (default: hybrid)")
    parser.add_argument("--cache-dir", default=str(DEFAULT_CACHE_DIR), help="OCR page cache directory")
    parser.add_argument("--output", default=str(DEFAULT_OUTPUT_PATH), help="Output JSONL path")
    parser.add_argument("--tessdata-dir", default=str(DEFAULT_TESSDATA_DIR), help="Directory containing vie/eng .traineddata")
    parser.add_argument("--tesseract-cmd", default=None, help="Path to tesseract executable")
    parser.add_argument("--vietocr-weights", default=str(DEFAULT_VIETOCR_WEIGHTS), help="Local VietOCR .pth weights path")
    parser.add_argument("--vietocr-config", default="vgg_seq2seq", help="VietOCR config name label")
    parser.add_argument("--torch-threads", type=int, default=min(4, os.cpu_count() or 4), help="PyTorch CPU threads")
    parser.add_argument("--dpi", type=int, default=300, help="Render DPI for OCR (default: 300)")
    parser.add_argument("--workers", type=int, default=1, help="Parallel Tesseract worker threads (default: 1)")
    parser.add_argument("--batch-size", type=int, default=24, help="Pages rendered/OCRed per streaming batch (default: 24)")
    parser.add_argument("--summary-out", default=None, help="Optional JSON summary output path")
    parser.add_argument("--force", action="store_true", help="Re-run OCR even if cache exists")
    parser.add_argument("--extract-only", action="store_true", help="Only extract bilingual pairs from cached OCR files")
    args = parser.parse_args()

    summary = process_pages(args)
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
