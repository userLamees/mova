import { Group, MathUtils, PerspectiveCamera, Scene } from "three";
import { lightScene, makeHand, makeRenderer, makeScreen, makeSlide, makeWebcam, SCREEN_SCALE, type SlideKind } from "./clay";
import type { Command } from "./config";
import { reducedMotion } from "./dom";

const SLIDES: readonly SlideKind[] = ["title", "chart", "picture", "ring", "talk"];
const VIEW_HEIGHT = 5.5;
const LAPTOP_WIDTH = 8.4;
const PHONE_WIDTH = 8.4;
/** Below this shape, only the hand and the screen fit. */
const NARROW = 1.7;
const FOV = 26;

/** A value that chases its target like a soft spring. */
class Spring {
  private velocity = 0;
  constructor(public value: number, public target = value, private readonly stiffness = 90, private readonly damping = 13) {}

  step(seconds: number): void {
    this.velocity += ((this.target - this.value) * this.stiffness - this.velocity * this.damping) * seconds;
    this.value += this.velocity * seconds;
  }

  push(speed: number): void {
    this.velocity += speed;
  }

  settle(): void {
    this.value = this.target;
    this.velocity = 0;
  }
}

/** The hand and slides on the landing page. An illustration: it never uses the camera. */
export class HeroScene {
  private readonly scene = new Scene();
  private readonly lens = new PerspectiveCamera(FOV, 1, 0.1, 60);
  private readonly renderer;
  private readonly world = new Group();
  private readonly hand = makeHand();
  private readonly screen = makeScreen();
  private readonly webcam = makeWebcam();
  private readonly slides = SLIDES.map(makeSlide);
  private readonly position = new Spring(0, 0, 70, 14);
  private readonly turn = new Spring(0, 0, 80, 10);
  private readonly lookX = new Spring(0, 0, 40, 11);
  private readonly lookY = new Spring(0, 0, 40, 11);
  private readonly hop = new Spring(0, 0, 160, 9);
  private readonly nod = new Spring(0, 0, 160, 9);
  private readonly springs = [this.position, this.turn, this.lookX, this.lookY, this.hop, this.nod];
  private readonly still = reducedMotion();
  private frame = 0;
  private last = 0;
  private visible = false;

  /** Throws when the browser has no WebGL, so the page can keep its picture instead. */
  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = makeRenderer(canvas);
    lightScene(this.scene, this.renderer);
    this.webcam.scale.setScalar(0.3);
    this.world.add(this.hand, this.screen, this.webcam, ...this.slides);
    this.scene.add(this.world);

    new ResizeObserver(() => this.resize()).observe(canvas);
    new IntersectionObserver(([entry]) => {
      this.visible = entry?.isIntersecting ?? false;
      this.wake();
    }).observe(canvas);
    document.addEventListener("visibilitychange", () => this.wake());
    if (!this.still) {
      window.addEventListener("pointermove", (event) => {
        this.lookX.target = event.clientX / window.innerWidth - 0.5;
        this.lookY.target = event.clientY / window.innerHeight - 0.5;
      }, { passive: true });
    }
    this.resize();
  }

  run(command: Command): void {
    this.position.target += command === "next" ? 1 : -1;
    this.turn.target = command === "next" ? 0 : Math.PI;
    if (this.still) {
      this.springs.forEach((spring) => spring.settle());
      this.draw(0);
    }
  }

  /** Pointing at a step on the page makes its part of the scene answer. */
  point(part: "slides" | "camera" | "hand"): void {
    if (this.still) return;
    if (part === "slides") this.hop.push(3.2);
    else if (part === "camera") this.nod.push(9);
    else this.run("next");
  }

  private wake(): void {
    window.cancelAnimationFrame(this.frame);
    if (!this.visible || document.hidden) return;
    if (this.still) return this.draw(0);
    this.last = performance.now();
    const tick = (now: number): void => {
      // Small fixed steps keep the springs steady on slow frames.
      let left = Math.min((now - this.last) / 1000, 0.1);
      this.last = now;
      for (; left > 0; left -= 1 / 120) this.springs.forEach((spring) => spring.step(Math.min(left, 1 / 120)));
      this.draw(now / 1000);
      this.frame = window.requestAnimationFrame(tick);
    };
    this.frame = window.requestAnimationFrame(tick);
  }

  private resize(): void {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (width === 0 || height === 0) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height, false);
    this.lens.aspect = width / height;
    // Fit the height on wide screens. On phones, let the outer slides leave the picture.
    const needed = Math.max(VIEW_HEIGHT, (this.lens.aspect < NARROW ? PHONE_WIDTH : LAPTOP_WIDTH) / this.lens.aspect);
    this.lens.position.z = needed / 2 / Math.tan(MathUtils.degToRad(FOV / 2));
    // Centre the hand and current slide when there is only room for those two.
    this.world.position.x = this.lens.aspect < NARROW ? 0.75 : 0;
    this.lens.updateProjectionMatrix();
    if (this.visible) this.draw(this.still ? 0 : performance.now() / 1000);
  }

  private draw(time: number): void {
    const x = this.lookX.value;
    const y = this.lookY.value;
    this.world.rotation.set(y * 0.16, x * 0.24, 0);

    const down = this.turn.value / Math.PI;
    this.hand.position.set(-2.3 - down * 0.3, -0.92 + down * 0.75 + Math.sin(time * 1.3) * 0.06, 1.7);
    this.hand.rotation.set(0.06 + y * 0.3, -0.12 + x * 0.6 + down * 0.3, this.turn.value + Math.sin(time * 0.9) * 0.03);
    this.hand.scale.setScalar(0.86);

    const [middleX, middleY] = [0.55, 0.18];
    this.screen.position.set(middleX, middleY, 0);
    this.webcam.position.set(middleX, middleY + 1.96, -0.1);
    this.webcam.rotation.set(0.12 + this.nod.value * 0.5 + y * 0.5, -0.35 + this.nod.value * 0.7 + x * 1.1, 0);

    const count = this.slides.length;
    this.slides.forEach((slide, index) => {
      const offset = MathUtils.euclideanModulo(index - this.position.value + count / 2, count) - count / 2;
      const distance = Math.abs(offset);
      const front = MathUtils.clamp(1 - distance, 0, 1);
      // Slides lift clear of the screen's frame while they move, then rest on it.
      const lift = Math.sin(front * Math.PI) * 0.45;
      const aside = MathUtils.smoothstep(distance, 0.75, 1);
      slide.position.set(
        middleX + offset * 4.3,
        middleY + (this.hop.value + Math.sin(time + index * 1.7) * 0.07) * (1 - front) + this.hop.value * front * 0.3,
        lift,
      );
      slide.rotation.set(0, -offset * 0.3 * aside, -offset * 0.05);
      // They shrink away at the ends, where the row wraps around.
      slide.scale.setScalar(MathUtils.clamp((1.9 - distance) / 0.9, 0.001, 1) * MathUtils.lerp(0.8, SCREEN_SCALE, front));
    });
    this.renderer.render(this.scene, this.lens);
  }
}
