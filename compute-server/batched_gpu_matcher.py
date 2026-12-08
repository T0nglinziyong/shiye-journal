"""Batch SIFT descriptor searches by photographed target on one CUDA device.

The database's material descriptors stay in their existing OpenCV layout.
Only descriptor nearest-neighbour search runs here; homography still uses
OpenCV's small CPU solver. This class deliberately has no CPU fallback: a GPU
trial should fail visibly rather than silently report CPU timings as GPU.
"""

from collections import defaultdict
import os

import numpy as np
import torch


class BatchedGpuMatcher:
    def __init__(self, chunk=None):
        if not torch.cuda.is_available():
            raise RuntimeError('CUDA is unavailable for batched SIFT matching')
        self.chunk = chunk or int(os.environ.get('SHIYE_GPU_MATCH_CHUNK', '4096'))
        if not 128 <= self.chunk <= 4096:
            raise ValueError('GPU SIFT batch chunk must be between 128 and 4096')
        self.results = {}
        self.stats = {'pairs': 0, 'targets': 0, 'queries': 0}
        # TF32 changes the ratio boundary for near-equal SIFT descriptors.
        torch.backends.cuda.matmul.allow_tf32 = False

    def prefetch(self, requests):
        grouped = defaultdict(list)
        seen = set()
        unique_sources = {}
        for source, target in requests:
            if source is None or target is None or len(source) == 0 or len(target) < 2:
                continue
            key = (id(source), id(target))
            if key in seen:
                continue
            seen.add(key)
            grouped[id(target)].append((source, target, key))
            unique_sources[id(source)] = source
        with torch.inference_mode():
            source_bank = None
            source_ranges = {}
            if grouped and os.environ.get('SHIYE_GPU_SOURCE_CACHE', '1') == '1':
                all_sources = []
                length = 0
                for identity, source in unique_sources.items():
                    source_ranges[identity] = (length, length + len(source))
                    all_sources.append(np.ascontiguousarray(source, np.float32))
                    length += len(source)
                source_bank = torch.from_numpy(np.concatenate(all_sources)).to('cuda')
            for entries in grouped.values():
                target = entries[0][1]
                train = torch.from_numpy(np.ascontiguousarray(target, np.float32)).to('cuda')
                train_norm = (train * train).sum(dim=1)[None, :]
                ranges = []
                sources = []
                length = 0
                for source, _, key in entries:
                    ranges.append((key, length, length + len(source)))
                    if source_bank is None:
                        sources.append(np.ascontiguousarray(source, np.float32))
                    length += len(source)
                if source_bank is None:
                    all_queries = torch.from_numpy(np.concatenate(sources)).to('cuda')
                else:
                    all_queries = torch.cat([source_bank[slice(*source_ranges[id(source)])]
                                             for source, _, _ in entries])
                indices = np.empty((length, 2), np.int32)
                distances = np.empty((length, 2), np.float32)
                for start in range(0, length, self.chunk):
                    batch = all_queries[start:start + self.chunk]
                    squared = (batch * batch).sum(dim=1)[:, None] + train_norm - 2 * (batch @ train.T)
                    values, nearest = squared.topk(2, dim=1, largest=False)
                    end = start + len(batch)
                    indices[start:end] = nearest.cpu().numpy()
                    distances[start:end] = values.clamp_min_(0).sqrt_().cpu().numpy()
                for key, begin, end in ranges:
                    self.results[key] = indices[begin:end], distances[begin:end]
                self.stats['pairs'] += len(entries)
                self.stats['targets'] += 1
                self.stats['queries'] += length

    def knnMatch(self, source, target, k=2):
        if k != 2:
            raise ValueError('Only two-nearest-neighbour SIFT matching is supported')
        key = (id(source), id(target))
        try:
            return self.results[key]
        except KeyError as error:
            raise RuntimeError('GPU descriptor pair was not prefetched') from error
