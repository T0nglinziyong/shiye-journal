import unittest
from unittest.mock import patch
from copy import deepcopy
import numpy as np
import repeat25 as r


class TestRecovery(unittest.TestCase):
    def test_bounded_expansion(self):
        self.assertFalse(r.layer([]))
        self.assertFalse(r.layer([{}]))
        for n in (2,100,101,250,251,700):
            entries=list(range(n))
            result=r.layer(entries)
            visible=result.get('paperPanels',result.get('densePaperPanels'))
            self.assertLessEqual(len(visible),250)
            self.assertEqual(entries,visible+result.get('extendedFinePanels',[]))

    def test_parent_count_does_not_suppress_sparse_sheet(self):
        for n in [1,3,15,23,24]:
            self.assertTrue(r.uncertain(dict(objects=[{}]*n,paperPanels=[{}]*23)))
        self.assertFalse(r.uncertain(dict(objects=[{}],paperPanels=[{}]*25)))
        self.assertFalse(r.uncertain(dict(objects=[])))

    def test_flat_and_tiny_images_do_not_use_detector(self):
        for size in (24,128,1024):
            m=dict(objects=[{}])
            r.improve(np.zeros((size,size,3),np.uint8),m,[],None,'cpu',{})
            self.assertEqual(m,dict(objects=[{}]))

    def test_empty_lattice(self):
        self.assertIsNone(r.competition({},[],[],None,[],[]))
        self.assertFalse(len(r.smooth(np.empty((0,5)))))
        self.assertFalse(len(r.extended(np.empty((0,6)))))

    def test_inverse_projection(self):
        g=np.array([[4,3,5,4,.3,1]])
        center,p=r.project(g,np.float32([[0,1,0],[-1,0,20]]))
        np.testing.assert_allclose(center,[[13.5,8.5]])
        np.testing.assert_allclose(np.ptp(p[0],axis=0),[8,10])

    def test_failure_does_not_modify_original(self):
        m=dict(objects=[{}],paperPanels=[{},{}])
        before=deepcopy(m)
        with patch.object(r,'quick',return_value=1),patch.object(r,'study',return_value=([],[],None,[])),patch.object(r,'competition',return_value=('panels',[])),patch.object(r,'mixed',side_effect=RuntimeError),self.assertRaises(RuntimeError):
            r.improve(np.zeros((128,128,3),np.uint8),m,[],None,'cpu',{})
        self.assertEqual(m,before)
