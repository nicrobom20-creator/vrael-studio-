"use client";
import { useTexture } from "@react-three/drei";
import * as THREE from "three";
import { S } from "./store";

type K = "snow" | "snowN" | "snowR" | "snowAO" | "snowD" | "bark" | "barkN" | "barkR" | "barkAO" | "litter" | "litterN" | "soil" | "soilN";
export type Tex = Record<K, THREE.Texture>;

/** Фотосканы Poly Haven (CC0), полный PBR-набор. Десктоп — 2K, телефон — 1K. */
export function useTex(): Tex {
  const hi = S.tier === "high";
  const d = hi ? "/tex2k/" : "/tex/";
  const t = useTexture({
    snow: d + "snow_diff.webp", snowN: d + "snow_nor.webp", snowR: d + "snow_rough.webp", snowAO: d + "snow_ao.webp", snowD: d + "snow_disp.webp",
    bark: d + "bark_diff.webp", barkN: d + "bark_nor.webp", barkR: d + "bark_rough.webp", barkAO: d + "bark_ao.webp",
    litter: d + "litter_diff.webp", litterN: d + "litter_nor.webp",
    soil: d + "soil_diff.webp", soilN: d + "soil_nor.webp",
  }) as unknown as Tex;
  for (const [k, tx] of Object.entries(t)) {
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    tx.anisotropy = hi ? 16 : 4;
    tx.colorSpace = ["snow", "bark", "litter", "soil"].includes(k) ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  }
  return t;
}
