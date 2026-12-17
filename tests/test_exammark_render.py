import tempfile
import unittest
from pathlib import Path

import pymupdf as fitz
from PIL import Image

from scripts.exammark_render import render


class ExamMarkPageRenderTests(unittest.TestCase):
    def test_pdf_renders_every_page_with_bounded_jpegs(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / 'submission.pdf'
            output = root / 'rendered'
            document = fitz.open()
            document.new_page(width=612, height=792).insert_text((50, 80), 'Page one answer text')
            document.new_page(width=612, height=792).insert_text((50, 80), 'Page two answer text')
            document.save(source)

            result = render(source, output)

            self.assertEqual(result['pageCount'], 2)
            self.assertEqual([page['page'] for page in result['pages']], [1, 2])
            for page in result['pages']:
                rendered_path = output / page['file']
                self.assertTrue(rendered_path.is_file())
                self.assertLessEqual(rendered_path.stat().st_size, 2 * 1024 * 1024)
                self.assertEqual(page['mimeType'], 'image/jpeg')

    def test_rotated_pdf_page_is_rendered_in_rotated_orientation(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / 'rotated.pdf'
            output = root / 'rendered'
            document = fitz.open()
            page = document.new_page(width=612, height=792)
            page.insert_text((50, 80), 'Rotated answer text')
            page.set_rotation(90)
            document.save(source)

            result = render(source, output)

            self.assertEqual(result['pageCount'], 1)
            self.assertGreater(result['pages'][0]['width'], result['pages'][0]['height'])

    def test_blank_printed_text_photo_is_retained_for_visual_review(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / 'blank.png'
            output = root / 'rendered'
            Image.new('RGB', (640, 480), 'white').save(source)

            result = render(source, output)

            self.assertEqual(result['pageCount'], 1)
            self.assertTrue((output / result['pages'][0]['file']).is_file())


if __name__ == '__main__':
    unittest.main()
