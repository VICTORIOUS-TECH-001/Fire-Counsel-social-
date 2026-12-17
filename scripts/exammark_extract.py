#!/usr/bin/env python3
"""CPU-first extraction helper. OCR is lazy-loaded and only used for image/scanned pages."""
import json
import os
import sys
from functools import lru_cache
from pathlib import Path
from zipfile import BadZipFile, ZipFile

SUPPORTED = {'.pdf', '.jpg', '.jpeg', '.png', '.docx'}


@lru_cache(maxsize=1)
def _ocr_engine():
    # Cache one CPU model per worker process and cap OpenCV/ONNX threads for small Render instances.
    from rapidocr_onnxruntime import RapidOCR
    import cv2
    try:
        threads = max(1, min(4, int(os.environ.get('EXAMMARK_OCR_THREADS', '1'))))
    except (TypeError, ValueError):
        threads = 1
    cv2.setNumThreads(threads)
    # Image EXIF and PDF page rotation are handled before inference; skip the extra angle classifier to reduce RSS.
    return RapidOCR(use_cls=False, intra_op_num_threads=threads, inter_op_num_threads=1)


def _ocr(image):
    # RapidOCR is printed-text OCR; it is not handwriting recognition.
    engine = _ocr_engine()
    result, _ = engine(image)
    blocks = []
    for row in result or []:
        points, text, confidence = row[0], str(row[1]), float(row[2])
        xs = [float(p[0]) for p in points]
        ys = [float(p[1]) for p in points]
        blocks.append({"text": text, "bbox": [min(xs), min(ys), max(xs), max(ys)], "confidence": confidence, "source": "ocr"})
    return blocks


def _normalized(text):
    return ''.join(character.lower() for character in text if character.isalnum())


def _validate_docx_archive(file_path):
    try:
        with ZipFile(file_path) as archive:
            entries = archive.infolist()
            if len(entries) > 1000:
                raise ValueError('DOCX contains too many embedded parts.')
            total_uncompressed = 0
            names = set()
            for entry in entries:
                name = entry.filename.replace(chr(92), '/')
                if name.startswith('/') or any(part == '..' for part in name.split('/')):
                    raise ValueError('DOCX contains an unsafe archive path.')
                names.add(name)
                total_uncompressed += entry.file_size
                if total_uncompressed > 64 * 1024 * 1024:
                    raise ValueError('DOCX expands beyond the 64 MB processing limit.')
                if entry.file_size > 256 * 1024 and entry.compress_size == 0:
                    raise ValueError('DOCX contains a malformed compressed entry.')
                if entry.compress_size and entry.file_size / entry.compress_size > 1000:
                    raise ValueError('DOCX contains a suspicious compression ratio.')
            if '[Content_Types].xml' not in names or 'word/document.xml' not in names:
                raise ValueError('The uploaded ZIP is not a valid DOCX document.')
    except BadZipFile as exc:
        raise ValueError('The uploaded DOCX archive is malformed.') from exc


def _page_text(page, page_num):
    blocks = []
    for block in page.get_text('dict').get('blocks', []):
        if block.get('type') != 0:
            continue
        for line in block.get('lines', []):
            for span in line.get('spans', []):
                text = span.get('text', '').strip()
                if text:
                    blocks.append({"text": text, "bbox": [float(x) for x in span.get('bbox', [])], "confidence": 1.0, "source": "digital"})
    return blocks


def extract(path):
    file_path = Path(path)
    ext = file_path.suffix.lower()
    if ext not in SUPPORTED:
        raise ValueError('Unsupported file type. Use PDF, JPG, JPEG, PNG, or DOCX.')
    if file_path.stat().st_size > 15 * 1024 * 1024:
        raise ValueError('Document exceeds the 15 MB processing limit.')
    pages = []
    if ext == '.pdf':
        import pymupdf as fitz
        document = fitz.open(file_path)
        if document.is_encrypted and not document.authenticate(''):
            raise ValueError('Encrypted PDFs are not supported.')
        if len(document) == 0:
            raise ValueError('PDF contains no pages.')
        if len(document) > 100:
            raise ValueError('PDF exceeds the 100-page processing limit.')
        for index, page in enumerate(document):
            blocks = _page_text(page, index + 1)
            method = 'digital'
            if sum(len(b['text']) for b in blocks) < 30:
                had_digital_text = bool(blocks)
                pix = page.get_pixmap(matrix=fitz.Matrix(1.6, 1.6), alpha=False)
                import numpy as np
                import cv2
                image = cv2.imdecode(np.frombuffer(pix.tobytes('png'), dtype=np.uint8), cv2.IMREAD_COLOR)
                ocr_blocks = _ocr(image)
                digital_norm = _normalized(' '.join(block['text'] for block in blocks))
                ocr_blocks = [block for block in ocr_blocks if len(_normalized(block['text'])) < 5 or _normalized(block['text']) not in digital_norm]
                blocks.extend(ocr_blocks)
                method = 'mixed' if had_digital_text and ocr_blocks else ('ocr' if ocr_blocks else ('digital' if blocks else 'empty'))
            pages.append({"page": index + 1, "blocks": blocks, "method": method})
    elif ext in {'.jpg', '.jpeg', '.png'}:
        from PIL import Image, ImageOps
        import numpy as np
        import cv2
        with Image.open(file_path) as source_image:
            if source_image.width * source_image.height > 40_000_000:
                raise ValueError('Image exceeds the 40 megapixel processing limit.')
            oriented = ImageOps.exif_transpose(source_image)
            image = cv2.cvtColor(np.array(oriented.convert('RGB')), cv2.COLOR_RGB2BGR)
        pages.append({"page": 1, "blocks": _ocr(image), "method": "ocr"})
    else:
        _validate_docx_archive(file_path)
        from docx import Document
        from docx.table import Table
        from docx.text.paragraph import Paragraph
        document = Document(file_path)
        page_num = 1
        blocks = []
        # DOCX does not store reliable rendered page coordinates; preserve body order
        # and explicit page breaks as logical pages rather than inventing pagination.
        for child in document.element.body.iterchildren():
            if child.tag.endswith('}p'):
                paragraph = Paragraph(child, document)
                text = paragraph.text.strip()
                if text:
                    blocks.append({"text": text, "bbox": None, "confidence": 1.0, "source": "digital"})
                has_break = bool(child.xpath('.//w:br[@w:type="page"]')) or bool(paragraph.paragraph_format.page_break_before)
                if has_break:
                    pages.append({"page": page_num, "blocks": blocks, "method": "digital"})
                    page_num += 1
                    blocks = []
            elif child.tag.endswith('}tbl'):
                table = Table(child, document)
                for row in table.rows:
                    text = ' | '.join(cell.text.strip() for cell in row.cells if cell.text.strip())
                    if text:
                        blocks.append({"text": text, "bbox": None, "confidence": 1.0, "source": "digital"})
        if blocks or not pages:
            pages.append({"page": page_num, "blocks": blocks, "method": "digital"})
    page_results = []
    for page in pages:
        blocks = page['blocks']
        text = '\n'.join(block['text'] for block in blocks)
        confidence = [float(block['confidence']) for block in blocks if isinstance(block.get('confidence'), (int, float))]
        warnings = ['No readable printed text was found on this page; handwriting is not recognized.'] if not text.strip() else []
        page_results.append({
            "page": page['page'],
            "method": page['method'],
            "text": text,
            "meanConfidence": sum(confidence) / len(confidence) if confidence else 0.0,
            "warnings": warnings,
        })
    warnings = [f"Page {page['page']} has no readable printed text." for page in page_results if not page['text'].strip()]
    return {"fileName": file_path.name, "pageCount": len(pages), "pages": pages,
            "pageResults": page_results,
            "text": '\n\n'.join(page['text'] for page in page_results),
            "containsOcr": any(page['method'] in {'ocr', 'mixed'} for page in pages),
            "warnings": warnings,
            "handwritingRecognized": False}


if __name__ == '__main__':
    try:
        print(json.dumps(extract(sys.argv[1]), ensure_ascii=False))
    except Exception as exc:
        print(json.dumps({"error": str(exc)}), file=sys.stderr)
        sys.exit(2)
