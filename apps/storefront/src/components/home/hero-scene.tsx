"use client";
import { Canvas, useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import {
  AdditiveBlending,
  Color,
  type Points,
  type ShaderMaterial,
} from "three";
const vertexShader = `uniform float uTime;attribute float aSize;varying float vGlow;void main(){vec3 pos=position;pos.y+=sin(uTime*0.18+position.x*2.0)*0.12;pos.x+=sin(uTime*0.12+position.z)*0.10;vec4 mv=modelViewMatrix*vec4(pos,1.0);gl_Position=projectionMatrix*mv;gl_PointSize=min(12.0,aSize*(70.0/-mv.z));vGlow=0.45+0.35*sin(uTime*0.7+position.x*3.0);}`;
const fragmentShader = `uniform vec3 uColor;varying float vGlow;void main(){float d=length(gl_PointCoord-vec2(0.5));float glow=smoothstep(0.5,0.03,d);gl_FragColor=vec4(uColor,glow*vGlow*0.55);}`;
function ReadingLight() {
  const points = useRef<Points>(null);
  const material = useRef<ShaderMaterial>(null);
  const { positions, sizes, uniforms } = useMemo(() => {
    const count = 64;
    const positions = new Float32Array(count * 3),
      sizes = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = Math.sin(i * 127.1) * 5.6;
      positions[i * 3 + 1] = Math.cos(i * 311.7) * 2.4;
      positions[i * 3 + 2] = -1 - (i % 9) * 0.42;
      sizes[i] = 0.5 + (i % 5) * 0.18;
    }
    return {
      positions,
      sizes,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new Color("#f4c76d") },
      },
    };
  }, []);
  useFrame((state, delta) => {
    if (material.current)
      material.current.uniforms.uTime.value += Math.min(delta, 0.05);
    if (points.current) {
      points.current.rotation.y = state.pointer.x * 0.025;
      points.current.rotation.x = -state.pointer.y * 0.015;
    }
  });
  return (
    <points ref={points} frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-aSize" args={[sizes, 1]} />
      </bufferGeometry>
      <shaderMaterial
        ref={material}
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={AdditiveBlending}
      />
    </points>
  );
}
export default function HeroScene() {
  return (
    <Canvas
      camera={{ position: [0, 0, 4], fov: 48 }}
      dpr={[1, 1.35]}
      gl={{ alpha: true, antialias: false, powerPreference: "low-power" }}
      fallback={<span />}
      onCreated={({ gl }) => gl.setClearColor(0x000000, 0)}
    >
      <ReadingLight />
    </Canvas>
  );
}
