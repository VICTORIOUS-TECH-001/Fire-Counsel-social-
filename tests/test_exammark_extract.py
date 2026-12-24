import tempfile
import unittest
from pathlib import Path

import pymupdf as fitz
from docx import Document
from PIL import Image, ImageDraw, ImageFont

from scripts.exammark_extract import extract


class ExamMarkExtractionTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.root = Path(self.temp_dir.name)

    def tearDown(self):
        self.temp_dir.cleanup()

    def test_digital_pdf_preserves_text_blocks_without_ocr(self):
        path = self.root / 'digital.pdf'
        pdf = fitz.open()
        page = pdf.new_page()
        page.insert_text((72, 100), 'A digital page on offer and acceptance.')
        pdf.save(path)
        result = extract(path)
        self.assertEqual(result['pageCount'], 1)
        self.assertFalse(result['containsOcr'])
        self.assertEqual(result['pages'][0]['method'], 'digital')
        self.assertIn('offer and acceptance', result['text'])
        block = result['pages'][0]['blocks'][0]
        self.assertEqual(block['confidence'], 1.0)
        self.assertIsNotNone(block['bbox'])

    def test_scanned_pdf_runs_printed_text_ocr_and_reports_confidence(self):
        image_path = self.root / 'page.png'
        image = Image.new('RGB', (1200, 240), 'white')
        draw = ImageDraw.Draw(image)
        draw.text((30, 65), 'CONTRACT OFFER ACCEPTANCE', font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 58), fill='black')
        image.save(image_path)
        path = self.root / 'scanned.pdf'
        pdf = fitz.open()
        page = pdf.new_page(width=600, height=120)
        page.insert_image(page.rect, filename=str(image_path))
        pdf.save(path)
        result = extract(path)
        self.assertTrue(result['containsOcr'])
        self.assertIn('CONTRACT OFFER ACCEPTANCE', result['text'])
        self.assertGreater(result['pages'][0]['blocks'][0]['confidence'], 0.8)
        self.assertFalse(result['handwritingRecognized'])

    def test_mixed_pdf_keeps_digital_blocks_and_ocr_blocks(self):
        image_path = self.root / 'scanned-part.png'
        image = Image.new('RGB', (1000, 200), 'white')
        ImageDraw.Draw(image).text((30, 55), 'POSTAL RULE NOTICE', font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 48), fill='black')
        image.save(image_path)
        path = self.root / 'mixed.pdf'
        pdf = fitz.open()
        page = pdf.new_page(width=600, height=300)
        page.insert_text((60, 50), 'Digital header')
        page.insert_image(fitz.Rect(50, 100, 550, 200), filename=str(image_path))
        pdf.save(path)
        result = extract(path)
        self.assertEqual(result['pages'][0]['method'], 'mixed')
        self.assertIn('Digital header', result['text'])
        self.assertIn('POSTALRULENOTICE', result['text'].replace(' ', ''))

    def test_printed_text_photo_uses_ocr(self):
        path = self.root / 'photo.jpg'
        image = Image.new('RGB', (1100, 220), 'white')
        ImageDraw.Draw(image).text((30, 55), 'CONSIDERATION', font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 64), fill='black')
        image.save(path, quality=95)
        result = extract(path)
        self.assertTrue(result['containsOcr'])
        self.assertIn('CONSIDERATION', result['text'])

    def test_blank_page_is_preserved_and_flagged(self):
        path = self.root / 'blank.pdf'
        pdf = fitz.open()
        pdf.new_page()
        pdf.save(path)
        result = extract(path)
        self.assertEqual(result['pageCount'], 1)
        self.assertEqual(result['pages'][0]['method'], 'empty')
        self.assertEqual(result['text'], '')

    def test_docx_preserves_ordered_paragraphs(self):
        path = self.root / 'notes.docx'
        doc = Document()
        doc.add_paragraph('First legal principle.')
        doc.add_paragraph('Second legal principle.')
        doc.save(path)
        result = extract(path)
        self.assertEqual(result['pageCount'], 1)
        self.assertIn('First legal principle.\nSecond legal principle.', result['text'])
        self.assertFalse(result['containsOcr'])

    def test_malformed_docx_archive_is_rejected(self):
        path = self.root / 'malformed.docx'
        path.write_bytes(bytes([0x50, 0x4b, 0x03, 0x04]) + b'not-a-zip-archive')
        with self.assertRaisesRegex(ValueError, 'malformed'):
            extract(path)

    def test_unsupported_extension_is_rejected(self):
        path = self.root / 'unknown.txt'
        path.write_text('plain text')
        with self.assertRaisesRegex(ValueError, 'Unsupported file type'):
            extract(path)


if __name__ == '__main__':
    unittest.main()
