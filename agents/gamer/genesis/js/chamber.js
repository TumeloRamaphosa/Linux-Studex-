import * as THREE from "three";
import { PointerLockControls } from "three/addons/controls/PointerLockControls.js";

const CHAPTER_COLORS = [
  0x5ef0ff, 0xc9a84c, 0xb026ff, 0x6ee7b7, 0xf472b6, 0x93c5fd, 0xfbbf24, 0xa78bfa, 0x34d399, 0xfb7185, 0x38bdf8, 0xe879f9,
];

export class BrainChamber {
  constructor(canvas) {
    this.canvas = canvas;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x030308);
    this.scene.fog = new THREE.FogExp2(0x030308, 0.035);

    this.camera = new THREE.PerspectiveCamera(70, 1, 0.1, 120);
    this.camera.position.set(0, 1.65, 5);

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    this.clock = new THREE.Clock();
    this.keys = { w: false, a: false, s: false, d: false, fly: false };
    this.brainGroup = new THREE.Group();
    this.nodeMeshes = new Map();
    this.linkLines = [];
    this.linkMaterial = new THREE.LineBasicMaterial({ color: 0x5ef0ff, transparent: true, opacity: 0.45 });
    this.avatarGroup = null;
    this.lightsUp = 0;
    this.targetLightsUp = 0;
    this.pulseMeshes = [];

    this._buildRoom();
    this._buildBrainCore();
    this._buildAvatar();
    this._bindInput();

    this.controls = new PointerLockControls(this.camera, document.body);
    this.scene.add(this.controls.getObject());

    this._resize();
    window.addEventListener("resize", () => this._resize());
  }

  _buildRoom() {
    const floorGeo = new THREE.CircleGeometry(14, 64);
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x0a0812, metalness: 0.6, roughness: 0.85 });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    this.scene.add(floor);

    const ringGeo = new THREE.RingGeometry(3.2, 3.35, 64);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xc9a84c, transparent: true, opacity: 0.35, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    this.scene.add(ring);

    const wallMat = new THREE.MeshStandardMaterial({ color: 0x12101a, metalness: 0.2, roughness: 0.95, side: THREE.BackSide });
    const chamber = new THREE.Mesh(new THREE.CylinderGeometry(13, 13, 8, 48, 1, true), wallMat);
    chamber.position.y = 4;
    this.scene.add(chamber);

    this.ambient = new THREE.AmbientLight(0x202030, 0.05);
    this.scene.add(this.ambient);
    this.keyLight = new THREE.SpotLight(0xc9a84c, 0, 28, Math.PI / 5, 0.4);
    this.keyLight.position.set(0, 9, 4);
    this.keyLight.target.position.set(0, 1.5, 0);
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);
    this.brainLight = new THREE.PointLight(0xb026ff, 0, 12);
    this.brainLight.position.set(0, 2.2, 0);
    this.scene.add(this.brainLight);
    this.scene.add(this.brainGroup);
  }

  _buildBrainCore() {
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0x4a3060,
      emissive: 0x2a1040,
      emissiveIntensity: 0.6,
      metalness: 0.3,
      roughness: 0.4,
    });
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.85, 2), coreMat);
    this.brainGroup.add(core);
    this.pulseMeshes.push(core);

    for (let i = 0; i < 24; i += 1) {
      const phi = Math.acos(2 * Math.random() - 1);
      const theta = Math.random() * Math.PI * 2;
      const r = 1.1 + Math.random() * 0.5;
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(0.04 + Math.random() * 0.03, 8, 8),
        new THREE.MeshStandardMaterial({ color: 0x5ef0ff, emissive: 0x1a8090, emissiveIntensity: 0.8 }),
      );
      m.position.setFromSphericalCoords(r, phi, theta);
      this.brainGroup.add(m);
      this.pulseMeshes.push(m);
    }

    const lineGeo = new THREE.BufferGeometry();
    const positions = new Float32Array(24 * 3);
    for (let i = 0; i < 8; i += 1) {
      positions[i * 3] = (Math.random() - 0.5) * 2.2;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 2.2;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 2.2;
    }
    lineGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const filaments = new THREE.LineSegments(
      lineGeo,
      new THREE.LineBasicMaterial({ color: 0xb026ff, transparent: true, opacity: 0.35 }),
    );
    this.brainGroup.filaments = filaments;
    this.brainGroup.add(filaments);
    this.brainGroup.position.set(0, 2, 0);
  }

  _buildAvatar() {
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1a1520, metalness: 0.5, roughness: 0.5 });
    const accent = new THREE.MeshStandardMaterial({ color: 0xc9a84c, emissive: 0x604810, emissiveIntensity: 0.5 });
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x5ef0ff, emissive: 0x2a8088, emissiveIntensity: 1.2 });

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.55, 0.32), bodyMat);
    torso.position.y = 1.15;
    g.add(torso);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.32, 0.3), bodyMat);
    head.position.y = 1.62;
    g.add(head);
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.02), eyeMat);
    eyeL.position.set(-0.09, 1.64, 0.16);
    g.add(eyeL);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.09;
    g.add(eyeR);
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.02), accent);
    mouth.position.set(0, 1.52, 0.16);
    g.add(mouth);
    const ant = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.1, 0.18), bodyMat);
    ant.position.y = 1.86;
    g.add(ant);
    g.position.set(-1.8, 0, 1.2);
    g.rotation.y = 0.35;
    this.avatarGroup = g;
    this.scene.add(g);
  }

  _bindInput() {
    window.addEventListener("keydown", (e) => {
      const k = e.key.toLowerCase();
      if (k in this.keys) this.keys[k] = true;
      if (k === " ") this.keys.fly = !this.keys.fly;
    });
    window.addEventListener("keyup", (e) => {
      const k = e.key.toLowerCase();
      if (k in this.keys) this.keys[k] = false;
    });
  }

  requestPointerLock() {
    this.controls.lock();
  }

  isLocked() {
    return this.controls.isLocked;
  }

  setLightsProgress(t) {
    this.targetLightsUp = THREE.MathUtils.clamp(t, 0, 1);
  }

  wakeBrain() {
    this.setLightsProgress(1);
  }

  /** @param {{ id: string, title: string, index: number }} chapter */
  addChapterNode(chapter) {
    if (this.nodeMeshes.has(chapter.id)) return;
    const color = CHAPTER_COLORS[chapter.index % CHAPTER_COLORS.length];
    const mat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.7,
      metalness: 0.2,
      roughness: 0.3,
    });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 12), mat);
    const angle = (chapter.index / 12) * Math.PI * 2;
    const r = 1.6 + chapter.index * 0.08;
    mesh.position.set(Math.cos(angle) * r, 2 + Math.sin(chapter.index * 0.4) * 0.35, Math.sin(angle) * r);
    mesh.userData = { chapterId: chapter.id, title: chapter.title };
    this.brainGroup.add(mesh);
    this.nodeMeshes.set(chapter.id, mesh);
    this.pulseMeshes.push(mesh);

    const prev = [...this.nodeMeshes.entries()]
      .filter(([id]) => id !== chapter.id)
      .map(([, m]) => m)
      .pop();
    if (prev) {
      const pts = [prev.position.clone(), mesh.position.clone()];
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const line = new THREE.Line(geo, this.linkMaterial.clone());
      this.brainGroup.add(line);
      this.linkLines.push(line);
    }
  }

  _resize() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  _updateMovement(dt) {
    if (!this.controls.isLocked) return;
    const speed = this.keys.fly ? 6 : 3.5;
    const dir = new THREE.Vector3();
    const forward = (this.keys.w ? 1 : 0) + (this.keys.s ? -1 : 0);
    const strafe = (this.keys.d ? 1 : 0) + (this.keys.a ? -1 : 0);
    if (forward) {
      this.controls.moveForward(forward * speed * dt);
    }
    if (strafe) {
      this.controls.moveRight(strafe * speed * dt);
    }
    const pos = this.camera.position;
    if (!this.keys.fly) pos.y = THREE.MathUtils.lerp(pos.y, 1.65, 0.12);
    else pos.y += (this.keys.w ? 1 : 0 - (this.keys.s ? 1 : 0)) * speed * 0.3 * dt;
    const d = Math.hypot(pos.x, pos.z);
    if (d > 11) {
      pos.x *= 11 / d;
      pos.z *= 11 / d;
    }
  }

  tick() {
    const dt = this.clock.getDelta();
    this.lightsUp = THREE.MathUtils.lerp(this.lightsUp, this.targetLightsUp, dt * 1.2);
    this.keyLight.intensity = this.lightsUp * 2.2;
    this.brainLight.intensity = this.lightsUp * 1.8;
    this.ambient.intensity = 0.05 + this.lightsUp * 0.25;
    const t = performance.now() * 0.001;
    this.brainGroup.rotation.y = t * 0.15;
    if (this.brainGroup.filaments) {
      this.brainGroup.filaments.rotation.y = -t * 0.2;
    }
    for (let i = 0; i < this.pulseMeshes.length; i += 1) {
      const m = this.pulseMeshes[i];
      if (m.material?.emissiveIntensity !== undefined) {
        m.material.emissiveIntensity = 0.4 + Math.sin(t * 2 + i) * 0.25 + this.lightsUp * 0.5;
      }
    }
    if (this.avatarGroup) {
      this.avatarGroup.position.y = Math.sin(t * 1.5) * 0.03;
    }
    this._updateMovement(dt);
    this.renderer.render(this.scene, this.camera);
  }

  start() {
    const loop = () => {
      this.tick();
      this._raf = requestAnimationFrame(loop);
    };
    loop();
  }

  destroy() {
    if (this._raf) cancelAnimationFrame(this._raf);
  }
}