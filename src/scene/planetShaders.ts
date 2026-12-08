import * as THREE from 'three';
import { CelestialBodyId } from '../astronomy/planets';
import { EarthTextures } from './earthMap';

/**
 * Shared 3D Simplex Noise & FBM GLSL library evaluated on 3D object-space position
 * so planetary surfaces have ZERO seams and ZERO polar pinching.
 */
const GLSL_NOISE_3D = /* glsl */ `
  vec4 permute(vec4 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }
  vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

  float snoise(vec3 v) {
    const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
    const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
    vec3 i  = floor(v + dot(v, C.yyy));
    vec3 x0 = v - i + dot(i, C.xxx);
    vec3 g = step(x0.yzx, x0.xyz);
    vec3 l = 1.0 - g;
    vec3 i1 = min(g.xyz, l.zxy);
    vec3 i2 = max(g.xyz, l.zxy);
    vec3 x1 = x0 - i1 + C.xxx;
    vec3 x2 = x0 - i2 + C.yyy;
    vec3 x3 = x0 - D.yyy;
    i = mod(i, 289.0);
    vec4 p = permute(permute(permute(
              i.z + vec4(0.0, i1.z, i2.z, 1.0))
            + i.y + vec4(0.0, i1.y, i2.y, 1.0))
            + i.x + vec4(0.0, i1.x, i2.x, 1.0));
    float n_ = 1.0 / 7.0;
    vec3 ns = n_ * D.wyz - D.xzx;
    vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
    vec4 x_ = floor(j * ns.z);
    vec4 y_ = floor(j - 7.0 * x_);
    vec4 x = x_ * ns.x + ns.yyyy;
    vec4 y = y_ * ns.x + ns.yyyy;
    vec4 h = 1.0 - abs(x) - abs(y);
    vec4 b0 = vec4(x.xy, y.xy);
    vec4 b1 = vec4(x.zw, y.zw);
    vec4 s0 = floor(b0) * 2.0 + 1.0;
    vec4 s1 = floor(b1) * 2.0 + 1.0;
    vec4 sh = -step(h, vec4(0.0));
    vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
    vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
    vec3 p0 = vec3(a0.xy, h.x);
    vec3 p1 = vec3(a0.zw, h.y);
    vec3 p2 = vec3(a1.xy, h.z);
    vec3 p3 = vec3(a1.zw, h.w);
    vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
    p0 *= norm.x;
    p1 *= norm.y;
    p2 *= norm.z;
    p3 *= norm.w;
    vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
    m = m * m;
    return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
  }

  float fbm(vec3 p) {
    float f = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 4; i++) {
      f += amp * snoise(p);
      p *= 2.04;
      amp *= 0.5;
    }
    return f;
  }

  // Procedural 3D crater pattern without UV seams
  float craters(vec3 p, float scale) {
    vec3 sp = p * scale;
    vec3 cell = floor(sp);
    vec3 frac = fract(sp) - 0.5;
    float minD = 1.0;
    for (int z = -1; z <= 1; z++) {
      for (int y = -1; y <= 1; y++) {
        for (int x = -1; x <= 1; x++) {
          vec3 nb = vec3(float(x), float(y), float(z));
          vec3 cid = cell + nb;
          vec3 rnd = vec3(
            fract(sin(dot(cid, vec3(127.1, 311.7, 74.7))) * 43758.5453),
            fract(sin(dot(cid, vec3(269.5, 183.3, 246.1))) * 43758.5453),
            fract(sin(dot(cid, vec3(113.5, 271.9, 124.6))) * 43758.5453)
          ) - 0.5;
          float d = length(nb + rnd * 0.55 - frac);
          minD = min(minD, d);
        }
      }
    }
    float bowl = smoothstep(0.05, 0.36, minD);
    float rim = smoothstep(0.32, 0.41, minD) * (1.0 - smoothstep(0.41, 0.52, minD));
    return bowl * 0.8 + rim * 0.45;
  }
`;

const COMMON_VERTEX = /* glsl */ `
  varying vec3 vLocalNorm;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vLocalNorm = normalize(position);
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

export function createSunMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: COMMON_VERTEX,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vLocalNorm;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      ${GLSL_NOISE_3D}

      void main() {
        vec3 p = vLocalNorm * 3.4;
        float t = uTime * 0.16;
        float n1 = fbm(p + vec3(t, -t * 0.6, t * 0.4));
        float n2 = fbm(p * 2.6 - vec3(t * 0.9, t * 0.5, -t));
        float plasma = clamp(0.5 + 0.45 * n1 + 0.32 * n2, 0.0, 1.0);

        vec3 coreColor = vec3(1.0, 0.96, 0.82);
        vec3 midColor = vec3(1.0, 0.62, 0.12);
        vec3 spotColor = vec3(0.76, 0.22, 0.03);

        vec3 col = mix(spotColor, midColor, smoothstep(0.18, 0.58, plasma));
        col = mix(col, coreColor, smoothstep(0.58, 0.92, plasma));

        // Limb darkening & solar corona rim
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float ndotv = clamp(dot(normalize(vWorldNormal), viewDir), 0.0, 1.0);
        float limb = pow(ndotv, 0.38);
        col *= mix(0.65, 1.25, limb);
        col += vec3(1.0, 0.45, 0.08) * pow(1.0 - ndotv, 2.4) * 0.65;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export function createEarthMaterial(textures: EarthTextures): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSunPos: { value: new THREE.Vector3(0, 0, 0) },
      uAlbedoMap: { value: textures.albedoMap },
      uMaskMap: { value: textures.maskMap },
    },
    vertexShader: COMMON_VERTEX,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunPos;
      uniform sampler2D uAlbedoMap;
      uniform sampler2D uMaskMap;

      varying vec3 vLocalNorm;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec2 vUv;

      ${GLSL_NOISE_3D}

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 L = normalize(uSunPos - vWorldPos);
        vec3 V = normalize(cameraPosition - vWorldPos);

        vec3 baseTex = texture2D(uAlbedoMap, vUv).rgb;
        vec3 mask = texture2D(uMaskMap, vUv).rgb;
        float land = mask.r;
        float coast = mask.g;
        float city = mask.b;

        // Subtle procedural terrain micro-detail on landmasses
        float detail = fbm(vLocalNorm * 14.0);
        baseTex *= mix(1.0, 0.88 + detail * 0.24, land);

        // Moving 3D procedural cloud layer
        vec3 cloudCoord = vLocalNorm * 4.2 + vec3(uTime * 0.018, 0.0, -uTime * 0.012);
        float cNoise = fbm(cloudCoord + 0.5 * fbm(cloudCoord * 1.9));
        float clouds = smoothstep(0.08, 0.48, cNoise);

        // Solar illumination & soft twilight terminator
        float ndotl = dot(N, L);
        float diffuse = smoothstep(-0.08, 0.14, ndotl) * max(ndotl, 0.04);
        float twilight = smoothstep(-0.18, 0.04, ndotl) * (1.0 - smoothstep(0.0, 0.18, ndotl));

        // Ocean specular sun reflection
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N, H), 0.0), 42.0) * (1.0 - land) * (1.0 - clouds * 0.8) * smoothstep(0.0, 0.2, ndotl);

        vec3 dayColor = mix(baseTex, vec3(0.96, 0.98, 1.0), clouds * 0.82);
        vec3 litColor = dayColor * (0.045 + diffuse * 1.18) + vec3(0.95, 0.92, 0.85) * spec * 0.65;

        // Warm sunset band along terminator
        litColor += vec3(0.95, 0.36, 0.12) * twilight * 0.14 * (1.0 - clouds * 0.5);

        // Night side: faint starlight blue + warm city lights on unclouded night land
        float nightFactor = smoothstep(0.06, -0.14, ndotl);
        vec3 nightBase = dayColor * 0.042 + vec3(0.015, 0.028, 0.055) * nightFactor;
        vec3 cityGlow = vec3(1.0, 0.78, 0.38) * city * nightFactor * (1.0 - clouds * 0.75) * 1.45;

        // Subtle light-colored continent contour visible across day & night sides
        vec3 coastTint = vec3(0.76, 0.90, 1.0) * coast * mix(0.24, 0.13, nightFactor) * (1.0 - clouds * 0.45);

        // Rayleigh atmospheric blue Fresnel rim
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.2);
        float sunRim = smoothstep(-0.25, 0.5, ndotl);
        vec3 atmoColor = vec3(0.24, 0.62, 1.0) * fresnel * (0.22 + 0.85 * sunRim);

        vec3 finalCol = max(litColor, nightBase) + cityGlow + coastTint + atmoColor;
        gl_FragColor = vec4(finalCol, 1.0);
      }
    `,
  });
}

export function createPlanetShaderMaterial(id: CelestialBodyId, uTimeValue = 0): THREE.ShaderMaterial {
  const uniforms = {
    uTime: { value: uTimeValue },
    uSunPos: { value: new THREE.Vector3(0, 0, 0) },
  };

  if (id === 'mercury') {
    return new THREE.ShaderMaterial({
      uniforms,
      vertexShader: COMMON_VERTEX,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunPos;
        varying vec3 vLocalNorm;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        ${GLSL_NOISE_3D}
        void main() {
          vec3 N = normalize(vWorldNormal);
          vec3 L = normalize(uSunPos - vWorldPos);
          float n = fbm(vLocalNorm * 4.5);
          float c1 = craters(vLocalNorm, 5.2);
          float c2 = craters(vLocalNorm + 2.3, 11.0);
          float shade = clamp(0.55 + n * 0.25 + (c1 - 0.5) * 0.38 + (c2 - 0.5) * 0.2, 0.18, 1.0);
          vec3 regolith = mix(vec3(0.36, 0.34, 0.33), vec3(0.66, 0.63, 0.59), shade);
          float ndotl = max(dot(N, L), 0.0);
          float light = 0.04 + pow(ndotl, 0.92) * 1.15;
          gl_FragColor = vec4(regolith * light, 1.0);
        }
      `,
    });
  }

  if (id === 'venus') {
    return new THREE.ShaderMaterial({
      uniforms,
      vertexShader: COMMON_VERTEX,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunPos;
        varying vec3 vLocalNorm;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        ${GLSL_NOISE_3D}
        void main() {
          vec3 N = normalize(vWorldNormal);
          vec3 L = normalize(uSunPos - vWorldPos);
          vec3 V = normalize(cameraPosition - vWorldPos);
          float lat = vLocalNorm.y;
          float swirl = fbm(vec3(vLocalNorm.x * 2.2, lat * 6.5, vLocalNorm.z * 2.2) + vec3(uTime * 0.04, 0.0, 0.0));
          float bands = sin(lat * 11.0 + swirl * 3.8) * 0.5 + 0.5;
          vec3 cloudA = vec3(0.84, 0.67, 0.41);
          vec3 cloudB = vec3(0.98, 0.91, 0.72);
          vec3 col = mix(cloudA, cloudB, smoothstep(0.2, 0.85, bands * 0.7 + swirl * 0.35));
          float ndotl = dot(N, L);
          float diff = 0.05 + smoothstep(-0.18, 0.75, ndotl) * 1.08;
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0) * smoothstep(-0.3, 0.5, ndotl);
          gl_FragColor = vec4(col * diff + vec3(1.0, 0.88, 0.62) * fresnel * 0.45, 1.0);
        }
      `,
    });
  }

  if (id === 'moon') {
    return new THREE.ShaderMaterial({
      uniforms,
      vertexShader: COMMON_VERTEX,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunPos;
        varying vec3 vLocalNorm;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        ${GLSL_NOISE_3D}
        void main() {
          vec3 N = normalize(vWorldNormal);
          vec3 L = normalize(uSunPos - vWorldPos);
          float maria = smoothstep(-0.1, 0.38, fbm(vLocalNorm * 2.1));
          float crat = craters(vLocalNorm, 6.2) * 0.7 + craters(vLocalNorm + 4.1, 13.5) * 0.3;
          vec3 highland = vec3(0.77, 0.78, 0.80);
          vec3 basalt = vec3(0.38, 0.40, 0.44);
          vec3 surface = mix(highland, basalt, maria * 0.68) * (0.72 + crat * 0.45);
          float ndotl = dot(N, L);
          // Sharp realistic lunar terminator for phase visibility
          float light = 0.025 + max(ndotl, 0.0) * 1.25;
          gl_FragColor = vec4(surface * light, 1.0);
        }
      `,
    });
  }

  if (id === 'mars') {
    return new THREE.ShaderMaterial({
      uniforms,
      vertexShader: COMMON_VERTEX,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunPos;
        varying vec3 vLocalNorm;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        ${GLSL_NOISE_3D}
        void main() {
          vec3 N = normalize(vWorldNormal);
          vec3 L = normalize(uSunPos - vWorldPos);
          vec3 V = normalize(cameraPosition - vWorldPos);
          float terrain = fbm(vLocalNorm * 3.8);
          float fine = fbm(vLocalNorm * 11.0);
          float crat = craters(vLocalNorm, 5.5);
          vec3 rust = vec3(0.82, 0.39, 0.22);
          vec3 ochre = vec3(0.91, 0.57, 0.34);
          vec3 darkBasalt = vec3(0.42, 0.21, 0.14);
          vec3 col = mix(darkBasalt, rust, smoothstep(-0.35, 0.2, terrain));
          col = mix(col, ochre, smoothstep(0.15, 0.65, fine));
          col *= (0.85 + crat * 0.25);

          // Polar ice caps
          float cap = smoothstep(0.84, 0.93, abs(vLocalNorm.y) + terrain * 0.06);
          col = mix(col, vec3(0.95, 0.96, 0.98), cap);

          float ndotl = dot(N, L);
          float diff = 0.045 + max(ndotl, 0.0) * 1.15;
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.4) * smoothstep(-0.2, 0.5, ndotl);
          gl_FragColor = vec4(col * diff + vec3(0.95, 0.58, 0.42) * fresnel * 0.28, 1.0);
        }
      `,
    });
  }

  if (id === 'jupiter') {
    return new THREE.ShaderMaterial({
      uniforms,
      vertexShader: COMMON_VERTEX,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunPos;
        varying vec3 vLocalNorm;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        ${GLSL_NOISE_3D}
        void main() {
          vec3 N = normalize(vWorldNormal);
          vec3 L = normalize(uSunPos - vWorldPos);
          vec3 V = normalize(cameraPosition - vWorldPos);

          float lat = vLocalNorm.y;
          float turb = fbm(vec3(vLocalNorm.x * 3.0, lat * 9.0, vLocalNorm.z * 3.0) + vec3(uTime * 0.02, 0.0, 0.0));
          float bands = sin(lat * 26.0 + turb * 2.5) * 0.5 + 0.5;
          float belts = cos(lat * 12.0 - turb * 1.6) * 0.5 + 0.5;

          vec3 cream = vec3(0.94, 0.88, 0.78);
          vec3 tanBand = vec3(0.79, 0.59, 0.42);
          vec3 rustBelt = vec3(0.64, 0.36, 0.24);

          vec3 col = mix(tanBand, cream, bands);
          col = mix(col, rustBelt, belts * 0.42);

          // Great Red Spot near -22 deg latitude
          vec3 grsCenter = normalize(vec3(0.88, -0.37, 0.30));
          vec3 delta = vLocalNorm - grsCenter;
          float grsDist = length(vec3(delta.x * 0.72, delta.y * 1.45, delta.z * 0.72));
          float grs = 1.0 - smoothstep(0.08, 0.21, grsDist + turb * 0.02);
          col = mix(col, vec3(0.84, 0.32, 0.21), grs * 0.85);

          float ndotl = dot(N, L);
          float diff = 0.05 + max(ndotl, 0.0) * 1.12;
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.4) * smoothstep(-0.2, 0.5, ndotl);
          gl_FragColor = vec4(col * diff + vec3(0.95, 0.82, 0.65) * fresnel * 0.22, 1.0);
        }
      `,
    });
  }

  if (id === 'saturn') {
    return new THREE.ShaderMaterial({
      uniforms,
      vertexShader: COMMON_VERTEX,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunPos;
        varying vec3 vLocalNorm;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        ${GLSL_NOISE_3D}
        void main() {
          vec3 N = normalize(vWorldNormal);
          vec3 L = normalize(uSunPos - vWorldPos);
          vec3 V = normalize(cameraPosition - vWorldPos);

          float lat = vLocalNorm.y;
          float n = fbm(vec3(vLocalNorm.x * 2.0, lat * 12.0, vLocalNorm.z * 2.0));
          float bands = sin(lat * 24.0 + n * 1.1) * 0.5 + 0.5;
          vec3 paleGold = vec3(0.94, 0.86, 0.68);
          vec3 warmOchre = vec3(0.76, 0.66, 0.48);
          vec3 polarTint = vec3(0.58, 0.63, 0.62);
          vec3 col = mix(warmOchre, paleGold, bands);
          col = mix(col, polarTint, smoothstep(0.74, 0.96, abs(lat)));

          float ndotl = dot(N, L);
          float diff = 0.055 + max(ndotl, 0.0) * 1.10;
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.4) * smoothstep(-0.2, 0.5, ndotl);
          gl_FragColor = vec4(col * diff + vec3(0.96, 0.88, 0.7) * fresnel * 0.2, 1.0);
        }
      `,
    });
  }

  if (id === 'uranus') {
    return new THREE.ShaderMaterial({
      uniforms,
      vertexShader: COMMON_VERTEX,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunPos;
        varying vec3 vLocalNorm;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        ${GLSL_NOISE_3D}
        void main() {
          vec3 N = normalize(vWorldNormal);
          vec3 L = normalize(uSunPos - vWorldPos);
          vec3 V = normalize(cameraPosition - vWorldPos);

          float lat = vLocalNorm.y;
          float band = sin(lat * 12.0) * 0.5 + 0.5;
          vec3 cyanA = vec3(0.42, 0.83, 0.88);
          vec3 cyanB = vec3(0.62, 0.92, 0.94);
          vec3 col = mix(cyanA, cyanB, band * 0.5 + smoothstep(0.4, 0.95, abs(lat)) * 0.35);

          float ndotl = dot(N, L);
          float diff = 0.06 + max(ndotl, 0.0) * 1.1;
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.8) * smoothstep(-0.25, 0.5, ndotl);
          gl_FragColor = vec4(col * diff + vec3(0.55, 0.95, 1.0) * fresnel * 0.38, 1.0);
        }
      `,
    });
  }

  // Neptune
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: COMMON_VERTEX,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunPos;
      varying vec3 vLocalNorm;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      ${GLSL_NOISE_3D}
      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 L = normalize(uSunPos - vWorldPos);
        vec3 V = normalize(cameraPosition - vWorldPos);

        float lat = vLocalNorm.y;
        float turb = fbm(vec3(vLocalNorm.x * 2.5, lat * 8.0, vLocalNorm.z * 2.5) + vec3(uTime * 0.03, 0.0, 0.0));
        float bands = sin(lat * 18.0 + turb * 2.2) * 0.5 + 0.5;
        vec3 deepBlue = vec3(0.14, 0.29, 0.72);
        vec3 brightAzure = vec3(0.28, 0.53, 0.95);
        vec3 col = mix(deepBlue, brightAzure, bands * 0.72);

        // Bright high-altitude methane cirrus streaks
        float streaks = smoothstep(0.56, 0.82, fbm(vec3(vLocalNorm.x * 1.8, lat * 22.0, vLocalNorm.z * 1.8)));
        col = mix(col, vec3(0.75, 0.89, 1.0), streaks * 0.45);

        // Great Dark Spot
        vec3 gdsCenter = normalize(vec3(0.86, -0.34, -0.38));
        float gdsDist = length((vLocalNorm - gdsCenter) * vec3(0.8, 1.4, 0.8));
        float gds = 1.0 - smoothstep(0.06, 0.16, gdsDist);
        col = mix(col, vec3(0.08, 0.16, 0.46), gds * 0.72);

        float ndotl = dot(N, L);
        float diff = 0.06 + max(ndotl, 0.0) * 1.12;
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.8) * smoothstep(-0.25, 0.5, ndotl);
        gl_FragColor = vec4(col * diff + vec3(0.35, 0.65, 1.0) * fresnel * 0.4, 1.0);
      }
    `,
  });
}

/**
 * Procedural Saturn Ring shader with Cassini Division, Encke Gap,
 * translucent radial bands, and real planet shadow cast onto the rings.
 */
export function createSaturnRingMaterial(planetRadius: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSunPos: { value: new THREE.Vector3(0, 0, 0) },
      uPlanetPos: { value: new THREE.Vector3(0, 0, 0) },
      uPlanetRadius: { value: planetRadius },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec3 vLocalPos;
      varying vec3 vWorldPos;
      void main() {
        vLocalPos = position;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunPos;
      uniform vec3 uPlanetPos;
      uniform float uPlanetRadius;
      varying vec3 vLocalPos;
      varying vec3 vWorldPos;

      void main() {
        float r = length(vLocalPos.xy);
        // Inner ring = 1.32R, Outer ring = 2.42R
        float t = clamp((r - uPlanetRadius * 1.32) / (uPlanetRadius * 1.10), 0.0, 1.0);
        if (t <= 0.0 || t >= 1.0) discard;

        // Ring structure: C ring (dim), B ring (bright), Cassini division (gap), A ring
        float fineBands = 0.82 + 0.18 * sin(t * 140.0) * cos(t * 53.0);
        float cRing = smoothstep(0.0, 0.16, t) * (1.0 - smoothstep(0.20, 0.22, t)) * 0.35;
        float bRing = smoothstep(0.21, 0.25, t) * (1.0 - smoothstep(0.60, 0.63, t)) * 0.95;
        float cassini = smoothstep(0.60, 0.63, t) * (1.0 - smoothstep(0.68, 0.71, t));
        float aRing = smoothstep(0.69, 0.72, t) * (1.0 - smoothstep(0.95, 1.0, t)) * 0.74;
        float encke = 1.0 - 0.82 * smoothstep(0.87, 0.885, t) * (1.0 - smoothstep(0.885, 0.90, t));

        float density = clamp((cRing + bRing + aRing * encke) * (1.0 - cassini * 0.92), 0.0, 1.0);
        vec3 col = mix(vec3(0.64, 0.58, 0.49), vec3(0.95, 0.89, 0.76), bRing + aRing * 0.6) * fineBands;

        // Compute Saturn's spherical shadow onto the ring plane
        vec3 toSun = normalize(uSunPos - uPlanetPos);
        vec3 rel = vWorldPos - uPlanetPos;
        float proj = dot(rel, toSun);
        float shadow = 1.0;
        if (proj < 0.0) {
          float perpDist = length(rel - toSun * proj);
          shadow = smoothstep(uPlanetRadius * 0.96, uPlanetRadius * 1.06, perpDist);
        }

        col *= mix(0.12, 1.0, shadow);
        gl_FragColor = vec4(col, density * 0.88);
      }
    `,
  });
}
