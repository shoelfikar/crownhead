import { DoubleSide, Mesh, MeshPhysicalMaterial, MeshStandardMaterial } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import setUrl from './checkers.glb?url'
import type { PieceModels } from './pieces.ts'

export type Models = PieceModels & { readonly board: readonly Mesh[] }

/** Loads the wooden set made by tools/blender/make-set.py. */
export async function loadModels(): Promise<Models> {
  const { scene } = await new GLTFLoader().loadAsync(setUrl)

  function wooden(name: string): Mesh {
    const mesh = scene.getObjectByName(name) as Mesh
    const { map, normalMap, roughness } = mesh.material as MeshStandardMaterial
    // Seen at a low angle, the grain blurs without anisotropic filtering.
    if (map) map.anisotropy = 8
    // The thin varnish is what makes it read as polished wood. Pieces have no underside, so both
    // faces have to cast shadows.
    mesh.material = new MeshPhysicalMaterial({
      map, normalMap, roughness, clearcoat: 0.25, clearcoatRoughness: 0.38, shadowSide: DoubleSide,
    })
    mesh.castShadow = mesh.receiveShadow = true
    return mesh
  }

  function crown(color: string): Mesh {
    const mesh = (scene.getObjectByName('Crown') as Mesh).clone()
    mesh.material = new MeshStandardMaterial({ color, metalness: 1, roughness: 0.3 })
    return mesh
  }

  return {
    board: [wooden('Top'), wooden('Frame')],
    light: wooden('PieceLight'),
    dark: wooden('PieceDark'),
    lightCrown: crown('#7a3b12'),
    darkCrown: crown('#f0b95a'),
  }
}
