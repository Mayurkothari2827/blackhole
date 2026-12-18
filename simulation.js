// Sagittarius A* HD — procedural, client-side Canvas 2D simulation.
(function () {
  'use strict';

  const root = document.getElementById('sag-a-hd'),
    el = s => root.querySelector(s);
  const stage = el('.sa-stage'),
    camera = el('.sa-camera'),
    canvas = el('canvas'),
    ctx = canvas.getContext('2d', {
      alpha: false
    });
  const { PI, abs, sqrt, atan2, cos, sin, min, max, exp, pow, log, floor, round } = Math;
  const TAU = 2 * PI;
  const clamp = (x, l, h) => min(h, max(l, x));

  function smooth(l, h, x) {
    let a = clamp((x - l) / (h - l), 0, 1);
    return a * a * (3 - 2 * a);
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Deterministic noise gives every launch the same starting view.
  let seed = 253917;

  function random() {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  }
  const randomField = new Float32Array(65536);
  for (let i = 0; i < 65536; i++) randomField[i] = random() * 2 - 1;

  function noise(x, y, wrap = 255) {
    let ix = floor(x),
      iy = floor(y),
      fx = x - ix,
      fy = y - iy;
    fx *= fx * (3 - 2 * fx);
    fy *= fy * (3 - 2 * fy);
    let a = ix & wrap,
      b = ix + 1 & wrap,
      c = (iy & 255) << 8,
      d = (iy + 1 & 255) << 8;
    let e = randomField[a + c] * (1 - fx) + randomField[b + c] * fx;
    return e + (randomField[a + d] * (1 - fx) + randomField[b + d] * fx - e) * fy;
  }

  // Integrate light paths in a Schwarzschild spacetime. The observer is distant.
  // In units of GM/c², inverse radius u obeys u'' = 3u² - u.
  const crit = sqrt(27),
    steps = 192,
    stride = steps * 3 + 2,
    grid = 2500;
  const geodesic = new Float32Array((grid + 2) * stride);

  function trace() {
    const h = PI / steps;
    for (let k = 0; k <= grid + 1; k++) {
      let b = k / 64;
      if (k < 9) continue;
      let u = 0,
        d = 1 / b;
      for (let j = 1; j < stride; j++) {
        let a = u * (3 * u - 1),
          u2 = u + h * d / 2,
          d2 = d + h * a / 2,
          u3 = u + h * d2 / 2;
        let a2 = u2 * (3 * u2 - 1),
          a3 = u3 * (3 * u3 - 1),
          u4 = u + h * (d + h * a2 / 2);
        u += h * (d + 2 * d2 + 2 * (d + h * a2 / 2) + d + h * a3) / 6;
        d += h * (a + 2 * a2 + 2 * a3 + u4 * (3 * u4 - 1)) / 6;
        geodesic[k * stride + j] = u;
        if (u > .52) {
          geodesic.fill(.6, k * stride + j, (k + 1) * stride);
          break;
        }
        if (u <= 0) break;
      }
    }
  }

  function inverseRadius(index, frac, angle, af) {
    let p = index + angle,
      q = p + stride;
    const a = geodesic[p] * (1 - af) + geodesic[p + 1] * af;
    return a + (geodesic[q] * (1 - af) + geodesic[q + 1] * af - a) * frac;
  }

  // A tileable polar texture. Eddies are stretched along the flow.
  const TW = 1024,
    TH = 768,
    TX = TW - 1,
    inner = 4.4,
    outer = 36,
    range = log(outer / inner);
  const levels = 5;
  const gas = new Float32Array(TW * TH * levels),
    omega = new Float64Array(TH),
    emission = new Float32Array(TH);
  const off0 = new Float32Array(TH * levels),
    off1 = new Float32Array(TH * levels),
    drift = new Float32Array(TH * levels);

  // GM/c³ in seconds for the assumed mass, 4.3 million solar masses.
  const GMs = 4.3e6 * 4.92549095e-6;

  function makeDisc() {
    for (let j = 0; j < TH; j++) {
      let v = j / (TH - 1),
        r = inner * exp(v * range);
      omega[j] = TW / (TAU * GMs * pow(r, 1.5));
      emission[j] = smooth(5.45, 6.42, r) * pow(6.85 / r, 3.75) * (1 - smooth(15.5, 29, r));
      const band = .22 * noise(v * 90, 12.3) + .11 * noise(v * 215, 51.7);
      for (let i = 0; i < TW; i++) {
        let a = i / TW + v * .43,
          y = v * 21;
        let w = noise(a * 8, y * .36, 7);
        let t = noise(a * 16 + 3, y * 1.03 + 68, 15);
        let z = y + .45 * w + .17 * t + .095 * noise(a * 64, y * 2.3, 63) + .045 * noise(a * 128, y * 4.2, 127);
        let x = a + .014 * t + .007 * w + .003 * noise(a * 128 + 111, y * 3.4, 127);
        let f = .49 * noise(32 * x, z * 1.9, 31) + .34 * noise(64 * x + 17, z * 3.9, 63) + .23 * noise(128 * x, z * 8.1, 127);
        let g = .22 * noise(x * 32 + 5, z * 6.7, 31) + .22 * noise(x * 64 - 20, z * 14.6, 63) + .16 * noise(x * 128, z * 27.3, 127);
        let value = .46 * w + .41 * t + f + g + band + .15 * noise(256 * x, z * 19) + .055 * randomField[j * TW + i & 65535];
        let l = exp(value * 1.95 - .25);
        gas[j * TW + i] = .038 + l / (1 + l * .062);
      }
    }
    // Prefilter only across rings, so narrow features stay smooth at grazing angles.
    for (let m = 1; m < levels; m++) {
      const offset = (m - 1) * TH * TW,
        step = 1 << m - 1;
      for (let j = 0; j < TH; j++) {
        let lo = offset + max(0, j - step) * TW,
          hi = offset + min(TH - 1, j + step) * TW,
          mid = offset + j * TW;
        for (let i = 0; i < TW; i++) gas[mid + i + TH * TW] = .25 * (gas[lo + i] + gas[hi + i]) + .5 * gas[mid + i];
      }
    }
  }

  // Procedural deep sky with a band of dust and a range of stellar magnitudes.
  const NS = 1280,
    sky = new Uint32Array(NS * NS);

  function makeSky() {
    for (let j = 0; j < NS; j += 2) {
      for (let i = 0; i < NS; i += 2) {
        let u = i / NS * 256,
          v = j / NS * 256;
        let x = 2 * PI * (u * .75 - v) / 256;
        let ridge = cos(x + .37 * sin(3 * x) + .22 * sin(TAU * v / 128));
        let a = noise(u * .052, v * .052),
          b = noise(u * .102, v * .102);
        let s = u + 6 * a + 1.2 * b,
          t = v + 5 * b - 1.5 * a;
        let c = noise(.19 * s, .19 * t) + .52 * noise(.37 * s, .37 * t) + .28 * noise(.75 * s, .75 * t) + .18 * noise(1.54 * s, 1.54 * t) + .14 * noise(3 * u, 3 * v) + .10 * noise(6 * u, 6 * v);
        let edge = smooth(0, 13, min(u, 256 - u, v, 256 - v));
        let luminance = .1 + edge * ((.14 + pow(max(ridge, 0), 4) * .45) * max(.04, .7 + .66 * c + .46 * b + .39 * a) - .1);
        let mix = edge * smooth(-.6, .65, a * .6 + c * .46 + noise(.032 * u, .032 * v));
        let p = i + j * NS,
          r = 2 + luminance * (9 + 8 * mix),
          g = 3 + luminance * (12 + 2 * mix),
          bl = 7 + luminance * (22 - 12 * mix);
        const val = r | 0 | (g | 0) << 8 | (bl | 0) << 16;
        sky[p] = sky[p + 1] = sky[p + NS] = sky[p + NS + 1] = val;
      }
    }
    for (let s = 0; s < 9500; s++) {
      let x = random() * NS,
        y = random() * NS,
        p = pow(random(), 9);
      let energy = 14 + random() * 31 + 210 * p,
        rad = .3 + random() * .35 + .22 * p;
      let c = random(),
        red = c < .27 ? 1 : .75 + .25 * random(),
        blue = c < .27 ? .59 + .3 * random() : 1;
      let flare = p > .986 ? 1 : 0;
      let extent = flare ? 16 : p > .86 ? 9 : p > .22 ? 4 : 2;
      for (let j = -extent; j <= extent; j++) {
        for (let i = -extent; i <= extent; i++) {
          let dx = floor(x) + i - x,
            dy = floor(y) + j - y,
            d2 = dx * dx + dy * dy;
          let lum = energy * (exp(-d2 / (rad * rad)) + .09 * p * exp(-d2 / (rad * rad * 11)));
          if (flare) lum += energy * (.1 * exp(-d2 / 57) + .28 * exp(-min(dx * dx, dy * dy) * 3 - d2 / 36));
          if (lum < .8) continue;
          let k = (floor(y) + j + NS) % NS * NS + (floor(x) + i + NS) % NS,
            z = sky[k];
          sky[k] = min(255, (z & 255) + lum * red) | min(255, (z >> 8 & 255) + lum * .93) << 8 | min(255, (z >> 16) + lum * blue) << 16;
        }
      }
    }
  }
  let width = 0,
    height = 0,
    n = 0,
    img,
    pixels,
    background,
    rim,
    impact,
    azimuth,
    row,
    weight,
    fog,
    scratch,
    bloom,
    smallW,
    smallH;
  let tilt = 6.8,
    az = 0,
    zoom = 1,
    secs = 0,
    rate = 1,
    running = !reduced;

  function resize(w, h) {
    if (w === width && height === h) return;
    width = canvas.width = w;
    height = canvas.height = h;
    n = w * h;
    img = ctx.createImageData(w, h);
    pixels = new Uint32Array(img.data.buffer);
    background = new Uint32Array(n);
    rim = new Float32Array(n);
    impact = new Uint32Array(n);
    azimuth = new Float32Array(n);
    row = new Float32Array(n);
    weight = new Float32Array(n);
    smallW = w >> 2;
    smallH = h >> 2;
    fog = new Float32Array(smallW * smallH);
    bloom = new Float32Array(fog.length);
    scratch = new Float32Array(fog.length);
  }
  let count = 0;

  // Map camera rays to the sky, the bright rim and up to three disc crossings.
  // Cache the mapping until the camera, viewport or quality changes.

  let navigationPixels = 100000;
  let tracking = false;
  function project(low) {
    const rect = stage.getBoundingClientRect();
    const area = rect.width * rect.height;
    if (!area) return;
    // Reduce the number of rays during navigation, then refine on release.
    const scale = low ? min(1.25, 700 / rect.width, sqrt(navigationPixels / area)) : min(2.5, 2048 / rect.width, sqrt((tracking ? 650000 : rate > 1 && running ? 1000000 : 2870000) / area));
    resize(4 * max(1, round(rect.width * scale / 4)), 4 * max(1, round(rect.height * scale / 4)));
    const roll = .145 + .22 * sin(az);
    const framing = .199 + .092 * smooth(1, 1.85, height / width);
    const unit = min(width * framing, height * .222) * zoom / crit * (1 - .235 * smooth(8, 60, tilt)),
      cp = cos(roll),
      sp = sin(roll);
    const a = tilt * PI / 180,
      ct = cos(a),
      st = sin(a);
    const skyMag = 30,
      skyX = NS * (.54 + az / TAU),
      skyY = NS * .52 + a * 244;
    const radiusFactor = (TH - 1) / range;
    count = 0;
    fog.fill(0);
    for (let j = 0, k = 0; j < height; j++) {
      const Y = (height * .511 - j - .5) / unit;
      for (let i = 0; i < width; i++, k++) {
        const X = (i + .5 - width * .5) / unit;
        const x = cp * X + sp * Y,
          y = cp * Y - sp * X,
          b = sqrt(x * x + y * y);
        let light = 0,
          dir = 0,
          band = 0,
          back = 0,
          extra = 0,
          footprint = 0;
        let db = b - crit;
        if (db > 0) {
          let bend = 1 - 1.77 * crit * crit / (b * b);
          let u = (skyX + skyMag * X * bend) % NS,
            v = (skyY - skyMag * Y * bend) % NS;
          if (u < 0) u += NS;
          if (v < 0) v += NS;
          let iu = floor(u),
            iv = floor(v),
            sx = iu === NS - 1 ? 1 - NS : 1,
            sy = iv === NS - 1 ? NS - NS * NS : NS;
          let p = iu + iv * NS,
            h1 = sky[p],
            h2 = sky[p + sx],
            h3 = sky[p + sy],
            h4 = sky[p + sy + sx];
          let fx = u - iu,
            fy = v - iv,
            m = (1 - fx) * (1 - fy),
            o = fx * (1 - fy),
            q = (1 - fx) * fy,
            r = fx * fy;
          let fac = smooth(0, 1.4, db) * (.96 - .2 * (X * X + Y * Y) * unit * unit / (width * width));
          let red = (h1 & 255) * m + (h2 & 255) * o + (h3 & 255) * q + (h4 & 255) * r;
          let green = (h1 >> 8 & 255) * m + (h2 >> 8 & 255) * o + (h3 >> 8 & 255) * q + (h4 >> 8 & 255) * r;
          let blue = (h1 >> 16) * m + (h2 >> 16) * o + (h3 >> 16) * q + (h4 >> 16) * r;
          back = red * fac | green * fac << 8 | blue * fac << 16;
        }
        let ring = 0;
        if (abs(db) < 1.4) {
          let beam = 1 / (1 + .038 * x * ct);
          let dist = abs(db);
          ring = (1.85 * exp(-dist * dist / (.00085 + .45 / (unit * unit))) + .19 * exp(-dist * 9) + .011 * exp(-dist * 3.4)) * beam * beam;
        }
        if (b > .15 && b < 38.99) {
          let theta = (PI * .5 + atan2(y * ct, b * st)) * steps / PI,
            si = theta | 0,
            af = theta - si;
          let bi = b * 64 | 0,
            bf = b * 64 - bi,
            idx = bi * stride;
          // Each half turn can intersect the accretion disc again.
          for (let t = 0; t < 3; t++) {
            if (t === 1 && b > 15 || t === 2 && b > 5.72) break;
            let u = inverseRadius(idx, bf, si + t * steps, af);
            if (u > 1 / outer && u < 1 / inner) {
              let j0 = -log(inner * u) * radiusFactor,
                lo = j0 | 0,
                fr = j0 - lo;
              let dop = sqrt(1 - 3 * u) / (1 + x * ct * u * sqrt(u));
              let power = (emission[lo] * (1 - fr) + emission[lo + 1] * fr) * dop * (.22 + .78 * dop);
              if (t > 0) power *= (t === 1 ? .85 : .3) * smooth(.052, .174, abs(db));
              else power *= 1 + 1.05 * ct * ct * smooth(0, .55, -y / b / st);
              if (power > light) {
                extra += light;
                light = power;
                band = j0;
                dir = t;
                let p = idx + si + t * steps,
                  q = p + stride;
                let dr = 64 * ((geodesic[q] - geodesic[p]) * (1 - af) + (geodesic[q + 1] - geodesic[p + 1]) * af);
                let da = ((geodesic[p + 1] - geodesic[p]) * (1 - bf) + (geodesic[q + 1] - geodesic[q]) * bf) * steps / PI;
                da *= ct * st * x / (st * st * b * b + ct * ct * y * y);
                footprint = radiusFactor * sqrt(dr * dr + da * da) / (u * unit);
              } else extra += power;
            }
          }
        }
        fog[(i >> 2) + (j >> 2) * smallW] += (ring + light + extra) * .063;
        if (light > .00054) {
          let ang = atan2(y, x * st) - az + (dir === 1 ? PI : 0);
          let overlap = light * smooth(.45, 1, extra / light);
          ring += extra * .94 + overlap;
          let m = footprint < 2.3 ? 0 : footprint < 4.7 ? 1 : footprint < 9 ? 2 : footprint < 18 ? 3 : 4;
          impact[count] = k;
          azimuth[count] = ang * (TW / TAU);
          row[count] = band + m * TH;
          weight[count] = (light - overlap) * 1320;
          count++;
          let through = 1 - smooth(.0001, .058, light);
          back = (back & 255) * through | (back >> 8 & 255) * through << 8 | (back >> 16) * through << 16;
        }
        background[k] = back;
        rim[k] = ring;
      }
    }
    bakeLight();
  }

  // Two overlapping flow intervals keep differential rotation from infinitely stretching the gas.
  function evolve(time) {
    let phase = time / 1420,
      frac = phase - floor(phase);
    let q0 = frac * 1420 - 710,
      q1 = q0 + (frac < .5 ? 710 : -710);
    let blend = .5 - .5 * cos(TAU * frac),
      baseRate = TW / (TAU * GMs * pow(7.8, 1.5));
    let orbit = TW * 16 - baseRate * time % TW;
    for (let j = 0; j < TH; j++) {
      let a = orbit - (omega[j] - baseRate) * q0,
        b = orbit + 397 - (omega[j] - baseRate) * q1;
      let d = .99 + .095 * sin(j * .074 + time * .22) + .046 * cos(j * .29 + time * .61);
      for (let k = j; k < levels * TH; k += TH) {
        off0[k] = a;
        off1[k] = b;
        drift[k] = d;
      }
    }
    for (let i = 0; i < count; i++) {
      let y = row[i] | 0,
        fracY = row[i] - y,
        p = y * TW,
        a = azimuth[i],
        x = a + off0[y],
        xi = floor(x),
        dx = x - xi;
      let gas1 = gas[p + (xi & TX)] * (1 - dx) + gas[p + (xi + 1 & TX)] * dx;
      x = a + off1[y];
      xi = floor(x);
      dx = x - xi;
      let gas2 = gas[p + (xi & TX)] * (1 - dx) + gas[p + (xi + 1 & TX)] * dx;
      let v = drift[y] * (gas2 + (gas1 - gas2) * blend);
      y++;
      p += TW;
      x = a + off0[y];
      xi = floor(x);
      dx = x - xi;
      let g1 = gas[p + (xi & TX)] * (1 - dx) + gas[p + (xi + 1 & TX)] * dx;
      x = a + off1[y];
      xi = floor(x);
      dx = x - xi;
      let g2 = gas[p + (xi & TX)] * (1 - dx) + gas[p + (xi + 1 & TX)] * dx;
      let v2 = drift[y] * (g2 + (g1 - g2) * blend);
      let k = impact[i],
        L = weight[i] * (v + fracY * (v2 - v));
      let val = palette[min(16383, rim[k] + L | 0)],
        bg = background[k];
      pixels[k] = bg ? combine(val, bg) : val;
    }
  }

  // Scattered light at three spatial scales. The main image stays sharp.
  function spread(rad, k) {
    let s = 1 / (rad * 2 + 1),
      w = smallW,
      h = smallH;
    for (let j = 0; j < h; j++) {
      let start = j * w,
        end = start + w - 1,
        total = fog[start] * rad;
      for (let i = 0; i <= rad; i++) total += fog[min(end, start + i)];
      for (let p = start; p <= end; p++) {
        scratch[p] = total * s;
        total += fog[min(p + rad + 1, end)] - fog[max(p - rad, start)];
      }
    }
    for (let i = 0; i < w; i++) {
      let end = (h - 1) * w + i,
        total = scratch[i] * rad;
      for (let j = 0; j <= rad; j++) total += scratch[min(end, i + j * w)];
      for (let p = i; p <= end; p += w) {
        fog[p] = total * s;
        bloom[p] += k * total * s;
        total += scratch[min(p + (rad + 1) * w, end)] - scratch[max(p - rad * w, i)];
      }
    }
  }

  // Precompute the mapping from brightness to warm display colours.
  const palette = new Uint32Array(16384);
  for (let i = 0; i < 16384; i++) {
    let L = i / 1024;
    let r = round(255 * (1 - exp(-L * 3.55))),
      g = round(253 * (1 - exp(-L * 1.44))),
      b = round(250 * (1 - exp(-L * .69)));
    palette[i] = 0xff000000 | b << 16 | g << 8 | r;
  }

  function combine(c, bg) {
    return 0xff000000 | min(255, (c & 255) + (bg & 255)) | min(255, (c >> 8 & 255) + (bg >> 8 & 255)) << 8 | min(255, (c >> 16 & 255) + (bg >> 16)) << 16;
  }

  // Cache the broad halo separately so only the rotating gas changes each frame.
  function bakeLight() {
    bloom.fill(0);
    let r = max(.62, width / 1030);
    for (let [radius, w] of [[r, .12], [3 * r, .11], [9 * r, .08]]) {
      spread(round(radius), 0);
      spread(round(radius), w);
    }
    for (let j = 0, k = 0; j < height; j++) {
      let y = max(0, min(smallH - 1.001, j * .25 - .375)),
        iy = y | 0,
        dy = y - iy;
      for (let i = 0; i < width; i++, k++) {
        let x = max(0, min(smallW - 1.001, i * .25 - .375)),
          ix = x | 0,
          dx = x - ix,
          p = iy * smallW + ix;
        let gl = (bloom[p] * (1 - dx) + bloom[p + 1] * dx) * (1 - dy) + (bloom[p + smallW] * (1 - dx) + bloom[p + smallW + 1] * dx) * dy;
        rim[k] = max(0, rim[k] * 1310 + gl * 1024);
        let val = palette[min(16383, rim[k] | 0)];
        pixels[k] = combine(val, background[k]);
      }
    }
  }

  function render() {
    if (!width || !height) return;
    evolve(secs);
    ctx.putImageData(img, 0, 0);
  }

  // Playback, elapsed simulation time and camera controls
  const play = el('.sa-play'),
    less = el('.sa-less'),
    more = el('.sa-more'),
    speed = el('select');
  const clock = el('.sa-clock'),
    hint = el('.sa-hint'),
    readout = el('.sa-readout');
  const fingers = new Map(),
    short = v => String(v).padStart(2, '0');
  let lastSecond = -1,
    lastPaint = -1,
    lastTick = 0,
    frame = 0,
    settle = 0,
    hide = 0;
  let visible = true,
    dirty = true,
    coarse = false,
    ready = false;

  function advance(now) {
    if (running && lastTick) secs += max(0, now - lastTick) * rate / 1000;
    lastTick = now;
    const t = floor(secs);
    if (t !== lastSecond) {
      clock.textContent = short(floor(t / 3600)) + ':' + short(floor(t / 60) % 60) + ':' + short(t % 60);
      lastSecond = t;
    }
  }

  function request() {
    if (!frame && visible && !document.hidden && ready) frame = requestAnimationFrame(draw);
  }

  function draw() {
    frame = 0;
    if (!root.isConnected || !visible || document.hidden) return;
    let now = performance.now();
    advance(now);
    glide(now);
    if (dirty || lastPaint < 0 || running && now - lastPaint >= (rate === 1 ? 48 : 15)) {
      if (dirty) project(coarse);
      dirty = false;
      render();
      // Tune only during navigation and avoid reallocating on every frame.
      if (coarse && now > nextTune) {
        const cost = performance.now() - now;
        if (cost > 20 || cost < 9) {
          navigationPixels = clamp(round(navigationPixels * 14 / max(cost,1)), 60000, 240000);
        }
        nextTune = now + 600;
      }
      lastPaint = now;
    }
    if (running) request();
  }

  function refresh(quick) {
    dirty = true;
    coarse = quick;
    request();
    clearTimeout(settle);
    if (quick) settle = setTimeout(() => {
      if (!fingers.size) refresh(false);
    }, tracking ? 400 : 180);
  }

  function playState() {
    stage.classList.toggle('sa-paused', !running);
    el('.sa-play-icon').hidden = running;
    el('.sa-pause-icon').hidden = !running;
    el('.sa-status').textContent = running ? 'Simulation' : 'Paused';
    const action = running ? 'Pause' : 'Play';
    play.setAttribute('aria-label', action + ' simulation');
    play.setAttribute('title', action);
  }

  play.addEventListener('click', () => {
    advance(performance.now());
    running = !running;
    playState();
    if (rate !== 1) refresh(false);
    else {
      lastPaint = -1;
      request();
    }
  });
  speed.addEventListener('change', () => {
    advance(performance.now());
    const old = rate;
    rate = Number(speed.value);
    el('.sa-rate span').textContent = speed.selectedOptions[0].textContent;
    if ((old === 1) !== (rate === 1) && running) refresh(false);
    request();
  });

  function feedback(message) {
    hint.style.opacity = '0';
    readout.textContent = message;
    readout.style.opacity = '1';
    clearTimeout(hide);
    hide = setTimeout(() => {
      readout.style.opacity = '0';
    }, 1050);
  }

  function magnify(value) {
    zoom = clamp(value, .512, 2.44140625);
    less.disabled = zoom <= .51201;
    more.disabled = zoom >= 2.4414;
    feedback('Zoom ' + round(zoom * 100) + '%');
    refresh(true);
  }

  function moveView(alt, angle) {
    tilt = clamp(alt, 2.5, 90);
    az = angle % TAU;
    feedback('Elevation ' + round(tilt) + '°  ·  Orbit ' + (round(az * 180 / PI) + 360) % 360 + '°');
    refresh(true);
  }

  less.addEventListener('click', () => magnify(zoom / 1.25));
  more.addEventListener('click', () => magnify(zoom * 1.25));
  camera.addEventListener('wheel', e => {
    if (!e.ctrlKey && !e.metaKey && document.activeElement !== camera) return;
    e.preventDefault();
    magnify(zoom * exp(clamp(-e.deltaY * .005, -.21, .21)));
  }, {
    passive: false
  });
  camera.addEventListener('keydown', e => {
    let step = e.shiftKey ? 15 : 5;
    switch (e.key) {
      case 'ArrowUp':
        moveView(tilt + step, az);
        break;
      case 'ArrowDown':
        moveView(tilt - step, az);
        break;
      case 'ArrowLeft':
        moveView(tilt, az - step * PI / 90);
        break;
      case 'ArrowRight':
        moveView(tilt, az + step * PI / 90);
        break;
      case '+':
      case '=':
        magnify(zoom * 1.25);
        break;
      case '-':
        magnify(zoom / 1.25);
        break;
      default:
        return;
    }
    e.preventDefault();
  });

  let moved = false;
  const point = e => [e.clientX, e.clientY];

  function spacing() {
    let [a, b] = fingers.values();
    return max(1, Math.hypot(a[0] - b[0], a[1] - b[1]));
  }
  camera.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    moved = fingers.size > 0;
    fingers.set(e.pointerId, point(e));
    camera.setPointerCapture(e.pointerId);
  });
  camera.addEventListener('pointermove', e => {
    if (!fingers.has(e.pointerId)) return;
    const [x, y] = fingers.get(e.pointerId);
    let dx = e.clientX - x,
      dy = e.clientY - y;
    if (!moved && abs(dx) + abs(dy) < 4) return;
    moved = true;
    let previous = fingers.size > 1 ? spacing() : 0;
    fingers.set(e.pointerId, point(e));
    if (previous) {
      magnify(zoom * spacing() / previous);
      return;
    }
    const bounds = stage.getBoundingClientRect();
    moveView(tilt - dy * 122 / bounds.height, az + dx * TAU / bounds.width);
  });

  function release(e) {
    if (!fingers.delete(e.pointerId)) return;
    if (!fingers.size && coarse) refresh(false);
  }
  for (let kind of ['pointerup', 'pointercancel', 'lostpointercapture']) camera.addEventListener(kind, release);
  camera.addEventListener('click', e => {
    if (moved && e.detail > 0) return;
    if (tilt < 20) moveView(43, az);
    else if (tilt < 75) moveView(90, az);
    else moveView(6.8, 0);
  });
  document.addEventListener('visibilitychange', request);
  if (typeof IntersectionObserver !== 'undefined') {
    new IntersectionObserver(entries => {
      visible = entries[0].isIntersecting;
      if (visible) request();
    }).observe(stage);
  }
  let bounds = stage.getBoundingClientRect();
  new ResizeObserver(() => {
    const b = stage.getBoundingClientRect();
    if (b.width !== bounds.width || b.height !== bounds.height) {
      bounds = b;
      refresh(true);
    }
  }).observe(stage);

  // Consume each hand displacement over several display frames, independent
  // of the camera frame rate. Retain the remaining distance while paused.
  let pan = 0, lift = 0, scaleDelta = 0, lastGlide = 0, nextTune = 0;
  function glide(now) {
    if (!pan && !lift && !scaleDelta) return;
    const fraction = 1 - exp(-min(40, lastGlide ? now - lastGlide : 16) / 52);
    lastGlide = now;
    const dx = pan * fraction, dy = lift * fraction, dz = scaleDelta * fraction;
    if (pan || lift) moveView(tilt - dy * 125, az - dx * TAU);
    if (scaleDelta) magnify(zoom * exp(-dz * 3));
    pan -= dx;
    lift -= dy;
    scaleDelta -= dz;
    if (abs(pan) + abs(lift) + abs(scaleDelta) < .00055) {
      pan = lift = scaleDelta = lastGlide = 0;
    }
  }
  setupHands({
    tracking(enabled) {
      tracking = enabled;
      pan = lift = scaleDelta = lastGlide = 0;
      refresh(false);
    },
    orbit(dx, dy) { pan += dx; lift += dy; request(); },
    zoomBy(dy) { scaleDelta += dy; request(); },
    snap() {
      speed.selectedIndex = (speed.selectedIndex + 1) % speed.options.length;
      speed.dispatchEvent(new Event('change'));
      feedback('Speed ' + rate + '×');
    }
  });

  // Prepare the ray table and textures before starting the render loop.
  playState();
  trace();
  makeDisc();
  makeSky();
  ready = true;
  draw();
})();
