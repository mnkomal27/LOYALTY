import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

function drawQrMatrix(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const cells = 15;
  const cell = size / cells;
  ctx.fillStyle = '#09090B';

  const drawFinder = (cx: number, cy: number) => {
    ctx.fillRect(x + cx * cell, y + cy * cell, 4 * cell, 4 * cell);
    ctx.fillStyle = '#E4E4E7';
    ctx.fillRect(x + (cx + 0.7) * cell, y + (cy + 0.7) * cell, 2.6 * cell, 2.6 * cell);
    ctx.fillStyle = '#09090B';
    ctx.fillRect(x + (cx + 1.35) * cell, y + (cy + 1.35) * cell, 1.3 * cell, 1.3 * cell);
  };

  drawFinder(0, 0);
  drawFinder(cells - 4, 0);
  drawFinder(0, cells - 4);

  // Deterministic geometric pattern
  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      const inTL = r < 5 && c < 5;
      const inTR = r < 5 && c >= cells - 5;
      const inBL = r >= cells - 5 && c < 5;
      if (inTL || inTR || inBL) continue;
      if (((r * 7 + c * 13 + r * c) % 3) === 0) {
        ctx.fillRect(x + c * cell + 0.4, y + r * cell + 0.4, cell - 0.8, cell - 0.8);
      }
    }
  }
}

function createFrontCardTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 640;
  const ctx = canvas.getContext('2d')!;

  // Deep emerald-sapphire brushed metal gradient
  const grad = ctx.createLinearGradient(0, 0, 1024, 640);
  grad.addColorStop(0, '#0B3B36');
  grad.addColorStop(0.5, '#0F1C36');
  grad.addColorStop(1, '#1B2D4E');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 640);

  // Subtle ambient emerald & gold corner glows on the card surface
  const glowA = ctx.createRadialGradient(180, 120, 20, 180, 120, 420);
  glowA.addColorStop(0, 'rgba(16, 185, 129, 0.28)');
  glowA.addColorStop(1, 'transparent');
  ctx.fillStyle = glowA;
  ctx.fillRect(0, 0, 1024, 640);

  const glowB = ctx.createRadialGradient(860, 520, 20, 860, 520, 380);
  glowB.addColorStop(0, 'rgba(245, 158, 11, 0.22)');
  glowB.addColorStop(1, 'transparent');
  ctx.fillStyle = glowB;
  ctx.fillRect(0, 0, 1024, 640);

  // Fine horizontal brushed grain
  ctx.fillStyle = 'rgba(255,255,255,0.02)';
  for (let i = 0; i < 640; i += 3) {
    if ((i * 17) % 5 < 2) {
      ctx.fillRect(0, i, 1024, 1);
    }
  }

  // Hairline metallic frame
  ctx.strokeStyle = 'rgba(110,231,183,0.3)';
  ctx.lineWidth = 2;
  ctx.strokeRect(36, 36, 952, 568);

  // Brand mark
  ctx.fillStyle = '#F8FAFC';
  ctx.font = '700 32px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('MNPROJECTS', 76, 112);

  ctx.fillStyle = '#6EE7B7';
  ctx.font = '500 20px "IBM Plex Mono", monospace';
  ctx.fillText('LOYALTY PASS', 76, 146);

  // Stamp count
  ctx.textAlign = 'right';
  ctx.fillStyle = '#FDE68A';
  ctx.font = '600 42px "IBM Plex Mono", monospace';
  ctx.fillText('08 / 09', 944, 120);
  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 18px "Manrope", sans-serif';
  ctx.fillText('STAMPS COLLECTED', 944, 150);
  ctx.textAlign = 'left';

  // 9 metallic gold-emerald stamp slots
  const startX = 76;
  const startY = 235;
  const gap = 22;
  const box = 76;
  for (let i = 0; i < 9; i++) {
    const col = i % 5;
    const row = Math.floor(i / 5);
    const bx = startX + col * (box + gap);
    const by = startY + row * (box + gap);
    const filled = i < 8;

    ctx.beginPath();
    ctx.roundRect(bx, by, box, box, 14);
    if (filled) {
      const sGrad = ctx.createLinearGradient(bx, by, bx + box, by + box);
      sGrad.addColorStop(0, '#FDE68A');
      sGrad.addColorStop(1, '#34D399');
      ctx.fillStyle = sGrad;
      ctx.fill();
      ctx.fillStyle = '#06201B';
      ctx.font = '700 28px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('★', bx + box / 2, by + box / 2 + 1);
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.04)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(125,211,252,0.35)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#94A3B8';
      ctx.font = '500 22px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('9', bx + box / 2, by + box / 2 + 1);
    }
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  // Reward line
  ctx.fillStyle = '#F8FAFC';
  ctx.font = '600 26px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Buy 9, get the 10th free', 76, 515);
  ctx.fillStyle = '#93C5FD';
  ctx.font = '400 20px "IBM Plex Mono", monospace';
  ctx.fillText('MEMBER · CST-849201', 76, 554);

  // Embedded luminous QR plate
  ctx.beginPath();
  ctx.roundRect(746, 360, 200, 200, 18);
  ctx.fillStyle = '#F8FAFC';
  ctx.fill();
  drawQrMatrix(ctx, 766, 380, 160);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSilverQrCardTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 640;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 640, 640);
  grad.addColorStop(0, '#E4E4E7');
  grad.addColorStop(0.5, '#C7C7CE');
  grad.addColorStop(1, '#9898A2');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 640, 640);

  ctx.strokeStyle = 'rgba(9,9,11,0.18)';
  ctx.lineWidth = 3;
  ctx.strokeRect(28, 28, 584, 584);

  ctx.fillStyle = '#09090B';
  ctx.font = '700 26px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SECURE QR TOKEN', 320, 88);

  ctx.beginPath();
  ctx.roundRect(140, 128, 360, 360, 20);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  drawQrMatrix(ctx, 168, 156, 304);

  ctx.fillStyle = '#27272A';
  ctx.font = '500 20px "IBM Plex Mono", monospace';
  ctx.fillText('SCAN TO VERIFY', 320, 552);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRoundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -width / 2;
  const y = -height / 2;
  s.moveTo(x + radius, y);
  s.lineTo(x + width - radius, y);
  s.quadraticCurveTo(x + width, y, x + width, y + radius);
  s.lineTo(x + width, y + height - radius);
  s.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  s.lineTo(x + radius, y + height);
  s.quadraticCurveTo(x, y + height, x, y + height - radius);
  s.lineTo(x, y + radius);
  s.quadraticCurveTo(x, y, x + radius, y);
  return s;
}

export function LoyaltyCardScene() {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 500;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    camera.position.set(0, 0.15, 7.6);

    let renderer: THREE.WebGLRenderer;
    let envTarget: THREE.WebGLRenderTarget | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.5));
      renderer.setSize(width, height);
      container.appendChild(renderer.domElement);

      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = envTarget.texture;
      pmremGenerator.dispose();
    } catch {
      envTarget?.dispose();
      return;
    }
    const target = { rx: 0, ry: 0 };

    // Colored Studio Lighting Rig (emerald-cyan key + warm amber rim)
    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x064e3b, 0.95);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
    keyLight.position.set(5, 6, 6);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x34d399, 1.85);
    rimLight.position.set(-6, -2, -4);
    scene.add(rimLight);

    const warmRim = new THREE.DirectionalLight(0xfbbf24, 1.15);
    warmRim.position.set(4, -4, 3);
    scene.add(warmRim);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    // Composite 3D Hero Loyalty Card Group
    const heroGroup = new THREE.Group();
    const cardW = 3.85;
    const cardH = 2.4;
    const cardDepth = 0.075;

    const cardShape = createRoundedRectShape(cardW, cardH, 0.2);
    const bodyGeo = new THREE.ExtrudeGeometry(cardShape, {
      depth: cardDepth,
      bevelEnabled: true,
      bevelSegments: 4,
      steps: 1,
      bevelSize: 0.025,
      bevelThickness: 0.025,
    });
    bodyGeo.center();

    const brushedEdgeMat = new THREE.MeshPhysicalMaterial({
      color: 0xd4d4d8,
      metalness: 0.94,
      roughness: 0.22,
      clearcoat: 0.5,
      clearcoatRoughness: 0.18,
    });

    const bodyMesh = new THREE.Mesh(bodyGeo, brushedEdgeMat);
    heroGroup.add(bodyMesh);

    const frontTex = createFrontCardTexture();
    frontTex.anisotropy = maxAniso;

    const frontGeo = new THREE.PlaneGeometry(cardW - 0.06, cardH - 0.06);
    const frontMat = new THREE.MeshPhysicalMaterial({
      map: frontTex,
      metalness: 0.35,
      roughness: 0.38,
      clearcoat: 0.65,
      clearcoatRoughness: 0.2,
    });
    const frontPlate = new THREE.Mesh(frontGeo, frontMat);
    frontPlate.position.z = cardDepth / 2 + 0.027;
    heroGroup.add(frontPlate);

    const backMat = new THREE.MeshPhysicalMaterial({
      color: 0x16171a,
      metalness: 0.85,
      roughness: 0.34,
    });
    const backPlate = new THREE.Mesh(frontGeo, backMat);
    backPlate.position.z = -(cardDepth / 2 + 0.027);
    backPlate.rotation.y = Math.PI;
    heroGroup.add(backPlate);

    // Subtle metallic outer ring frame accents
    const ringGeo = new THREE.TorusGeometry(2.75, 0.015, 16, 120);
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      metalness: 0.9,
      roughness: 0.22,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.22,
      transparent: true,
      opacity: 0.45,
    });
    const orbitRing = new THREE.Mesh(ringGeo, ringMat);
    orbitRing.rotation.x = Math.PI / 2.25;
    orbitRing.rotation.y = 0.2;
    scene.add(orbitRing);

    heroGroup.position.set(-0.2, 0.1, 0.3);
    heroGroup.rotation.set(-0.1, -0.26, 0.05);
    scene.add(heroGroup);

    // Secondary Floating Silver 3D QR Card
    const qrGroup = new THREE.Group();
    const qrSize = 1.65;
    const qrShape = createRoundedRectShape(qrSize, qrSize, 0.14);
    const qrBodyGeo = new THREE.ExtrudeGeometry(qrShape, {
      depth: 0.055,
      bevelEnabled: true,
      bevelSegments: 3,
      steps: 1,
      bevelSize: 0.02,
      bevelThickness: 0.02,
    });
    qrBodyGeo.center();

    const qrBody = new THREE.Mesh(qrBodyGeo, brushedEdgeMat);
    qrGroup.add(qrBody);

    const qrTex = createSilverQrCardTexture();
    qrTex.anisotropy = maxAniso;
    const qrFaceGeo = new THREE.PlaneGeometry(qrSize - 0.05, qrSize - 0.05);
    const qrFaceMat = new THREE.MeshPhysicalMaterial({
      map: qrTex,
      metalness: 0.25,
      roughness: 0.35,
      clearcoat: 0.55,
    });
    const qrFront = new THREE.Mesh(qrFaceGeo, qrFaceMat);
    qrFront.position.z = 0.055 / 2 + 0.022;
    qrGroup.add(qrFront);

    const qrBack = new THREE.Mesh(qrFaceGeo, qrFaceMat);
    qrBack.position.z = -(0.055 / 2 + 0.022);
    qrBack.rotation.y = Math.PI;
    qrGroup.add(qrBack);

    qrGroup.position.set(1.85, -0.95, -0.6);
    qrGroup.rotation.set(0.08, 0.38, -0.06);
    scene.add(qrGroup);

    const onPointerMove = (ev: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      const nx = (ev.clientX - rect.left) / Math.max(rect.width, 1) - 0.5;
      const ny = (ev.clientY - rect.top) / Math.max(rect.height, 1) - 0.5;
      target.ry = nx * 0.45;
      target.rx = ny * 0.28;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 500;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let frameId = 0;
    let disposed = false;
    const timer = new THREE.Timer();
    timer.connect(document);

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    let isVisible = true;
    let loopRunning = false;

    const onVisibilityChange = () => {
      if (!document.hidden && isVisible && !loopRunning && !prefersReduced && !disposed) {
        timer.update();
        tick();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const scheduleNext = () => {
      if (disposed || prefersReduced || !isVisible || document.hidden) {
        loopRunning = false;
        return;
      }
      loopRunning = true;
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    const tick = () => {
      if (disposed) return;
      if ((!isVisible || document.hidden) && !prefersReduced) {
        loopRunning = false;
        return;
      }
      timer.update();
      const dt = Math.min(timer.getDelta(), 0.05);
      const t = timer.getElapsed();

      if (!prefersReduced) {
        heroGroup.rotation.y = THREE.MathUtils.damp(
          heroGroup.rotation.y,
          -0.26 + Math.sin(t * 0.45) * 0.14 + target.ry,
          4,
          dt,
        );
        heroGroup.rotation.x = THREE.MathUtils.damp(
          heroGroup.rotation.x,
          -0.1 + Math.cos(t * 0.35) * 0.05 + target.rx,
          4,
          dt,
        );
        heroGroup.position.y = 0.12 + Math.sin(t * 0.7) * 0.09;

        qrGroup.rotation.y = THREE.MathUtils.damp(
          qrGroup.rotation.y,
          0.35 + t * 0.25 + target.ry * 0.6,
          3.5,
          dt,
        );
        qrGroup.position.y = -0.92 + Math.cos(t * 0.85) * 0.12;
        orbitRing.rotation.z = t * 0.08;
      }

      try {
        renderer.render(scene, camera);
      } catch {
        loopRunning = false;
        return;
      }
      scheduleNext();
    };

    const observer =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            ([entry]) => {
              isVisible = Boolean(entry?.isIntersecting);
              if (isVisible && !document.hidden && !loopRunning && !prefersReduced && !disposed) {
                timer.update();
                tick();
              }
            },
            { threshold: 0.05 },
          )
        : null;
    observer?.observe(container);

    tick();

    return () => {
      disposed = true;
      observer?.disconnect();
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      timer.dispose();
      envTarget?.dispose();
      frontTex.dispose();
      qrTex.dispose();
      bodyGeo.dispose();
      frontGeo.dispose();
      qrBodyGeo.dispose();
      qrFaceGeo.dispose();
      ringGeo.dispose();
      brushedEdgeMat.dispose();
      frontMat.dispose();
      backMat.dispose();
      qrFaceMat.dispose();
      ringMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={mountRef}
      className="relative h-[380px] w-full sm:h-[460px] lg:h-[540px]"
      aria-label="Interactive 3D metallic loyalty card and QR pass showcase"
    />
  );
}
