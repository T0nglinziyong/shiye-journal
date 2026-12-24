"""Automatic import finishing. Keep model masks and candidate identities immutable."""
import base64
from math import ceil, hypot, pi
import zlib

import cv2
import numpy as np

from mask_alpha import soft_mask_alpha


def fill_enclosed(alpha):
    """Only fill pixels with no 8-connected route to the outside."""
    open_space = cv2.copyMakeBorder((alpha < 128).astype(np.uint8), 1, 1, 1, 1,
                                   cv2.BORDER_CONSTANT, value=1)
    cv2.floodFill(open_space, None, (0, 0), 0, flags=8)
    return np.where(open_space[1:-1, 1:-1], 255, alpha).astype(np.uint8)


def observed_quad(contour):
    hull = cv2.convexHull(contour)
    length = cv2.arcLength(hull, True)
    for tolerance in (.01, .02, .035, .055, .075):
        corners = cv2.approxPolyDP(hull, tolerance*length, True).reshape(-1, 2)
        if len(corners) <= 4:
            break
    if len(corners) != 4:
        return
    points = contour[:, 0].astype(float)
    lines = []
    for a, b in zip(corners, np.roll(corners, -1, axis=0)):
        size = np.linalg.norm(b-a)
        if size < 15:
            return
        direction = (b-a)/size
        offset = points-a
        along = offset @ direction
        distance = offset @ [-direction[1], direction[0]]
        nearby = points[(along > .05*size) & (along < .95*size) &
                        (abs(distance) < max(4, .025*size))]
        if len(nearby) < .48*size:
            return
        vx, vy, x, y = cv2.fitLine(nearby.astype('float32'), cv2.DIST_HUBER, 0, .01, .01).ravel()
        lines.append([vy, -vx, vx*y-vy*x])
    intersections = np.cross(np.roll(lines, 1, axis=0), lines)
    if np.min(abs(intersections[:, 2])) < .55:
        return
    quad = np.rint(intersections[:, :2]/intersections[:, 2:]).astype('int32')
    if cv2.isContourConvex(quad):
        return quad


def side_weights(image, outer, quad, normals, lengths):
    """A displaced line without a matching RGB gradient loses influence."""
    kernel_1d = cv2.getGaussianKernel(5, .9)
    blurred = cv2.sepFilter2D(image, -1, kernel_1d, kernel_1d)
    weights = []
    for a, b, n, length in zip(quad, np.roll(quad, -1, axis=0), normals, lengths):
        pts = a + (b-a)*np.linspace(.06, .94, max(12, int(length/2)))[:, None]
        grid = (pts[:, None, :] + np.arange(-7, 8)[:, None]*n).astype('float32')
        # Use full-precision interpolation: OpenCV remap quantizes positions to
        # 1/32 pixel, which can change the support decision on a faint edge.
        x = grid[:, :, 0].clip(0, image.shape[1]-1)
        y = grid[:, :, 1].clip(0, image.shape[0]-1)
        left, top = x.astype(np.int32), y.astype(np.int32)
        right, bottom = np.minimum(left+1, image.shape[1]-1), np.minimum(top+1, image.shape[0]-1)
        u, v = (x-left)[:, :, None], (y-top)[:, :, None]
        colors = ((1-v)*((1-u)*blurred[top,left]+u*blurred[top,right]) +
                  v*((1-u)*blurred[bottom,left]+u*blurred[bottom,right])).astype('float32')
        gradient = np.linalg.norm(colors[:, 2:]-colors[:, :-2], axis=2)
        support = gradient[:, 4:9].max(1) >= np.maximum(10., .8*gradient.max(1))
        masks = cv2.remap(outer, grid, None, cv2.INTER_NEAREST, borderMode=cv2.BORDER_REPLICATE)
        conflict = (~support) & (masks[:, 4] == masks[:, 10])
        weights.append(.45*support.mean()*np.exp(-conflict.mean()/.025))
    return np.asarray(weights)


def signed(mask):
    return (cv2.distanceTransform(mask, cv2.DIST_L2, 5) -
            cv2.distanceTransform(1-mask, cv2.DIST_L2, 5))


def adjust_sides(image, mask):
    contours = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0]
    if len(contours) != 1:
        return mask
    quad = observed_quad(contours[0])
    if quad is None:
        return mask
    outer = cv2.drawContours(np.zeros_like(mask), contours, 0, 1, -1)
    fit = cv2.drawContours(np.zeros_like(mask), [quad], 0, 1, -1)
    changes = cv2.bitwise_xor(outer, fit)
    count = cv2.countNonZero(changes)
    if not count or count >= .06*cv2.countNonZero(outer | fit):
        return mask
    v = np.roll(quad, -1, axis=0)-quad
    lengths = np.linalg.norm(v, axis=1)
    normals = np.column_stack((v[:, 1], -v[:, 0]))/lengths[:, None]
    weights = side_weights(image, outer, quad, normals, lengths)
    y, x = np.nonzero(changes)
    dist = (x[:, None]-quad[:, 0])*normals[:, 0]+(y[:, None]-quad[:, 1])*normals[:, 1]
    proximity = 1/(4+dist**2)
    mix = (proximity*weights).sum(1)/proximity.sum(1)
    out = mask.copy()
    out[y, x] = (1-mix)*signed(outer)[y, x]+mix*signed(fit)[y, x] > 0
    out[(outer == 1) & (mask == 0)] = 0
    # Protect deep interior pixels from unsafe straightening.
    if cv2.countNonZero(out) < .9*cv2.countNonZero(mask):
        return mask
    core = cv2.erode(mask, np.ones((7, 7), np.uint8), borderType=cv2.BORDER_CONSTANT,
                     borderValue=0)[3:-3:2, 3:-3:2]
    removed = core & (1-cv2.dilate(out, np.ones((3, 3), np.uint8))[3:-3:2, 3:-3:2])
    if removed.sum() > max(5, core.sum()*.01):
        return mask
    return out


def oriented_box(mask, x, y, width, height):
    contours = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)[0]
    contour = max(contours, key=cv2.contourArea)
    (cx, cy), (w, h), angle = cv2.minAreaRect(contour)
    rotation = (angle+45) % 90-45
    if abs(rotation-angle) > 45:
        w, h = h, w
    return [round(float(v), 6) for v in ((x+cx)/width, (y+cy)/height, w/width, h/height,
            rotation if abs(rotation) >= .8 else 0, min(1, cv2.contourArea(contour)/max(1, w*h)))]


def circle_pattern(circles, unit):
    """Require at least four similar, nearly equally spaced holes near a single edge."""
    best, best_score = None, -np.inf
    for i, a in enumerate(circles):
        for b in circles[i+1:]:
            dx, dy = b[0]-a[0], b[1]-a[1]
            length = hypot(dx, dy)
            if length < unit*5:
                continue
            ux, uy = dx/length, dy/length
            radius = (a[2]+b[2])/2
            line = sorted((((q[0]-a[0])*ux+(q[1]-a[1])*uy, q) for q in circles
                           if abs((q[0]-a[0])*uy-(q[1]-a[1])*ux) <= max(unit*1.3, radius*.7)
                           and .65 <= q[2]/radius <= 1.5))
            unique = []
            for t, q in line:
                if not unique or t-unique[-1][0] > max(unit*3, radius*1.3):
                    unique.append((t, q))
                elif q[4] > unique[-1][1][4]:
                    unique[-1] = (t, q)
            if len(unique) < 4 or unique[-1][0]-unique[0][0] < unit*12:
                continue
            row = [q for _, q in unique]
            radii = np.array([q[2] for q in row])
            distances = np.array([q[3] for q in row])
            spacing = np.diff([t for t, _ in unique])
            median = np.median(spacing)
            variation = radii.std()/radii.mean()
            if (variation > .25 or distances.std()/distances.mean() > .35 or
                    np.median(distances) > unit*10 or median < 3*radii.mean()):
                continue
            ratios = spacing/median
            gaps = np.flatnonzero((ratios < .72) | (ratios > 1.35))
            if len(gaps) > 1 or (len(gaps) and not 1.70 <= ratios[gaps[0]] <= 2.35):
                continue
            score = 3*len(row)+np.mean([q[4] for q in row])-variation-spacing.std()/spacing.mean()-.5*len(gaps)
            if score > best_score:
                best, best_score = (row, int(gaps[0]) if len(gaps) else None), score
    return best


def kernel(size):
    n = max(3, round(size)) | 1
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (n, n))


def restore_apertures(image, mask, unit):
    if min(mask.shape) < 3*unit or max(mask.shape) < 12*unit:
        return mask, 0
    inner = cv2.dilate(mask, kernel(2*unit+1))
    ring = cv2.dilate(mask, kernel(10*unit+1))-inner
    step = max(1, round(.7*unit))
    sample = ring[::step, ::step] != 0
    if sample.sum() < 20:
        return mask, 0
    lab = cv2.cvtColor(image, cv2.COLOR_RGB2LAB)
    ref = np.median(lab[::step, ::step][sample], axis=0).astype('float32')
    d = lab.astype('float32')-ref
    distance = d[:, :, 0]**2*.25+d[:, :, 1]**2+d[:, :, 2]**2
    pale = mask & (distance <= 144)
    k = kernel(.4*unit)
    clean = cv2.morphologyEx(cv2.morphologyEx(pale, cv2.MORPH_OPEN, k), cv2.MORPH_CLOSE, k)
    stats = cv2.connectedComponentsWithStats(clean, connectivity=8)[2][1:]
    w, h, area = stats[:, 2:].T
    radius = np.sqrt(area/pi)
    plausible = ((area >= 8) & (radius >= 1.5*unit) & (radius <= 4.2*unit) &
                 (np.minimum(w, h) >= .55*np.maximum(w, h)))
    if plausible.sum() < 3:
        return mask, 0
    gray = cv2.medianBlur(cv2.cvtColor(image, cv2.COLOR_RGB2GRAY), 5)
    circles = cv2.HoughCircles(gray, cv2.HOUGH_GRADIENT, 1, max(6, round(unit*2.5)),
                               param1=60, param2=9, minRadius=max(2, round(unit*.8)),
                               maxRadius=max(4, round(unit*5.2)))
    if circles is None:
        return mask, 0
    edge = cv2.dilate(cv2.Canny(gray, 20, 70), kernel(5))
    depth = cv2.distanceTransform(mask, cv2.DIST_L2, 5)
    angles = np.arange(56)*2*pi/56
    cos, sin = np.cos(angles), np.sin(angles)
    rows, cols = mask.shape

    def validate(x, y, r, inferred=False):
        if not (0 <= x < cols and 0 <= y < rows and mask[y, x] and 1.5*unit <= r <= 4.2*unit):
            return
        if not inferred and not .8*r <= depth[y, x] <= 5*r:
            return
        xx, yy = np.rint(x+r*cos).astype(int), np.rint(y+r*sin).astype(int)
        valid = (xx >= 0) & (yy >= 0) & (xx < cols) & (yy < rows)
        rim = np.count_nonzero(edge[yy[valid], xx[valid]])/56
        if rim < (.55 if inferred else .70):
            return
        if inferred and np.count_nonzero(mask[yy[valid], xx[valid]]) < .8*56:
            return
        pad = ceil(r*1.7)
        # Unlike array slices, mgrid does not clip stops to the ROI.
        sl = np.s_[max(0,y-pad):min(rows,y+pad+1):2,
                   max(0,x-pad):min(cols,x+pad+1):2]
        j, i = np.mgrid[sl]
        rr = np.hypot(i-x, j-y)
        center = distance[sl][rr <= r*.55]
        annulus = (rr >= r*1.12) & (rr <= r*1.65)
        if not center.size or not annulus.any():
            return
        match = np.sqrt(np.median(center))
        solid = (mask[sl] & (distance[sl] > 36))[annulus].mean()
        if match <= 20 and (inferred or solid >= .9):
            return (x, y, r, depth[y, x], rim+solid-match/30)

    accepted = [c for x, y, r in np.rint(circles[0]).astype(int)
                if (c := validate(int(x), int(y), int(r))) is not None]
    # Bound the cubic search on dense decorative patterns.
    if not 4 <= len(accepted) <= 64:
        return mask, 0
    pattern = circle_pattern(accepted, unit)
    if not pattern:
        return mask, 0
    group, gap = pattern
    r = round(np.median([c[2] for c in group]))
    if gap is not None:
        a, b = group[gap:gap+2]
        inferred = validate(round((a[0]+b[0])/2), round((a[1]+b[1])/2), r, True)
        if inferred:
            group.append(inferred)
    out = mask.copy()
    for x, y, *_ in group:
        cv2.circle(out, (x, y), round(r+.33*unit), 0, -1)
    return out, len(group)


def finish_region(image, item, *, digital=False, allowed=None):
    """Send geometry plus only changed alpha bytes. Never mutate the source alpha."""
    height, width = image.shape[:2]
    x, y, right, bottom = item["bbox_xyxy"]
    raw = np.frombuffer(zlib.decompress(base64.b64decode(item["maskAlphaZlib"])),
                        dtype=np.uint8).reshape(bottom-y, right-x)
    # Work at the A4 model resolution even when an older job contains a large scan.
    scale = min(1., 1024/max(width, height))
    unit = max(.5, scale*(max(width, height)/297+min(width, height)/210)/2)
    pad = ceil(max(8, unit*5)/scale)
    left, top = max(0, x-pad), max(0, y-pad)
    roi = image[top:bottom+pad, left:right+pad]
    binary = np.zeros(roi.shape[:2], np.uint8)
    bounds = np.s_[y-top:bottom-top, x-left:right-left]
    binary[bounds] = raw >= 128
    if not binary.any():
        return
    if scale < 1:
        size = tuple(max(1, round(v*scale)) for v in roi.shape[1::-1])
        roi = cv2.resize(roi, size, interpolation=cv2.INTER_AREA)
        binary = cv2.resize(binary, size, interpolation=cv2.INTER_NEAREST_EXACT)
    # Digital alpha can contain deliberate cut-outs without a physical paper reference.
    after, holes = binary, 0
    if not digital and binary.any():
        filled = binary.copy()
        if scale == 1:
            filled[bounds] = fill_enclosed(raw) >= 128
        else:
            filled = fill_enclosed(binary*255) >= 128
            filled = filled.astype(np.uint8)
        adjusted = adjust_sides(roi, filled)
        after, holes = restore_apertures(roi, adjusted, unit)
    diff = cv2.bitwise_xor(binary, after)
    final = raw
    if cv2.countNonZero(diff):
        if scale < 1:
            diff = cv2.resize(diff, (min(width, right+pad)-left, min(height, bottom+pad)-top),
                              interpolation=cv2.INTER_NEAREST_EXACT)
            # Change pixels to the target value, never invert high-resolution detail.
            after = cv2.resize(after, (diff.shape[1], diff.shape[0]), interpolation=cv2.INTER_NEAREST_EXACT)
        changed = diff[bounds].astype(bool)
        refined = np.where(changed, after[bounds], raw >= 128).astype(np.uint8)
        if allowed is not None:
            refined[~allowed] = 0
            changed = refined != (raw >= 128)
        if changed.any() and refined.any():
            final = soft_mask_alpha(refined)
            delta = cv2.bitwise_xor(raw, final)
            packed = zlib.compress(delta.tobytes(), level=6)
            item["contourDelta"] = base64.b64encode(packed).decode("ascii")
            item["contourArea"] = int(cv2.countNonZero(refined))
            if holes:
                item["apertureCount"] = holes
    box = oriented_box((final >= 128).astype(np.uint8), x, y, width, height)
    item["contourBox"] = box
    # Mirror the old alignment worker for the original mask when optimization is off.
    original = box if final is raw else oriented_box((raw >= 128).astype(np.uint8), x, y, width, height)
    rw, rh = original[2]*width, original[3]*height
    if (original[5] >= .78 and rw*rh*original[5] >= 16 and
            max(rw, rh) >= 1.18*min(rw, rh) and abs(original[4]) >= 1.5):
        item["rawDeskew"] = -original[4]
    for child in item.get("subregions", ()):
        finish_region(image, child, digital=digital)


def finish_page(image, objects, pool, *, digital=False):
    """Independent CPU work, bounded by the daemon's pool. Keep candidate order."""
    def finish(item):
        finish_region(image, item, digital=digital)
    for _ in pool.map(finish, objects):
        pass
