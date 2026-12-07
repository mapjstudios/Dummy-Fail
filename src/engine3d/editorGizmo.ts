import * as THREE from 'three';
import { PathPoint3D } from '../types/simulation3d';

export type GizmoAxis = 'x' | 'y' | 'z' | 'yaw';

export class EditorGizmo3D {
  public group = new THREE.Group();
  public hitHandles: THREE.Object3D[] = [];

  private xMat: THREE.MeshBasicMaterial;
  private yMat: THREE.MeshBasicMaterial;
  private zMat: THREE.MeshBasicMaterial;
  private yawMat: THREE.MeshBasicMaterial;
  private yawRingGroup = new THREE.Group();
  private disposables: { dispose: () => void }[] = [];

  constructor(scene: THREE.Scene) {
    this.group.visible = false;
    this.group.renderOrder = 950;
    scene.add(this.group);

    const makeMat = (color: number) => {
      const m = new THREE.MeshBasicMaterial({
        color,
        depthTest: false,
        transparent: true,
        opacity: 0.94,
      });
      this.disposables.push(m);
      return m;
    };

    this.xMat = makeMat(0xef4444);
    this.yMat = makeMat(0x22c55e);
    this.zMat = makeMat(0x3b82f6);
    this.yawMat = makeMat(0xfbbf24);

    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    this.disposables.push(hitMat);

    const track = <T extends THREE.BufferGeometry>(g: T): T => {
      this.disposables.push(g);
      return g;
    };

    const buildAxisArrow = (axis: 'x' | 'y' | 'z', mat: THREE.MeshBasicMaterial, bidirectionalY = false) => {
      const axisGroup = new THREE.Group();

      const shaftGeo = track(new THREE.CylinderGeometry(0.065, 0.065, 2.0, 12));
      const coneGeo = track(new THREE.ConeGeometry(0.22, 0.56, 16));
      const shaft = new THREE.Mesh(shaftGeo, mat);
      shaft.position.y = bidirectionalY ? 0.2 : 1.0;
      shaft.renderOrder = 951;

      const tipUp = new THREE.Mesh(coneGeo, mat);
      tipUp.position.y = bidirectionalY ? 1.4 : 2.15;
      tipUp.renderOrder = 951;
      axisGroup.add(shaft, tipUp);

      if (bidirectionalY) {
        // Secondary downward tip so users clearly see Up & Down elevation dragging
        const tipDown = new THREE.Mesh(coneGeo, mat);
        tipDown.rotation.x = Math.PI;
        tipDown.position.y = -0.95;
        tipDown.renderOrder = 951;
        axisGroup.add(tipDown);
      }

      const hitGeo = track(new THREE.CylinderGeometry(0.36, 0.36, bidirectionalY ? 2.8 : 2.6, 8));
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.position.y = bidirectionalY ? 0.25 : 1.25;
      hitMesh.userData.gizmoAxis = axis;
      axisGroup.add(hitMesh);
      this.hitHandles.push(hitMesh);

      if (axis === 'x') axisGroup.rotation.z = -Math.PI / 2;
      if (axis === 'z') axisGroup.rotation.x = Math.PI / 2;

      this.group.add(axisGroup);
    };

    buildAxisArrow('x', this.xMat, false);
    buildAxisArrow('y', this.yMat, true);
    buildAxisArrow('z', this.zMat, false);

    // Center hub sphere
    const hub = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.18, 12, 12)),
      makeMat(0xf8fafc)
    );
    hub.renderOrder = 952;
    this.group.add(hub);

    // Yaw rotation ring + forward pointer arrow
    const ringGeo = track(new THREE.TorusGeometry(1.75, 0.055, 10, 48));
    ringGeo.rotateX(Math.PI / 2);
    const ringMesh = new THREE.Mesh(ringGeo, this.yawMat);
    ringMesh.renderOrder = 950;

    const dirCone = new THREE.Mesh(track(new THREE.ConeGeometry(0.2, 0.5, 14)), this.yawMat);
    dirCone.rotation.x = Math.PI / 2;
    dirCone.position.set(0, 0, 2.05);
    dirCone.renderOrder = 951;

    const ringHitGeo = track(new THREE.TorusGeometry(1.75, 0.28, 8, 24));
    ringHitGeo.rotateX(Math.PI / 2);
    const ringHit = new THREE.Mesh(ringHitGeo, hitMat);
    ringHit.userData.gizmoAxis = 'yaw';
    this.hitHandles.push(ringHit);

    this.yawRingGroup.add(ringMesh, dirCone, ringHit);
    this.group.add(this.yawRingGroup);
  }

  public setTarget(pos: THREE.Vector3 | null, headingDeg: number, cameraPos: THREE.Vector3) {
    if (!pos) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;
    this.group.position.copy(pos);
    this.yawRingGroup.rotation.y = (headingDeg * Math.PI) / 180;
    const dist = cameraPos.distanceTo(pos);
    const s = THREE.MathUtils.clamp(dist * 0.075, 0.9, 3.6);
    this.group.scale.setScalar(s);
  }

  public setHoveredAxis(axis: GizmoAxis | null) {
    this.xMat.color.setHex(axis === 'x' ? 0xfef08a : 0xef4444);
    this.yMat.color.setHex(axis === 'y' ? 0xfef08a : 0x22c55e);
    this.zMat.color.setHex(axis === 'z' ? 0xfef08a : 0x3b82f6);
    this.yawMat.color.setHex(axis === 'yaw' ? 0xffffff : 0xfbbf24);
  }

  public dispose() {
    this.group.parent?.remove(this.group);
    this.disposables.forEach((d) => d.dispose());
    this.disposables = [];
  }
}

export class PathVisualizer3D {
  public group = new THREE.Group();
  private disposables: { dispose: () => void }[] = [];

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
  }

  public setVisible(visible: boolean) {
    this.group.visible = visible;
  }

  public clear() {
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    this.disposables.forEach((d) => d.dispose());
    this.disposables = [];
  }

  public updatePaths(
    paths: { points: PathPoint3D[]; color: number }[],
    liveStroke?: { points: PathPoint3D[]; color: number } | null
  ) {
    this.clear();

    const all = liveStroke && liveStroke.points.length >= 2 ? [...paths, liveStroke] : paths;
    const coneGeo = new THREE.ConeGeometry(0.32, 0.85, 12);
    const dotGeo = new THREE.SphereGeometry(0.18, 10, 10);
    this.disposables.push(coneGeo, dotGeo);

    for (const entry of all) {
      if (entry.points.length < 2) continue;

      const pts = entry.points.map((p) => new THREE.Vector3(p.x, p.y + 0.22, p.z));
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const lineMat = new THREE.LineBasicMaterial({
        color: entry.color,
        depthTest: false,
        transparent: true,
        opacity: 0.92,
      });
      const markerMat = new THREE.MeshBasicMaterial({
        color: entry.color,
        depthTest: false,
        transparent: true,
        opacity: 0.9,
      });
      this.disposables.push(lineGeo, lineMat, markerMat);

      const line = new THREE.Line(lineGeo, lineMat);
      line.renderOrder = 900;
      this.group.add(line);

      // Start marker
      const startDot = new THREE.Mesh(dotGeo, markerMat);
      startDot.position.copy(pts[0]);
      startDot.renderOrder = 901;
      this.group.add(startDot);

      // Direction arrows along path + end tip
      const last = pts[pts.length - 1];
      const prev = pts[pts.length - 2];
      const dir = new THREE.Vector3().subVectors(last, prev);
      if (dir.lengthSq() > 0.001) {
        dir.normalize();
        const tip = new THREE.Mesh(coneGeo, markerMat);
        tip.position.copy(last);
        tip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        tip.renderOrder = 901;
        this.group.add(tip);
      }
    }
  }

  public dispose() {
    this.clear();
    this.group.parent?.remove(this.group);
  }
}
