#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <map>
#include <vector>
using namespace std;
struct Point {
  int x, y;
};
struct Line {
  int l, r, y0, y1;
  float a, b;
};
inline float dif(const uint8_t *a, const uint8_t *b) {
  float x = a[0] - b[0], y = a[1] - b[1], z = a[2] - b[2];
  return sqrtf((x * x + y * y + z * z) / 3.f);
}
static float evidence(const uint8_t *p, int d, int variant) {
  float g = dif(p, p - d);
  if (!variant)
    return g;
  if (variant == 2) {
    float a = 0, b = 0, z = 0;
    for (int k = 0; k < 3; k++) {
      a += p[k - 4 * d] + p[k - 5 * d];
      b += p[k + 3 * d] + p[k + 4 * d];
      z += p[k] + p[k - d];
    }
    float score = max(0.f, min(a - z, b - z) / 6);
    return score;
  }
  float med = dif(p + d, p - 2 * d);
  float valley = min(int(p[d]) + p[d + 1] + p[d + 2],
                     int(p[-2 * d]) + p[1 - 2 * d] + p[2 - 2 * d]) -
                 (int(p[0]) + p[1] + p[2] + p[-d] + p[1 - d] + p[2 - d]) * .5f;
  return .62f * g + .38f * med + .31f * max(0.f, valley);
}
extern "C" int refine(uint8_t *labels, const uint8_t *im, int W, int H,
                      int mode, int radius) {
  if (W < 1 || H < 1 || W > 4096 || H > 4096 || radius < 1 || radius > 32)
    return -1;
  int changed = 0;
  for (int axis = 0; axis < 2; ++axis) {
    int w = axis ? H : W, h = axis ? W : H, d = axis ? W : 1, f = axis ? 1 : W;
    map<int, vector<Point>> groups;
    for (int y = 0; y < h; ++y) {
      const uint8_t *r = labels + y * f;
      for (int x = 1; x < w; ++x) {
        int a = r[(x - 1) * d], b = r[x * d];
        if (a != b && a && b)
          groups[256 * a + b].push_back({x, y});
      }
    }
    if (mode == 4) {
      // Shared coordinates across multiple neighbours, including separated rows
      // of tape.
      map<int, vector<int>> bins;
      for (auto &it : groups) {
        auto &v = it.second;
        if (v.size() < 12 || int(v.size()) != v.back().y - v.front().y + 1)
          continue;
        int x = v[0].x;
        if (x < radius + 2 || x + radius + 2 >= w)
          continue;
        if (any_of(v.begin(), v.end(), [x](Point t) { return t.x != x; }))
          continue;
        for (auto t : v)
          bins[x].push_back(t.y);
      }
      for (auto &it : bins) {
        int m = it.first;
        auto &ys = it.second;
        if (ys.size() < 60)
          continue;
        int offset = 0;
        float best = -1;
        for (int dx = -radius; dx <= radius; ++dx) {
          float score = 0;
          for (int y : ys) {
            auto p = im + 3 * (y * f + (m + dx) * d);
            score += min(120.f, dif(p, p - 3 * d));
          }
          score /= ys.size();
          if (score > best) {
            best = score;
            offset = dx;
          }
        }
        if (best < 10)
          continue;
        for (int y : ys) {
          auto row = labels + y * f;
          int left = row[(m - 1) * d], right = row[m * d];
          if (offset > 0)
            for (int x = m; x < m + offset && row[x * d] == right; x++) {
              row[x * d] = left;
              changed++;
            }
          else
            for (int x = m - 1; x >= m + offset && row[x * d] == left; x--) {
              row[x * d] = right;
              changed++;
            }
        }
      }
      continue;
    }
    vector<Line> lines;
    for (auto &it : groups) {
      auto &v = it.second;
      int n = v.size(), lo = v.front().y, hi = v.back().y;
      if (n < 16 || hi - lo + 1 != n)
        continue;
      vector<int> xs;
      for (auto t : v)
        xs.push_back(t.x);
      sort(xs.begin(), xs.end());
      if (xs[n * 9 / 10] - xs[n / 10] >
          (mode >= 5 ? max(14.f, .22f * n) : min(20.f, .10f * n + 2.f)))
        continue;
      int mid = xs[n / 2], R = radius;
      if (mode >= 5)
        R = min({mid - 6, w - mid - 6, radius, max(7, n / 5)});
      if (R < 3)
        continue;
      if (mid < R + 3 || mid + R + 3 >= w)
        continue;
      int width = 2 * R + 1;
      vector<float> prof(n * width);
      for (int i = 0; i < n; i++) {
        auto p = im + (v[i].y * f + mid * d) * 3;
        float s = 0;
        for (int t = -R; t <= R; ++t) {
          auto z = evidence(p + 3 * t * d, 3 * d, mode >= 5 ? 2 : mode > 1);
          prof[i * width + t + R] = z;
          s += z;
        }
        if (mode >= 5) {
          for (int j = 0; j < width; j++)
            prof[i * width + j] = min(40.f, prof[i * width + j]);
        } else if (mode > 0) {
          float inv = 1 / (s / width + 2);
          for (int j = 0; j < width; ++j)
            prof[i * width + j] = min(3.5f, prof[i * width + j] * inv);
        }
      }
      float best = -1e6, A = 0, B = 0;
      int maxSlope = (mode >= 3 && n >= 40) ? min(R * 2, int(.075 * n + 1)) : 0;
      for (int slope = -maxSlope; slope <= maxSlope; ++slope)
        for (int a = max(-R, -R - slope); a <= min(R, R - slope); ++a) {
          float score = 0, dist = 0;
          for (int i = 0; i < n; i += max(1, n / 96)) {
            float t = a + slope * (float(i) / (n - 1));
            int k = clamp(int(t + R), 0, width - 1);
            float val = prof[i * width + k];
            if (k + 1 < width)
              val += (prof[i * width + k + 1] - val) * (t + R - k);
            score += val;
            dist += abs(mid + t - v[i].x);
          }
          float total = (score - (mode >= 5  ? .19f
                                  : mode > 0 ? .038f
                                             : 0.f) *
                                     dist) /
                            ((n - 1) / max(1, n / 96) + 1) -
                        (mode >= 5  ? .08f
                         : mode > 0 ? .011f
                                    : 0.f) *
                            abs(slope);
          if (total > best) {
            best = total;
            A = mid + a;
            B = mid + a + slope;
          }
        }
      if (mode > 0 && best < (mode >= 5 ? 10.f : 1.05f))
        continue;
      lines.push_back({it.first / 256, it.first % 256, lo, hi, A, B});
    }
    for (auto s : lines)
      for (int y = s.y0; y <= s.y1; ++y) {
        uint8_t *r = labels + y * f;
        int x = lround(s.a + (s.b - s.a) * (y - s.y0) / (s.y1 - s.y0));
        int old = x;
        while (old > 1 && old > x - 2 * radius && r[(old - 1) * d] == s.r)
          old--;
        while (old < w - 1 && old < x + 2 * radius && r[old * d] == s.l)
          old++;
        if (r[(old - 1) * d] != s.l || r[old * d] != s.r)
          continue;
        if (x > old)
          for (int k = old; k < x && r[k * d] == s.r; k++) {
            r[k * d] = s.l;
            changed++;
          }
        if (x < old)
          for (int k = old - 1; k >= x && r[k * d] == s.l; k--) {
            r[k * d] = s.r;
            changed++;
          }
      }
  }
  return changed;
}
extern "C" void bounds(const uint8_t *m, int w, int h, int *out) {
  for (int v = 0; v < 256; v++) {
    out[5 * v] = w;
    out[5 * v + 1] = h;
  }
  for (int y = 0; y < h; y++)
    for (int x = 0; x < w; x++) {
      int v = m[y * w + x];
      if (!v)
        continue;
      auto b = out + 5 * v;
      b[0] = min(b[0], x);
      b[1] = min(b[1], y);
      b[2] = max(b[2], x + 1);
      b[3] = y + 1;
      b[4]++;
    }
}
// Vertical running column sums for the 3x11 means. Keep a single scanline in
// cache.
static inline int border(int i, int n) {
  return i < 0 ? -i : i < n ? i : 2 * n - 2 - i;
}
extern "C" void project(const uint8_t *im, int h, int w, float *out) {
  if (w < 32 || h < 32)
    return;
  vector<int> col(3 * (w + 6));
  vector<float> grad(w + 32), row(w + 4);
  int *q = col.data() + 9;
  float *e = grad.data() + 16, *z = row.data() + 2;
  for (int y = -5; y <= 5; y++)
    for (int k = 0; k < 3 * w; k++)
      q[k] += im[border(y, h) * 3 * w + k];
  for (int y = 0; y < h; y++) {
    if (y) {
      auto a = im + border(y - 6, h) * 3 * w;
      auto b = im + border(y + 5, h) * 3 * w;
      for (int k = 0; k < 3 * w; k++)
        q[k] += int(b[k]) - int(a[k]);
    }
    for (int j = 0; j < 3; j++) {
      q[j - 3] = q[j + 3];
      q[3 * w + j] = q[3 * w + j - 6];
    }
    for (int x = 2; x < w - 1; x++) {
      auto a = q + 3 * x;
      int s = 0;
      for (int j = 0; j < 3; ++j) {
        int v = a[j - 9] + a[j - 6] + a[j - 3] - a[j] - a[j + 3] - a[j + 6];
        s += v * v;
      }
      e[x] = sqrtf(float(s)) * (1.f / 33);
    }
    for (int i = 1; i <= 15; i++) {
      e[-i] = e[i];
      e[w - 1 + i] = e[w - 1 - i];
    }
    float sum = 0;
    for (int i = -15; i < 15; i++)
      sum += e[i];
    for (int i = 0; i < w; i++) {
      sum += e[i + 15];
      z[i] = min(1.f, max(0.f, (e[i] - 1) / (sum * (3.f / 31) + 9)));
      sum -= e[i - 15];
    }
    for (int i = 0; i < w; i++)
      out[i] +=
          max(max(z[i - 2], z[i - 1]), max(max(z[i], z[i + 1]), z[i + 2]));
  }
  for (int i = 0; i < w; i++)
    out[i] /= h;
}

// Follow a local evidence ridge near each contact. Preserve both ends of each
// run.
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <map>
#include <vector>
using namespace std;
struct Hit {
  int x, y;
};
// Smooth, slightly curved cuts. Search only in a narrow band, never replace
// background.
extern "C" int follow(uint8_t *mask, const uint8_t *rgb, int W, int H, int R,
                      float prior, float jump) {
  if (W < 1 || H < 1 || W > 4096 || H > 4096 || R < 1 || R > 12)
    return -1;
  int changed = 0;
  for (int axis = 0; axis < 2; axis++) {
    int w = axis ? H : W, h = axis ? W : H, dx = axis ? W : 1,
        dy = axis ? 1 : W;
    map<int, vector<Hit>> groups;
    for (int y = 0; y < h; y++)
      for (int x = 1; x < w; x++) {
        int l = mask[y * dy + (x - 1) * dx], r = mask[y * dy + x * dx];
        if (l && r && l != r)
          groups[l * 256 + r].push_back({x, y});
      }
    for (auto &[id, V] : groups) {
      int n = V.size(), left = id / 256, right = id % 256;
      if (n < 36 || V.back().y - V.front().y + 1 != n)
        continue;
      bool bad = false;
      for (int i = 0; i < n; i++)
        if (V[i].x < R + 5 || V[i].x + R + 5 >= w ||
            (i && abs(V[i].x - V[i - 1].x) > 2)) {
          bad = true;
          break;
        }
      if (bad || abs(V.front().x - V.back().x) > .15 * n)
        continue;
      int m = R * 2 + 1;
      vector<float> S(n * m), best(m), curr(m);
      vector<int> back(m * n);
      for (int i = 0; i < n; i++) {
        auto f = &S[i * m];
        float avg = 0;
        for (int k = 0; k < m; k++) {
          int x = V[i].x + k - R, y = V[i].y;
          auto p = rgb + (x * dx + y * dy) * 3;
          float s = dif(p, p - 3 * dx);
          f[k] = s;
          avg += s;
        }
        for (int k = 0; k < m; k++)
          f[k] = min(3.f, f[k] / (avg / m + 1.5f));
      }
      for (int i = 0; i < n; i++) {
        for (int j = 0; j < m; j++) {
          int shift = i ? V[i].x - V[i - 1].x : 0;
          int k = clamp(j + shift, 0, m - 1);
          float score = best[k] - jump * abs(j + shift - k);
          int from = k;
          for (int q = max(0, k - 1); q <= min(m - 1, k + 1); q++) {
            float v = best[q] - jump * abs(q - j - shift);
            if (v > score) {
              score = v;
              from = q;
            }
          }
          curr[j] = score + S[i * m + j] - prior * abs(j - R);
          back[i * m + j] = from;
        }
        swap(best, curr);
      }
      int j = max_element(best.begin(), best.end()) - best.begin();
      if (best[j] / n < 1.0f)
        continue;
      for (int i = n - 1; i >= 0; i--) {
        int x = V[i].x, y = V[i].y;
        auto row = mask + y * dy;
        if (row[(x - 1) * dx] == left && row[x * dx] == right) {
          if (j > R)
            for (int t = x; t < x + j - R && row[t * dx] == right; t++) {
              row[t * dx] = left;
              changed++;
            }
          if (j < R)
            for (int t = x - 1; t >= x + j - R && row[t * dx] == left; t--) {
              row[t * dx] = right;
              changed++;
            }
        }
        j = back[i * m + j];
      }
    }
  }
  return changed;
}

// Resolve one physical side shared among two or more neighbors. Individual
// pairs may contain no groove at one end, yet another pair fixes its angle.
// Input labels and RGB are contiguous. Use only after dark-groove floorplan,
// followed by the existing coverage, connectedness, and area checks.
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <vector>

extern "C" int dark_align(uint8_t *mask, const uint8_t *image, int w, int h,
                          const int *bounds_table) {
  if (!mask || !image || !bounds_table || w < 40 || h < 40 || w > 4096 ||
      h > 4096)
    return 0;
  int changes = 0;
  for (int rot = 0; rot < 4; rot++) {
    const int width = rot % 2 ? h : w;
    const int step[4] = {1, w, -1, -w};
    const int base[4] = {0, w - 1, h * w - 1, (h - 1) * w};
    const int dx = step[rot], dy = step[(rot + 1) % 4];
    for (int label = 1; label < 256; label++) {
      const int *b = bounds_table + 5 * label;
      if (!b[4])
        continue;
      int l = b[0], t = b[1], r = b[2], u = b[3];
      if (l < 0 || r > w || t < 0 || u > h || l >= r || t >= u)
        return 0;
      if (b[4] < .80f * (r - l) * (u - t))
        continue;
      for (int k = 0; k < rot; k++) {
        int old_l = l, old_r = r, old_w = k % 2 ? h : w;
        l = t;
        r = u;
        t = old_w - old_r;
        u = old_w - old_l;
      }
      int length = u - t;
      if (length < 100 || r + 19 >= width || r < 20)
        continue;
      std::vector<int> old(length), active;
      std::array<int, 256> adjacent{};
      for (int i = 0; i < length; ++i) {
        const uint8_t *row = mask + base[rot] + (t + i) * dy;
        int x = r;
        while (x > l && row[(x - 1) * dx] != label)
          --x;
        old[i] = x;
        if (x > l && row[x * dx] && row[x * dx] != label) {
          ++adjacent[row[x * dx]];
          active.push_back(x);
        }
      }
      if (active.size() < .85f * length ||
          std::count_if(adjacent.begin(), adjacent.end(),
                        [](int z) { return z >= 16; }) < 2)
        continue;
      std::sort(active.begin(), active.end());
      int center =
          (active[active.size() / 2] + active[(active.size() - 1) / 2]) / 2;
      int radius = std::min(length / 12, 14), width2 = 2 * radius + 1;
      if (center < radius + 5 || std::count_if(
                                     active.begin(), active.end(),
                                     [&](int z) {
                                       return std::abs(z - center) > 18;
                                     }) > .05f * active.size())
        continue;
      std::vector<float> response(length * width2);
      float initial = 0, bound = 0;
      for (int i = 0; i < length; i++) {
        const uint8_t *row = image + 3 * (base[rot] + (t + i) * dy);
        std::array<float, 38> gray{};
        for (int j = 0; j < width2 + 9; j++) {
          const uint8_t *p = row + 3 * (center - radius + j - 5) * dx;
          gray[j] = (int(p[0]) + p[1] + p[2]) / 3.f;
        }
        float row_max = 0;
        for (int j = 0; j < width2; j++) {
          float valley =
              std::min(gray[j] + gray[j + 1], gray[j + 8] + gray[j + 9]) -
              gray[j + 4] - gray[j + 5];
          float edge = std::abs(gray[j + 3] - gray[j + 6]);
          response[i * width2 + j] = std::clamp(valley / 80.f, 0.f, 1.f) +
                                     .5f * std::min(1.f, edge / 40.f);
          row_max = std::max(row_max, response[i * width2 + j]);
        }
        bound += row_max;
        initial += response[i * width2 + std::clamp(old[i] - center + radius, 0,
                                                    width2 - 1)];
      }
      const float needed = std::max(.65f * length, initial + .04f * length);
      if (bound < needed)
        continue;
      float best = 0;
      int first = 0, last = 0, supported = 0, shifted = 0;
      for (int a = 0; a < width2; a++)
        for (int b2 = 0; b2 < width2; b2++) {
          if (std::abs(a - b2) > .08f * length)
            continue;
          float value = 0;
          int strong = 0, moved = 0;
          const float slope = float(b2 - a) / (length - 1);
          for (int i = 0; i < length; i++) {
            float x = a + float(i) * slope;
            int j = std::clamp(int(x + .5f), 0, width2 - 1);
            float q = response[i * width2 + j];
            value += q - .01f * std::abs(center + x - radius - old[i]);
            strong += q > .5f;
            moved += std::abs(center + j - radius - old[i]) > 3;
          }
          if (value > best) {
            best = value;
            first = a;
            last = b2;
            supported = strong;
            shifted = moved;
          }
        }
      // Abstain on small displacement or weak/tied support.
      if (best < needed || supported < .55f * length || shifted < .15f * length)
        continue;
      for (int i = 0; i < length; i++) {
        uint8_t *row = mask + base[rot] + (t + i) * dy;
        int x = old[i],
            z = center - radius +
                int(.5f + first + float(i * (last - first)) / (length - 1));
        if (x <= l || x == z || !row[x * dx] || row[x * dx] == label ||
            std::abs(x - z) > 16)
          continue;
        uint8_t right = row[x * dx];
        bool ok = true;
        for (int k = std::min(x, z); k < std::max(x, z); k++)
          if (row[k * dx] != (z > x ? right : label)) {
            ok = false;
            break;
          }
        if (!ok)
          continue;
        for (int k = std::min(x, z); k < std::max(x, z); k++) {
          row[k * dx] = z > x ? label : right;
          changes++;
        }
      }
    }
  }
  return changes;
}
