import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  AlignmentPair,
  computeKeplerPosition,
  computeMoonState,
  computeOrbitCurvePoints,
  computeSolarSystemSnapshot,
  dateToJulianDate,
  MoonState,
  PlanetState,
} from '../astronomy/ephemeris';
import { CELESTIAL_BODIES, CelestialBodyId, PLANET_IDS } from '../astronomy/planets';
import { createEarthTextures, EarthTextures, latLonToSphereVector } from './earthMap';
import {
  createEarthMaterial,
  createPlanetShaderMaterial,
  createSaturnRingMaterial,
  createSunMaterial,
} from './planetShaders';

export type CameraViewMode = 'overview' | 'top' | 'earth-moon' | 'planet-orbit' | 'planet-closeup';

export interface GpsLocation {
  lat: number;
  lon: number;
  label?: string;
}

export interface ScreenLabel {
  id: CelestialBodyId;
  name: string;
  x: number;
  y: number;
  visible: boolean;
  color: string;
}

export interface SeasonMarkerLabel {
  key: string;
  text: string;
  subtext?: string;
  x: number;
  y: number;
  visible: boolean;
  color: string;
  isNewYear?: boolean;
}

export interface EngineSnapshot {
  date: Date;
  planets: Record<string, PlanetState>;
  moon: MoonState;
  alignments: AlignmentPair[];
  isNightAtGps: boolean;
  visiblePlanetsFromGps: CelestialBodyId[];
}

export interface EngineCallbacks {
  onSelectBody: (id: CelestialBodyId) => void;
  onSnapshot: (snap: EngineSnapshot) => void;
  onLabelsUpdate: (labels: ScreenLabel[]) => void;
  onSeasonLabelsUpdate: (labels: SeasonMarkerLabel[]) => void;
  onContextLost: (lost: boolean) => void;
}

const DEG2RAD = Math.PI / 180;
const UP_VEC = new THREE.Vector3(0, 1, 0);
const NAKED_EYE_PLANETS: CelestialBodyId[] = ['mercury', 'venus', 'mars', 'jupiter', 'saturn'];

// Reusable scratch vectors (Zero GC inside render loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _proj = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function createGlowTexture(innerRgba: string, outerRgba: string): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, innerRgba);
  grad.addColorStop(0.28, innerRgba);
  grad.addColorStop(0.6, outerRgba);
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface PlanetNodes {
  orbitGroup: THREE.Group;
  tiltGroup: THREE.Group;
  spinMesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  axisLine: THREE.Line;
  orbitLine: THREE.Line;
  recentArcLine: THREE.Line;
  dirCone: THREE.Mesh;
  hitbox: THREE.Mesh;
  ringMesh?: THREE.Mesh;
  ringMaterial?: THREE.ShaderMaterial;
}

export class SolarSystemEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private raycaster = new THREE.Raycaster();
  private pointerVec = new THREE.Vector2();

  private earthTextures: EarthTextures;
  private sunMaterial: THREE.ShaderMaterial;
  private sunMesh: THREE.Mesh;
  private sunGroup: THREE.Group;
  private planetNodes: Partial<Record<CelestialBodyId, PlanetNodes>> = {};

  private moonOrbitGroup: THREE.Group;
  private moonMesh: THREE.Mesh;
  private moonMaterial: THREE.ShaderMaterial;
  private moonHitbox: THREE.Mesh;
  private moonOrbitLine: THREE.Line;
  private sunRayGroup: THREE.Group;

  private gpsMarkerGroup: THREE.Group;
  private gpsPulseRing: THREE.Mesh;

  private selectionRayLine: THREE.Line;
  private alignmentLinesGroup: THREE.Group;
  private nakedEyeLinesGroup: THREE.Group;
  private nakedEyeLines: Array<{ id: CelestialBodyId; line: THREE.Line }> = [];
  private lastIsNightAtGps = false;
  private lastVisiblePlanetsFromGps: CelestialBodyId[] = [];
  private earthSeasonsGroup: THREE.Group;
  private seasonAnchors: Array<{
    key: string;
    text: string;
    subtext?: string;
    color: string;
    pos: THREE.Vector3;
    isNewYear?: boolean;
  }> = [];
  private lastSeasonsYear: number | null = null;
  private isSouthernHemisphere = true;

  private clickableMeshes: THREE.Object3D[] = [];
  private disposableTextures: THREE.Texture[] = [];
  private disposableMaterials: THREE.Material[] = [];
  private disposableGeometries: THREE.BufferGeometry[] = [];

  // Simulation state
  private simTimeMs: number = Date.now();
  private speedMultiplier = 1; // 1 = real time (1s/s)
  private isPaused = false;
  private selectedBody: CelestialBodyId | null = 'earth';
  private viewMode: CameraViewMode = 'overview';
  private showOrbits = true;
  private showEarthSeasons = true;
  private showAxes = true;
  private showLabels = true;

  // Camera transition state
  private transitionActive = false;
  private targetCamPos = new THREE.Vector3(0, 48, 62);
  private targetLookAt = new THREE.Vector3(0, 0, 0);
  private lastTrackedTarget = new THREE.Vector3(0, 0, 0);

  private frameId = 0;
  private lastFrameTs = performance.now();
  private lastUiEmitTs = 0;
  private elapsedRealSec = 0;
  private disposed = false;

  // Pointer tap tracking
  private pointerDownPos = { x: 0, y: 0, time: 0 };

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x060911);

    this.camera = new THREE.PerspectiveCamera(44, width / height, 0.05, 900);
    // Portrait-friendly initial framing
    const aspectBoost = width < height ? 1.25 : 1.0;
    this.camera.position.set(0, 46 * aspectBoost, 64 * aspectBoost);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.065;
    this.controls.minDistance = 1.35;
    this.controls.maxDistance = 210;
    this.controls.rotateSpeed = 0.72;
    this.controls.zoomSpeed = 0.95;
    this.controls.panSpeed = 0.75;
    this.controls.target.set(0, 0, 0);

    // Cancel automatic camera glide if user grabs the scene
    this.controls.addEventListener('start', () => {
      this.transitionActive = false;
    });

    this.raycaster.layers.set(1);

    // Procedural starfield & ecliptic reference grid
    this.buildStarfield();
    this.buildEclipticDial();

    // Sun
    this.sunGroup = new THREE.Group();
    this.scene.add(this.sunGroup);
    const sunGeo = new THREE.SphereGeometry(CELESTIAL_BODIES.sun.visualRadius, 48, 48);
    this.disposableGeometries.push(sunGeo);
    this.sunMaterial = createSunMaterial();
    this.disposableMaterials.push(this.sunMaterial);
    this.sunMesh = new THREE.Mesh(sunGeo, this.sunMaterial);
    this.sunGroup.add(this.sunMesh);

    const sunGlowTex = createGlowTexture('rgba(255, 204, 102, 0.85)', 'rgba(245, 130, 32, 0.24)');
    this.disposableTextures.push(sunGlowTex);
    const spriteMat = new THREE.SpriteMaterial({
      map: sunGlowTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposableMaterials.push(spriteMat);
    const sunCorona = new THREE.Sprite(spriteMat);
    sunCorona.scale.set(11.5, 11.5, 1);
    this.sunGroup.add(sunCorona);

    const sunHitboxGeo = new THREE.SphereGeometry(CELESTIAL_BODIES.sun.visualRadius * 1.4, 16, 16);
    const hitboxMat = new THREE.MeshBasicMaterial({ visible: false });
    this.disposableGeometries.push(sunHitboxGeo);
    this.disposableMaterials.push(hitboxMat);
    const sunHitbox = new THREE.Mesh(sunHitboxGeo, hitboxMat);
    sunHitbox.layers.set(1);
    sunHitbox.userData.bodyId = 'sun';
    this.sunGroup.add(sunHitbox);
    this.clickableMeshes.push(sunHitbox);

    // Earth textures
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.earthTextures = createEarthTextures(maxAniso);
    this.disposableTextures.push(this.earthTextures.albedoMap, this.earthTextures.maskMap);

    // Planets
    this.buildPlanets(hitboxMat);

    // Moon & Earth-Moon helpers
    this.moonOrbitGroup = new THREE.Group();
    const moonGeo = new THREE.SphereGeometry(CELESTIAL_BODIES.moon.visualRadius, 36, 36);
    this.disposableGeometries.push(moonGeo);
    this.moonMaterial = createPlanetShaderMaterial('moon');
    this.disposableMaterials.push(this.moonMaterial);
    this.moonMesh = new THREE.Mesh(moonGeo, this.moonMaterial);
    this.moonOrbitGroup.add(this.moonMesh);

    const moonHitGeo = new THREE.SphereGeometry(CELESTIAL_BODIES.moon.visualRadius * 2.6, 12, 12);
    this.disposableGeometries.push(moonHitGeo);
    this.moonHitbox = new THREE.Mesh(moonHitGeo, hitboxMat);
    this.moonHitbox.layers.set(1);
    this.moonHitbox.userData.bodyId = 'moon';
    this.moonMesh.add(this.moonHitbox);
    this.clickableMeshes.push(this.moonHitbox);

    // Moon orbit ring around Earth
    const moonOrbitGeo = new THREE.BufferGeometry();
    this.disposableGeometries.push(moonOrbitGeo);
    const moonOrbitMat = new THREE.LineBasicMaterial({
      color: 0x94a3b8,
      transparent: true,
      opacity: 0.48,
    });
    this.disposableMaterials.push(moonOrbitMat);
    this.moonOrbitLine = new THREE.Line(moonOrbitGeo, moonOrbitMat);
    this.moonOrbitGroup.add(this.moonOrbitLine);

    // Solar light direction indicator for Earth-Moon zoom
    this.sunRayGroup = this.buildSunRayIndicator();
    this.moonOrbitGroup.add(this.sunRayGroup);

    // Attach moonOrbitGroup to Earth's orbitGroup
    this.planetNodes.earth!.orbitGroup.add(this.moonOrbitGroup);

    // GPS Marker on Earth's rotating globe
    const { group: gpsGroup, pulseRing } = this.buildGpsMarker();
    this.gpsMarkerGroup = gpsGroup;
    this.gpsPulseRing = pulseRing;
    this.planetNodes.earth!.spinMesh.add(this.gpsMarkerGroup);
    // Default GPS location (São Paulo) until geolocation resolves
    this.setGpsLocation({ lat: -23.5505, lon: -46.6333, label: 'São Paulo (padrão)' });

    // Selection ray & planetary alignment lines
    const selGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(),
    ]);
    const selMat = new THREE.LineBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.72,
    });
    this.disposableGeometries.push(selGeo);
    this.disposableMaterials.push(selMat);
    this.selectionRayLine = new THREE.Line(selGeo, selMat);
    this.selectionRayLine.visible = false;
    this.scene.add(this.selectionRayLine);

    this.alignmentLinesGroup = new THREE.Group();
    this.scene.add(this.alignmentLinesGroup);

    this.nakedEyeLinesGroup = new THREE.Group();
    this.scene.add(this.nakedEyeLinesGroup);
    const nakedEyeMat = new THREE.LineBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
    });
    this.disposableMaterials.push(nakedEyeMat);
    for (const id of NAKED_EYE_PLANETS) {
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(),
        new THREE.Vector3(),
      ]);
      this.disposableGeometries.push(geo);
      const line = new THREE.Line(geo, nakedEyeMat);
      line.visible = false;
      line.frustumCulled = false;
      this.nakedEyeLinesGroup.add(line);
      this.nakedEyeLines.push({ id, line });
    }

    this.earthSeasonsGroup = new THREE.Group();
    this.scene.add(this.earthSeasonsGroup);

    // Initial ephemeris positioning
    this.updateAstronomicalPositions(new Date(this.simTimeMs), true);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Event listeners
    this.bindEvents();

    // Start render loop
    this.tick();
  }

  private buildStarfield() {
    const count = 2400;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const c = new THREE.Color();

    for (let i = 0; i < count; i++) {
      // Uniform distribution on sphere shell with slight Milky Way concentration
      const u = Math.random();
      const v = Math.random();
      const theta = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);
      const r = 210 + Math.random() * 140;

      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const tint = Math.random();
      if (tint < 0.25) c.setRGB(0.72, 0.85, 1.0); // Blue-white
      else if (tint < 0.75) c.setRGB(0.95, 0.96, 1.0); // White
      else c.setRGB(1.0, 0.88, 0.68); // Warm amber

      const brightness = 0.35 + Math.random() * 0.65;
      colors[i * 3] = c.r * brightness;
      colors[i * 3 + 1] = c.g * brightness;
      colors[i * 3 + 2] = c.b * brightness;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.75,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.disposableGeometries.push(geo);
    this.disposableMaterials.push(mat);
    const stars = new THREE.Points(geo, mat);
    this.scene.add(stars);
  }

  private buildEclipticDial() {
    // Subtle ecliptic degree compass ring at R=60
    const radius = 61;
    const pts: THREE.Vector3[] = [];
    for (let deg = 0; deg < 360; deg += 15) {
      const rad = deg * DEG2RAD;
      const inner = deg % 90 === 0 ? radius - 2.6 : deg % 30 === 0 ? radius - 1.5 : radius - 0.8;
      pts.push(new THREE.Vector3(Math.cos(rad) * inner, -0.05, -Math.sin(rad) * inner));
      pts.push(new THREE.Vector3(Math.cos(rad) * radius, -0.05, -Math.sin(rad) * radius));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({
      color: 0x334155,
      transparent: true,
      opacity: 0.35,
    });
    this.disposableGeometries.push(geo);
    this.disposableMaterials.push(mat);
    this.scene.add(new THREE.LineSegments(geo, mat));
  }

  private buildPlanets(hitboxMat: THREE.Material) {
    const initialJd = 2451545.0; // Will immediately be updated to current simTimeMs

    for (const id of PLANET_IDS) {
      const data = CELESTIAL_BODIES[id];
      const orbitGroup = new THREE.Group();
      this.scene.add(orbitGroup);

      // Axial obliquity tilt group
      const tiltGroup = new THREE.Group();
      tiltGroup.rotation.x = -data.axialTiltDeg * DEG2RAD;
      orbitGroup.add(tiltGroup);

      // Sphere geometry
      const segs = id === 'earth' || id === 'jupiter' || id === 'saturn' ? 48 : 36;
      const geo = new THREE.SphereGeometry(data.visualRadius, segs, segs);
      this.disposableGeometries.push(geo);

      const mat =
        id === 'earth'
          ? createEarthMaterial(this.earthTextures)
          : createPlanetShaderMaterial(id);
      this.disposableMaterials.push(mat);

      const spinMesh = new THREE.Mesh(geo, mat);
      if (id === 'jupiter') spinMesh.scale.y = 0.935;
      if (id === 'saturn') spinMesh.scale.y = 0.905;
      tiltGroup.add(spinMesh);

      // Axial rod showing North/South tilt
      const axisHalfLen = data.visualRadius * 1.65;
      const axisGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, -axisHalfLen, 0),
        new THREE.Vector3(0, axisHalfLen, 0),
      ]);
      const axisMat = new THREE.LineBasicMaterial({
        color: new THREE.Color(data.color),
        transparent: true,
        opacity: 0.45,
      });
      this.disposableGeometries.push(axisGeo);
      this.disposableMaterials.push(axisMat);
      const axisLine = new THREE.Line(axisGeo, axisMat);
      tiltGroup.add(axisLine);

      // Generous touch hitbox
      const hitRadius = Math.max(data.visualRadius * 2.3, 1.35);
      const hitGeo = new THREE.SphereGeometry(hitRadius, 12, 12);
      this.disposableGeometries.push(hitGeo);
      const hitbox = new THREE.Mesh(hitGeo, hitboxMat);
      hitbox.layers.set(1);
      hitbox.userData.bodyId = id;
      orbitGroup.add(hitbox);
      this.clickableMeshes.push(hitbox);

      // Rings for Saturn and Uranus
      let ringMesh: THREE.Mesh | undefined;
      let ringMaterial: THREE.ShaderMaterial | undefined;
      if (id === 'saturn') {
        const ringGeo = new THREE.RingGeometry(
          data.visualRadius * 1.32,
          data.visualRadius * 2.42,
          96,
          1
        );
        this.disposableGeometries.push(ringGeo);
        ringMaterial = createSaturnRingMaterial(data.visualRadius);
        this.disposableMaterials.push(ringMaterial);
        ringMesh = new THREE.Mesh(ringGeo, ringMaterial);
        ringMesh.rotation.x = Math.PI / 2;
        tiltGroup.add(ringMesh);
      } else if (id === 'uranus') {
        const ringGeo = new THREE.RingGeometry(
          data.visualRadius * 1.48,
          data.visualRadius * 1.72,
          64,
          1
        );
        const uRingMat = new THREE.MeshBasicMaterial({
          color: 0x67e8f9,
          transparent: true,
          opacity: 0.24,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        this.disposableGeometries.push(ringGeo);
        this.disposableMaterials.push(uRingMat);
        ringMesh = new THREE.Mesh(ringGeo, uRingMat);
        ringMesh.rotation.x = Math.PI / 2;
        tiltGroup.add(ringMesh);
      }

      // Full Keplerian Orbit Curve
      const orbitPts = computeOrbitCurvePoints(id, initialJd, 192);
      const orbitGeo = new THREE.BufferGeometry().setFromPoints(orbitPts);
      const orbitMat = new THREE.LineBasicMaterial({
        color: new THREE.Color(data.orbitColor),
        transparent: true,
        opacity: 0.3,
      });
      this.disposableGeometries.push(orbitGeo);
      this.disposableMaterials.push(orbitMat);
      const orbitLine = new THREE.Line(orbitGeo, orbitMat);
      this.scene.add(orbitLine);

      // Recent motion gradient arc (trailing 32 degrees of orbit)
      const arcSegs = 40;
      const arcGeo = new THREE.BufferGeometry();
      const arcPositions = new Float32Array((arcSegs + 1) * 3);
      const arcColors = new Float32Array((arcSegs + 1) * 3);
      const baseCol = new THREE.Color(data.color);
      for (let i = 0; i <= arcSegs; i++) {
        const t = i / arcSegs; // 0 = oldest tail, 1 = planet
        const fade = Math.pow(t, 1.8);
        arcColors[i * 3] = baseCol.r * fade;
        arcColors[i * 3 + 1] = baseCol.g * fade;
        arcColors[i * 3 + 2] = baseCol.b * fade;
      }
      arcGeo.setAttribute('position', new THREE.BufferAttribute(arcPositions, 3));
      arcGeo.setAttribute('color', new THREE.BufferAttribute(arcColors, 3));
      const arcMat = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.disposableGeometries.push(arcGeo);
      this.disposableMaterials.push(arcMat);
      const recentArcLine = new THREE.Line(arcGeo, arcMat);
      this.scene.add(recentArcLine);

      // Orbital direction cone indicator
      const coneGeo = new THREE.ConeGeometry(0.22, 0.56, 10);
      const coneMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(data.color),
        transparent: true,
        opacity: 0.85,
      });
      this.disposableGeometries.push(coneGeo);
      this.disposableMaterials.push(coneMat);
      const dirCone = new THREE.Mesh(coneGeo, coneMat);
      this.scene.add(dirCone);

      this.planetNodes[id] = {
        orbitGroup,
        tiltGroup,
        spinMesh,
        material: mat,
        axisLine,
        orbitLine,
        recentArcLine,
        dirCone,
        hitbox,
        ringMesh,
        ringMaterial,
      };
    }
  }

  private buildGpsMarker(): { group: THREE.Group; pulseRing: THREE.Mesh } {
    const group = new THREE.Group();

    const pinHeight = 0.19;
    const stemGeo = new THREE.CylinderGeometry(0.012, 0.012, pinHeight, 8);
    stemGeo.translate(0, pinHeight / 2, 0);
    const stemMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    this.disposableGeometries.push(stemGeo);
    this.disposableMaterials.push(stemMat);
    const stem = new THREE.Mesh(stemGeo, stemMat);
    group.add(stem);

    const tipGeo = new THREE.SphereGeometry(0.042, 12, 12);
    tipGeo.translate(0, pinHeight, 0);
    const tipMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    this.disposableGeometries.push(tipGeo);
    this.disposableMaterials.push(tipMat);
    const tip = new THREE.Mesh(tipGeo, tipMat);
    group.add(tip);

    const ringGeo = new THREE.RingGeometry(0.045, 0.082, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.disposableGeometries.push(ringGeo);
    this.disposableMaterials.push(ringMat);
    const pulseRing = new THREE.Mesh(ringGeo, ringMat);
    group.add(pulseRing);

    return { group, pulseRing };
  }

  private buildSunRayIndicator(): THREE.Group {
    const group = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.72,
    });
    this.disposableMaterials.push(mat);

    for (const yOff of [-0.45, 0, 0.45]) {
      const lineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-4.2, yOff, 0),
        new THREE.Vector3(-2.6, yOff, 0),
      ]);
      const lineMat = new THREE.LineBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: yOff === 0 ? 0.78 : 0.35,
      });
      this.disposableGeometries.push(lineGeo);
      this.disposableMaterials.push(lineMat);
      group.add(new THREE.Line(lineGeo, lineMat));
    }

    const headGeo = new THREE.ConeGeometry(0.09, 0.25, 10);
    headGeo.rotateZ(-Math.PI / 2);
    headGeo.translate(-2.55, 0, 0);
    this.disposableGeometries.push(headGeo);
    group.add(new THREE.Mesh(headGeo, mat));

    group.visible = false;
    return group;
  }

  // --- Public Control Methods ---

  public setSimDate(date: Date) {
    this.simTimeMs = date.getTime();
    this.updateAstronomicalPositions(date, true);
  }

  public setSpeedMultiplier(mult: number) {
    this.speedMultiplier = mult;
  }

  public setPaused(paused: boolean) {
    this.isPaused = paused;
  }

  public setShowOrbits(show: boolean) {
    this.showOrbits = show;
    for (const id of PLANET_IDS) {
      const node = this.planetNodes[id];
      if (!node) continue;
      node.orbitLine.visible = show;
      node.recentArcLine.visible = show;
      node.dirCone.visible = show;
    }
    this.earthSeasonsGroup.visible = this.showEarthSeasons && show;
    if (!this.earthSeasonsGroup.visible) {
      this.callbacks.onSeasonLabelsUpdate([]);
    }
  }

  public setShowEarthSeasons(show: boolean) {
    this.showEarthSeasons = show;
    this.earthSeasonsGroup.visible = show && this.showOrbits;
    if (!this.earthSeasonsGroup.visible) {
      this.callbacks.onSeasonLabelsUpdate([]);
    }
  }

  public setShowAxes(show: boolean) {
    this.showAxes = show;
    for (const id of PLANET_IDS) {
      const node = this.planetNodes[id];
      if (node) node.axisLine.visible = show;
    }
  }

  public setShowLabels(show: boolean) {
    this.showLabels = show;
    if (!show) {
      this.callbacks.onLabelsUpdate([]);
    }
  }

  public setGpsLocation(loc: GpsLocation) {
    const earthRadius = CELESTIAL_BODIES.earth.visualRadius;
    const pos = latLonToSphereVector(loc.lat, loc.lon, earthRadius * 1.005);
    this.gpsMarkerGroup.position.copy(pos);
    const normal = pos.clone().normalize();
    this.gpsMarkerGroup.quaternion.setFromUnitVectors(UP_VEC, normal);

    const nextSouth = loc.lat < 0;
    if (nextSouth !== this.isSouthernHemisphere) {
      this.isSouthernHemisphere = nextSouth;
      if (this.lastSeasonsYear !== null) {
        this.rebuildEarthSeasons(this.lastSeasonsYear);
      }
    }
  }

  public selectBody(id: CelestialBodyId | null) {
    this.selectedBody = id;
    this.refreshHighlightStyles();
    this.updateSelectionRay();
  }

  public setCameraView(mode: CameraViewMode, focusId?: CelestialBodyId | null) {
    if (focusId !== undefined) {
      this.selectedBody = focusId;
      this.refreshHighlightStyles();
    }
    this.viewMode = mode;
    this.transitionActive = true;

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const portraitBoost = w < h ? 1.28 : 1.0;

    if (mode === 'overview') {
      this.targetLookAt.set(0, 0, 0);
      this.targetCamPos.set(0, 44 * portraitBoost, 62 * portraitBoost);
    } else if (mode === 'top') {
      this.targetLookAt.set(0, 0, 0);
      this.targetCamPos.set(0, 96 * portraitBoost, 0.05);
    } else if (mode === 'earth-moon') {
      const earthPos = this.planetNodes.earth!.orbitGroup.position;
      this.targetLookAt.copy(earthPos);
      this.lastTrackedTarget.copy(earthPos);
      this.targetCamPos.set(
        earthPos.x + 2.9 * portraitBoost,
        earthPos.y + 2.1 * portraitBoost,
        earthPos.z + 4.2 * portraitBoost
      );
    } else if (mode === 'planet-orbit') {
      const bodyId = this.selectedBody && this.selectedBody !== 'sun' && this.selectedBody !== 'moon'
        ? this.selectedBody
        : 'earth';
      const pPos = this.planetNodes[bodyId]!.orbitGroup.position;
      const dist = Math.max(pPos.length(), 10);
      this.targetLookAt.set(0, 0, 0);
      this.targetCamPos.set(0, dist * 1.45 * portraitBoost, dist * 1.35 * portraitBoost);
    } else if (mode === 'planet-closeup') {
      const bodyId = this.selectedBody || 'earth';
      const targetPos = this.getBodyWorldPosition(bodyId, _v1);
      this.targetLookAt.copy(targetPos);
      this.lastTrackedTarget.copy(targetPos);
      const r = CELESTIAL_BODIES[bodyId].visualRadius;
      const camDist = bodyId === 'saturn' ? r * 6.0 : bodyId === 'sun' ? r * 4.5 : r * 4.2;
      // Position camera at a flattering illuminated angle toward Sun + slightly above
      const toSun = targetPos.lengthSq() > 0.01 ? targetPos.clone().negate().normalize() : new THREE.Vector3(0, 0, 1);
      const side = new THREE.Vector3(-toSun.z, 0.42, toSun.x).normalize();
      const offset = toSun.multiplyScalar(camDist * 0.58).add(side.multiplyScalar(camDist * 0.85));
      this.targetCamPos.copy(targetPos).add(offset);
    }

    this.sunRayGroup.visible = mode === 'earth-moon';
  }

  private getBodyWorldPosition(id: CelestialBodyId, out: THREE.Vector3): THREE.Vector3 {
    if (id === 'sun') return out.set(0, 0, 0);
    if (id === 'moon') {
      return this.moonMesh.getWorldPosition(out);
    }
    const node = this.planetNodes[id];
    if (node) return out.copy(node.orbitGroup.position);
    return out.set(0, 0, 0);
  }

  private refreshHighlightStyles() {
    for (const id of PLANET_IDS) {
      const node = this.planetNodes[id];
      if (!node) continue;
      const isSelected = this.selectedBody === id;
      const orbitMat = node.orbitLine.material as THREE.LineBasicMaterial;
      orbitMat.opacity = isSelected ? 0.85 : 0.28;
      const axisMat = node.axisLine.material as THREE.LineBasicMaterial;
      axisMat.opacity = isSelected ? 0.92 : 0.42;
    }
  }

  private updateSelectionRay() {
    if (!this.selectedBody || this.selectedBody === 'sun') {
      this.selectionRayLine.visible = false;
      return;
    }
    this.getBodyWorldPosition(this.selectedBody, _v1);
    const posAttr = this.selectionRayLine.geometry.getAttribute('position') as THREE.BufferAttribute;
    posAttr.setXYZ(0, 0, 0, 0);
    // Extend slightly beyond planet
    posAttr.setXYZ(1, _v1.x * 1.15, _v1.y * 1.15, _v1.z * 1.15);
    posAttr.needsUpdate = true;
    this.selectionRayLine.visible = true;
  }

  private updateAstronomicalPositions(date: Date, updateFullOrbitLines = false) {
    const snap = computeSolarSystemSnapshot(date);

    // Move planets and update recent motion arcs + direction cones
    for (const id of PLANET_IDS) {
      const state = snap.planets[id];
      const node = this.planetNodes[id];
      const data = CELESTIAL_BODIES[id];
      if (!state || !node || !data.elements) continue;

      node.orbitGroup.position.copy(state.positionScene);

      // Update Saturn rings uPlanetPos uniform
      if (node.ringMaterial) {
        node.ringMaterial.uniforms.uPlanetPos.value.copy(state.positionScene);
      }

      // Spin around local Y axis
      if (id === 'earth' && Math.abs(this.speedMultiplier) <= 3600) {
        node.spinMesh.rotation.y = snap.gmstRad;
      } else if (id === 'earth') {
        // At multi-day/sec speeds, animate spin smoothly without strobing
        const spinSign = data.rotationPeriodHours >= 0 ? 1 : -1;
        node.spinMesh.rotation.y = (this.elapsedRealSec * 1.1 * spinSign) % (Math.PI * 2);
      } else {
        // Coherent spin direction & relative speed (clamped for visual smoothness at high warp)
        const dir = data.rotationPeriodHours >= 0 ? 1 : -1;
        const relRate = 24 / Math.abs(data.rotationPeriodHours);
        if (Math.abs(this.speedMultiplier) <= 3600) {
          const daysSinceJ2000 = snap.jd - 2451545.0;
          node.spinMesh.rotation.y =
            ((daysSinceJ2000 * 24) / data.rotationPeriodHours) * Math.PI * 2 +
            this.elapsedRealSec * 0.14 * dir * Math.min(relRate, 2.5);
        } else {
          node.spinMesh.rotation.y += 0.018 * dir * Math.min(relRate, 2.4);
        }
      }

      // Update recent motion arc (last 32 deg of orbit)
      const arcAttr = node.recentArcLine.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arcSegs = arcAttr.count - 1;
      const arcWindowDays = data.orbitalPeriodDays * (34 / 360);
      for (let i = 0; i <= arcSegs; i++) {
        const frac = i / arcSegs; // 0 = past, 1 = now
        const sampleJd = snap.jd - (1 - frac) * arcWindowDays;
        const pt = computeKeplerPosition(data.elements, sampleJd);
        arcAttr.setXYZ(i, pt.posScene.x, pt.posScene.y, pt.posScene.z);
      }
      arcAttr.needsUpdate = true;

      // Update direction arrow cone ahead of the planet along tangent
      const aheadPt = computeKeplerPosition(
        data.elements,
        snap.jd + data.orbitalPeriodDays * 0.008
      );
      _v2.copy(aheadPt.posScene).sub(state.positionScene).normalize();
      node.dirCone.position.copy(state.positionScene).addScaledVector(_v2, data.visualRadius + 0.65);
      node.dirCone.quaternion.setFromUnitVectors(UP_VEC, _v2);

      // Update full orbit ellipse periodically (needed when searching distant dates)
      if (updateFullOrbitLines) {
        const pts = computeOrbitCurvePoints(id, snap.jd, 192);
        node.orbitLine.geometry.setFromPoints(pts);
      }
    }

    // Position Moon relative to Earth
    this.moonMesh.position.copy(snap.moon.geocentricOffsetScene);
    // Moon faces Earth (tidally locked)
    this.moonMesh.lookAt(this.planetNodes.earth!.orbitGroup.position);

    // Update Moon's orbit ellipse around Earth
    if (updateFullOrbitLines) {
      const moonPts: THREE.Vector3[] = [];
      const earthLon = snap.planets.earth.eclipticLongitudeDeg;
      for (let i = 0; i <= 72; i++) {
        const sampleJd = snap.jd - (1 - i / 72) * 27.3217;
        const ms = computeMoonState(sampleJd, earthLon);
        moonPts.push(ms.geocentricOffsetScene);
      }
      this.moonOrbitLine.geometry.setFromPoints(moonPts);
    }

    // Orient sunRayGroup to point from Sun (0,0,0) toward Earth
    const earthPos = snap.planets.earth.positionScene;
    const sunToEarthAngle = Math.atan2(-earthPos.z, earthPos.x);
    this.sunRayGroup.rotation.y = sunToEarthAngle;

    // Update alignment lines between aligned planet pairs
    this.rebuildAlignmentLines(snap.alignments, snap.planets);

    // Update subtle transparent green naked-eye visibility links from GPS during local nighttime
    this.updateNakedEyeVisibilityLines(snap.planets);

    // Rebuild Earth's seasonal arcs & Jan 1st marker if the simulation year changed
    const simYear = date.getUTCFullYear();
    if (this.lastSeasonsYear !== simYear) {
      this.rebuildEarthSeasons(simYear);
    }

    // Update selection ray
    this.updateSelectionRay();

    return snap;
  }

  private updateNakedEyeVisibilityLines(planets: Record<string, PlanetState>) {
    const earthNode = this.planetNodes.earth;
    const earthState = planets.earth;
    if (!earthNode || !earthState) return;

    earthNode.orbitGroup.updateMatrixWorld(true);
    this.gpsMarkerGroup.getWorldPosition(_v1); // GPS marker world position
    _v2.copy(_v1).sub(earthNode.orbitGroup.position).normalize(); // Local zenith at GPS
    _v3.copy(earthState.positionAU).negate().normalize(); // True geocentric direction to Sun

    const sunAltDot = _v2.dot(_v3);
    const isNight = sunAltDot < -0.05;
    this.lastIsNightAtGps = isNight;

    const visibleList: CelestialBodyId[] = [];

    for (const entry of this.nakedEyeLines) {
      const pState = planets[entry.id];
      if (!isNight || !pState) {
        entry.line.visible = false;
        continue;
      }

      _v4.copy(pState.positionAU).sub(earthState.positionAU).normalize();
      const planetAltDot = _v2.dot(_v4);
      const elongationDot = _v4.dot(_v3);

      // Visible above local horizon (~1.7°) and clear of solar glare (~8.8°)
      if (planetAltDot > 0.03 && elongationDot < 0.988) {
        const posAttr = entry.line.geometry.getAttribute('position') as THREE.BufferAttribute;
        posAttr.setXYZ(0, _v1.x, _v1.y, _v1.z);
        posAttr.setXYZ(1, pState.positionScene.x, pState.positionScene.y, pState.positionScene.z);
        posAttr.needsUpdate = true;
        entry.line.visible = true;
        visibleList.push(entry.id);
      } else {
        entry.line.visible = false;
      }
    }

    this.lastVisiblePlanetsFromGps = visibleList;
  }

  private clearGroupChildren(group: THREE.Group) {
    while (group.children.length > 0) {
      const child = group.children[0];
      if ((child as THREE.Mesh | THREE.Line).geometry) {
        (child as THREE.Mesh | THREE.Line).geometry.dispose();
      }
      const mat = (child as THREE.Mesh | THREE.Line).material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
      group.remove(child);
    }
  }

  private rebuildEarthSeasons(year: number) {
    this.lastSeasonsYear = year;
    this.clearGroupChildren(this.earthSeasonsGroup);
    this.seasonAnchors = [];

    const earthElements = CELESTIAL_BODIES.earth.elements;
    if (!earthElements) return;

    const south = this.isSouthernHemisphere;

    // Approximate astronomical season boundaries for the given year
    const decPrev = Date.UTC(year - 1, 11, 21, 12, 0, 0);
    const marEq = Date.UTC(year, 2, 20, 12, 0, 0);
    const junSol = Date.UTC(year, 5, 21, 12, 0, 0);
    const sepEq = Date.UTC(year, 8, 22, 12, 0, 0);
    const decSol = Date.UTC(year, 11, 21, 12, 0, 0);

    const seasons: Array<{
      key: string;
      name: string;
      range: string;
      startMs: number;
      endMs: number;
      color: string;
      boundLabel: string;
    }> = [
      {
        key: 'season-1',
        name: south ? 'Verão' : 'Inverno',
        range: '21 Dez – 20 Mar',
        startMs: decPrev,
        endMs: marEq,
        color: south ? '#F59E0B' : '#60A5FA',
        boundLabel: '20 Mar',
      },
      {
        key: 'season-2',
        name: south ? 'Outono' : 'Primavera',
        range: '20 Mar – 21 Jun',
        startMs: marEq,
        endMs: junSol,
        color: south ? '#FB923C' : '#34D399',
        boundLabel: '21 Jun',
      },
      {
        key: 'season-3',
        name: south ? 'Inverno' : 'Verão',
        range: '21 Jun – 22 Set',
        startMs: junSol,
        endMs: sepEq,
        color: south ? '#60A5FA' : '#F59E0B',
        boundLabel: '22 Set',
      },
      {
        key: 'season-4',
        name: south ? 'Primavera' : 'Outono',
        range: '22 Set – 21 Dez',
        startMs: sepEq,
        endMs: decSol,
        color: south ? '#34D399' : '#FB923C',
        boundLabel: '21 Dez',
      },
    ];

    const arcSteps = 44;
    for (const s of seasons) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= arcSteps; i++) {
        const ms = s.startMs + ((s.endMs - s.startMs) * i) / arcSteps;
        const res = computeKeplerPosition(earthElements, dateToJulianDate(new Date(ms)));
        // Lift slightly above base orbit line to keep seasonal tint crisp
        pts.push(res.posScene.clone().multiplyScalar(1.006));
      }

      const arcGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const arcMat = new THREE.LineBasicMaterial({
        color: new THREE.Color(s.color),
        transparent: true,
        opacity: 0.62,
      });
      this.earthSeasonsGroup.add(new THREE.Line(arcGeo, arcMat));

      // Midpoint anchor for clean season label
      const midPt = pts[Math.floor(arcSteps / 2)].clone().multiplyScalar(1.06);
      this.seasonAnchors.push({
        key: s.key,
        text: s.name,
        subtext: s.range,
        color: s.color,
        pos: midPt,
      });

      // Boundary tick mark at the end of this season (exact start of next)
      const endPos = pts[pts.length - 1];
      const radialDir = endPos.clone().normalize();
      const tickGeo = new THREE.BufferGeometry().setFromPoints([
        endPos.clone().addScaledVector(radialDir, -0.42),
        endPos.clone().addScaledVector(radialDir, 0.42),
      ]);
      const tickMat = new THREE.LineBasicMaterial({
        color: new THREE.Color(s.color),
        transparent: true,
        opacity: 0.72,
      });
      this.earthSeasonsGroup.add(new THREE.Line(tickGeo, tickMat));

      const dotGeo = new THREE.SphereGeometry(0.085, 10, 10);
      const dotMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(s.color),
        transparent: true,
        opacity: 0.85,
      });
      const dot = new THREE.Mesh(dotGeo, dotMat);
      dot.position.copy(endPos);
      this.earthSeasonsGroup.add(dot);
    }

    // Jan 1st — Start of a new orbital cycle around the Sun
    const jan1Ms = Date.UTC(year, 0, 1, 0, 0, 0);
    const jan1Res = computeKeplerPosition(earthElements, dateToJulianDate(new Date(jan1Ms)));
    const jan1Pos = jan1Res.posScene.clone().multiplyScalar(1.006);
    const jan1Dir = jan1Pos.clone().normalize();

    const nyTickGeo = new THREE.BufferGeometry().setFromPoints([
      jan1Pos.clone().addScaledVector(jan1Dir, -0.78),
      jan1Pos.clone().addScaledVector(jan1Dir, 0.78),
    ]);
    const nyTickMat = new THREE.LineBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.95,
    });
    this.earthSeasonsGroup.add(new THREE.Line(nyTickGeo, nyTickMat));

    const nyDotGeo = new THREE.SphereGeometry(0.145, 14, 14);
    const nyDotMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    const nyDot = new THREE.Mesh(nyDotGeo, nyDotMat);
    nyDot.position.copy(jan1Pos);
    this.earthSeasonsGroup.add(nyDot);

    const nyRingGeo = new THREE.RingGeometry(0.22, 0.30, 24);
    nyRingGeo.rotateX(-Math.PI / 2);
    const nyRingMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.75,
    });
    const nyRing = new THREE.Mesh(nyRingGeo, nyRingMat);
    nyRing.position.copy(jan1Pos);
    this.earthSeasonsGroup.add(nyRing);

    this.seasonAnchors.push({
      key: 'jan-1',
      text: `01 Jan · Novo Ciclo`,
      subtext: `Início ${year}`,
      color: '#FDE047',
      pos: jan1Pos.clone().addScaledVector(jan1Dir, 0.95),
      isNewYear: true,
    });

    this.earthSeasonsGroup.visible = this.showEarthSeasons && this.showOrbits;
  }

  private rebuildAlignmentLines(
    alignments: AlignmentPair[],
    planets: Record<string, PlanetState>
  ) {
    while (this.alignmentLinesGroup.children.length > 0) {
      const child = this.alignmentLinesGroup.children[0] as THREE.Line;
      child.geometry.dispose();
      (child.material as THREE.Material).dispose();
      this.alignmentLinesGroup.remove(child);
    }

    for (const pair of alignments.slice(0, 6)) {
      const pA = planets[pair.a]?.positionScene;
      const pB = planets[pair.b]?.positionScene;
      if (!pA || !pB) continue;
      const geo = new THREE.BufferGeometry().setFromPoints([pA, pB]);
      const mat = new THREE.LineDashedMaterial({
        color: pair.type === 'conjunction' ? 0x22d3ee : 0xf59e0b,
        dashSize: 0.9,
        gapSize: 0.55,
        transparent: true,
        opacity: 0.58,
      });
      const line = new THREE.Line(geo, mat);
      line.computeLineDistances();
      this.alignmentLinesGroup.add(line);
    }
  }

  private emitLabels() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;

    if (this.showLabels) {
      const labels: ScreenLabel[] = [];
      const checkList: CelestialBodyId[] =
        this.viewMode === 'earth-moon' ? ['earth', 'moon'] : ['sun', ...PLANET_IDS];

      for (const id of checkList) {
        const data = CELESTIAL_BODIES[id];
        this.getBodyWorldPosition(id, _v1);
        _v1.y += data.visualRadius + (id === 'moon' ? 0.35 : 0.6);
        _proj.copy(_v1).project(this.camera);
        const visible = _proj.z >= -1 && _proj.z <= 1;
        const x = ((_proj.x + 1) / 2) * w;
        const y = ((-_proj.y + 1) / 2) * h;
        labels.push({
          id,
          name: data.name,
          x,
          y,
          visible: visible && x > 12 && x < w - 12 && y > 36 && y < h - 36,
          color: data.color,
        });
      }

      this.callbacks.onLabelsUpdate(labels);
    }

    // Project Earth seasonal intervals & Jan 1st marker labels when visible
    const showSeasonsInView =
      this.showEarthSeasons &&
      this.showOrbits &&
      this.viewMode !== 'earth-moon' &&
      this.viewMode !== 'planet-closeup';

    if (!showSeasonsInView) {
      this.callbacks.onSeasonLabelsUpdate([]);
      return;
    }

    const sLabels: SeasonMarkerLabel[] = [];
    for (const anchor of this.seasonAnchors) {
      _proj.copy(anchor.pos).project(this.camera);
      const visible = _proj.z >= -1 && _proj.z <= 1;
      const x = ((_proj.x + 1) / 2) * w;
      const y = ((-_proj.y + 1) / 2) * h;
      sLabels.push({
        key: anchor.key,
        text: anchor.text,
        subtext: anchor.subtext,
        x,
        y,
        visible: visible && x > 18 && x < w - 18 && y > 52 && y < h - 52,
        color: anchor.color,
        isNewYear: anchor.isNewYear,
      });
    }
    this.callbacks.onSeasonLabelsUpdate(sLabels);
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;

    const now = performance.now();
    const dtSec = Math.min((now - this.lastFrameTs) / 1000, 0.1);
    this.lastFrameTs = now;
    this.elapsedRealSec += dtSec;

    // Advance simulation clock
    if (!this.isPaused) {
      this.simTimeMs += dtSec * 1000 * this.speedMultiplier;
    }

    const simDate = new Date(this.simTimeMs);
    const snap = this.updateAstronomicalPositions(simDate, false);

    // Update animated shaders
    this.sunMaterial.uniforms.uTime.value = this.elapsedRealSec;
    for (const id of PLANET_IDS) {
      const node = this.planetNodes[id];
      if (node?.material.uniforms.uTime) {
        node.material.uniforms.uTime.value = this.elapsedRealSec;
      }
    }

    // Pulse GPS surface ring gently in 3D space
    const pulse = 1 + 0.35 * Math.sin(this.elapsedRealSec * 3.2);
    this.gpsPulseRing.scale.set(pulse, 1, pulse);

    // Follow moving planet when in Earth-Moon or planet-closeup mode
    if (this.viewMode === 'earth-moon') {
      const earthPos = this.planetNodes.earth!.orbitGroup.position;
      if (!this.transitionActive) {
        _v2.copy(earthPos).sub(this.lastTrackedTarget);
        this.controls.target.add(_v2);
        this.camera.position.add(_v2);
      } else {
        _v2.copy(earthPos).sub(this.lastTrackedTarget);
        this.targetLookAt.copy(earthPos);
        this.targetCamPos.add(_v2);
      }
      this.lastTrackedTarget.copy(earthPos);
    } else if (this.viewMode === 'planet-closeup' && this.selectedBody) {
      this.getBodyWorldPosition(this.selectedBody, _v1);
      if (!this.transitionActive) {
        _v2.copy(_v1).sub(this.lastTrackedTarget);
        this.controls.target.add(_v2);
        this.camera.position.add(_v2);
      } else {
        _v2.copy(_v1).sub(this.lastTrackedTarget);
        this.targetLookAt.copy(_v1);
        this.targetCamPos.add(_v2);
      }
      this.lastTrackedTarget.copy(_v1);
    }

    // Exponential damping for camera presets
    if (this.transitionActive) {
      const alpha = 1 - Math.exp(-5.5 * dtSec);
      this.camera.position.lerp(this.targetCamPos, alpha);
      this.controls.target.lerp(this.targetLookAt, alpha);
      if (
        this.camera.position.distanceToSquared(this.targetCamPos) < 0.004 &&
        this.controls.target.distanceToSquared(this.targetLookAt) < 0.004
      ) {
        this.transitionActive = false;
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);

    // Emit HUD state at ~15Hz so React UI stays crisp without starving frame budget
    if (now - this.lastUiEmitTs > 66) {
      this.lastUiEmitTs = now;
      this.callbacks.onSnapshot({
        date: simDate,
        planets: snap.planets,
        moon: snap.moon,
        alignments: snap.alignments,
        isNightAtGps: this.lastIsNightAtGps,
        visiblePlanetsFromGps: this.lastVisiblePlanetsFromGps,
      });
      this.emitLabels();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private handleResize = () => {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  };

  private handlePointerDown = (e: PointerEvent) => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY, time: performance.now() };
  };

  private handlePointerUp = (e: PointerEvent) => {
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    const dt = performance.now() - this.pointerDownPos.time;
    if (dx * dx + dy * dy > 64 || dt > 360) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerVec.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerVec.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerVec, this.camera);
    const hits = this.raycaster.intersectObjects(this.clickableMeshes, false);
    if (hits.length > 0) {
      const bodyId = hits[0].object.userData.bodyId as CelestialBodyId;
      if (bodyId) {
        this.selectBody(bodyId);
        this.callbacks.onSelectBody(bodyId);
      }
    }
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onContextLost(true);
  };

  private handleContextRestored = () => {
    this.callbacks.onContextLost(false);
  };

  private bindEvents() {
    window.addEventListener('resize', this.handleResize);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.controls.dispose();
    this.clearGroupChildren(this.earthSeasonsGroup);
    this.clearGroupChildren(this.alignmentLinesGroup);
    this.disposableGeometries.forEach((g) => g.dispose());
    this.disposableMaterials.forEach((m) => m.dispose());
    this.disposableTextures.forEach((t) => t.dispose());
    this.renderer.dispose();

    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
