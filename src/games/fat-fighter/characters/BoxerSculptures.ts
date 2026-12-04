import { mold, withSquish } from './softMesh';

export type BoxerStyle = 'player' | 'rival' | 'boss';

export function sculptFace(width: number) {
  const face = mold([
    [-0.469, 0.035, 0.033, 0.066],
    [-0.420, 0.286, 0.236, 0.067],
    [-0.330, 0.429, 0.337, 0.080],
    [-0.215, 0.510, 0.398, 0.065],
    [-0.093, 0.542, 0.429, 0.036],
    [0.031, 0.527, 0.410, 0.033],
    [0.168, 0.493, 0.378, 0.009],
    [0.304, 0.372, 0.286, -0.020],
    [0.403, 0.170, 0.145, -0.040],
    [0.432, 0.002, 0.002, -0.040]
  ], { roundness: 0.82, sculpt: (point) => { point.x *= width; } });
  return withSquish(face, -0.13, 0.32);
}

export function sculptHoodie(width: number) {
  const body = mold([
    [0.688, 0.076, 0.080, -0.028],
    [0.746, 0.362, 0.265, 0.023],
    [0.818, 0.473, 0.324, 0.040],
    [0.956, 0.561, 0.384, 0.049],
    [1.108, 0.598, 0.400, 0.043],
    [1.265, 0.574, 0.355, 0.012],
    [1.408, 0.505, 0.296, -0.029],
    [1.541, 0.323, 0.245, -0.035],
    [1.622, 0.225, 0.183, -0.029],
    [1.661, 0.030, 0.041, -0.021]
  ], { roundness: 0.84, sculpt: (point) => { point.x *= width; } });
  return withSquish(body, 0.99, 0.31);
}

export function sculptHair(width: number, style: BoxerStyle) {
  const fringe = style === 'rival' ? 0.268 : 0.192;
  return mold([
    [-0.071, 0.502, 0.346, -0.100],
    [0.023, 0.545, 0.423, -0.054],
    [0.177, 0.553, 0.435, -0.021],
    [0.326, 0.506, 0.403, 0.008],
    [0.446, 0.407, 0.312, 0.043],
    [0.547, 0.218, 0.186, 0.074],
    [0.614, 0.002, 0.002, 0.087]
  ], {
    roundness: 0.82,
    sculpt: (point, angle, height) => {
      const front = Math.max(0, Math.cos(angle)) ** 1.3;
      const lift = (1 - height) ** 2;
      const ripple = Math.sin(angle * 5 - height * 7);
      point.y += front * (fringe + 0.064 * ripple) * lift - (1 - front) * lift * 0.045;
      point.x = point.x * width * (1 + ripple * 0.032) - height ** 2 * 0.055;
      point.z += front * ripple * 0.034 * Math.sin(height * Math.PI);
      if (style === 'rival') point.y -= height * 0.10;
    }
  });
}

export function sculptQuiff(style: BoxerStyle) {
  return mold([
    [0.265, 0.091, 0.061, 0.260, 0.061],
    [0.347, 0.278, 0.172, 0.249, -0.031],
    [0.438, 0.306, 0.185, 0.223, -0.116],
    [0.525, 0.245, 0.154, 0.174, -0.166],
    [0.603, 0.174, 0.112, 0.106, -0.181],
    [0.675, 0.076, 0.070, 0.098, -0.126],
    [0.721, 0.001, 0.001, 0.117, -0.083]
  ], {
    sculpt: (point, angle, height) => {
      const ridge = 0.018 * Math.cos(angle * 5 - height * 7) * Math.sin(height * Math.PI);
      point.z += Math.cos(angle) * ridge;
      if (style === 'rival') {
        point.x *= 0.68;
        point.z -= 0.083;
        point.y -= 0.045;
      }
    }
  });
}

export function sculptMitten(side: number) {
  return mold([
    [-0.158, 0.012, 0.014, -0.023],
    [-0.129, 0.142, 0.145, -0.008],
    [-0.054, 0.220, 0.196, 0.044],
    [0.035, 0.254, 0.244, 0.075],
    [0.143, 0.265, 0.247, 0.069],
    [0.24, 0.204, 0.203, 0.070],
    [0.305, 0.112, 0.116, 0.045],
    [0.333, 0.004, 0.005, 0.024]
  ], {
    roundness: 0.81,
    sculpt: (point, angle) => {
      const thumb = Math.max(0, Math.cos(angle + side * 0.78)) ** 4.5 * Math.exp(-(((point.y + 0.028) / 0.125) ** 2));
      point.x -= side * 0.105 * thumb;
      point.z += 0.067 * thumb;
    }
  });
}

export function sculptShoe(sole: boolean) {
  return mold(sole ? [
    [0.008, 0.126, 0.224, 0.115],
    [0.024, 0.175, 0.271, 0.123],
    [0.064, 0.183, 0.273, 0.126],
    [0.111, 0.172, 0.261, 0.12],
    [0.127, 0.115, 0.195, 0.105]
  ] : [
    [0.080, 0.130, 0.209, 0.116],
    [0.114, 0.169, 0.254, 0.125],
    [0.165, 0.175, 0.256, 0.127],
    [0.217, 0.151, 0.214, 0.104],
    [0.259, 0.123, 0.172, 0.066],
    [0.307, 0.102, 0.120, 0.016],
    [0.329, 0.053, 0.087, 0.005]
  ], { roundness: 0.67, sculpt: (point) => { point.x += Math.max(0, point.z - 0.06) * 0.085; } });
}
