import cv2
import numpy as np


def refine_from_rough_mask(predict, rough, box):
    if rough.ndim != 2 or rough.dtype != np.uint8:
        raise ValueError("Invalid rough mask")
    height, width = rough.shape
    if len(box) != 4 or not (0 <= box[0] < box[2] <= width and 0 <= box[1] < box[3] <= height):
        raise ValueError("Invalid mask refinement box")
    binary = rough >= 128
    area = int(binary.sum())
    if area < 16 or area > width * height * .98:
        raise ValueError("Rough mask has no usable material")
    low_res = cv2.resize(rough.astype(np.float32) / 255, (256, 256), interpolation=cv2.INTER_AREA)
    logits = np.clip((low_res - .5) * 20, -10, 10)[None].astype(np.float32)
    masks, scores, _ = predict(box=np.asarray(box, dtype=np.float32), mask_input=logits,
                               multimask_output=True, return_logits=True)
    masks = np.asarray(masks)
    if masks.ndim == 2:
        masks = masks[None]
    if masks.ndim != 3 or masks.shape[1:] != rough.shape:
        raise ValueError("SAM2 returned invalid mask dimensions")
    scores = np.asarray(scores).reshape(-1)
    if scores.size != masks.shape[0]:
        raise ValueError("SAM2 returned invalid mask scores")
    options = []
    for index, candidate_logits in enumerate(masks):
        candidate = candidate_logits > 0
        candidate_area = int(candidate.sum())
        if not candidate_area:
            continue
        intersection = int(np.count_nonzero(candidate & binary))
        overlap = intersection / (area + candidate_area - intersection)
        if overlap >= .3 and .4 <= candidate_area / area <= 2.5:
            options.append((overlap + .02 * float(scores[index]), index))
    if not options:
        raise ValueError("SAM2 did not find a contour close to the painted mask")
    index = max(options)[1]
    return masks[index] > 0, masks[index], float(scores[index])
