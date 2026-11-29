import * as THREE from 'three';

type ArtworkOptions = {
  scale: number | readonly [number, number];
  strength: number;
  colorMix?: number;
  relief?: number;
};

const TRI_PLANAR_VERTEX = `
  vec4 artWorld = vec4(position, 1.0);
  vec3 artNormal = normal;
  #ifdef USE_INSTANCING
    artWorld = instanceMatrix * artWorld;
    artNormal = mat3(instanceMatrix) * artNormal;
  #endif
  vInvitationArtPosition = (modelMatrix * artWorld).xyz;
  vInvitationArtNormal = mat3(modelMatrix) * artNormal;
`;

const TRI_PLANAR_SAMPLE = `
  vec3 blendAxis = abs(normalize(vInvitationArtNormal));
  blendAxis = max(vec3(0.0001), blendAxis * blendAxis * blendAxis);
  blendAxis /= blendAxis.x + blendAxis.y + blendAxis.z;
  vec3 artPosition = vInvitationArtPosition * invitationArtScale.x;
  vec3 imageDetail =
    texture2D(invitationArtwork, artPosition.zy).rgb * blendAxis.x
    + texture2D(invitationArtwork, artPosition.xz).rgb * blendAxis.y
    + texture2D(invitationArtwork, artPosition.xy).rgb * blendAxis.z;
`;

export function applyWalkthroughArtwork(
  material: THREE.MeshStandardMaterial,
  texture: THREE.Texture | null | undefined,
  { scale, strength, colorMix = 0, relief = 0 }: ArtworkOptions,
) {
  if (!texture) return material;
  const triplanar = typeof scale === 'number';
  const dimensions: readonly [number, number] = triplanar ? [scale, scale] : scale;
  const varyings = triplanar
    ? 'varying vec3 vInvitationArtPosition; varying vec3 vInvitationArtNormal;'
    : 'varying vec2 vInvitationArtUV;';
  const baseCompile = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    baseCompile.call(material, shader, renderer);
    shader.uniforms.invitationArtwork = { value: texture };
    shader.uniforms.invitationArtScale = { value: new THREE.Vector2(...dimensions) };
    shader.uniforms.invitationArtStrength = { value: strength };
    shader.uniforms.invitationArtColor = { value: colorMix };
    shader.uniforms.invitationArtRelief = { value: relief };
    shader.vertexShader = varyings + '\n' + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n' + (triplanar ? TRI_PLANAR_VERTEX : 'vInvitationArtUV = uv;'));
    shader.fragmentShader = varyings + `
      uniform sampler2D invitationArtwork;
      uniform vec2 invitationArtScale;
      uniform float invitationArtStrength;
      uniform float invitationArtColor;
      uniform float invitationArtRelief;
    ` + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      ${triplanar ? TRI_PLANAR_SAMPLE : 'vec3 imageDetail = texture2D(invitationArtwork, vInvitationArtUV * invitationArtScale).rgb;'}
      float artworkLuma = dot(imageDetail, vec3(0.2126, 0.7152, 0.0722));
      float textureShade = 0.52 + 1.19 * sqrt(artworkLuma);
      vec3 detailedColor = diffuseColor.rgb * textureShade;
      // Preserve the invitation's palette while letting each image contribute colour and grain.
      detailedColor = mix(detailedColor, imageDetail * 0.84, invitationArtColor);
      diffuseColor.rgb = mix(diffuseColor.rgb, detailedColor, invitationArtStrength);
    `);
    if (relief > 0) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        vec3 artDX = dFdx(-vViewPosition);
        vec3 artDY = dFdy(-vViewPosition);
        vec3 artRight = cross(artDY, normal);
        vec3 artUp = cross(normal, artDX);
        float artDet = dot(artDX, artRight);
        vec3 artGradient = sign(artDet) * (dFdx(artworkLuma) * artRight + dFdy(artworkLuma) * artUp);
        normal = normalize(max(abs(artDet), 0.0000001) * normal - artGradient * invitationArtRelief);
      `);
    }
  };
  material.customProgramCacheKey = () => `walkthrough-art-${triplanar ? 'triplanar' : 'uv'}${relief > 0 ? '-relief' : ''}`;
  return material;
}
