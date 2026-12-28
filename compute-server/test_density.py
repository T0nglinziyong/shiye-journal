import copy
from concurrent.futures import ThreadPoolExecutor
import unittest
from unittest.mock import patch
import numpy as np
from mask_alpha import pack_whole_mask
from fine_engine import validate
import density as d


def proposal(x,y,u,v):
    return [x,y,u,v], .95, np.ones((v-y,u-x),np.uint8)


class TestDensity(unittest.TestCase):
    def setUp(self):
        mask=np.ones((128,128),bool)
        mask[60:70,60:70]=False
        self.p=pack_whole_mask(mask)
        self.raw=[proposal(3,3,70,65),proposal(60,50,121,121)]
        self.g=d.candidates(self.p,self.raw)

    def test_limits(self):
        self.assertFalse(d.plan([self.p]))
        self.assertFalse(d.plan([self.p]*12))
        self.assertFalse(d.plan([self.p]*251))
        self.assertFalse(d.plan([dict(self.p,subregions=[dict(area=self.p['area'])]*8)]*5))
        dense=dict(self.p,subregions=[dict(area=400)]*20)
        sparse=dict(self.p,subregions=[dict(area=2500)]*5)
        self.assertEqual(d.plan([sparse,dense]),{0:320,1:448})
        self.assertEqual(len(d.plan([dense]*16)),10)

    def test_overlap_holes_bad_box(self):
        raw=self.raw+[proposal(100,40,141,120),self.raw[1]]
        g=d.candidates(self.p,raw)
        self.assertEqual(len(g),2)
        validate(self.p,g)
        self.assertFalse(d.touches(g[0],g[1:]))

    def test_tie_and_no_detection(self):
        p=dict(self.p,subregions=self.g)
        self.assertIs(d.race(p,self.raw),self.g)
        self.assertIs(d.race(p,[]),self.g)
        self.assertIs(d.race(p,self.raw[:1]),self.g)

    @patch('density.plan',return_value={0:320,1:448})
    def test_interrupted_second_batch(self,_):
        manifest=dict(objects=[self.p,copy.deepcopy(self.p)])
        before=copy.deepcopy(manifest)
        with patch('density.detect',side_effect=[{0:self.raw},RuntimeError()]),self.assertRaises(RuntimeError):
            d.improve(None,manifest,None,'cpu',None,{})
        self.assertEqual(before,manifest)

    @patch('density.plan',return_value={0:320})
    def test_finish_failure(self,_):
        manifest=dict(objects=[self.p])
        before=copy.deepcopy(manifest)
        with ThreadPoolExecutor(1) as pool,patch('density.detect',return_value={0:self.raw}),patch('smart_contour.finish_region',side_effect=RuntimeError()),self.assertRaises(RuntimeError):
            d.improve(None,manifest,None,'cpu',pool,{})
        self.assertEqual(before,manifest)
