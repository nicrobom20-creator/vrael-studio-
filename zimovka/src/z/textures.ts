"use client";
import { useTexture } from "@react-three/drei";
import * as THREE from "three";

export type Tex = Record<"snow" | "snowN" | "snowArm" | "bark" | "barkN" | "litter" | "litterN" | "soil" | "soilN", THREE.Texture>;

/** PBR-текстуры Poly Haven (CC0), пережаты в WebP 1K */
export function useTex(): Tex {
  const t = useTexture({
    snow: "/tex/snow_diff.webp", snowN: "/tex/snow_nor.webp", snowArm: "/tex/snow_arm.webp",
    bark: "/tex/bark_diff.webp", barkN: "/tex/bark_nor.webp",
    litter: "/tex/litter_diff.webp", litterN: "/tex/litter_nor.webp",
    soil: "/tex/soil_diff.webp", soilN: "/tex/soil_nor.webp",
  }) as unknown as Tex;
  for (const [k, tx] of Object.entries(t)) {
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    tx.anisotropy = 8;
    tx.colorSpace = k === "snow" || k === "bark" || k === "litter" || k === "soil" ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  }
  return t;
}
