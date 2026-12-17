#!/usr/bin/env python3
"""Render uploaded pages to bounded JPEGs for authorized examiner review; never upload them to the text-only AI router."""
import json
import sys
from pathlib import Path

MAX_BYTES = 15 * 1024 * 1024
MAX_PAGES = 100
MAX_IMAGE_PIXELS = 40_000_000
MAX_EDGE = 1600
MAX_RENDER_BYTES = 2 * 1024 * 1024


def _save_jpeg(image, output_path):
    from PIL import Image

    image.thumbnail((MAX_EDGE, MAX_EDGE), Image.Resampling.LANCZOS)
    for quality in (84, 78, 70, 62, 55):
        image.convert('RGB').save(output_path, format='JPEG', quality=quality, optimize=True)
        if output_path.stat().st_size <= MAX_RENDER_BYTES:
            break
    if output_path.stat().st_size > MAX_RENDER_BYTES:
        output_path.unlink(missing_ok=True)
        raise ValueError('Rendered page exceeds the 2 MB visual-verification limit.')
    with Image.open(output_path) as rendered:
        return rendered.width, rendered.height


def render(path, output_dir):
    from PIL import Image, ImageOps

    source = Path(path)
    target_dir = Path(output_dir)
    ext = source.suffix.lower()
    if ext not in {'.pdf', '.jpg', '.jpeg', '.png'}:
        raise ValueError('Only PDF and image submissions can be visually verified.')
    if source.stat().st_size > MAX_BYTES:
        raise ValueError('Document exceeds the 15 MB processing limit.')
    target_dir.mkdir(parents=True, exist_ok=True)
    pages = []

    if ext == '.pdf':
        import pymupdf as fitz

        document = fitz.open(source)
        if document.is_encrypted and not document.authenticate(''):
            raise ValueError('Encrypted PDFs are not supported.')
        if document.page_count == 0:
            raise ValueError('PDF contains no pages.')
        if document.page_count > MAX_PAGES:
            raise ValueError('PDF exceeds the 100-page processing limit.')
        for index, page in enumerate(document):
            rect = page.rect
            scale = min(2.0, MAX_EDGE / max(float(rect.width), 1.0), MAX_EDGE / max(float(rect.height), 1.0))
            pixmap = page.get_pixmap(matrix=fitz.Matrix(scale, scale), alpha=False)
            image = Image.open(__import__('io').BytesIO(pixmap.tobytes('png')))
            if image.width * image.height > MAX_IMAGE_PIXELS:
                raise ValueError(f'Page {index + 1} exceeds the image processing limit.')
            file_name = f'page-{index + 1:04d}.jpg'
            width, height = _save_jpeg(image, target_dir / file_name)
            pages.append({"page": index + 1, "file": file_name, "mimeType": "image/jpeg", "width": width, "height": height})
        document.close()
    else:
        with Image.open(source) as original:
            if original.width * original.height > MAX_IMAGE_PIXELS:
                raise ValueError('Image exceeds the 40 megapixel processing limit.')
            image = ImageOps.exif_transpose(original.copy())
        file_name = 'page-0001.jpg'
        width, height = _save_jpeg(image, target_dir / file_name)
        pages.append({"page": 1, "file": file_name, "mimeType": "image/jpeg", "width": width, "height": height})

    return {"pageCount": len(pages), "pages": pages}


if __name__ == '__main__':
    try:
        print(json.dumps(render(sys.argv[1], sys.argv[2]), ensure_ascii=False))
    except Exception as exc:
        print(json.dumps({"error": str(exc)}), file=sys.stderr)
        sys.exit(2)
