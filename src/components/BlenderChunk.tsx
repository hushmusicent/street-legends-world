import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Coordinates } from '../types/game';

/**
 * Blender-designed OpenStreetMap chunk (downtown Toledo) exported as GLB.
 * The model is centered on CHUNK_CENTER; as the player walks, the chunk
 * slides under the fixed tilted camera. MapLibre still supplies real-world
 * position/collision underneath.
 */
export const CHUNK_CENTER: Coordinates = { lat: 41.6528, lng: -83.5382 };
const ROT = (-38 * Math.PI) / 180; // Toledo grid alignment used in Blender

export function chunkOffsetMeters(pos: Coordinates): { x: number; y: number } {
  const east =
    (pos.lng - CHUNK_CENTER.lng) * 111320 * Math.cos((CHUNK_CENTER.lat * Math.PI) / 180);
  const north = (pos.lat - CHUNK_CENTER.lat) * 110540;
  return {
    x: east * Math.cos(ROT) - north * Math.sin(ROT),
    y: east * Math.sin(ROT) + north * Math.cos(ROT),
  };
}

interface Props {
  posRef: React.MutableRefObject<Coordinates>;
}

export const BlenderChunk: React.FC<Props> = ({ posRef }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xdfefff, 0x8a7f63, 1.15));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(60, 120, -40);
    scene.add(sun);

    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 600);
    camera.position.set(0, 118, 86);
    camera.lookAt(0, 0, 0);

    let model: THREE.Object3D | null = null;
    let disposed = false;
    // GLB ships base64-encoded (GitHub bridge is text-only)
    fetch('/models/toledo-chunk.glb.b64.txt')
      .then((r) => r.text())
      .then((b64) => {
        const bin = atob(b64.replace(/\s/g, ''));
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        new GLTFLoader().parse(bytes.buffer, '', (gltf) => {
          if (disposed) return;
          model = gltf.scene;
          model.rotation.y = ROT; // square Toledo grid to screen
          scene.add(model);
        });
      })
      .catch((err) => console.warn('Blender chunk failed to load', err));

    let raf = 0;
    const resize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      renderer.setSize(w, h, false);
      const halfW = 31; // ~1 block close, GTA 1 scale
      const halfH = halfW * (h / w);
      camera.left = -halfW;
      camera.right = halfW;
      camera.top = halfH;
      camera.bottom = -halfH;
      camera.updateProjectionMatrix();
    };
    resize();
    window.addEventListener('resize', resize);

    const tick = () => {
      if (model) {
        const off = chunkOffsetMeters(posRef.current);
        // GLB: x = Blender x, z = -Blender y
        model.position.set(-off.x, 0, off.y);
        model.visible = Math.hypot(off.x, off.y) < 420;
      }
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      renderer.dispose();
    };
  }, [posRef]);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 z-[7] pointer-events-none w-full h-full"
      aria-label="Blender Toledo chunk"
    />
  );
};
