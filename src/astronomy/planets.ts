export type CelestialBodyId =
  | 'sun'
  | 'mercury'
  | 'venus'
  | 'earth'
  | 'moon'
  | 'mars'
  | 'jupiter'
  | 'saturn'
  | 'uranus'
  | 'neptune';

export interface OrbitalElementsJ2000 {
  a: number;      // Semi-major axis (AU)
  da: number;     // AU / century
  e: number;      // Eccentricity
  de: number;     // / century
  I: number;      // Inclination (deg)
  dI: number;     // deg / century
  L: number;      // Mean longitude (deg)
  dL: number;     // deg / century
  wBar: number;   // Longitude of perihelion (deg)
  dwBar: number;  // deg / century
  omega: number;  // Longitude of ascending node (deg)
  dOmega: number; // deg / century
}

export interface CelestialBodyData {
  id: CelestialBodyId;
  name: string;
  subtitle: string;
  color: string;
  orbitColor: string;
  visualRadius: number;       // Scene units
  orbitalPeriodDays: number;  // Sidereal period around Sun (or Earth for Moon)
  rotationPeriodHours: number; // Negative = retrograde
  axialTiltDeg: number;       // Obliquity to orbit
  meanDistanceAU: number;
  diameterKm: number;
  description: string;
  elements?: OrbitalElementsJ2000;
}

export const CELESTIAL_BODIES: Record<CelestialBodyId, CelestialBodyData> = {
  sun: {
    id: 'sun',
    name: 'Sol',
    subtitle: 'Estrela G2V · Centro gravitacional',
    color: '#F59E0B',
    orbitColor: '#F59E0B',
    visualRadius: 2.35,
    orbitalPeriodDays: 0,
    rotationPeriodHours: 609.12, // ~25.38 days equatorial
    axialTiltDeg: 7.25,
    meanDistanceAU: 0,
    diameterKm: 1392700,
    description: 'Esfera de plasma em rotação diferencial cuja gravidade e radiação governam as órbitas e fases do sistema.',
  },
  mercury: {
    id: 'mercury',
    name: 'Mercúrio',
    subtitle: 'Planeta telúrico interno',
    color: '#A8A29E',
    orbitColor: '#94A3B8',
    visualRadius: 0.42,
    orbitalPeriodDays: 87.969,
    rotationPeriodHours: 1407.6,
    axialTiltDeg: 0.034,
    meanDistanceAU: 0.3871,
    diameterKm: 4879,
    description: 'Órbita mais excêntrica dos planetas principais; superfície rochosa densamente marcada por bacias de impacto.',
    elements: {
      a: 0.38709927,
      da: 0.00000037,
      e: 0.20563593,
      de: 0.00001906,
      I: 7.00497902,
      dI: -0.00594749,
      L: 252.25032350,
      dL: 149472.67411175,
      wBar: 77.45779628,
      dwBar: 0.16047689,
      omega: 48.33076593,
      dOmega: -0.12534081,
    },
  },
  venus: {
    id: 'venus',
    name: 'Vênus',
    subtitle: 'Rotação retrógrada · Atmosfera densa',
    color: '#FCD34D',
    orbitColor: '#EAB308',
    visualRadius: 0.66,
    orbitalPeriodDays: 224.701,
    rotationPeriodHours: -5832.5, // Retrograde!
    axialTiltDeg: 177.36,
    meanDistanceAU: 0.7233,
    diameterKm: 12104,
    description: 'Gira no sentido horário (retrógrado) sob densas camadas de nuvens sulfúricas em super-rotação atmosférica.',
    elements: {
      a: 0.72333566,
      da: 0.00000390,
      e: 0.00677672,
      de: -0.00004107,
      I: 3.39467605,
      dI: -0.00078890,
      L: 181.97909950,
      dL: 58517.81538729,
      wBar: 131.60246718,
      dwBar: 0.00268329,
      omega: 76.67984255,
      dOmega: -0.27769418,
    },
  },
  earth: {
    id: 'earth',
    name: 'Terra',
    subtitle: 'Planeta oceânico · Sistema Terra–Lua',
    color: '#38BDF8',
    orbitColor: '#0EA5E9',
    visualRadius: 0.72,
    orbitalPeriodDays: 365.256,
    rotationPeriodHours: 23.9345,
    axialTiltDeg: 23.439,
    meanDistanceAU: 1.0,
    diameterKm: 12742,
    description: 'Referência da Unidade Astronômica (1,00 UA), com inclinação axial de 23,4° que define estações e terminador solar.',
    elements: {
      a: 1.00000261,
      da: 0.00000562,
      e: 0.01671123,
      de: -0.00004392,
      I: -0.00001531,
      dI: -0.01294668,
      L: 100.46457166,
      dL: 35999.37244981,
      wBar: 102.93768193,
      dwBar: 0.32327364,
      omega: 0.0,
      dOmega: 0.0,
    },
  },
  moon: {
    id: 'moon',
    name: 'Lua',
    subtitle: 'Satélite natural da Terra',
    color: '#CBD5E1',
    orbitColor: '#94A3B8',
    visualRadius: 0.24,
    orbitalPeriodDays: 27.3217,
    rotationPeriodHours: 655.72, // Tidally locked
    axialTiltDeg: 6.68,
    meanDistanceAU: 0.00257,
    diameterKm: 3474,
    description: 'Órbita inclinada a 5,14° da eclíptica; rotação sincronizada exibe mares basálticos e fases lunares exatas.',
  },
  mars: {
    id: 'mars',
    name: 'Marte',
    subtitle: 'Planeta rochoso · Calotas polares',
    color: '#FB7185',
    orbitColor: '#F97316',
    visualRadius: 0.54,
    orbitalPeriodDays: 686.98,
    rotationPeriodHours: 24.6229,
    axialTiltDeg: 25.19,
    meanDistanceAU: 1.5237,
    diameterKm: 6779,
    description: 'Solo rico em óxidos de ferro, calotas sazonais de CO₂/gelo e inclinação axial semelhante à terrestre.',
    elements: {
      a: 1.52371034,
      da: 0.00001847,
      e: 0.09339410,
      de: 0.00007882,
      I: 1.84969142,
      dI: -0.00813131,
      L: -4.55343205,
      dL: 19140.30268499,
      wBar: -23.94362959,
      dwBar: 0.44441088,
      omega: 49.55953891,
      dOmega: -0.29257343,
    },
  },
  jupiter: {
    id: 'jupiter',
    name: 'Júpiter',
    subtitle: 'Gigante gasoso · Grande Mancha Vermelha',
    color: '#FDBA74',
    orbitColor: '#F59E0B',
    visualRadius: 1.48,
    orbitalPeriodDays: 4332.59,
    rotationPeriodHours: 9.925,
    axialTiltDeg: 3.13,
    meanDistanceAU: 5.2029,
    diameterKm: 139820,
    description: 'Rotação mais rápida do Sistema Solar (<10h), criando faixas zonais intensas e anticiclones duradouros.',
    elements: {
      a: 5.20288700,
      da: -0.00011607,
      e: 0.04838624,
      de: -0.00013253,
      I: 1.30439695,
      dI: -0.00183714,
      L: 34.39644051,
      dL: 3034.74612775,
      wBar: 14.72847983,
      dwBar: 0.21252668,
      omega: 100.47390909,
      dOmega: 0.20469106,
    },
  },
  saturn: {
    id: 'saturn',
    name: 'Saturno',
    subtitle: 'Gigante gasoso · Sistema de anéis',
    color: '#FDE68A',
    orbitColor: '#D97706',
    visualRadius: 1.24,
    orbitalPeriodDays: 10759.22,
    rotationPeriodHours: 10.656,
    axialTiltDeg: 26.73,
    meanDistanceAU: 9.5367,
    diameterKm: 116460,
    description: 'Anéis principais de gelo e poeira separados pela Divisão de Cassini, inclinados a 26,7° sobre o plano orbital.',
    elements: {
      a: 9.53667594,
      da: -0.00125060,
      e: 0.05386179,
      de: -0.00050991,
      I: 2.48599187,
      dI: 0.00193609,
      L: 49.95424423,
      dL: 1222.49362201,
      wBar: 92.59887831,
      dwBar: -0.41897216,
      omega: 113.66242448,
      dOmega: -0.28867794,
    },
  },
  uranus: {
    id: 'uranus',
    name: 'Urano',
    subtitle: 'Gigante de gelo · Eixo de 97,8°',
    color: '#67E8F9',
    orbitColor: '#06B6D4',
    visualRadius: 0.96,
    orbitalPeriodDays: 30688.5,
    rotationPeriodHours: -17.24, // Retrograde due to >90deg tilt
    axialTiltDeg: 97.77,
    meanDistanceAU: 19.189,
    diameterKm: 50724,
    description: 'Rola praticamente deitado sobre sua órbita (97,77° de inclinação axial), com atmosfera ciano rica em metano.',
    elements: {
      a: 19.18916464,
      da: -0.00196176,
      e: 0.04725744,
      de: -0.00004397,
      I: 0.77263783,
      dI: -0.00242939,
      L: 313.23810451,
      dL: 428.48202785,
      wBar: 170.95427630,
      dwBar: 0.40805281,
      omega: 74.01692503,
      dOmega: 0.04240589,
    },
  },
  neptune: {
    id: 'neptune',
    name: 'Netuno',
    subtitle: 'Gigante de gelo · Ventos supersônicos',
    color: '#60A5FA',
    orbitColor: '#3B82F6',
    visualRadius: 0.92,
    orbitalPeriodDays: 60182,
    rotationPeriodHours: 16.11,
    axialTiltDeg: 28.32,
    meanDistanceAU: 30.0699,
    diameterKm: 49244,
    description: 'Planeta mais distante dos oito principais; apresenta tempestades escuras e nuvens altas de metano cristalizado.',
    elements: {
      a: 30.06992276,
      da: 0.00026291,
      e: 0.00859048,
      de: 0.00005105,
      I: 1.77004347,
      dI: 0.00035372,
      L: -55.12002969,
      dL: 218.45945325,
      wBar: 44.96476227,
      dwBar: -0.32241464,
      omega: 131.78422574,
      dOmega: -0.00508664,
    },
  },
};

export const PLANET_IDS: CelestialBodyId[] = [
  'mercury',
  'venus',
  'earth',
  'mars',
  'jupiter',
  'saturn',
  'uranus',
  'neptune',
];

export const ALL_BODY_IDS: CelestialBodyId[] = [
  'sun',
  'mercury',
  'venus',
  'earth',
  'moon',
  'mars',
  'jupiter',
  'saturn',
  'uranus',
  'neptune',
];
