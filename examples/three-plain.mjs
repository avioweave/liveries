// The same thing with plain three.js and no library: the whole trick is ~25 lines.
// surface: a record from livery.json "surfaces"; colors: { primary, accent, base } as '#RRGGBB'.
export function plainLiveryMaterial (THREE, maskTexture, surface, colors) {
  // 1. The mask is data, not a picture: no sRGB decoding. U repeats only where the surface says so.
  maskTexture.colorSpace = THREE.NoColorSpace
  maskTexture.wrapS = surface.wrapU === 'repeat' ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
  maskTexture.wrapT = THREE.ClampToEdgeWrapping
  // 2. Display -> stored picture: undo the flips, then the clockwise rotation (top-left UVs) ...
  const toSource = (u, v) => {
    if (surface.flipU) u = 1 - u
    if (surface.flipV) v = 1 - v
    return surface.rotationDegrees === 90 ? [v, 1 - u] : [u, v]
  }
  const o = toSource(0, 0); const x = toSource(1, 0); const y = toSource(0, 1)
  const [a, b, c, d, e, f] = [x[0] - o[0], y[0] - o[0], o[0], x[1] - o[1], y[1] - o[1], o[1]]
  // ... as a texture matrix in three.js's bottom-left UVs.
  maskTexture.matrixAutoUpdate = false
  maskTexture.matrix.set(a, -b, b + c, -d, e, 1 - e - f, 0, 0, 1)
  // 3. paint = r * primary + g * accent + b * base, in linear light (THREE.Color converts the hex for us).
  const uniforms = { primary: { value: new THREE.Color(colors.primary) }, accent: { value: new THREE.Color(colors.accent) }, base: { value: new THREE.Color(colors.base) } }
  const material = new THREE.MeshStandardMaterial({ map: maskTexture, roughness: 0.5 })
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 primary, accent, base;')
      .replace('#include <map_fragment>', 'vec3 m = texture2D(map, vMapUv).rgb; diffuseColor.rgb *= m.r * primary + m.g * accent + m.b * base;')
  }
  material.userData.uniforms = uniforms
  return material
}
