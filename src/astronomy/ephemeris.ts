import * as THREE from 'three';
import { CELESTIAL_BODIES, CelestialBodyId, OrbitalElementsJ2000, PLANET_IDS } from './planets';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

/** Convert JS Date (UTC) to Julian Date */
export function dateToJulianDate(date: Date): number {
  return date.getTime() / 86400000 + 2440587.5;
}

/** Normalize angle to [0, 360) degrees */
export function normalizeDeg(deg: number): number {
  const m = deg % 360;
  return m < 0 ? m + 360 : m;
}

/**
 * Maps real heliocentric distance (AU) to scene units with balanced visual spacing
 * so inner and outer orbits remain clearly legible on mobile screens while preserving
 * eccentricity and orbital inclination.
 */
export function auToSceneRadius(au: number): number {
  if (au <= 0) return 0;
  return 4.1 + Math.pow(au, 0.56) * 7.6;
}

/**
 * Compute Greenwich Mean Sidereal Time in radians for Earth's rotation
 * so the real-world GPS marker aligns accurately with day/night terminator.
 */
export function computeGMSTRadians(jd: number): number {
  const d = jd - 2451545.0;
  const gmstDeg = normalizeDeg(280.46061837 + 360.98564736629 * d);
  return gmstDeg * DEG2RAD;
}

export interface PlanetState {
  id: CelestialBodyId;
  positionAU: THREE.Vector3;   // Ecliptic mapped to Three.js (X=x_ecl, Y=z_ecl, Z=-y_ecl)
  positionScene: THREE.Vector3;
  distanceAU: number;
  distanceFromEarthAU: number;
  eclipticLongitudeDeg: number; // 0..360°
  eclipticLatitudeDeg: number;
  cycleProgress: number;       // 0..1 within current orbit
  timeRemainingDays: number;   // Days until perihelion/start of next cycle
}

export interface MoonState {
  geocentricOffsetAU: THREE.Vector3;
  geocentricOffsetScene: THREE.Vector3;
  distanceKm: number;
  eclipticLongitudeDeg: number;
  phaseAngleDeg: number;      // 0 = New, 90 = First Quarter, 180 = Full, 270 = Last Quarter
  illuminationPct: number;    // 0..100
  phaseName: string;
  cycleProgress: number;
}

export interface AlignmentPair {
  a: CelestialBodyId;
  b: CelestialBodyId;
  type: 'conjunction' | 'opposition';
  deltaDeg: number;
}

/**
 * Solve Kepler's equation M = E - e*sin(E) and compute heliocentric coordinates
 * in Three.js space (Y-up = Ecliptic North, prograde = CCW viewed from +Y).
 */
export function computeKeplerPosition(
  elements: OrbitalElementsJ2000,
  jd: number
): {
  posAU: THREE.Vector3;
  posScene: THREE.Vector3;
  distanceAU: number;
  longitudeDeg: number;
  latitudeDeg: number;
  meanAnomalyDeg: number;
} {
  const T = (jd - 2451545.0) / 36525.0;

  const a = elements.a + elements.da * T;
  const e = elements.e + elements.de * T;
  const I = (elements.I + elements.dI * T) * DEG2RAD;
  const L = normalizeDeg(elements.L + elements.dL * T);
  const wBar = normalizeDeg(elements.wBar + elements.dwBar * T);
  const omega = (elements.omega + elements.dOmega * T) * DEG2RAD;

  const w = (wBar * DEG2RAD) - omega;
  const Mdeg = normalizeDeg(L - wBar);
  const M = Mdeg * DEG2RAD;

  // Solve E - e*sin(E) = M via Newton-Raphson
  let E = M + e * Math.sin(M);
  for (let i = 0; i < 6; i++) {
    const dM = M - (E - e * Math.sin(E));
    const dE = dM / (1 - e * Math.cos(E));
    E += dE;
    if (Math.abs(dE) < 1e-9) break;
  }

  // Orbital plane coordinates
  const xPrime = a * (Math.cos(E) - e);
  const yPrime = a * Math.sqrt(Math.max(0, 1 - e * e)) * Math.sin(E);

  const cosO = Math.cos(omega);
  const sinO = Math.sin(omega);
  const cosW = Math.cos(w);
  const sinW = Math.sin(w);
  const cosI = Math.cos(I);
  const sinI = Math.sin(I);

  // Heliocentric ecliptic coordinates (J2000)
  const xEcl =
    (cosO * cosW - sinO * sinW * cosI) * xPrime +
    (-cosO * sinW - sinO * cosW * cosI) * yPrime;
  const yEcl =
    (sinO * cosW + cosO * sinW * cosI) * xPrime +
    (-sinO * sinW + cosO * cosW * cosI) * yPrime;
  const zEcl = sinW * sinI * xPrime + cosW * sinI * yPrime;

  const r = Math.sqrt(xEcl * xEcl + yEcl * yEcl + zEcl * zEcl);
  const lonDeg = normalizeDeg(Math.atan2(yEcl, xEcl) * RAD2DEG);
  const latDeg = Math.asin(Math.max(-1, Math.min(1, zEcl / (r || 1)))) * RAD2DEG;

  // Map ecliptic (xEcl, yEcl, zEcl) -> Three.js (X=xEcl, Y=zEcl, Z=-yEcl)
  // Viewing from +Y looking down, +X is 0 deg (Vernal Equinox), -Z is 90 deg (CCW)
  const posAU = new THREE.Vector3(xEcl, zEcl, -yEcl);
  const sceneR = auToSceneRadius(r);
  const scale = r > 0 ? sceneR / r : 1;
  const posScene = new THREE.Vector3(xEcl * scale, zEcl * scale, -yEcl * scale);

  return {
    posAU,
    posScene,
    distanceAU: r,
    longitudeDeg: lonDeg,
    latitudeDeg: latDeg,
    meanAnomalyDeg: Mdeg,
  };
}

/** Compute orbital path points around the full 360° ellipse for a planet */
export function computeOrbitCurvePoints(
  id: CelestialBodyId,
  jd: number,
  segments = 192
): THREE.Vector3[] {
  const body = CELESTIAL_BODIES[id];
  if (!body.elements) return [];
  const points: THREE.Vector3[] = [];
  const periodDays = body.orbitalPeriodDays;

  for (let i = 0; i <= segments; i++) {
    const frac = i / segments;
    const sampleJd = jd - (1 - frac) * periodDays;
    const res = computeKeplerPosition(body.elements, sampleJd);
    points.push(res.posScene);
  }
  return points;
}

/**
 * Compute Moon's geocentric ecliptic position, distance, and exact lunar phase
 * using Meeus low-precision lunar ephemeris (~0.25° accuracy).
 */
export function computeMoonState(jd: number, earthLonDeg: number): MoonState {
  const d = jd - 2451545.0;
  const T = d / 36525.0;

  // Fundamental arguments (degrees)
  const Lp = normalizeDeg(218.3164477 + 481267.88123421 * T); // Moon mean longitude
  const D = normalizeDeg(297.8501921 + 445267.1114034 * T);  // Mean elongation
  const M = normalizeDeg(357.5291092 + 35999.0502909 * T);   // Sun mean anomaly
  const Mp = normalizeDeg(134.9633964 + 477198.8675055 * T); // Moon mean anomaly
  const F = normalizeDeg(93.2720950 + 483202.0175233 * T);   // Argument of latitude

  // Ecliptic longitude with main periodic terms
  const lonDeg = normalizeDeg(
    Lp +
      6.289 * Math.sin(Mp * DEG2RAD) +
      1.274 * Math.sin((2 * D - Mp) * DEG2RAD) +
      0.658 * Math.sin(2 * D * DEG2RAD) +
      0.214 * Math.sin(2 * Mp * DEG2RAD) -
      0.186 * Math.sin(M * DEG2RAD) -
      0.114 * Math.sin(2 * F * DEG2RAD)
  );

  // Ecliptic latitude (~5.14° inclination)
  const latDeg =
    5.128 * Math.sin(F * DEG2RAD) +
    0.280 * Math.sin((Mp + F) * DEG2RAD) +
    0.277 * Math.sin((Mp - F) * DEG2RAD) +
    0.173 * Math.sin((2 * D - F) * DEG2RAD);

  // Distance in km
  const distanceKm =
    385001 -
    20905 * Math.cos(Mp * DEG2RAD) -
    3699 * Math.cos((2 * D - Mp) * DEG2RAD) -
    2956 * Math.cos(2 * D * DEG2RAD) -
    570 * Math.cos(2 * Mp * DEG2RAD);

  const lonRad = lonDeg * DEG2RAD;
  const latRad = latDeg * DEG2RAD;

  // Geocentric unit direction in Three.js coords
  const cosLat = Math.cos(latRad);
  const ux = cosLat * Math.cos(lonRad);
  const uy = Math.sin(latRad);
  const uz = -cosLat * Math.sin(lonRad);

  // Visual Earth-Moon orbit radius (~2.35 scene units around Earth of radius 0.72)
  const orbitSceneRadius = 2.25 * (distanceKm / 384400);
  const geocentricOffsetScene = new THREE.Vector3(
    ux * orbitSceneRadius,
    uy * orbitSceneRadius,
    uz * orbitSceneRadius
  );
  const distAU = distanceKm / 149597870.7;
  const geocentricOffsetAU = new THREE.Vector3(ux * distAU, uy * distAU, uz * distAU);

  // Sun geocentric longitude = earth heliocentric longitude + 180°
  const sunGeoLon = normalizeDeg(earthLonDeg + 180);
  const phaseAngleDeg = normalizeDeg(lonDeg - sunGeoLon);
  const illuminationPct = ((1 - Math.cos(phaseAngleDeg * DEG2RAD)) / 2) * 100;

  let phaseName = 'Lua Nova';
  if (phaseAngleDeg >= 15 && phaseAngleDeg < 75) phaseName = 'Lua Crescente';
  else if (phaseAngleDeg >= 75 && phaseAngleDeg < 105) phaseName = 'Quarto Crescente';
  else if (phaseAngleDeg >= 105 && phaseAngleDeg < 165) phaseName = 'Gibosa Crescente';
  else if (phaseAngleDeg >= 165 && phaseAngleDeg < 195) phaseName = 'Lua Cheia';
  else if (phaseAngleDeg >= 195 && phaseAngleDeg < 255) phaseName = 'Gibosa Minguante';
  else if (phaseAngleDeg >= 255 && phaseAngleDeg < 285) phaseName = 'Quarto Minguante';
  else if (phaseAngleDeg >= 285 && phaseAngleDeg < 345) phaseName = 'Lua Minguante';

  return {
    geocentricOffsetAU,
    geocentricOffsetScene,
    distanceKm,
    eclipticLongitudeDeg: lonDeg,
    phaseAngleDeg,
    illuminationPct,
    phaseName,
    cycleProgress: phaseAngleDeg / 360,
  };
}

/** Compute full Solar System snapshot at a given Date */
export function computeSolarSystemSnapshot(date: Date): {
  jd: number;
  gmstRad: number;
  planets: Record<string, PlanetState>;
  moon: MoonState;
  alignments: AlignmentPair[];
} {
  const jd = dateToJulianDate(date);
  const gmstRad = computeGMSTRadians(jd);
  const planets: Record<string, PlanetState> = {};

  for (const id of PLANET_IDS) {
    const body = CELESTIAL_BODIES[id];
    if (!body.elements) continue;
    const res = computeKeplerPosition(body.elements, jd);
    const cycleProgress = res.meanAnomalyDeg / 360;
    const timeRemainingDays = (1 - cycleProgress) * body.orbitalPeriodDays;

    planets[id] = {
      id,
      positionAU: res.posAU,
      positionScene: res.posScene,
      distanceAU: res.distanceAU,
      distanceFromEarthAU: 0,
      eclipticLongitudeDeg: res.longitudeDeg,
      eclipticLatitudeDeg: res.latitudeDeg,
      cycleProgress,
      timeRemainingDays,
    };
  }

  const earthPosAU = planets.earth.positionAU;
  for (const id of PLANET_IDS) {
    planets[id].distanceFromEarthAU =
      id === 'earth' ? 0 : planets[id].positionAU.distanceTo(earthPosAU);
  }

  const earthLon = planets.earth.eclipticLongitudeDeg;
  const moon = computeMoonState(jd, earthLon);

  // Detect heliocentric alignments (conjunctions <= 11° and oppositions within 7° of 180°)
  const alignments: AlignmentPair[] = [];
  for (let i = 0; i < PLANET_IDS.length; i++) {
    for (let j = i + 1; j < PLANET_IDS.length; j++) {
      const idA = PLANET_IDS[i];
      const idB = PLANET_IDS[j];
      const lonA = planets[idA].eclipticLongitudeDeg;
      const lonB = planets[idB].eclipticLongitudeDeg;
      let diff = Math.abs(lonA - lonB);
      if (diff > 180) diff = 360 - diff;

      if (diff <= 11.5) {
        alignments.push({ a: idA, b: idB, type: 'conjunction', deltaDeg: diff });
      } else if (Math.abs(180 - diff) <= 6.5) {
        alignments.push({ a: idA, b: idB, type: 'opposition', deltaDeg: Math.abs(180 - diff) });
      }
    }
  }

  alignments.sort((x, y) => x.deltaDeg - y.deltaDeg);

  return { jd, gmstRad, planets, moon, alignments };
}

/** Format orbital period in human-readable Portuguese */
export function formatOrbitalPeriod(days: number): string {
  if (days <= 0) return '—';
  if (days < 400) return `${days.toFixed(1).replace('.', ',')} dias`;
  const years = days / 365.25;
  return `${years.toFixed(2).replace('.', ',')} anos`;
}

/** Format ecliptic longitude as degrees + zodiacal sign or cardinal arc */
export function formatLongitude(deg: number): string {
  const d = Math.floor(deg);
  const m = Math.floor((deg - d) * 60);
  return `${d.toString().padStart(3, '0')}° ${m.toString().padStart(2, '0')}'`;
}
