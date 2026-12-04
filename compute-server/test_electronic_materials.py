import unittest
import numpy as np
import cv2
from electronic_materials import segment_electronic


class ElectronicMaterialsTests(unittest.TestCase):
    def test_clean_sheet_keeps_two_pieces_and_drops_hairline(self):
        image=np.full((700,900,3),255,dtype=np.uint8)
        cv2.rectangle(image,(100,100),(280,310),(55,80,170),-1)
        cv2.circle(image,(620,350),110,(130,60,70),-1)
        cv2.line(image,(350,530),(430,530),(30,30,30),1)
        items=segment_electronic(image)
        self.assertIsNotNone(items)
        self.assertEqual(len(items),2)
        self.assertTrue(all(item['area']>1000 for item in items))

    def test_camera_background_does_not_bypass_model(self):
        image=np.full((700,900,3),(185,190,195),dtype=np.uint8)
        cv2.rectangle(image,(100,100),(280,310),(55,80,170),-1)
        self.assertIsNone(segment_electronic(image))

    def test_dark_corner_does_not_bypass_model(self):
        image=np.full((700,900,3),255,dtype=np.uint8)
        image[:20,:20]=180
        cv2.rectangle(image,(100,100),(280,310),(55,80,170),-1)
        self.assertIsNone(segment_electronic(image))

    def test_visible_paper_boundary_does_not_bypass_model(self):
        image=np.full((700,900,3),255,dtype=np.uint8)
        cv2.rectangle(image,(30,25),(870,675),(235,224,211),-1)
        self.assertIsNone(segment_electronic(image))


if __name__=='__main__':
    unittest.main()
