"""Encode a compact antialiased boundary while preserving the binary mask topology."""

import base64
import zlib

import cv2
import numpy as np


def remove_isolated_noise(mask):
    """Drop tiny disconnected mask islands without inventing foreground pixels.

    Keep substantial disconnected components: they may be separate pieces
    that the caller intentionally grouped, not segmentation speckles.
    """
    binary = np.asarray(mask, dtype=bool)
    if not binary.any():
        return binary
    count, labels, stats, _ = cv2.connectedComponentsWithStats(
        binary.astype(np.uint8), connectivity=8)
    if count <= 2:
        return binary
    areas = stats[1:, cv2.CC_STAT_AREA]
    threshold = max(16, round(float(areas.max()) * .005))
    keep = np.zeros(count, dtype=bool)
    keep[1:] = areas >= threshold
    keep[int(np.argmax(areas)) + 1] = True
    return binary if keep[1:].all() else keep[labels]


def soft_mask_alpha(mask, logits=None):
    binary = np.asarray(mask, dtype=bool)
    solid = binary.astype(np.uint8)
    edge = cv2.dilate(solid, np.ones((3, 3), np.uint8), iterations=1) != \
        cv2.erode(solid, np.ones((3, 3), np.uint8), iterations=1)
    if logits is not None:
        raw = np.asarray(logits, dtype=np.float32)
        if raw.shape != binary.shape:
            raise ValueError("Mask logits shape mismatch")
        uncertain = np.clip(127.5 + raw * 32, 0, 255)
    else:
        uncertain = cv2.GaussianBlur(solid.astype(np.float32) * 255,
                                     (3, 3), .65, borderType=cv2.BORDER_CONSTANT)
    alpha = np.where(edge, uncertain, solid * 255)
    alpha = np.where(binary, np.maximum(alpha, 128), np.minimum(alpha, 127))
    return np.rint(alpha).astype(np.uint8)


def encode_mask_alpha(mask, logits=None):
    alpha = soft_mask_alpha(mask, logits)
    return base64.b64encode(zlib.compress(alpha.tobytes(), level=3)).decode("ascii")


def decode_mask_binary(item, height, width):
    """Decode either wire-mask version for orientation and other server readers."""
    if "maskAlphaZlib" in item:
        raw = zlib.decompress(base64.b64decode(item["maskAlphaZlib"]))
        if len(raw) != height * width:
            raise ValueError("Invalid mask alpha size")
        return np.frombuffer(raw, dtype=np.uint8).reshape(height, width) >= 128
    packed = np.frombuffer(base64.b64decode(item["maskBits"]), dtype=np.uint8)
    if packed.size != (height * width + 7) // 8:
        raise ValueError("Invalid mask bits size")
    return np.unpackbits(packed, bitorder="little")[:height * width].reshape(height, width).astype(bool)


def pack_whole_mask(mask):
    """A whole detector group contains one binary mask. Work inside its bounds."""
    binary = np.asarray(mask, dtype=bool)
    x, y, w, h = cv2.boundingRect(binary.view(np.uint8))
    if not w or not h:
        return None
    # Noise can define the original bounding box. Recompute after cleaning.
    clean = remove_isolated_noise(binary[y:y+h, x:x+w]).view(np.uint8)
    dx, dy, w, h = cv2.boundingRect(clean)
    cut = clean[dy:dy+h, dx:dx+w]
    return {"bbox_xyxy": [x+dx, y+dy, x+dx+w, y+dy+h],
            "area": cv2.countNonZero(cut), "maskAlphaZlib": encode_mask_alpha(cut)}
