import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BUILDING_PHOTOS } from '../data/seedData';
import {
  BUILDING_HOTSPOTS,
  BuildingHotspotInfo,
  FloorOccupancySummary,
  getFloorOccupancySummary,
  HotspotId,
} from '../data/buildingInteractiveData';
import { FloorItem, SuiteItem } from '../types';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Building2,
  Camera,
  CheckCircle2,
  Clock,
  Dumbbell,
  ExternalLink,
  FileText,
  Lock,
  MapPin,
  Moon,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';

interface PacificBuilding3DProps {
  floors: FloorItem[];
  suites: SuiteItem[];
  selectedFloorNumber: number | null;
  onSelectFloor: (floorNumber: number) => void;
  isDarkMode: boolean;
  onToggleDarkMode?: () => void;
  onInspectFloorSuites?: (floorNumber: number) => void;
  onInquireSuite?: (suiteLabel: string) => void;
  onOpenPortalTab?: (portalTab: string) => void;
}

type ElevatorFloorCode = number; // 0 = Basement (Gym/Bike), 1..10 = Floors, 11 = Roof Garden

const _projVec = new THREE.Vector3();
const _targetCamPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

/**
 * Generates high-detail architectural canvas textures matching Building3d_507eee54.png:
 * - Light warm gray-taupe rusticated ashlar stone for ground/lower levels
 * - Buff-gray brick masonry with crisp dark slate recessed windows (22 bays long x 9 bays wide)
 * - Ground floor: 7 wide storefront bays (long) / 3 bays (short) with warm interior clerestory glow
 */
function createPacificFacadeTexture(
  kind: 'ground' | 'podium' | 'brick',
  bays: number,
  night: boolean,
  maxAnisotropy: number,
  floorSeed: number
): THREE.CanvasTexture {
  const width = bays >= 18 ? 1024 : 512;
  const height = kind === 'ground' ? 192 : 128;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Base wall color sampled from Building3d_507eee54.png
  if (kind === 'ground' || kind === 'podium') {
    ctx.fillStyle = night ? '#5A554E' : '#C3BAAC';
  } else {
    ctx.fillStyle = night ? '#565047' : '#BCB3A4';
  }
  ctx.fillRect(0, 0, width, height);

  // Rusticated limestone ashlar courses on ground & lower floors
  if (kind === 'ground' || kind === 'podium') {
    ctx.strokeStyle = night ? 'rgba(18, 20, 26, 0.45)' : 'rgba(84, 76, 65, 0.34)';
    ctx.lineWidth = 1.5;
    const stepY = kind === 'ground' ? 22 : 18;
    for (let y = stepY; y < height; y += stepY) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  } else {
    // Subtle historic brick fleck & mortar courses
    ctx.fillStyle = night ? 'rgba(20, 22, 26, 0.22)' : 'rgba(105, 95, 82, 0.14)';
    for (let i = 0; i < (bays >= 18 ? 1100 : 550); i += 1) {
      const rx = (i * 89 + floorSeed * 31) % width;
      const ry = (i * 43 + floorSeed * 17) % height;
      ctx.fillRect(rx, ry, 5, 2);
    }
    ctx.strokeStyle = night ? 'rgba(20, 22, 26, 0.32)' : 'rgba(90, 82, 71, 0.2)';
    ctx.lineWidth = 1;
    for (let y = 16; y < height; y += 16) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  }

  const bayW = width / bays;
  for (let i = 0; i < bays; i += 1) {
    // Vertical stone joint/pilaster line between bays
    ctx.strokeStyle = night ? 'rgba(18, 20, 26, 0.45)' : 'rgba(92, 84, 72, 0.32)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(i * bayW, 0);
    ctx.lineTo(i * bayW, height);
    ctx.stroke();

    if (kind === 'ground') {
      const padX = bayW * 0.1;
      const wx = i * bayW + padX;
      const ww = bayW - padX * 2;
      const topY = 26;
      const transomH = 44;
      const lowerY = topY + transomH + 6;
      const lowerH = height - lowerY - 10;

      // Dark bronze storefront frame
      ctx.fillStyle = '#2B2520';
      ctx.fillRect(wx - 3, topY - 3, ww + 6, height - topY - 4);

      // Warm timber/amber interior clerestory visible in Building3d_507eee54.png
      const transomGrad = ctx.createLinearGradient(wx, topY, wx, topY + transomH);
      transomGrad.addColorStop(0, night ? '#D99E54' : '#735B44');
      transomGrad.addColorStop(1, night ? '#8F5F2B' : '#584635');
      ctx.fillStyle = transomGrad;
      ctx.fillRect(wx, topY, ww, transomH);

      // Street-level display glass
      const shopGrad = ctx.createLinearGradient(wx, lowerY, wx, lowerY + lowerH);
      if (night) {
        shopGrad.addColorStop(0, '#F0BE73');
        shopGrad.addColorStop(1, '#6C4B24');
      } else {
        shopGrad.addColorStop(0, '#5E666E');
        shopGrad.addColorStop(0.55, '#464E56');
        shopGrad.addColorStop(1, '#32383F');
      }
      ctx.fillStyle = shopGrad;
      ctx.fillRect(wx, lowerY, ww, lowerH);

      // Mullion dividers
      ctx.fillStyle = '#24201C';
      ctx.fillRect(wx + ww * 0.33, lowerY, 2, lowerH);
      ctx.fillRect(wx + ww * 0.66, lowerY, 2, lowerH);
      ctx.fillRect(wx, topY + transomH, ww, 5);
    } else {
      // Rhythmic 22x9 recessed vertical office windows matching Building3d_507eee54.png
      const padX = bayW * 0.21;
      const wx = i * bayW + padX;
      const ww = bayW - padX * 2;
      const wy = 20;
      const wh = height - 40;

      // Shadowed stone jamb & sill
      ctx.fillStyle = night ? '#26231F' : '#857C6F';
      ctx.fillRect(wx - 2, wy - 2, ww + 4, wh + 5);

      // Window glass
      const lit = night && ((i * 7 + floorSeed * 5) % 4 !== 0);
      const grad = ctx.createLinearGradient(wx, wy, wx, wy + wh);
      if (lit) {
        grad.addColorStop(0, '#F4C87E');
        grad.addColorStop(1, '#B67B35');
      } else if (night) {
        grad.addColorStop(0, '#222831');
        grad.addColorStop(1, '#141920');
      } else {
        grad.addColorStop(0, '#5A6169');
        grad.addColorStop(0.5, '#474D54');
        grad.addColorStop(1, '#3A3F46');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(wx, wy, ww, wh);

      // Classic double-hung sash transom bar
      ctx.fillStyle = night ? '#1E222A' : '#353940';
      ctx.fillRect(wx, wy + wh * 0.48, ww, 2);

      // Projecting stone sill highlight at base of window
      ctx.fillStyle = night ? '#6F685D' : '#D5CDC0';
      ctx.fillRect(wx - 2, wy + wh + 1, ww + 4, 3);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export const PacificBuilding3D: React.FC<PacificBuilding3DProps> = ({
  floors,
  suites,
  selectedFloorNumber,
  onSelectFloor,
  isDarkMode,
  onToggleDarkMode,
  onInspectFloorSuites,
  onInquireSuite,
  onOpenPortalTab,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const hotspotDomRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const [hoveredFloor, setHoveredFloor] = useState<number | null>(null);
  const [webglFallback, setWebglFallback] = useState(false);

  // Elevator state
  const [elevatorFloor, setElevatorFloor] = useState<ElevatorFloorCode>(1);
  const [targetElevatorFloor, setTargetElevatorFloor] = useState<ElevatorFloorCode | null>(null);
  const [isRiding, setIsRiding] = useState(false);
  const [accessDeniedState, setAccessDeniedState] = useState<{
    floorNumber: number;
    code: string;
    name: string;
    tenants: string[];
  } | null>(null);
  const [arrivalCardFloor, setArrivalCardFloor] = useState<ElevatorFloorCode | null>(null);
  const [activeHotspot, setActiveHotspot] = useState<BuildingHotspotInfo | null>(null);
  const [hotspotGalleryIdx, setHotspotGalleryIdx] = useState(0);

  const selectedRef = useRef<number | null>(selectedFloorNumber);
  const hoveredRef = useRef<number | null>(hoveredFloor);
  const elevatorFloorRef = useRef<number>(elevatorFloor);
  const deniedFloorRef = useRef<number | null>(null);
  const lightingRef = useRef<'day' | 'night'>(isDarkMode ? 'night' : 'day');

  const floorInteractionRef = useRef<(fn: number) => void>(() => {});

  const sceneControllerRef = useRef<{
    requestRender: () => void;
    focusFloor: (floorNumber: number) => void;
    resetView: () => void;
    updateLighting: (mode: 'day' | 'night') => void;
    updateSelectionVisuals: () => void;
  } | null>(null);

  // Build occupancy summary lookup across all floors (1..11)
  const occupancyByFloor = useMemo(() => {
    const map: Record<number, FloorOccupancySummary> = {};
    for (const fl of floors) {
      const summary = getFloorOccupancySummary(fl.floorNumber, floors, suites);
      if (summary) map[fl.floorNumber] = summary;
    }
    return map;
  }, [floors, suites]);

  const occupancyByFloorRef = useRef(occupancyByFloor);
  occupancyByFloorRef.current = occupancyByFloor;

  // Handle clicking a floor (either on the 3D building OR on the elevator button bank)
  const handleSelectOrRideToFloor = useCallback(
    (floorNumber: number) => {
      setAccessDeniedState(null);
      setActiveHotspot(null);

      // Basement (0) = Gym & Bike Room amenity ride
      if (floorNumber === 0) {
        onSelectFloor(1);
        setTargetElevatorFloor(0);
        setIsRiding(true);
        setArrivalCardFloor(null);
        return;
      }

      const summary = occupancyByFloorRef.current[floorNumber];
      if (summary && summary.isRestrictedTenantOnly) {
        // Trigger ACCESS DENIED on occupied tenant-only floors!
        deniedFloorRef.current = floorNumber;
        sceneControllerRef.current?.updateSelectionVisuals();
        sceneControllerRef.current?.requestRender();
        setAccessDeniedState({
          floorNumber,
          code: summary.floor.code,
          name: summary.floor.name,
          tenants: summary.tenantNames,
        });
        setArrivalCardFloor(null);
        setIsRiding(false);
        setTargetElevatorFloor(null);
        return;
      }

      deniedFloorRef.current = null;
      onSelectFloor(floorNumber);
      setTargetElevatorFloor(floorNumber);
      setArrivalCardFloor(null);
      setIsRiding(true);
      sceneControllerRef.current?.focusFloor(floorNumber);
    },
    [onSelectFloor]
  );

  floorInteractionRef.current = handleSelectOrRideToFloor;

  // Step-by-step animated elevator ride effect
  useEffect(() => {
    if (!isRiding || targetElevatorFloor === null) return;

    if (elevatorFloor === targetElevatorFloor) {
      setIsRiding(false);
      setArrivalCardFloor(targetElevatorFloor);
      setTargetElevatorFloor(null);
      return;
    }

    const stepTimer = window.setTimeout(() => {
      setElevatorFloor((prev) =>
        prev < targetElevatorFloor ? prev + 1 : prev - 1
      );
    }, 125);

    return () => window.clearTimeout(stepTimer);
  }, [isRiding, elevatorFloor, targetElevatorFloor]);

  // Keep 3D elevator beacon & outlines synced
  useEffect(() => {
    elevatorFloorRef.current = elevatorFloor;
    sceneControllerRef.current?.requestRender();
  }, [elevatorFloor]);

  useEffect(() => {
    selectedRef.current = selectedFloorNumber;
    sceneControllerRef.current?.updateSelectionVisuals();
    sceneControllerRef.current?.requestRender();
  }, [selectedFloorNumber]);

  useEffect(() => {
    hoveredRef.current = hoveredFloor;
    sceneControllerRef.current?.updateSelectionVisuals();
    sceneControllerRef.current?.requestRender();
  }, [hoveredFloor]);

  useEffect(() => {
    const mode = isDarkMode ? 'night' : 'day';
    lightingRef.current = mode;
    sceneControllerRef.current?.updateLighting(mode);
    sceneControllerRef.current?.requestRender();
  }, [isDarkMode]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFallback(true);
      return;
    }

    const width = container.clientWidth || 860;
    const height = container.clientHeight || 580;
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvasEl = renderer.domElement;
    canvasEl.style.display = 'block';
    canvasEl.style.width = '100%';
    canvasEl.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(canvasEl);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFallback(true);
    };
    const handleContextRestored = () => {
      setWebglFallback(false);
    };
    canvasEl.addEventListener('webglcontextlost', handleContextLost);
    canvasEl.addEventListener('webglcontextrestored', handleContextRestored);

    const scene = new THREE.Scene();
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    scene.environment = pmremGenerator.fromScene(roomEnv, 0.04).texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // Exact perspective framing matching Building3d_507eee54.png (low-angle SW 6th & Yamhill corner view)
    const camera = new THREE.PerspectiveCamera(37, width / height, 0.1, 220);
    const INITIAL_CAM = new THREE.Vector3(-14.2, 6.2, 16.4);
    const INITIAL_LOOK = new THREE.Vector3(0.4, 3.6, 0);
    camera.position.copy(INITIAL_CAM);

    const controls = new OrbitControls(camera, canvasEl);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.065;
    controls.maxPolarAngle = Math.PI / 2 - 0.025;
    controls.minPolarAngle = 0.18;
    controls.minDistance = 10;
    controls.maxDistance = 36;
    controls.target.copy(INITIAL_LOOK);

    // Three-point studio daylight / evening rig
    const hemiLight = new THREE.HemisphereLight(0xeef3fa, 0x776d61, 0.95);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4e6, 1.85);
    keyLight.position.set(16, 28, 19);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -18;
    keyLight.shadow.camera.right = 18;
    keyLight.shadow.camera.top = 18;
    keyLight.shadow.camera.bottom = -16;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xa4c0e8, 0.65);
    rimLight.position.set(-18, 12, -14);
    scene.add(rimLight);

    // Clean ground plane & subtle sidewalk plinth
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0xf4f5f7,
      roughness: 0.95,
      metalness: 0.0,
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(110, 110), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const sidewalk = new THREE.Mesh(
      new THREE.BoxGeometry(16.8, 0.12, 10.0),
      new THREE.MeshStandardMaterial({ color: 0xc9c3b8, roughness: 0.88 })
    );
    sidewalk.position.set(0, 0.06, 0.35);
    sidewalk.receiveShadow = true;
    scene.add(sidewalk);

    // SW Yamhill MAX Light Rail tracks & stylized MAX train (matching Building3d_507eee54.png right corner)
    const transitGroup = new THREE.Group();
    const asphaltStrip = new THREE.Mesh(
      new THREE.BoxGeometry(34, 0.03, 2.5),
      new THREE.MeshStandardMaterial({ color: 0x3f434c, roughness: 0.9 })
    );
    asphaltStrip.position.set(0, 0.015, 5.95);
    const railMat = new THREE.MeshStandardMaterial({
      color: 0x737b8c,
      metalness: 0.85,
      roughness: 0.3,
    });
    const rail1 = new THREE.Mesh(new THREE.BoxGeometry(34, 0.04, 0.07), railMat);
    rail1.position.set(0, 0.035, 5.55);
    const rail2 = new THREE.Mesh(new THREE.BoxGeometry(34, 0.04, 0.07), railMat);
    rail2.position.set(0, 0.035, 6.35);
    transitGroup.add(asphaltStrip, rail1, rail2);

    // Stylized TriMet MAX Train on East end of Yamhill facade (like Building3d.png!)
    const maxBody = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 0.92, 0.82),
      new THREE.MeshStandardMaterial({ color: 0xf4f6f9, roughness: 0.35, metalness: 0.15 })
    );
    maxBody.position.set(10.8, 0.56, 5.95);
    maxBody.castShadow = true;
    const maxStripe = new THREE.Mesh(
      new THREE.BoxGeometry(4.42, 0.24, 0.84),
      new THREE.MeshStandardMaterial({ color: 0x1e5aa8, roughness: 0.4 })
    );
    maxStripe.position.set(10.8, 0.42, 5.95);
    const maxCabGlass = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.56, 0.72),
      new THREE.MeshStandardMaterial({ color: 0x19212c, roughness: 0.15, metalness: 0.5 })
    );
    maxCabGlass.position.set(8.62, 0.65, 5.95);
    transitGroup.add(maxBody, maxStripe, maxCabGlass);
    scene.add(transitGroup);

    // Contact shadow plane
    const contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(17.5, 10.6),
      new THREE.MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.18,
        depthWrite: false,
      })
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.025;
    scene.add(contactShadow);

    // Building dimensions faithful to Building3d_507eee54.png (~22 bays x 9 bays, 10 stories)
    const widthX = 14.0;
    const depthZ = 7.4;
    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    const disposableTextures: THREE.CanvasTexture[] = [];
    const buildMatArray = (
      kind: 'ground' | 'podium' | 'brick',
      night: boolean,
      seed: number
    ): THREE.MeshStandardMaterial[] => {
      const texLong = createPacificFacadeTexture(kind, kind === 'ground' ? 7 : 22, night, maxAniso, seed);
      const texShort = createPacificFacadeTexture(kind, kind === 'ground' ? 3 : 9, night, maxAniso, seed + 11);
      disposableTextures.push(texLong, texShort);

      const matShort = new THREE.MeshStandardMaterial({
        map: texShort,
        roughness: kind === 'brick' ? 0.76 : 0.6,
        metalness: 0.04,
      });
      const matLong = new THREE.MeshStandardMaterial({
        map: texLong,
        roughness: kind === 'brick' ? 0.76 : 0.6,
        metalness: 0.04,
      });
      const matCap = new THREE.MeshStandardMaterial({
        color: night ? 0x3b3732 : 0xb5ac9d,
        roughness: 0.85,
      });
      return [matShort, matShort, matCap, matCap, matLong, matLong];
    };

    const buildingGroup = new THREE.Group();
    scene.add(buildingGroup);

    const floorGroups: {
      floorNumber: number;
      group: THREE.Group;
      baseY: number;
      centerY: number;
      floorH: number;
      kind: 'ground' | 'podium' | 'brick';
      dayMats: THREE.MeshStandardMaterial[];
      nightMats: THREE.MeshStandardMaterial[];
      bodyMesh: THREE.Mesh;
      outlineMesh: THREE.Mesh;
    }[] = [];
    const raycastTargets: THREE.Mesh[] = [];

    const bronzeMat = new THREE.MeshStandardMaterial({
      color: 0x3f3328,
      metalness: 0.72,
      roughness: 0.32,
    });
    const brassLanternMat = new THREE.MeshStandardMaterial({
      color: 0xffd782,
      emissive: 0xffb347,
      emissiveIntensity: 1.1,
      roughness: 0.25,
    });
    const stoneTrimMat = new THREE.MeshStandardMaterial({
      color: 0xc2b9aa,
      roughness: 0.7,
    });
    const tileTerracottaMat = new THREE.MeshStandardMaterial({
      color: 0x9c4f3b,
      roughness: 0.75,
    });
    const trellisGreenMat = new THREE.MeshStandardMaterial({
      color: 0x2e4a37,
      roughness: 0.68,
    });

    let cursorY = 0.12;
    for (let f = 1; f <= 11; f += 1) {
      const floorH = f === 1 ? 1.18 : f === 11 ? 0.72 : 0.62;
      const floorGroup = new THREE.Group();
      floorGroup.position.y = cursorY;

      const kind: 'ground' | 'podium' | 'brick' =
        f === 1 ? 'ground' : f <= 3 ? 'podium' : 'brick';

      const bodyW = f === 11 ? widthX - 0.8 : widthX;
      const bodyD = f === 11 ? depthZ - 0.8 : depthZ;

      const dayMats = buildMatArray(kind, false, f);
      const nightMats = buildMatArray(kind, true, f);

      const bodyGeo = new THREE.BoxGeometry(bodyW, floorH - 0.025, bodyD);
      const bodyMesh = new THREE.Mesh(bodyGeo, dayMats);
      bodyMesh.position.y = floorH / 2;
      bodyMesh.castShadow = true;
      bodyMesh.receiveShadow = true;
      bodyMesh.layers.enable(1);
      bodyMesh.userData.floorNumber = f;
      floorGroup.add(bodyMesh);
      raycastTargets.push(bodyMesh);

      // Subtle architectural belt course
      const belt = new THREE.Mesh(
        new THREE.BoxGeometry(bodyW + 0.06, 0.04, bodyD + 0.06),
        stoneTrimMat
      );
      belt.position.y = floorH - 0.015;
      floorGroup.add(belt);

      // Floor selection / hover highlight wireframe shell
      const outlineGeo = new THREE.BoxGeometry(bodyW + 0.14, floorH + 0.02, bodyD + 0.14);
      const outlineMat = new THREE.MeshBasicMaterial({
        color: 0x2563eb,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const outlineMesh = new THREE.Mesh(outlineGeo, outlineMat);
      outlineMesh.position.y = floorH / 2;
      floorGroup.add(outlineMesh);

      // Signature 520 SW Yamhill Arched Fanlight Entry & Twin Brass Lanterns on Ground Floor
      // Placed ~65% right along the long Yamhill facade matching Building3d_507eee54.png!
      if (f === 1) {
        const entryX = 2.05;
        const entryZ = depthZ / 2 + 0.04;

        const archSurround = new THREE.Mesh(
          new THREE.BoxGeometry(1.52, 1.15, 0.14),
          stoneTrimMat
        );
        archSurround.position.set(entryX, 0.58, entryZ);
        floorGroup.add(archSurround);

        // Dark bronze doorway & mullion frame
        const doorFrame = new THREE.Mesh(
          new THREE.BoxGeometry(1.16, 0.92, 0.17),
          bronzeMat
        );
        doorFrame.position.set(entryX, 0.46, entryZ + 0.01);
        floorGroup.add(doorFrame);

        // Warm lit lobby interior visible through glass doors
        const doorGlass = new THREE.Mesh(
          new THREE.BoxGeometry(0.96, 0.72, 0.19),
          new THREE.MeshPhysicalMaterial({
            color: 0xffe4b3,
            emissive: 0xd99b43,
            emissiveIntensity: 0.48,
            roughness: 0.18,
          })
        );
        doorGlass.position.set(entryX, 0.39, entryZ + 0.015);
        floorGroup.add(doorGlass);

        // Semicircular Arched Fanlight Transom above the 520 doors
        const fanGeo = new THREE.CylinderGeometry(
          0.56,
          0.56,
          0.16,
          24,
          1,
          false,
          0,
          Math.PI
        );
        const fanMesh = new THREE.Mesh(
          fanGeo,
          new THREE.MeshStandardMaterial({
            color: 0x2f3842,
            emissive: 0x5c4627,
            emissiveIntensity: 0.35,
            roughness: 0.25,
          })
        );
        fanMesh.rotation.z = Math.PI / 2;
        fanMesh.rotation.y = Math.PI / 2;
        fanMesh.position.set(entryX, 0.9, entryZ + 0.02);
        floorGroup.add(fanMesh);

        // Twin glowing warm brass lanterns flanking the 520 entry
        const lanternL = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.22, 0.11), brassLanternMat);
        lanternL.position.set(entryX - 0.82, 0.72, entryZ + 0.08);
        const lanternR = lanternL.clone();
        lanternR.position.set(entryX + 0.82, 0.72, entryZ + 0.08);
        floorGroup.add(lanternL, lanternR);
      }

      // 10th Floor Italianate Stone Cornice Rim
      if (f === 10) {
        const cornice = new THREE.Mesh(
          new THREE.BoxGeometry(widthX + 0.34, 0.13, depthZ + 0.34),
          stoneTrimMat
        );
        cornice.position.y = floorH + 0.04;
        floorGroup.add(cornice);
      }

      // Level 11 Roof Garden Courtyard (Red Quarry Tile + Hunter Green Lattice + Attic Wings)
      if (f === 11) {
        const roofDeck = new THREE.Mesh(
          new THREE.BoxGeometry(widthX - 0.35, 0.07, depthZ - 0.35),
          tileTerracottaMat
        );
        roofDeck.position.y = 0.04;
        floorGroup.add(roofDeck);

        // Recessed historic A.E. Doyle attic pavilions framing the courtyard
        const wingL = new THREE.Mesh(
          new THREE.BoxGeometry(2.6, 0.52, bodyD - 0.5),
          dayMats
        );
        wingL.position.set(-4.8, 0.28, 0);
        const wingR = wingL.clone();
        wingR.position.set(4.8, 0.28, 0);
        floorGroup.add(wingL, wingR);

        // Hunter-green roof garden wooden pergola trellis
        const pergola = new THREE.Mesh(
          new THREE.BoxGeometry(4.4, 0.08, 2.2),
          trellisGreenMat
        );
        pergola.position.set(0, 0.58, 0.4);
        floorGroup.add(pergola);

        const greeneryMat = new THREE.MeshStandardMaterial({
          color: 0x3b6e47,
          roughness: 0.85,
        });
        for (let px = -2; px <= 2; px += 1) {
          const planter = new THREE.Mesh(
            new THREE.BoxGeometry(0.75, 0.24, 0.5),
            greeneryMat
          );
          planter.position.set(px * 1.4, 0.2, -1.6);
          floorGroup.add(planter);
        }
      }

      buildingGroup.add(floorGroup);
      floorGroups.push({
        floorNumber: f,
        group: floorGroup,
        baseY: cursorY,
        centerY: cursorY + floorH / 2,
        floorH,
        kind,
        dayMats,
        nightMats,
        bodyMesh,
        outlineMesh,
      });

      cursorY += floorH;
    }

    // Glass Architectural Elevator Beacon traveling smoothly up the 520 core
    const elevatorBeacon = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.48, 0.16),
      new THREE.MeshBasicMaterial({
        color: 0x3b82f6,
        transparent: true,
        opacity: 0.85,
      })
    );
    elevatorBeacon.position.set(2.05, 0.7, depthZ / 2 + 0.09);
    scene.add(elevatorBeacon);

    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const mouse = new THREE.Vector2();
    let localHovered: number | null = null;
    let lastRaycastAt = 0;

    let transitionActive = false;
    let renderBusy = false;
    let renderDirty = false;
    let frameId = 0;
    let lastTime = performance.now();

    const updateSelectionVisuals = () => {
      for (const fg of floorGroups) {
        const mat = fg.outlineMesh.material as THREE.MeshBasicMaterial;
        const isDenied = deniedFloorRef.current === fg.floorNumber;
        const isSelected = selectedRef.current === fg.floorNumber;
        const isHover = (localHovered ?? hoveredRef.current) === fg.floorNumber;
        const occ = occupancyByFloorRef.current[fg.floorNumber];
        const restricted = occ?.isRestrictedTenantOnly;

        if (isDenied) {
          mat.color.setHex(0xef4444);
          mat.opacity = 0.45;
        } else if (isSelected) {
          mat.color.setHex(0x2563eb);
          mat.opacity = 0.34;
        } else if (isHover) {
          mat.color.setHex(restricted ? 0xef4444 : 0xf59e0b);
          mat.opacity = 0.28;
        } else {
          mat.opacity = 0;
        }
      }
    };

    const updateLighting = (mode: 'day' | 'night') => {
      const night = mode === 'night';
      scene.background = new THREE.Color(night ? 0x0b0f17 : 0xf4f5f7);
      scene.fog = new THREE.FogExp2(night ? 0x0b0f17 : 0xf4f5f7, 0.011);
      groundMat.color.setHex(night ? 0x101520 : 0xf4f5f7);
      hemiLight.color.setHex(night ? 0x5c7aa8 : 0xeef3fa);
      hemiLight.groundColor.setHex(night ? 0x181512 : 0x776d61);
      hemiLight.intensity = night ? 0.58 : 0.95;
      keyLight.color.setHex(night ? 0x9bb7e6 : 0xfff4e6);
      keyLight.intensity = night ? 0.95 : 1.85;
      rimLight.intensity = night ? 0.85 : 0.65;
      stoneTrimMat.color.setHex(night ? 0x5a554e : 0xc2b9aa);

      for (const fg of floorGroups) {
        fg.bodyMesh.material = night ? fg.nightMats : fg.dayMats;
      }
    };

    const focusFloor = (fn: number) => {
      const fg = floorGroups.find((g) => g.floorNumber === fn);
      const y = fg ? fg.centerY : 3.6;
      if (fn === 11) {
        _targetCamPos.set(-8.5, 11.8, 10.6);
        _targetLook.set(0, 7.1, 0);
      } else {
        _targetCamPos.set(-10.8, Math.max(2.6, y + 1.8), 14.5);
        _targetLook.set(0.5, y, 0);
      }
      transitionActive = true;
      requestRender();
    };

    const resetView = () => {
      _targetCamPos.copy(INITIAL_CAM);
      _targetLook.copy(INITIAL_LOOK);
      transitionActive = true;
      requestRender();
    };

    const projectHotspotsToDOM = () => {
      const w = canvasEl.clientWidth || width;
      const h = canvasEl.clientHeight || height;
      camera.updateMatrixWorld();

      for (const hs of BUILDING_HOTSPOTS) {
        const el = hotspotDomRefs.current[hs.id];
        if (!el) continue;

        _projVec.set(hs.anchor3D[0], hs.anchor3D[1], hs.anchor3D[2]);
        _projVec.project(camera);

        if (_projVec.z > 1 || _projVec.z < -1) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          continue;
        }

        const x = (_projVec.x * 0.5 + 0.5) * w;
        const y = (-_projVec.y * 0.5 + 0.5) * h;

        const outOfBounds = x < 36 || x > w - 36 || y < 54 || y > h - 28;
        el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
        el.style.opacity = outOfBounds ? '0' : '1';
        el.style.pointerEvents = outOfBounds ? 'none' : 'auto';
      }
    };

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const poll = () => {
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function requestRender() {
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        renderDirty = false;
        const now = performance.now();
        const dt = Math.min((now - lastTime) / 1000, 0.1);
        lastTime = now;

        let needsMoreFrames = false;

        // Smooth elevator car vertical interpolation along the building core
        const targetElNum = elevatorFloorRef.current;
        const targetFg = floorGroups.find((g) => g.floorNumber === (targetElNum === 0 ? 1 : targetElNum));
        const targetBeaconY = targetElNum === 0 ? 0.35 : targetFg ? targetFg.centerY : 0.7;
        if (Math.abs(elevatorBeacon.position.y - targetBeaconY) > 0.01) {
          elevatorBeacon.position.y = THREE.MathUtils.damp(
            elevatorBeacon.position.y,
            targetBeaconY,
            10,
            dt
          );
          needsMoreFrames = true;
        } else {
          elevatorBeacon.position.y = targetBeaconY;
        }

        // Smooth camera glide when focusing on an arrival floor or resetting
        if (transitionActive) {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetCamPos.x, 6, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetCamPos.y, 6, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetCamPos.z, 6, dt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetLook.x, 6, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetLook.y, 6, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetLook.z, 6, dt);

          const dist =
            camera.position.distanceTo(_targetCamPos) +
            controls.target.distanceTo(_targetLook);
          if (dist < 0.05) {
            transitionActive = false;
          } else {
            needsMoreFrames = true;
          }
        }

        if (controls.update()) {
          needsMoreFrames = true;
        }

        renderer.render(scene, camera);
        projectHotspotsToDOM();

        const done = () => {
          renderBusy = false;
          if (renderDirty || needsMoreFrames) {
            requestRender();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    controls.addEventListener('start', () => {
      transitionActive = false;
    });
    controls.addEventListener('change', () => {
      requestRender();
    });

    // Raycast floor hover & click
    let pointerDownPos = { x: 0, y: 0 };
    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };
    const onPointerUp = (e: PointerEvent) => {
      const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (moved > 6) return;
      const rect = canvasEl.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);
      const hits = raycaster.intersectObjects(raycastTargets, false);
      if (hits.length > 0) {
        const fn = hits[0].object.userData.floorNumber;
        if (typeof fn === 'number') {
          floorInteractionRef.current(fn);
        }
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastRaycastAt < 40) return;
      lastRaycastAt = now;
      const rect = canvasEl.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);
      const hits = raycaster.intersectObjects(raycastTargets, false);
      const nextHover =
        hits.length > 0 && typeof hits[0].object.userData.floorNumber === 'number'
          ? (hits[0].object.userData.floorNumber as number)
          : null;
      if (nextHover !== localHovered) {
        localHovered = nextHover;
        setHoveredFloor(nextHover);
        canvasEl.style.cursor = nextHover ? 'pointer' : 'grab';
        updateSelectionVisuals();
        requestRender();
      }
    };

    canvasEl.addEventListener('pointerdown', onPointerDown);
    canvasEl.addEventListener('pointerup', onPointerUp);
    canvasEl.addEventListener('pointermove', onPointerMove);

    const handleResize = () => {
      if (!container) return;
      const nw = container.clientWidth || 860;
      const nh = container.clientHeight || 580;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
      requestRender();
    };
    window.addEventListener('resize', handleResize);

    updateLighting(lightingRef.current);
    updateSelectionVisuals();
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    requestRender();

    sceneControllerRef.current = {
      requestRender,
      focusFloor,
      resetView,
      updateLighting,
      updateSelectionVisuals,
    };

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      canvasEl.removeEventListener('pointerdown', onPointerDown);
      canvasEl.removeEventListener('pointerup', onPointerUp);
      canvasEl.removeEventListener('pointermove', onPointerMove);
      canvasEl.removeEventListener('webglcontextlost', handleContextLost);
      canvasEl.removeEventListener('webglcontextrestored', handleContextRestored);
      controls.dispose();
      disposableTextures.forEach((t) => t.dispose());
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
          else m.material.dispose();
        }
      });
      renderer.dispose();
      sceneControllerRef.current = null;
    };
  }, []);

  const openHotspot = (hotspot: BuildingHotspotInfo) => {
    setAccessDeniedState(null);
    setArrivalCardFloor(null);
    setHotspotGalleryIdx(0);
    setActiveHotspot(hotspot);
  };

  // Floor hovered or selected for live HUD card
  const inspectedFloorNum = hoveredFloor ?? selectedFloorNumber;
  const inspectedSummary = inspectedFloorNum ? occupancyByFloor[inspectedFloorNum] : null;
  const arrivalSummary =
    arrivalCardFloor && arrivalCardFloor >= 1
      ? occupancyByFloor[arrivalCardFloor]
      : null;

  // Elevator buttons ordered top-to-bottom (RG, 10F .. 1F, B)
  const elevatorButtons: { floorNumber: ElevatorFloorCode; label: string }[] = [
    { floorNumber: 11, label: 'RG' },
    { floorNumber: 10, label: '10F' },
    { floorNumber: 9, label: '9F' },
    { floorNumber: 8, label: '8F' },
    { floorNumber: 7, label: '7F' },
    { floorNumber: 6, label: '6F' },
    { floorNumber: 5, label: '5F' },
    { floorNumber: 4, label: '4F' },
    { floorNumber: 3, label: '3F' },
    { floorNumber: 2, label: '2F' },
    { floorNumber: 1, label: '1F' },
    { floorNumber: 0, label: 'B' },
  ];

  const getElevatorLabel = (num: number) =>
    num === 0 ? 'B · GYM' : num === 11 ? 'RG · ROOF' : `${num}F`;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
      {/* LEFT 8/12: INTERACTIVE 3D PACIFIC BUILDING CANVAS & HOTSPOTS */}
      <div className="lg:col-span-8 xl:col-span-9 relative h-[480px] sm:h-[560px] lg:h-[600px] rounded-2xl overflow-hidden border border-slate-200/90 dark:border-white/[0.08] bg-[#f4f5f7] dark:bg-[#0B0F17]">
        {/* Top-Left Minimal Utility & Orientation Bar */}
        <div className="absolute top-3.5 left-3.5 right-3.5 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
          <div className="pointer-events-auto inline-flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-white/92 dark:bg-[#10141D]/92 backdrop-blur-md border border-slate-200/80 dark:border-white/[0.08] shadow-sm text-xs">
            <Building2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span className="font-semibold text-slate-950 dark:text-white">
              520 SW Yamhill
            </span>
            <span className="hidden sm:inline text-slate-400">·</span>
            <span className="hidden sm:inline text-slate-500 dark:text-slate-400">
              Hover floors for availability & tenants · Click hotspots
            </span>
          </div>

          <div className="pointer-events-auto flex items-center gap-1.5">
            {onToggleDarkMode && (
              <button
                type="button"
                onClick={onToggleDarkMode}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/92 dark:bg-[#10141D]/92 backdrop-blur-md border border-slate-200/80 dark:border-white/[0.08] text-xs font-medium text-slate-700 dark:text-slate-200 shadow-sm hover:bg-white dark:hover:bg-[#161B26] whitespace-nowrap"
              >
                {isDarkMode ? (
                  <>
                    <Sun className="w-3.5 h-3.5 text-amber-400" />
                    Daylight
                  </>
                ) : (
                  <>
                    <Moon className="w-3.5 h-3.5 text-blue-600" />
                    Night Shift
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => sceneControllerRef.current?.resetView()}
              title="Reset 3D Building Angle"
              className="p-2 rounded-xl bg-white/92 dark:bg-[#10141D]/92 backdrop-blur-md border border-slate-200/80 dark:border-white/[0.08] text-slate-700 dark:text-slate-200 shadow-sm hover:bg-white dark:hover:bg-[#161B26]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* 3D WebGL Canvas or Static Fallback */}
        {webglFallback ? (
          <div className="w-full h-full flex flex-col items-center justify-center p-6 pt-16 bg-slate-50 dark:bg-[#0B0F17]">
            <img
              src={BUILDING_PHOTOS.render3d}
              alt="The Pacific Building Interactive Elevation"
              referrerPolicy="no-referrer"
              className="max-h-[430px] w-auto object-contain rounded-xl"
            />
          </div>
        ) : (
          <div ref={mountRef} className="w-full h-full" />
        )}

        {/* Projected Interactive Architectural Hotspot Pins on the 3D Building */}
        {!webglFallback && (
          <div className="absolute inset-0 z-10 pointer-events-none overflow-hidden">
            {BUILDING_HOTSPOTS.map((hs) => {
              const isSelectedHotspot = activeHotspot?.id === hs.id;
              return (
                <button
                  key={hs.id}
                  ref={(el) => {
                    hotspotDomRefs.current[hs.id] = el;
                  }}
                  type="button"
                  onClick={() => openHotspot(hs)}
                  style={{ opacity: 0 }}
                  className={`pointer-events-auto absolute top-0 left-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold shadow-md transition-colors whitespace-nowrap border ${
                    isSelectedHotspot
                      ? 'bg-blue-600 text-white border-blue-400'
                      : 'bg-slate-950/85 dark:bg-white/92 text-white dark:text-slate-950 border-white/20 dark:border-slate-300 hover:bg-blue-600 hover:text-white dark:hover:bg-blue-600 dark:hover:text-white'
                  }`}
                >
                  <Camera className="w-3 h-3 shrink-0" />
                  <span>{hs.shortLabel}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Hovered Floor Live Info HUD Card (Bottom-Left over 3D Viewport) */}
        {inspectedSummary && !activeHotspot && !accessDeniedState && (
          <div className="absolute bottom-3.5 left-3.5 z-20 max-w-sm rounded-xl bg-white/94 dark:bg-[#10141D]/94 backdrop-blur-md border border-slate-200/90 dark:border-white/[0.1] p-4 shadow-lg pointer-events-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono-tabular text-xs font-bold text-blue-600 dark:text-blue-400">
                    {inspectedSummary.floor.code}
                  </span>
                  <span className="text-xs font-semibold text-slate-950 dark:text-white">
                    {inspectedSummary.floor.name}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
                  {inspectedSummary.floor.totalSqft.toLocaleString()} SF Floor Plate ·{' '}
                  {inspectedSummary.floor.ceilingHeight}
                </p>
              </div>
              {inspectedSummary.isRestrictedTenantOnly ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300 text-[10px] font-semibold whitespace-nowrap">
                  <Lock className="w-3 h-3" />
                  Not for Lease
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold whitespace-nowrap">
                  {inspectedSummary.availableSuites.length} Available
                </span>
              )}
            </div>

            {inspectedSummary.availableSuites.length > 0 && (
              <div className="mt-2.5 pt-2.5 border-t border-slate-200/70 dark:border-white/[0.08] space-y-1">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Available for Lease
                </p>
                {inspectedSummary.availableSuites.slice(0, 2).map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-3 text-xs text-slate-800 dark:text-slate-200"
                  >
                    <span className="font-medium">{s.suiteNumber}</span>
                    <span className="font-mono-tabular text-blue-600 dark:text-blue-400">
                      {s.sqft.toLocaleString()} SF · {s.rateText}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {inspectedSummary.tenantNames.length > 0 && (
              <div className="mt-2 pt-2 border-t border-slate-200/70 dark:border-white/[0.08]">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Current Tenants
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 truncate">
                  {inspectedSummary.tenantNames.join(' · ')}
                </p>
              </div>
            )}

            <div className="mt-3 flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {inspectedSummary.isRestrictedTenantOnly
                  ? 'Private tenant floor — elevator locked'
                  : 'Click floor or press elevator to visit'}
              </span>
              {!inspectedSummary.isRestrictedTenantOnly && (
                <button
                  type="button"
                  onClick={() => handleSelectOrRideToFloor(inspectedSummary.floor.floorNumber)}
                  className="px-2.5 py-1 rounded-lg bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-[11px] font-semibold hover:opacity-90 whitespace-nowrap"
                >
                  Ride Elevator
                </button>
              )}
            </div>
          </div>
        )}

        {/* ACCESS DENIED OVERLAY ALERT ON 3D BUILDING */}
        {accessDeniedState && (
          <div className="absolute bottom-3.5 left-3.5 right-3.5 sm:right-auto sm:max-w-md z-30 rounded-xl bg-red-950/95 text-white border border-red-400/60 p-4 shadow-xl backdrop-blur-md">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-mono-tabular text-xs font-bold tracking-wider text-red-300 uppercase">
                    Access Denied · Floor {accessDeniedState.code}
                  </p>
                  <p className="text-sm font-semibold">
                    Private Tenant Floor — Not for Lease
                  </p>
                  <p className="text-xs text-red-100/90 leading-relaxed">
                    {accessDeniedState.name} is currently 100% occupied
                    {accessDeniedState.tenants.length > 0
                      ? ` by ${accessDeniedState.tenants.join(', ')}`
                      : ''}
                    . Elevator access is restricted to tenants with active keycards or floors with open lease suites.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  deniedFloorRef.current = null;
                  setAccessDeniedState(null);
                  sceneControllerRef.current?.updateSelectionVisuals();
                  sceneControllerRef.current?.requestRender();
                }}
                className="p-1 rounded-lg hover:bg-white/10 text-red-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* RIGHT 4/12: BRASS ARCHITECTURAL ELEVATOR DISPATCH CONSOLE */}
      <div className="lg:col-span-4 xl:col-span-3 rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#10141D] p-5 flex flex-col justify-between gap-4 shadow-sm">
        {/* Top Digital Brass Floor Indicator */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-700 dark:text-amber-400">
                Pacific Elevator Core
              </p>
              <h2 className="font-display text-base font-semibold text-slate-950 dark:text-white">
                Select Unoccupied Floor
              </h2>
            </div>
            <div className="flex items-center gap-1 text-slate-400">
              <ArrowUp
                className={`w-3.5 h-3.5 ${
                  isRiding && targetElevatorFloor !== null && targetElevatorFloor > elevatorFloor
                    ? 'text-blue-600 dark:text-blue-400 animate-bounce'
                    : ''
                }`}
              />
              <ArrowDown
                className={`w-3.5 h-3.5 ${
                  isRiding && targetElevatorFloor !== null && targetElevatorFloor < elevatorFloor
                    ? 'text-blue-600 dark:text-blue-400 animate-bounce'
                    : ''
                }`}
              />
            </div>
          </div>

          {/* Brass-Framed Digital Car Readout */}
          <div
            className={`rounded-xl border px-4 py-3 transition-colors ${
              accessDeniedState
                ? 'border-red-500/70 bg-red-950/90 text-white'
                : 'border-amber-500/35 bg-slate-950 text-amber-100'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-mono-tabular uppercase tracking-widest opacity-80">
                {accessDeniedState
                  ? 'KEYCARD LOCKED'
                  : isRiding && targetElevatorFloor !== null
                  ? `EN ROUTE → ${getElevatorLabel(targetElevatorFloor)}`
                  : 'CAR POSITION'}
              </span>
              <span
                className={`w-2 h-2 rounded-full ${
                  accessDeniedState
                    ? 'bg-red-400'
                    : isRiding
                    ? 'bg-amber-400 animate-ping'
                    : 'bg-emerald-400'
                }`}
              />
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span className="font-mono-tabular text-2xl font-bold tracking-tight text-amber-300">
                {accessDeniedState ? 'DENIED' : getElevatorLabel(elevatorFloor)}
              </span>
              <span className="text-[11px] text-slate-300 truncate max-w-[140px]">
                {accessDeniedState
                  ? `${accessDeniedState.code} Not for Lease`
                  : elevatorFloor === 0
                  ? '24/7 Gym & Bike Vault'
                  : occupancyByFloor[elevatorFloor]?.floor.name || 'Historic Lobby'}
              </span>
            </div>
          </div>
        </div>

        {/* 2-Column Tactile Floor Button Grid */}
        <div className="grid grid-cols-2 gap-1.5">
          {elevatorButtons.map((btn) => {
            const occ = btn.floorNumber >= 1 ? occupancyByFloor[btn.floorNumber] : null;
            const restricted = Boolean(occ?.isRestrictedTenantOnly);
            const availableCount = occ?.availableSuites.length || 0;
            const isActiveCar = elevatorFloor === btn.floorNumber;
            const isTarget = targetElevatorFloor === btn.floorNumber;
            const isDenied = accessDeniedState?.floorNumber === btn.floorNumber;

            return (
              <button
                key={btn.floorNumber}
                type="button"
                onMouseEnter={() => {
                  if (btn.floorNumber >= 1) setHoveredFloor(btn.floorNumber);
                }}
                onMouseLeave={() => setHoveredFloor(null)}
                onClick={() => handleSelectOrRideToFloor(btn.floorNumber)}
                className={`group flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-xl border text-left transition-all ${
                  isDenied
                    ? 'border-red-500 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 ring-2 ring-red-500/40'
                    : isActiveCar || isTarget
                    ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                    : restricted
                    ? 'border-slate-200/80 dark:border-white/[0.06] bg-slate-50/70 dark:bg-[#0A0D14] text-slate-400 dark:text-slate-500 hover:border-red-300 dark:hover:border-red-900/60'
                    : 'border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#141925] text-slate-900 dark:text-slate-100 hover:border-blue-500 dark:hover:border-blue-400'
                }`}
              >
                <span className="font-mono-tabular text-xs font-bold shrink-0">
                  {btn.label}
                </span>
                {btn.floorNumber === 0 ? (
                  <span
                    className={`text-[10px] truncate ${
                      isActiveCar ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Gym/Bike
                  </span>
                ) : restricted ? (
                  <span className="inline-flex items-center gap-0.5 text-[10px] text-red-500 dark:text-red-400 shrink-0">
                    <Lock className="w-3 h-3" />
                  </span>
                ) : (
                  <span
                    className={`text-[10px] font-mono-tabular truncate ${
                      isActiveCar || isTarget
                        ? 'text-blue-100'
                        : 'text-emerald-600 dark:text-emerald-400 font-medium'
                    }`}
                  >
                    {availableCount > 0 ? `${availableCount} Open` : 'Amenity'}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Bottom Legend & Quick Amenity Shortcuts */}
        <div className="pt-2 border-t border-slate-200/80 dark:border-white/[0.08] space-y-2">
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              Open / Tourable
            </span>
            <span className="inline-flex items-center gap-1">
              <Lock className="w-3 h-3 text-red-500" />
              Tenant Only (Denied)
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {(['lobby', 'gym', 'roof-garden'] as HotspotId[]).map((hid) => {
              const hs = BUILDING_HOTSPOTS.find((h) => h.id === hid)!;
              return (
                <button
                  key={hid}
                  type="button"
                  onClick={() => openHotspot(hs)}
                  className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.08] text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.04] truncate"
                >
                  {hs.shortLabel}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* HOTSPOT SHOWCASE MODAL (Lobby, Gym, Bike Room, 2F Boardroom, Roof Garden, MAX) */}
      {activeHotspot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm">
          <div className="w-full max-w-3xl rounded-2xl border border-slate-200/80 dark:border-white/[0.1] bg-white dark:bg-[#10141D] overflow-hidden shadow-2xl max-h-[90vh] flex flex-col">
            <div className="relative h-64 sm:h-80 bg-slate-900 shrink-0">
              <img
                src={
                  activeHotspot.galleryImages[hotspotGalleryIdx]?.url ||
                  activeHotspot.primaryImage
                }
                alt={activeHotspot.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => setActiveHotspot(null)}
                className="absolute top-3.5 right-3.5 p-2 rounded-xl bg-slate-950/75 text-white hover:bg-slate-950 backdrop-blur-md"
              >
                <X className="w-4 h-4" />
              </button>
              <div className="absolute bottom-3 left-4 right-4 flex flex-wrap items-end justify-between gap-2">
                <div className="px-3 py-1.5 rounded-lg bg-slate-950/80 backdrop-blur-md text-white text-xs">
                  {activeHotspot.galleryImages[hotspotGalleryIdx]?.caption ||
                    activeHotspot.floorLabel}
                </div>
                {activeHotspot.galleryImages.length > 1 && (
                  <div className="flex items-center gap-1.5">
                    {activeHotspot.galleryImages.map((img, idx) => (
                      <button
                        key={img.caption}
                        type="button"
                        onClick={() => setHotspotGalleryIdx(idx)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold backdrop-blur-md ${
                          hotspotGalleryIdx === idx
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-950/70 text-slate-200 hover:bg-slate-950'
                        }`}
                      >
                        Photo {idx + 1}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="p-6 sm:p-7 overflow-y-auto space-y-5">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-blue-600 dark:text-blue-400">
                  <MapPin className="w-3.5 h-3.5" />
                  <span>{activeHotspot.floorLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                    <Clock className="w-3.5 h-3.5" />
                    {activeHotspot.hours}
                  </span>
                </div>
                <h3 className="font-display text-2xl font-semibold text-slate-950 dark:text-white">
                  {activeHotspot.title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {activeHotspot.subtitle}
                </p>
              </div>

              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {activeHotspot.description}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {activeHotspot.highlights.map((item) => (
                  <div
                    key={item}
                    className="flex items-start gap-2 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#090B10] px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-200"
                  >
                    <CheckCircle2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </div>
                ))}
              </div>

              <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 dark:border-white/[0.08]">
                {activeHotspot.id === 'lobby' ? (
                  <a
                    href={BUILDING_PHOTOS.historicArchivePdf}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    View 1927 OHS Historical Record (PDF)
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ) : (
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    520 SW Yamhill Street · Portland, OR 97204
                  </span>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {activeHotspot.portalTarget && onOpenPortalTab && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = activeHotspot.portalTarget!;
                        setActiveHotspot(null);
                        onOpenPortalTab(target);
                      }}
                      className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
                    >
                      {activeHotspot.actionLabel}
                    </button>
                  )}
                  {activeHotspot.id === 'lobby' && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveHotspot(null);
                        handleSelectOrRideToFloor(1);
                      }}
                      className="px-4 py-2 rounded-xl bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-xs font-semibold"
                    >
                      Inspect 1F & Retail
                    </button>
                  )}
                  {activeHotspot.id === 'roof-garden' && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveHotspot(null);
                        handleSelectOrRideToFloor(11);
                      }}
                      className="px-4 py-2 rounded-xl bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-xs font-semibold"
                    >
                      Inspect Roof Level (RG1)
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveHotspot(null)}
                    className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ELEVATOR ARRIVAL MODAL (Basement Amenities OR Unoccupied/Available Floor Leasing Details) */}
      {arrivalCardFloor !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200/80 dark:border-white/[0.1] bg-white dark:bg-[#10141D] overflow-hidden shadow-2xl max-h-[88vh] flex flex-col">
            {arrivalCardFloor === 0 ? (
              <>
                <div className="relative h-56 bg-slate-900">
                  <img
                    src={BUILDING_PHOTOS.bicycleParking}
                    alt="Basement Gym and Bicycle Vault"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setArrivalCardFloor(null)}
                    className="absolute top-3.5 right-3.5 p-2 rounded-xl bg-slate-950/75 text-white hover:bg-slate-950"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="p-6 space-y-4 overflow-y-auto">
                  <div className="flex items-center gap-2 text-xs font-semibold text-blue-600 dark:text-blue-400">
                    <Dumbbell className="w-4 h-4" />
                    <span>Elevator Arrived · Basement (B)</span>
                  </div>
                  <h3 className="font-display text-2xl font-semibold text-slate-950 dark:text-white">
                    24/7 Tenant Gym, Private Showers & Secure Bike Room
                  </h3>
                  <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    All Pacific Building tenants receive 24/7 keycard access to our lower-level fitness center, private commuter shower suites, lockers, and vertical steel bicycle racks.
                  </p>
                  <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-200/80 dark:border-white/[0.08]">
                    {onOpenPortalTab && (
                      <button
                        type="button"
                        onClick={() => {
                          setArrivalCardFloor(null);
                          onOpenPortalTab('tenant-handbook');
                        }}
                        className="px-4 py-2 rounded-xl bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-xs font-semibold"
                      >
                        Gym & Keycard Handbook
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setArrivalCardFloor(null)}
                      className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
                    >
                      Close
                    </button>
                  </div>
                </div>
              </>
            ) : arrivalSummary ? (
              <>
                <div className="px-6 py-4 border-b border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between gap-3 bg-slate-50/70 dark:bg-[#0D111A]">
                  <div className="flex items-center gap-3">
                    <div className="px-3 py-1.5 rounded-lg bg-slate-950 text-amber-300 font-mono-tabular text-sm font-bold">
                      {arrivalSummary.floor.code}
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">
                        Elevator Arrived · Lease Space Available
                      </p>
                      <h3 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
                        {arrivalSummary.floor.name}
                      </h3>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setArrivalCardFloor(null)}
                    className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/60 dark:hover:bg-white/[0.06]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-6 space-y-5 overflow-y-auto">
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                    <div className="sm:col-span-5 h-36 rounded-xl overflow-hidden bg-slate-100 dark:bg-[#090B10]">
                      <img
                        src={
                          arrivalSummary.floor.floorNumber === 1
                            ? BUILDING_PHOTOS.entranceBrass
                            : arrivalSummary.floor.floorNumber === 11
                            ? BUILDING_PHOTOS.roofGardenTop
                            : arrivalSummary.floor.floorNumber >= 7
                            ? BUILDING_PHOTOS.mtHoodView
                            : BUILDING_PHOTOS.corridorWood
                        }
                        alt={arrivalSummary.floor.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="sm:col-span-7 space-y-2">
                      <p className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                        {arrivalSummary.floor.totalSqft.toLocaleString()} SF Plate ·{' '}
                        {arrivalSummary.floor.ceilingHeight} Ceilings
                      </p>
                      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                        {arrivalSummary.floor.description}
                      </p>
                      {arrivalSummary.tenantNames.length > 0 && (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Floor neighbors: <span className="font-medium text-slate-800 dark:text-slate-200">{arrivalSummary.tenantNames.join(', ')}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Available Suites List on Arrival Floor */}
                  <div className="space-y-2.5">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Available Suites on {arrivalSummary.floor.code}
                    </p>
                    {arrivalSummary.availableSuites.map((suite) => (
                      <div
                        key={suite.id}
                        className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#090B10] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-display font-semibold text-base text-slate-950 dark:text-white">
                              {suite.suiteNumber}
                            </span>
                            <span className="font-mono-tabular text-xs font-semibold text-blue-600 dark:text-blue-400">
                              {suite.sqft.toLocaleString()} SF
                            </span>
                            <span className="font-mono-tabular text-xs text-slate-500 dark:text-slate-400">
                              {suite.rateText}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-300">
                            {suite.description}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {suite.exposure} · Term: {suite.leaseTerm}
                          </p>
                        </div>
                        {onInquireSuite && (
                          <button
                            type="button"
                            onClick={() => {
                              setArrivalCardFloor(null);
                              onInquireSuite(suite.suiteNumber);
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-xs font-semibold hover:opacity-90 whitespace-nowrap shrink-0"
                          >
                            Request Tour
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200/80 dark:border-white/[0.08]">
                    {arrivalSummary.floor.floorNumber === 2 && onOpenPortalTab ? (
                      <button
                        type="button"
                        onClick={() => {
                          setArrivalCardFloor(null);
                          onOpenPortalTab('tenant-conference');
                        }}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        Reserve 2F Boardroom
                      </button>
                    ) : (
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        Managed on-site from Suite PH8
                      </span>
                    )}

                    <div className="flex items-center gap-2">
                      {onInspectFloorSuites && (
                        <button
                          type="button"
                          onClick={() => {
                            const fn = arrivalSummary.floor.floorNumber;
                            setArrivalCardFloor(null);
                            onInspectFloorSuites(fn);
                          }}
                          className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
                        >
                          Open Full Floor Sheet
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setArrivalCardFloor(null)}
                        className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
};
