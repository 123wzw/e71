struct Vertex {
  position: vec3<f32>,
  normal: vec3<f32>,
  uv: vec2<f32>,
  materialIndex: u32
};

struct Material {
  color: vec3<f32>,
  emissive: vec3<f32>,
  roughness: f32,
  metalness: f32
};

struct VoxelUniforms {
  voxelGridSize: u32,
  voxelSize: f32,
  gridMin: vec3<f32>,
  gridMax: vec3<f32>,
  triangleCount: u32
};

@group(0) @binding(0) var<uniform> uniforms: VoxelUniforms;
@group(0) @binding(1) var<storage, read> vertices: array<Vertex>;
@group(0) @binding(2) var<storage, read> indices: array<u32>;
@group(0) @binding(3) var<storage, read> materials: array<Material>;
@group(0) @binding(4) var<storage, read_write> voxelGrid: array<atomic<u32>>;

fn worldToVoxel(worldPos: vec3<f32>) -> vec3<i32> {
  let gridSize = f32(uniforms.voxelGridSize);
  let normalized = (worldPos - uniforms.gridMin) / (uniforms.gridMax - uniforms.gridMin);
  return vec3<i32>(floor(normalized * gridSize));
}

fn voxelToWorld(voxelPos: vec3<i32>) -> vec3<f32> {
  let gridSize = f32(uniforms.voxelGridSize);
  let normalized = (vec3<f32>(voxelPos) + vec3<f32>(0.5)) / gridSize;
  return uniforms.gridMin + normalized * (uniforms.gridMax - uniforms.gridMin);
}

fn intersectsTriangle(
  voxelCenter: vec3<f32>,
  voxelHalfExtent: f32,
  v0: vec3<f32>,
  v1: vec3<f32>,
  v2: vec3<f32>
) -> bool {
  let boxMin = voxelCenter - vec3<f32>(voxelHalfExtent);
  let boxMax = voxelCenter + vec3<f32>(voxelHalfExtent);

  let triMin = min(min(v0, v1), v2);
  let triMax = max(max(v0, v1), v2);

  if (boxMax.x < triMin.x || boxMin.x > triMax.x ||
      boxMax.y < triMin.y || boxMin.y > triMax.y ||
      boxMax.z < triMin.z || boxMin.z > triMax.z) {
    return false;
  }

  return true;
}

fn packVoxelData(color: vec3<f32>, emissive: vec3<f32>) -> u32 {
  let r = u32(clamp(color.r, 0.0, 1.0) * 31.0) & 0x1Fu;
  let g = u32(clamp(color.g, 0.0, 1.0) * 31.0) & 0x1Fu;
  let b = u32(clamp(color.b, 0.0, 1.0) * 31.0) & 0x1Fu;
  let er = u32(clamp(emissive.r, 0.0, 1.0) * 7.0) & 0x7u;
  let eg = u32(clamp(emissive.g, 0.0, 1.0) * 7.0) & 0x7u;
  let eb = u32(clamp(emissive.b, 0.0, 1.0) * 7.0) & 0x7u;
  
  return (r << 27u) | (g << 22u) | (b << 17u) | (er << 14u) | (eg << 11u) | (eb << 8u) | 0x80u;
}

fn intersectsTrianglePrecise(
  voxelMin: vec3<f32>,
  voxelMax: vec3<f32>,
  v0: vec3<f32>,
  v1: vec3<f32>,
  v2: vec3<f32>
) -> bool {
  let triMin = min(min(v0, v1), v2);
  let triMax = max(max(v0, v1), v2);

  if (voxelMax.x < triMin.x || voxelMin.x > triMax.x ||
      voxelMax.y < triMin.y || voxelMin.y > triMax.y ||
      voxelMax.z < triMin.z || voxelMin.z > triMax.z) {
    return false;
  }

  let center = (voxelMin + voxelMax) * 0.5;
  let halfExtent = (voxelMax - voxelMin) * 0.5;
  
  let edge1 = v1 - v0;
  let edge2 = v2 - v0;
  let normal = cross(edge1, edge2);
  
  let v0ToCenter = center - v0;
  let proj = dot(v0ToCenter, normal);
  let radius = dot(abs(halfExtent), abs(normal));
  
  if (abs(proj) > radius) {
    return false;
  }

  return true;
}

@compute @workgroup_size(8, 8, 8)
fn main(@builtin(global_invocation_id) globalId: vec3<u32>) {
  let gridSize = uniforms.voxelGridSize;
  
  if (globalId.x >= gridSize || globalId.y >= gridSize || globalId.z >= gridSize) {
    return;
  }

  let voxelIndex = globalId.x + globalId.y * gridSize + globalId.z * gridSize * gridSize;
  
  atomicStore(&voxelGrid[voxelIndex], 0u);
  
  let voxelPosI = vec3<i32>(globalId);
  let voxelCenter = voxelToWorld(voxelPosI);
  let voxelHalfExtent = uniforms.voxelSize * 0.5;
  
  let voxelMin = voxelCenter - vec3<f32>(voxelHalfExtent);
  let voxelMax = voxelCenter + vec3<f32>(voxelHalfExtent);

  var accumulatedColor = vec3<f32>(0.0);
  var accumulatedEmissive = vec3<f32>(0.0);
  var hitCount = 0u;

  for (var triIdx: u32 = 0u; triIdx < uniforms.triangleCount; triIdx++) {
    let i0 = indices[triIdx * 3u];
    let i1 = indices[triIdx * 3u + 1u];
    let i2 = indices[triIdx * 3u + 2u];

    let v0 = vertices[i0].position;
    let v1 = vertices[i1].position;
    let v2 = vertices[i2].position;

    if (intersectsTrianglePrecise(voxelMin, voxelMax, v0, v1, v2)) {
      let matIndex = vertices[i0].materialIndex;
      let material = materials[matIndex];
      
      accumulatedColor += material.color;
      accumulatedEmissive += material.emissive;
      hitCount++;
    }
  }

  if (hitCount > 0u) {
    accumulatedColor /= f32(hitCount);
    accumulatedEmissive /= f32(hitCount);
    
    let packedData = packVoxelData(accumulatedColor, accumulatedEmissive);
    atomicStore(&voxelGrid[voxelIndex], packedData);
  }
}
