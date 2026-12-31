import {
  BufferAttribute, BufferGeometry, CapsuleGeometry, Color, CylinderGeometry, DirectionalLight, Group,
  HemisphereLight, Mesh, MeshPhysicalMaterial, NeutralToneMapping, PCFSoftShadowMap, PMREMGenerator, type Scene,
  SphereGeometry, TorusGeometry, WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import handUrl from "./assets/hand.bin?inline";

/** The brand colours. Keep in step with :root in styles.css. */
export const CLAY = {
  butter: "#ffbf3f", violet: "#5a4bff", cyan: "#35cfe8", cream: "#fff6e9", ink: "#2a2560",
} as const;
type ClayColor = keyof typeof CLAY;

const materials = new Map<ClayColor, MeshPhysicalMaterial>();

function clay(color: ClayColor): MeshPhysicalMaterial {
  let material = materials.get(color);
  if (!material) {
    material = new MeshPhysicalMaterial({
      color: CLAY[color], roughness: 0.62, clearcoat: 0.18, clearcoatRoughness: 0.55,
      sheen: 0.5, sheenRoughness: 0.5, sheenColor: new Color("#e6e0ff"),
    });
    materials.set(color, material);
  }
  return material;
}

function mesh(geometry: BufferGeometry, color: ClayColor, x = 0, y = 0, z = 0): Mesh {
  const result = new Mesh(geometry, clay(color));
  result.position.set(x, y, z);
  result.castShadow = result.receiveShadow = true;
  return result;
}

const box = (w: number, h: number, d: number, r: number): BufferGeometry => new RoundedBoxGeometry(w, h, d, 6, r);

/** Same number as SCALE in tools/make_hand.py. */
const HAND_SCALE = 8192;

export function makeHand(): Group {
  const bytes = Uint8Array.from(atob(handUrl.split(",")[1] ?? ""), (char) => char.charCodeAt(0));
  const [vertexCount = 0, indexCount = 0] = new Uint32Array(bytes.buffer, 0, 2);
  const packed = new Int16Array(bytes.buffer, 8, vertexCount * 3);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(Float32Array.from(packed, (value) => value / HAND_SCALE), 3));
  const normals = new Int16Array(bytes.buffer, 8 + packed.byteLength, vertexCount * 3);
  geometry.setAttribute("normal", new BufferAttribute(normals, 3, true));
  geometry.setIndex(new BufferAttribute(new Uint16Array(bytes.buffer, 8 + packed.byteLength * 2, indexCount), 1));

  const cuff = mesh(new CylinderGeometry(0.72, 0.76, 0.62, 48), "violet", -1.52, -0.24, -0.1);
  const rims = [-0.31, 0.31].map((y) => {
    const rim = mesh(new TorusGeometry(y < 0 ? 0.66 : 0.62, 0.1, 20, 48), "violet", 0, y, 0);
    rim.rotation.x = Math.PI / 2;
    return rim;
  });
  cuff.add(...rims);
  cuff.rotation.z = Math.PI / 2 + 0.14;

  const group = new Group();
  group.add(mesh(geometry, "butter"), cuff);
  return group;
}

export type SlideKind = "title" | "chart" | "picture" | "ring" | "talk";

/** A clay slide with its content raised on the front. */
export function makeSlide(kind: SlideKind): Group {
  const group = new Group();
  const z = 0.13;
  const bar = (w: number, x: number, y: number, color: ClayColor, h = 0.2) =>
    group.add(mesh(box(w, h, 0.16, Math.min(0.08, h / 2)), color, x, y, z));
  group.add(mesh(box(3.2, 2, 0.2, 0.1), kind === "picture" ? "cyan" : "cream"));

  switch (kind) {
    case "title":
      bar(1.9, -0.32, 0.36, "violet", 0.36);
      bar(1.3, -0.62, -0.12, "ink", 0.15);
      bar(0.9, -0.82, -0.42, "ink", 0.15);
      group.add(mesh(new SphereGeometry(0.3, 32, 24), "butter", 1, -0.4, 0.16));
      break;
    case "chart":
      ([[0.5, "cyan"], [0.8, "butter"], [0.65, "cyan"], [1.3, "violet"]] as const).forEach(([height, color], index) =>
        group.add(mesh(box(0.42, height, 0.26, 0.1), color, -0.99 + index * 0.66, -0.68 + height / 2, 0.16)));
      break;
    case "picture": {
      group.add(mesh(new SphereGeometry(0.27, 32, 24), "butter", 0.85, 0.42, 0.12));
      const hill = (r: number, x: number, y: number, color: ClayColor) => {
        const item = mesh(new SphereGeometry(r, 40, 28), color, x, y, 0.08);
        item.scale.z = 0.24;
        group.add(item);
      };
      hill(0.62, -0.75, -0.3, "violet");
      hill(0.48, 0.45, -0.44, "cream");
      break;
    }
    case "ring":
      group.add(mesh(new TorusGeometry(0.48, 0.17, 24, 64, Math.PI * 1.45), "butter", -0.75, 0, 0.18));
      group.add(mesh(new TorusGeometry(0.48, 0.17, 24, 32, Math.PI * 0.38).rotateZ(Math.PI * 1.53), "violet", -0.75, 0, 0.18));
      bar(0.95, 0.72, 0.36, "ink", 0.17);
      bar(0.75, 0.62, 0, "ink", 0.17);
      bar(0.85, 0.67, -0.36, "ink", 0.17);
      break;
    case "talk": {
      group.add(mesh(box(1.9, 1.05, 0.26, 0.13), "violet", 0, 0.12, 0.16));
      const tail = mesh(box(0.34, 0.34, 0.2, 0.08), "violet", -0.5, -0.4, 0.14);
      tail.rotation.z = Math.PI / 4;
      group.add(tail);
      for (const x of [-0.5, 0, 0.5]) group.add(mesh(new SphereGeometry(0.13, 24, 18), "cream", x, 0.12, 0.3));
    }
  }
  return group;
}

/** Size of the picture area, matching a slide at SCREEN_SCALE. */
export const SCREEN_SCALE = 1.3;

/** The projector screen the current slide sits on. */
export function makeScreen(): Group {
  const group = new Group();
  const [width, height] = [3.2 * SCREEN_SCALE + 0.44, 2 * SCREEN_SCALE + 0.44];
  group.add(mesh(box(width, height, 0.26, 0.13), "violet", 0, 0, -0.3));
  group.add(mesh(new CapsuleGeometry(0.11, 0.7, 12, 24), "butter", 0, -height / 2 - 0.25, -0.3));
  for (const side of [-1, 1]) {
    const leg = mesh(new CapsuleGeometry(0.1, 0.95, 12, 24), "butter", side * 0.5, -height / 2 - 0.62, -0.2);
    leg.rotation.z = side * 1.08;
    group.add(leg);
  }
  return group;
}

export function makeFile(): Group {
  const group = new Group();
  const back = mesh(box(1.9, 2.4, 0.2, 0.1), "butter", 0.28, 0.14, -0.35);
  back.rotation.z = -0.16;
  const page = mesh(box(1.9, 2.4, 0.24, 0.12), "cream");
  group.add(back, page);
  group.add(mesh(box(0.8, 0.18, 0.14, 0.07), "ink", -0.35, 0.8, 0.16));
  group.add(mesh(box(0.26, 0.95, 0.24, 0.12), "violet", 0, -0.35, 0.2));
  for (const side of [-1, 1]) {
    const wing = mesh(box(0.26, 0.76, 0.24, 0.12), "violet", side * 0.21, 0.02, 0.2);
    wing.rotation.z = side * Math.PI / 4;
    group.add(wing);
  }
  return group;
}

export function makeWebcam(): Group {
  const group = new Group();
  const turned = (geometry: BufferGeometry, color: ClayColor, z: number): Mesh => {
    geometry.rotateX(Math.PI / 2);
    return mesh(geometry, color, 0, 0.35, z);
  };
  group.add(mesh(new SphereGeometry(1.05, 56, 40), "violet", 0, 0.35, 0));
  group.add(turned(new CylinderGeometry(0.66, 0.72, 0.3, 56), "cream", 0.88));
  group.add(mesh(new TorusGeometry(0.62, 0.1, 20, 56), "cream", 0, 0.35, 1.02));
  const lens = mesh(new SphereGeometry(0.5, 40, 30), "ink", 0, 0.35, 0.86);
  lens.scale.z = 0.6;
  group.add(lens, mesh(new SphereGeometry(0.1, 20, 16), "cream", -0.17, 0.55, 1.12));
  group.add(mesh(new CapsuleGeometry(0.17, 0.55, 12, 24), "butter", 0, -0.95, 0));
  const foot = mesh(new SphereGeometry(0.75, 48, 24), "butter", 0, -1.35, 0);
  foot.scale.y = 0.26;
  group.add(foot);
  return group;
}

export function makeRenderer(canvas: HTMLCanvasElement): WebGLRenderer {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  return renderer;
}

/** Soft studio light with a violet edge from behind. */
export function lightScene(scene: Scene, renderer: WebGLRenderer): void {
  const generator = new PMREMGenerator(renderer);
  scene.environment = generator.fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environmentIntensity = 0.42;
  generator.dispose();

  const key = new DirectionalLight("#fff3e0", 2.5);
  key.position.set(-3.5, 6, 6.5);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 7;
  key.shadow.normalBias = 0.035;
  Object.assign(key.shadow.camera, { left: -8, right: 8, top: 5, bottom: -5, near: 1, far: 22 });

  const rim = new DirectionalLight("#a99bff", 2.2);
  rim.position.set(5, 1.5, -4);
  const edge = new DirectionalLight("#8fa8ff", 1.6);
  edge.position.set(-6, -1, -3);
  scene.add(key, rim, edge, new HemisphereLight("#ffffff", "#ffb99a", 0.95));
}
