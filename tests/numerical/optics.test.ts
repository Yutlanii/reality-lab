import { describe, expect, it } from 'vitest';
import {
  C_CM, SNELL_R, criticalAngle, measuredImage, measuredRefraction, opticsModel, predictedImage, reflectance, refractionAngle, type OpticsParams,
} from '../../src/simulations/optics/model';

function run(patch: Partial<OpticsParams>) {
  const { params: p } = opticsModel.validate({ ...opticsModel.defaults, ...patch });
  const s = opticsModel.createState(p);
  const dt = opticsModel.dt(p);
  let n = 0;
  while (!s.done && n++ < 10000) opticsModel.step(s, p, dt);
  return { s, p };
}

describe('optics (ray tracing)', () => {
  it('the traced refracted ray obeys Snell’s law', () => {
    for (const [n1, n2, th] of [[1, 1.5, 40], [1, 1.33, 70], [1.5, 1, 30], [2.42, 1, 20]] as const) {
      const { s } = run({ setup: 'snell', n1, n2, theta1: th });
      const t2 = measuredRefraction(s)!;
      expect(n1 * Math.sin((th * Math.PI) / 180)).toBeCloseTo(n2 * Math.sin((t2 * Math.PI) / 180), 12);
      expect(t2).toBeCloseTo(refractionAngle(n1, n2, th)!, 10);
    }
  });

  it('total internal reflection beyond the critical angle', () => {
    expect(criticalAngle(1.5, 1)).toBeCloseTo(41.81, 2);
    expect(measuredRefraction(run({ setup: 'snell', n1: 1.5, n2: 1, theta1: 41.5 }).s)).not.toBeNull();
    expect(measuredRefraction(run({ setup: 'snell', n1: 1.5, n2: 1, theta1: 42 }).s)).toBeNull();
    expect(reflectance(1.5, 1, 42)).toBe(1);
  });

  it('Fresnel reflectance: 4 % for glass at normal incidence, 100 % at grazing', () => {
    expect(reflectance(1, 1.5, 0)).toBeCloseTo(0.04, 10);
    expect(reflectance(1, 1.5, 89.9)).toBeGreaterThan(0.98);
    // Brewster angle: p-polarised reflectance vanishes, so R = Rs/2 there.
    expect(reflectance(1, 1.5, (Math.atan(1.5) * 180) / Math.PI)).toBeLessThan(0.08);
  });

  it('light is slower in the denser medium', () => {
    const { s, p } = run({ setup: 'snell', n1: 1, n2: 2, theta1: 0 });
    const refr = s.rays.find((r) => r.kind === 'refracted')!;
    expect(refr.times[1]! - refr.times[0]!).toBeCloseTo((SNELL_R * p.n2) / C_CM, 20);
    expect((refr.times[1]! - refr.times[0]!) / (s.rays[0]!.times[1]!)).toBeCloseTo(2, 10);
  });

  it('the image found by crossing rays matches the lens equation', () => {
    for (const [shape, focal, dObj] of [['converging', 10, 30], ['converging', 10, 20], ['converging', 10, 15], ['converging', 10, 6], ['diverging', 10, 20]] as const) {
      const { s, p } = run({ setup: 'lens', shape, focal, dObj, hObj: 3 });
      const im = measuredImage(s, p)!, pred = predictedImage(p)!;
      expect(im.di).toBeCloseTo(pred.di, 8);
      expect(im.m).toBeCloseTo(pred.m, 8);
    }
    const two = run({ setup: 'lens', shape: 'converging', focal: 10, dObj: 20 });
    expect(measuredImage(two.s, two.p)!.m).toBeCloseTo(-1, 10);
  });

  it('works with only the fan rays, and gives no image with the object at the focus', () => {
    const { s, p } = run({ setup: 'lens', focal: 10, dObj: 25, showPrincipal: false, fan: 4 });
    expect(measuredImage(s, p)!.di).toBeCloseTo(50 / 3, 8);
    const atF = run({ setup: 'lens', focal: 10, dObj: 10 });
    expect(measuredImage(atF.s, atF.p)).toBeNull();
  });

  it('mirrors: concave real image in front, convex virtual image behind', () => {
    const cc = run({ setup: 'mirror', shape: 'converging', focal: 10, dObj: 30 });
    expect(measuredImage(cc.s, cc.p)!.di).toBeCloseTo(15, 8);
    expect(cc.s.image!.x).toBeCloseTo(-15, 8);
    const cv = run({ setup: 'mirror', shape: 'diverging', focal: 10, dObj: 30 });
    expect(measuredImage(cv.s, cv.p)!.di).toBeCloseTo(-7.5, 8);
    expect(cv.s.image!.x).toBeGreaterThan(0);
    expect(measuredImage(cv.s, cv.p)!.m).toBeCloseTo(0.25, 8);
  });
});
