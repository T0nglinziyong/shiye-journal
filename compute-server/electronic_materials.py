"""Conservative CPU cutout for digital sheets on a clean light background.

Returns None whenever the background or candidate count is ambiguous, so the
existing FastSAM/SAM2 path remains the fallback for photographs and scans.
"""
import cv2
import numpy as np


def _grid_lines(image, background):
    """Locate light, regularly spaced full-width/height rules on blank areas."""
    h, w = image.shape[:2]
    light = np.min(image, axis=2) > 195
    neutral = np.max(image, axis=2) - np.min(image, axis=2) < 18
    delta = np.max(np.abs(image.astype(np.int16) - background), axis=2)
    ink = light & neutral & (delta > 9) & (delta < 65)
    rows = np.flatnonzero(np.mean(ink, axis=1) > .62)
    cols = np.flatnonzero(np.mean(ink, axis=0) > .62)
    def periodic(indices, length):
        if len(indices) < 4:
            return np.zeros(length, dtype=bool)
        runs = np.split(indices, np.where(np.diff(indices) > 2)[0] + 1)
        centers = np.array([int(np.median(run)) for run in runs if len(run) <= 4])
        if len(centers) < 4:
            return np.zeros(length, dtype=bool)
        gaps = np.diff(centers)
        step = np.median(gaps)
        if not (8 <= step <= 64) or np.mean(np.abs(gaps - step) < 3) < .7:
            return np.zeros(length, dtype=bool)
        result = np.zeros(length, dtype=bool)
        for center in centers:
            result[max(0,center-1):min(length,center+2)] = True
        return result
    return periodic(rows,h),periodic(cols,w)


def segment_electronic(image):
    h, w = image.shape[:2]
    if min(w,h) < 320 or w*h > 20_000_000:
        return None
    strip = max(5,min(h,w)//80)
    border = np.concatenate((image[:strip].reshape(-1,3),image[-strip:].reshape(-1,3),
        image[:,:strip].reshape(-1,3),image[:,-strip:].reshape(-1,3)))
    background = np.median(border,axis=0).astype(np.int16)
    border_delta = np.max(np.abs(border.astype(np.int16)-background),axis=1)
    if min(background) < 230 or max(background)-min(background) > 12 or np.mean(border_delta < 18) < .84:
        return None
    # A camera can show a white page against a dark surround. The four corners
    # must belong to the same flat background before bypassing the model.
    inset=max(3,strip//2)
    corners=np.array([image[inset,inset],image[inset,w-inset-1],
        image[h-inset-1,inset],image[h-inset-1,w-inset-1]],dtype=np.int16)
    if np.max(np.abs(corners-background)) > 22:
        return None
    diff=np.max(np.abs(image.astype(np.int16)-background),axis=2)
    foreground=(diff > 13).astype(np.uint8)
    rows,cols=_grid_lines(image,background)
    if rows.any() or cols.any():
        line=(rows[:,None]|cols[None,:])
        light=np.min(image,axis=2)>195
        neutral=np.max(image,axis=2)-np.min(image,axis=2)<18
        foreground[line&light&neutral]=0
    # Remove isolated hairlines and JPEG speckles before closing/filling shapes.
    count,labels,stats,_=cv2.connectedComponentsWithStats(foreground,8)
    min_area=max(25,round(w*h*.000018))
    max_thin_width=max(5,round(min(w,h)*.008))
    max_noise_extent=max(12,round(min(w,h)*.018))
    clean=np.zeros((h,w),dtype=np.uint8)
    for index in range(1,count):
        x,y,cw,ch,area=stats[index]
        if (area<min_area and max(cw,ch)<max_noise_extent) or (
            min(cw,ch)<max_thin_width and area<min_area*12):
            continue
        window = np.s_[y:y+ch, x:x+cw]
        clean[window][labels[window]==index]=1
    clean=cv2.morphologyEx(clean,cv2.MORPH_CLOSE,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(5,5)))
    contours,_=cv2.findContours(clean,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)
    items=[]
    for contour in contours:
        x,y,cw,ch=cv2.boundingRect(contour)
        area=cv2.contourArea(contour)
        if area<max(500,w*h*.0004) or min(cw,ch)<max_thin_width:
            continue
        if x<=1 or y<=1 or x+cw>=w-1 or y+ch>=h-1:
            continue
        mask=np.zeros((h,w),dtype=np.uint8)
        cv2.drawContours(mask,[contour],-1,1,-1)
        coverage=np.count_nonzero(mask)/max(1,cw*ch)
        # A loose contour often represents an accidental bridge between
        # unrelated objects; leave such sheets to the model.
        if coverage<.12:
            continue
        if len(items) >= 30:
            return None
        boolean=mask.view(bool)
        items.append({'segmentation':boolean,'bbox_xyxy':[x,y,x+cw,y+ch],
            'area':int(np.count_nonzero(boolean)),'source':'electronic-cpu'})
    items.sort(key=lambda item:(item['bbox_xyxy'][1],item['bbox_xyxy'][0]))
    if not 1<=len(items)<=30 or sum(item['area'] for item in items)>w*h*.72:
        return None
    # A nearly full-page rectangle is usually a photographed paper boundary,
    # even when the area outside that paper happens to be white.
    if any((box[2]-box[0])>.90*w and (box[3]-box[1])>.90*h
           for item in items for box in [item['bbox_xyxy']]):
        return None
    return items
