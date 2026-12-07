import { BodyZone, RagdollConstraint, RagdollNode } from '../types/simulation';

export const PIXELS_PER_METER = 34;

export interface Ragdoll {
  nodes: RagdollNode[];
  constraints: RagdollConstraint[];
}

export function createRagdoll(
  anchorX: number,
  anchorY: number,
  pose: 'standing' | 'seated_car' | 'seated_bike' | 'seated_plane' = 'standing'
): Ragdoll {
  const nodes: RagdollNode[] = [];

  const add = (
    id: string,
    dx: number,
    dy: number,
    radius: number,
    mass: number,
    zone: BodyZone
  ) => {
    nodes.push({
      id,
      x: anchorX + dx,
      y: anchorY + dy,
      oldX: anchorX + dx,
      oldY: anchorY + dy,
      radius,
      mass,
      zone,
      stress: 0,
    });
  };

  if (pose === 'standing') {
    // anchorY is feet level
    add('head', 0, -56, 8.5, 1.2, 'head');      // 0
    add('neck', 0, -45, 4, 0.7, 'head');        // 1
    add('chest', 0, -34, 7.5, 2.2, 'torso');    // 2
    add('pelvis', 0, -20, 7, 2.0, 'torso');     // 3
    add('lElbow', -7, -30, 4.2, 0.8, 'arms');   // 4
    add('lHand', -9, -18, 3.8, 0.5, 'arms');    // 5
    add('rElbow', 7, -30, 4.2, 0.8, 'arms');    // 6
    add('rHand', 9, -18, 3.8, 0.5, 'arms');     // 7
    add('lKnee', -4, -10, 4.8, 1.0, 'legs');    // 8
    add('lFoot', -5, 0, 4.2, 0.7, 'legs');      // 9
    add('rKnee', 4, -10, 4.8, 1.0, 'legs');     // 10
    add('rFoot', 5, 0, 4.2, 0.7, 'legs');       // 11
  } else if (pose === 'seated_car' || pose === 'seated_plane') {
    // anchorX, anchorY is pelvis/seat center
    add('head', -2, -33, 8.5, 1.2, 'head');     // 0
    add('neck', -1, -22, 4, 0.7, 'head');       // 1
    add('chest', -2, -12, 7.5, 2.2, 'torso');   // 2
    add('pelvis', 0, 0, 7, 2.0, 'torso');       // 3
    add('lElbow', 8, -10, 4.2, 0.8, 'arms');    // 4
    add('lHand', 18, -14, 3.8, 0.5, 'arms');    // 5
    add('rElbow', 9, -8, 4.2, 0.8, 'arms');     // 6
    add('rHand', 19, -12, 3.8, 0.5, 'arms');    // 7
    add('lKnee', 14, -2, 4.8, 1.0, 'legs');     // 8
    add('lFoot', 22, 8, 4.2, 0.7, 'legs');      // 9
    add('rKnee', 15, 0, 4.8, 1.0, 'legs');      // 10
    add('rFoot', 23, 9, 4.2, 0.7, 'legs');      // 11
  } else {
    // seated_bike: leaning slightly forward
    add('head', 6, -34, 8.5, 1.2, 'head');      // 0
    add('neck', 4, -24, 4, 0.7, 'head');        // 1
    add('chest', 2, -14, 7.5, 2.2, 'torso');    // 2
    add('pelvis', -4, -1, 7, 2.0, 'torso');     // 3
    add('lElbow', 10, -11, 4.2, 0.8, 'arms');   // 4
    add('lHand', 19, -15, 3.8, 0.5, 'arms');    // 5
    add('rElbow', 11, -9, 4.2, 0.8, 'arms');    // 6
    add('rHand', 20, -13, 3.8, 0.5, 'arms');    // 7
    add('lKnee', 6, 6, 4.8, 1.0, 'legs');       // 8
    add('lFoot', 2, 16, 4.2, 0.7, 'legs');      // 9
    add('rKnee', -1, 8, 4.8, 1.0, 'legs');      // 10
    add('rFoot', 4, 15, 4.2, 0.7, 'legs');      // 11
  }

  const dist = (a: number, b: number) =>
    Math.hypot(nodes[a].x - nodes[b].x, nodes[a].y - nodes[b].y);

  const constraints: RagdollConstraint[] = [
    // Core spine
    { a: 0, b: 1, length: dist(0, 1), stiffness: 0.95, visible: true, width: 5, color: '#eab308' },
    { a: 1, b: 2, length: dist(1, 2), stiffness: 0.95, visible: true, width: 8, color: '#f59e0b' },
    { a: 2, b: 3, length: dist(2, 3), stiffness: 0.95, visible: true, width: 11, color: '#eab308' },

    // Left arm
    { a: 1, b: 4, length: dist(1, 4), stiffness: 0.9, visible: true, width: 5.5, color: '#f59e0b' },
    { a: 4, b: 5, length: dist(4, 5), stiffness: 0.9, visible: true, width: 4.5, color: '#fbbf24' },

    // Right arm
    { a: 1, b: 6, length: dist(1, 6), stiffness: 0.9, visible: true, width: 5.5, color: '#eab308' },
    { a: 6, b: 7, length: dist(6, 7), stiffness: 0.9, visible: true, width: 4.5, color: '#f59e0b' },

    // Left leg
    { a: 3, b: 8, length: dist(3, 8), stiffness: 0.92, visible: true, width: 7, color: '#eab308' },
    { a: 8, b: 9, length: dist(8, 9), stiffness: 0.92, visible: true, width: 5.5, color: '#f59e0b' },

    // Right leg
    { a: 3, b: 10, length: dist(3, 10), stiffness: 0.92, visible: true, width: 7, color: '#d97706' },
    { a: 10, b: 11, length: dist(10, 11), stiffness: 0.92, visible: true, width: 5.5, color: '#eab308' },

    // Structural invisible braces so spine doesn't fold completely flat
    { a: 0, b: 2, length: dist(0, 2), stiffness: 0.35, visible: false, width: 0, color: '' },
    { a: 1, b: 3, length: dist(1, 3), stiffness: 0.35, visible: false, width: 0, color: '' },
  ];

  return { nodes, constraints };
}

export function setRagdollVelocity(ragdoll: Ragdoll, vx: number, vy: number, dt: number) {
  for (const n of ragdoll.nodes) {
    n.oldX = n.x - vx * dt;
    n.oldY = n.y - vy * dt;
  }
}

export function translateRagdoll(ragdoll: Ragdoll, dx: number, dy: number) {
  for (const n of ragdoll.nodes) {
    n.x += dx;
    n.y += dy;
    n.oldX += dx;
    n.oldY += dy;
  }
}

export function solveRagdollConstraints(ragdoll: Ragdoll, iterations = 6) {
  for (let iter = 0; iter < iterations; iter++) {
    for (const c of ragdoll.constraints) {
      const a = ragdoll.nodes[c.a];
      const b = ragdoll.nodes[c.b];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 0.0001;
      const diff = ((d - c.length) / d) * c.stiffness;

      const totalMass = (a.pinned ? 0 : 1 / a.mass) + (b.pinned ? 0 : 1 / b.mass);
      if (totalMass === 0) continue;

      const invA = a.pinned ? 0 : 1 / a.mass / totalMass;
      const invB = b.pinned ? 0 : 1 / b.mass / totalMass;

      if (!a.pinned) {
        a.x += dx * diff * invA;
        a.y += dy * diff * invA;
      }
      if (!b.pinned) {
        b.x -= dx * diff * invB;
        b.y -= dy * diff * invB;
      }
    }
  }
}

export function drawCrashDummy(
  ctx: CanvasRenderingContext2D,
  ragdoll: Ragdoll,
  options: { helmet: boolean; seatbelt?: boolean; anchorX?: number; anchorY?: number }
) {
  const { nodes, constraints } = ragdoll;

  const getStressStroke = (stress: number, fallback: string) => {
    if (stress > 70) return '#ef4444';
    if (stress > 35) return '#f97316';
    return fallback;
  };

  // Back limbs first (right arm, right leg)
  const backIndices = [5, 6, 9, 10];
  const frontIndices = [0, 1, 2, 3, 4, 7, 8];

  const drawLimb = (c: RagdollConstraint) => {
    if (!c.visible) return;
    const a = nodes[c.a];
    const b = nodes[c.b];
    const avgStress = (a.stress + b.stress) * 0.5;

    ctx.lineCap = 'round';
    // Dark outline
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = c.width + 3;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    // Inner crash-test yellow/orange limb
    ctx.strokeStyle = getStressStroke(avgStress, c.color);
    ctx.lineWidth = c.width;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  };

  for (const idx of backIndices) {
    if (constraints[idx]) drawLimb(constraints[idx]);
  }
  for (const idx of frontIndices) {
    if (constraints[idx]) drawLimb(constraints[idx]);
  }

  // Seatbelt strap if buckled inside vehicle
  if (options.seatbelt && options.anchorX !== undefined && options.anchorY !== undefined) {
    const chest = nodes[2];
    const pelvis = nodes[3];
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(options.anchorX - 10, options.anchorY - 22);
    ctx.lineTo(chest.x, chest.y);
    ctx.lineTo(pelvis.x, pelvis.y);
    ctx.stroke();
  }

  // Calibration joint targets (shoulder/chest, pelvis, knees)
  const drawTargetDot = (x: number, y: number, r: number, stress: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = stress > 65 ? '#ef4444' : '#facc15';
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();

    // Black quadrants
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r, 0, Math.PI / 2);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r, Math.PI, (Math.PI * 3) / 2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  drawTargetDot(nodes[2].x, nodes[2].y, 4.8, nodes[2].stress);
  drawTargetDot(nodes[3].x, nodes[3].y, 4.5, nodes[3].stress);
  drawTargetDot(nodes[8].x, nodes[8].y, 3.2, nodes[8].stress);
  drawTargetDot(nodes[10].x, nodes[10].y, 3.2, nodes[10].stress);

  // Head
  const head = nodes[0];
  const neck = nodes[1];
  const headAngle = Math.atan2(head.y - neck.y, head.x - neck.x) + Math.PI / 2;

  ctx.save();
  ctx.translate(head.x, head.y);
  ctx.rotate(headAngle);

  // Head circle
  ctx.beginPath();
  ctx.arc(0, 0, head.radius, 0, Math.PI * 2);
  ctx.fillStyle = head.stress > 70 ? '#ef4444' : head.stress > 35 ? '#fb923c' : '#facc15';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#0f172a';
  ctx.stroke();

  // Classic crash-test head quadrant mark
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, 4.2, -Math.PI / 2, 0);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, 4.2, Math.PI / 2, Math.PI);
  ctx.closePath();
  ctx.fill();

  // Optional protective helmet
  if (options.helmet) {
    ctx.beginPath();
    ctx.arc(0, -1, head.radius + 2.8, Math.PI * 0.92, Math.PI * 2.08);
    ctx.lineWidth = 3;
    ctx.fillStyle = '#e2e8f0';
    ctx.fill();
    ctx.strokeStyle = '#0284c7';
    ctx.stroke();

    // Visor stripe
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(2, -3, head.radius + 1.5, 4);
  }

  ctx.restore();
}
