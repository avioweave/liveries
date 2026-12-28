// three.js helper: a material that paints a livery mask with your three colors, lit like any other material.
//
// You pass THREE in, so this package has no three.js dependency and works with whatever copy your page loads.
//
//   const material = createLiveryMaterial(THREE, { mask, colors, surface })
//
// mask: the asset's mask (a THREE.Texture, canvas or image); colors: { primary, accent, base } as '#RRGGBB';
// surface: the surface record from livery.json (or a resolveSurface() result) for its flips, rotation and wrap.
//
// The small shader: for every pixel, paint = r * primary + g * accent + b * base, in linear light. The mask is data,
// not a picture, so it is marked NoColorSpace (no sRGB decoding). U wraps as the surface says (clamp, or repeat for
// balloon gores, skirt and basket); V always clamps. Flips and rotation become the texture's UV matrix.
import { threeTextureMatrix } from './surfaces.js'

const PROGRAM_KEY = 'avioweave-livery-2'

// The paint's finish (MeshStandardMaterial roughness and metalness). Plain painted parts of a model (a nose cap, an
// unpainted panel in the base color) should use the same values so they shine like the livery next to them.
export const LIVERY_FINISH = Object.freeze({ roughness: 0.45, metalness: 0.05 })

// Turn a mask into a texture set up for one surface. A texture that is already in use for a different surface
// setup is cloned (sharing the same image), so one mask can serve several faces.
export function prepareMaskTexture (THREE, mask, surface = {}) {
  let texture
  if (mask && mask.isTexture) {
    texture = mask.userData?.liverySetup ? mask.clone() : mask
  } else if (mask && typeof mask === 'object') {
    texture = mask.getContext ? new THREE.CanvasTexture(mask) : new THREE.Texture(mask)
  } else {
    throw new TypeError('createLiveryMaterial needs a mask: a THREE.Texture, canvas, image or ImageBitmap')
  }
  texture.colorSpace = THREE.NoColorSpace
  texture.wrapS = surface.wrapU === 'repeat' ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
  texture.wrapT = THREE.ClampToEdgeWrapping
  texture.matrixAutoUpdate = false
  texture.matrix.set(...threeTextureMatrix(surface))
  texture.userData = { ...texture.userData, liverySetup: true }
  texture.needsUpdate = true
  return texture
}

// Make the material. options:
//   mask      the asset's mask (see prepareMaskTexture)
//   colors    { primary, accent, base } as '#RRGGBB' (sRGB, like CSS); three.js converts them to linear light
//   surface   the surface record (flipU, flipV, rotationDegrees, wrapU); leave out for an unflipped clamp
//   material  extra MeshStandardMaterial options (roughness, metalness, side ...)
export function createLiveryMaterial (THREE, { mask, colors, surface = {}, material = {} } = {}) {
  const uniforms = {
    liveryPrimary: { value: new THREE.Color() },
    liveryAccent: { value: new THREE.Color() },
    liveryBase: { value: new THREE.Color() }
  }
  const result = new THREE.MeshStandardMaterial({ ...LIVERY_FINISH, ...material })
  result.map = prepareMaskTexture(THREE, mask, surface)
  result.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 liveryPrimary;\nuniform vec3 liveryAccent;\nuniform vec3 liveryBase;')
      .replace('#include <map_fragment>', [
        '#ifdef USE_MAP',
        '  vec3 liveryMask = texture2D( map, vMapUv ).rgb;',
        '  liveryMask /= max( liveryMask.r + liveryMask.g + liveryMask.b, 1e-4 );',
        '  diffuseColor.rgb *= liveryMask.r * liveryPrimary + liveryMask.g * liveryAccent + liveryMask.b * liveryBase;',
        '#endif'
      ].join('\n'))
  }
  result.customProgramCacheKey = () => PROGRAM_KEY
  result.userData.liveryUniforms = uniforms
  setLiveryColors(result, colors)
  return result
}

// Change the three paints of a livery material (cheap: no recompile).
export function setLiveryColors (material, colors = {}) {
  const uniforms = material.userData.liveryUniforms
  if (!uniforms) throw new TypeError('setLiveryColors needs a material made by createLiveryMaterial')
  if (colors.primary) uniforms.liveryPrimary.value.set(colors.primary)
  if (colors.accent) uniforms.liveryAccent.value.set(colors.accent)
  if (colors.base) uniforms.liveryBase.value.set(colors.base)
  return material
}
