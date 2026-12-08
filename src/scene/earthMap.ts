import * as THREE from 'three';

/**
 * Simplified real-world continent coastlines in [lon, lat] degrees so that:
 * 1. Earth looks unmistakably authentic with zero external image/404 dependencies.
 * 2. Real GPS coordinates (lat, lon) land on the accurate real-world continent.
 */
const CONTINENT_POLYGONS: Array<{
  coords: Array<[number, number]>;
  biome: 'temperate' | 'tropical' | 'arid' | 'polar';
}> = [
  // South America
  {
    biome: 'tropical',
    coords: [
      [-81, -5], [-77, 9], [-72, 12], [-62, 10], [-50, 1], [-35, -6],
      [-39, -15], [-41, -22], [-48, -26], [-53, -34], [-62, -40],
      [-67, -50], [-68, -55], [-74, -52], [-73, -42], [-71, -30],
      [-70, -18], [-77, -12], [-81, -5],
    ],
  },
  // North America
  {
    biome: 'temperate',
    coords: [
      [-168, 66], [-162, 55], [-150, 60], [-136, 58], [-125, 49], [-124, 40],
      [-117, 32], [-110, 24], [-105, 20], [-96, 16], [-88, 14], [-83, 9],
      [-78, 9], [-83, 15], [-88, 21], [-90, 21], [-97, 26], [-90, 29],
      [-82, 25], [-80, 31], [-75, 36], [-70, 42], [-64, 45], [-53, 47],
      [-56, 53], [-64, 60], [-78, 63], [-82, 69], [-96, 70], [-115, 70],
      [-135, 70], [-156, 71], [-168, 66],
    ],
  },
  // Greenland
  {
    biome: 'polar',
    coords: [
      [-55, 60], [-43, 60], [-32, 68], [-20, 74], [-18, 81], [-35, 83],
      [-60, 81], [-72, 76], [-56, 70], [-55, 60],
    ],
  },
  // Europe
  {
    biome: 'temperate',
    coords: [
      [-9, 37], [-9, 43], [-2, 43], [-5, 48], [2, 51], [8, 54], [9, 58],
      [5, 61], [14, 68], [28, 71], [40, 68], [58, 69], [60, 52], [44, 43],
      [36, 45], [29, 41], [23, 37], [16, 38], [12, 42], [9, 44], [3, 43],
      [-2, 36], [-9, 37],
    ],
  },
  // UK & Ireland
  {
    biome: 'temperate',
    coords: [
      [-6, 50], [-3, 54], [-5, 58], [-1, 57], [1, 52], [-6, 50],
    ],
  },
  // Africa
  {
    biome: 'arid',
    coords: [
      [-17, 15], [-16, 23], [-6, 36], [10, 37], [12, 33], [24, 32],
      [33, 31], [38, 22], [43, 12], [51, 12], [48, 2], [41, -3],
      [40, -15], [35, -25], [28, -33], [18, -35], [14, -22], [12, -12],
      [9, 4], [2, 6], [-8, 5], [-15, 10], [-17, 15],
    ],
  },
  // Madagascar
  {
    biome: 'tropical',
    coords: [
      [44, -25], [47, -25], [50, -15], [49, -12], [44, -18], [44, -25],
    ],
  },
  // Asia (mainland)
  {
    biome: 'temperate',
    coords: [
      [28, 41], [36, 37], [35, 31], [43, 13], [59, 22], [56, 26],
      [62, 25], [68, 23], [73, 15], [77, 8], [82, 16], [89, 22],
      [94, 18], [98, 12], [103, 2], [104, 10], [109, 13], [108, 21],
      [117, 23], [122, 31], [120, 38], [127, 35], [129, 40], [135, 44],
      [141, 53], [160, 56], [175, 65], [160, 70], [135, 72], [105, 76],
      [75, 73], [60, 69], [55, 50], [44, 43], [36, 45], [28, 41],
    ],
  },
  // Japan
  {
    biome: 'temperate',
    coords: [
      [130, 32], [136, 34], [141, 38], [144, 44], [140, 42], [135, 36], [130, 32],
    ],
  },
  // Indonesia / Borneo / Sumatra
  {
    biome: 'tropical',
    coords: [
      [96, 5], [105, -6], [114, -8], [117, 2], [109, 1], [102, 0], [96, 5],
    ],
  },
  // Australia
  {
    biome: 'arid',
    coords: [
      [114, -22], [122, -17], [131, -12], [136, -15], [142, -11],
      [149, -20], [153, -28], [150, -37], [141, -38], [134, -34],
      [124, -34], [115, -34], [114, -22],
    ],
  },
  // Antarctica
  {
    biome: 'polar',
    coords: [
      [-180, -72], [-120, -74], [-60, -65], [-30, -74], [0, -70],
      [60, -68], [120, -67], [170, -72], [180, -72], [180, -90], [-180, -90],
    ],
  },
];

export interface EarthTextures {
  albedoMap: THREE.CanvasTexture;
  maskMap: THREE.CanvasTexture; // R = land mask, G = vegetation/biome, B = night city lights
}

/**
 * Generates seamless 2048x1024 procedural Earth textures with real-world continent
 * outlines, ocean bathymetry, biome shading, and night city clusters.
 */
export function createEarthTextures(maxAnisotropy: number): EarthTextures {
  const width = 1024;
  const height = 512;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = width;
  albedoCanvas.height = height;
  const ctx = albedoCanvas.getContext('2d')!;

  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = width;
  maskCanvas.height = height;
  const mctx = maskCanvas.getContext('2d')!;

  const lonToX = (lon: number) => ((lon + 180) / 360) * width;
  const latToY = (lat: number) => ((90 - lat) / 180) * height;

  // Deep ocean gradient
  const oceanGrad = ctx.createLinearGradient(0, 0, 0, height);
  oceanGrad.addColorStop(0, '#102845');
  oceanGrad.addColorStop(0.25, '#0b2242');
  oceanGrad.addColorStop(0.5, '#092a52');
  oceanGrad.addColorStop(0.75, '#0b2242');
  oceanGrad.addColorStop(1, '#122b48');
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, 0, width, height);

  // Mask base (0 = ocean)
  mctx.fillStyle = '#000000';
  mctx.fillRect(0, 0, width, height);

  // Subtle continental shelf glow on ocean
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const poly of CONTINENT_POLYGONS) {
    ctx.beginPath();
    poly.coords.forEach(([lon, lat], idx) => {
      const x = lonToX(lon);
      const y = latToY(lat);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.strokeStyle = 'rgba(20, 110, 155, 0.35)';
    ctx.lineWidth = 10;
    ctx.stroke();
  }
  ctx.restore();

  // Draw continents on albedo and mask
  for (const poly of CONTINENT_POLYGONS) {
    ctx.beginPath();
    mctx.beginPath();
    poly.coords.forEach(([lon, lat], idx) => {
      const x = lonToX(lon);
      const y = latToY(lat);
      if (idx === 0) {
        ctx.moveTo(x, y);
        mctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
        mctx.lineTo(x, y);
      }
    });
    ctx.closePath();
    mctx.closePath();

    if (poly.biome === 'polar') {
      ctx.fillStyle = '#dce7f3';
    } else if (poly.biome === 'tropical') {
      ctx.fillStyle = '#2d6847';
    } else if (poly.biome === 'arid') {
      ctx.fillStyle = '#8b734b';
    } else {
      ctx.fillStyle = '#38634a';
    }
    ctx.fill();

    // Land mask (R=255)
    mctx.fillStyle = poly.biome === 'polar' ? 'rgb(255, 255, 0)' : 'rgb(255, 130, 0)';
    mctx.fill();
  }

  // Add realistic latitude-based desert/vegetation belts & polar ice
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  // Sahara / Arabian / Australian desert tint
  const saharaGrad = ctx.createRadialGradient(
    lonToX(18), latToY(22), 10,
    lonToX(18), latToY(22), 110
  );
  saharaGrad.addColorStop(0, 'rgba(182, 148, 96, 0.72)');
  saharaGrad.addColorStop(1, 'rgba(182, 148, 96, 0)');
  ctx.fillStyle = saharaGrad;
  ctx.fillRect(0, 0, width, height);

  // Amazon & Central Africa lush tropical belt
  const amazonGrad = ctx.createRadialGradient(
    lonToX(-60), latToY(-5), 8,
    lonToX(-60), latToY(-5), 75
  );
  amazonGrad.addColorStop(0, 'rgba(34, 98, 52, 0.75)');
  amazonGrad.addColorStop(1, 'rgba(34, 98, 52, 0)');
  ctx.fillStyle = amazonGrad;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();

  // Subtle light-colored continental contour on albedo and Green channel of maskMap
  ctx.save();
  mctx.save();
  for (const poly of CONTINENT_POLYGONS) {
    ctx.beginPath();
    mctx.beginPath();
    poly.coords.forEach(([lon, lat], idx) => {
      const x = lonToX(lon);
      const y = latToY(lat);
      if (idx === 0) {
        ctx.moveTo(x, y);
        mctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
        mctx.lineTo(x, y);
      }
    });
    ctx.closePath();
    mctx.closePath();
    ctx.strokeStyle = poly.biome === 'polar' ? 'rgba(235, 244, 255, 0.72)' : 'rgba(216, 236, 252, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Encode coastline edge in Green channel (keep R/B intact via lighter blend)
    mctx.globalCompositeOperation = 'lighter';
    mctx.strokeStyle = 'rgba(0, 220, 0, 0.9)';
    mctx.lineWidth = 1.8;
    mctx.stroke();
  }
  ctx.restore();
  mctx.restore();

  // Major metropolitan night-light clusters encoded in Blue channel of maskMap
  const cities: Array<[number, number, number]> = [
    [-74, 40.7, 9], [-87.6, 41.8, 7], [-118.2, 34, 8], [-99.1, 19.4, 8],
    [-46.6, -23.5, 9], [-43.2, -22.9, 6], [-58.4, -34.6, 7], [-70.6, -33.4, 5],
    [-0.1, 51.5, 9], [2.3, 48.8, 8], [13.4, 52.5, 7], [-3.7, 40.4, 6],
    [12.5, 41.9, 6], [37.6, 55.7, 8], [31.2, 30.0, 9], [3.3, 6.5, 6],
    [28.0, -26.2, 6], [55.3, 25.2, 7], [72.8, 19.0, 9], [77.2, 28.6, 9],
    [100.5, 13.7, 7], [106.8, -6.2, 7], [114.1, 22.3, 9], [121.4, 31.2, 10],
    [116.4, 39.9, 9], [126.9, 37.5, 8], [139.7, 35.6, 10], [151.2, -33.8, 6],
  ];

  mctx.save();
  mctx.globalCompositeOperation = 'lighter';
  for (const [lon, lat, r] of cities) {
    const cx = lonToX(lon);
    const cy = latToY(lat);
    const g = mctx.createRadialGradient(cx, cy, 0.5, cx, cy, r);
    g.addColorStop(0, 'rgba(0, 0, 255, 0.95)');
    g.addColorStop(1, 'rgba(0, 0, 255, 0)');
    mctx.fillStyle = g;
    mctx.beginPath();
    mctx.arc(cx, cy, r, 0, Math.PI * 2);
    mctx.fill();
  }
  mctx.restore();

  const albedoMap = new THREE.CanvasTexture(albedoCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.ClampToEdgeWrapping;
  albedoMap.anisotropy = maxAnisotropy;

  const maskMap = new THREE.CanvasTexture(maskCanvas);
  maskMap.colorSpace = THREE.NoColorSpace;
  maskMap.wrapS = THREE.RepeatWrapping;
  maskMap.wrapT = THREE.ClampToEdgeWrapping;
  maskMap.anisotropy = maxAnisotropy;

  return { albedoMap, maskMap };
}

/**
 * Convert geographic latitude & longitude (degrees) to a 3D point on the
 * Three.js SphereGeometry matching the equirectangular Earth texture above.
 */
export function latLonToSphereVector(
  latDeg: number,
  lonDeg: number,
  radius: number,
  target = new THREE.Vector3()
): THREE.Vector3 {
  const phi = ((lonDeg + 180) * Math.PI) / 180;
  const theta = ((90 - latDeg) * Math.PI) / 180;
  const sinTheta = Math.sin(theta);

  return target.set(
    -radius * Math.cos(phi) * sinTheta,
    radius * Math.cos(theta),
    radius * Math.sin(phi) * sinTheta
  );
}
