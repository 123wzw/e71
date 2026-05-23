struct VCTUniforms {
  frameWidth: u32,
  frameHeight: u32,
  voxelGridSize: u32,
  voxelSize: f32,
  gridMin: vec3<f32>,
  gridMax: vec3<f32>,
  inverseView: mat4x4<f32>,
  inverseProjection: mat4x4<f32>,
  coneSteps: u32,
  indirectIntensity: f32,
  showVoxels: u32
};

struct CameraRay {
  origin: vec3<f32>,
  direction: vec3<f32>
};

@group(0) @binding(0) var<uniform> uniforms: VCTUniforms;
@group(0) @binding(1) var<storage, read> voxelGrid: array<u32>;
@group(0) @binding(2) var texture_out: texture_storage_2d<rgba16float, write>;

fn unpackVoxelData(packed: u32) -> vec4<f32> {
  let valid = (packed & 0x80u) != 0u;
  if (!valid) {
    return vec4<f32>(0.0, 0.0, 0.0, 0.0);
  }
  
  let r = f32((packed >> 27u) & 0x1Fu) / 31.0;
  let g = f32((packed >> 22u) & 0x1Fu) / 31.0;
  let b = f32((packed >> 17u) & 0x1Fu) / 31.0;
  let er = f32((packed >> 14u) & 0x7u) / 7.0;
  let eg = f32((packed >> 11u) & 0x7u) / 7.0;
  let eb = f32((packed >> 8u) & 0x7u) / 7.0;
  
  return vec4<f32>(r + er, g + eg, b + eb, 1.0);
}

fn sampleVoxelGrid(pos: vec3<f32>) -> vec4<f32> {
  let gridSize = f32(uniforms.voxelGridSize);
  let normalized = (pos - uniforms.gridMin) / (uniforms.gridMax - uniforms.gridMin);
  
  let voxelPos = vec3<i32>(floor(normalized * gridSize));
  
  if (voxelPos.x < 0 || voxelPos.x >= i32(uniforms.voxelGridSize) ||
      voxelPos.y < 0 || voxelPos.y >= i32(uniforms.voxelGridSize) ||
      voxelPos.z < 0 || voxelPos.z >= i32(uniforms.voxelGridSize)) {
    return vec4<f32>(0.0, 0.0, 0.0, 0.0);
  }
  
  let index = u32(voxelPos.x) + u32(voxelPos.y) * uniforms.voxelGridSize + 
              u32(voxelPos.z) * uniforms.voxelGridSize * uniforms.voxelGridSize;
  
  return unpackVoxelData(voxelGrid[index]);
}

fn trilinearSample(pos: vec3<f32>) -> vec3<f32> {
  let gridSize = f32(uniforms.voxelGridSize);
  let normalized = (pos - uniforms.gridMin) / (uniforms.gridMax - uniforms.gridMin);
  let gridPos = normalized * gridSize - vec3<f32>(0.5);
  
  let basePos = vec3<i32>(floor(gridPos));
  let frac = fract(gridPos);
  
  var samples: array<vec4<f32>, 8>;
  
  for (var z: i32 = 0; z < 2; z++) {
    for (var y: i32 = 0; y < 2; y++) {
      for (var x: i32 = 0; x < 2; x++) {
        let samplePos = basePos + vec3<i32>(x, y, z);
        if (samplePos.x < 0 || samplePos.x >= i32(uniforms.voxelGridSize) ||
            samplePos.y < 0 || samplePos.y >= i32(uniforms.voxelGridSize) ||
            samplePos.z < 0 || samplePos.z >= i32(uniforms.voxelGridSize)) {
          samples[z * 4 + y * 2 + x] = vec4<f32>(0.0);
        } else {
          let index = u32(samplePos.x) + u32(samplePos.y) * uniforms.voxelGridSize + 
                      u32(samplePos.z) * uniforms.voxelGridSize * uniforms.voxelGridSize;
          samples[z * 4 + y * 2 + x] = unpackVoxelData(voxelGrid[index]);
        }
      }
    }
  }
  
  let c00 = mix(samples[0].rgb, samples[1].rgb, frac.x);
  let c01 = mix(samples[2].rgb, samples[3].rgb, frac.x);
  let c10 = mix(samples[4].rgb, samples[5].rgb, frac.x);
  let c11 = mix(samples[6].rgb, samples[7].rgb, frac.x);
  
  let c0 = mix(c00, c01, frac.y);
  let c1 = mix(c10, c11, frac.y);
  
  return mix(c0, c1, frac.z);
}

fn generateConeDirections(normal: vec3<f32>) -> array<vec3<f32>, 6> {
  var directions: array<vec3<f32>, 6>;
  
  let tangent = normalize(cross(normal, vec3<f32>(0.0, 1.0, 0.0)));
  let bitangent = cross(normal, tangent);
  
  directions[0] = normalize(normal + tangent * 0.5 + bitangent * 0.5);
  directions[1] = normalize(normal + tangent * 0.5 - bitangent * 0.5);
  directions[2] = normalize(normal - tangent * 0.5 + bitangent * 0.5);
  directions[3] = normalize(normal - tangent * 0.5 - bitangent * 0.5);
  directions[4] = normalize(normal + tangent * 0.7);
  directions[5] = normalize(normal - tangent * 0.7);
  
  return directions;
}

fn coneTrace(origin: vec3<f32>, direction: vec3<f32>, coneAngle: f32) -> vec3<f32> {
  var accumulatedColor = vec3<f32>(0.0);
  var accumulatedWeight = 0.0;
  
  let stepSize = uniforms.voxelSize * 2.0;
  var pos = origin + direction * uniforms.voxelSize * 2.0;
  
  for (var step: u32 = 0u; step < uniforms.coneSteps; step++) {
    let distance = f32(step) * stepSize;
    let coneRadius = distance * tan(coneAngle);
    
    let voxelSample = sampleVoxelGrid(pos);
    
    if (voxelSample.a > 0.0) {
      let weight = 1.0 - accumulatedWeight;
      accumulatedColor += voxelSample.rgb * voxelSample.a * weight;
      accumulatedWeight += voxelSample.a * weight;
      
      if (accumulatedWeight >= 0.95) {
        break;
      }
    }
    
    pos += direction * stepSize;
    
    if (pos.x < uniforms.gridMin.x || pos.x > uniforms.gridMax.x ||
        pos.y < uniforms.gridMin.y || pos.y > uniforms.gridMax.y ||
        pos.z < uniforms.gridMin.z || pos.z > uniforms.gridMax.z) {
      break;
    }
  }
  
  return accumulatedColor;
}

fn getCameraRay(uv: vec2<f32>) -> CameraRay {
  let clipSpace = vec4<f32>(uv * 2.0 - vec2<f32>(1.0), 0.0, 1.0);
  let viewSpace = uniforms.inverseProjection * clipSpace;
  let worldSpace = uniforms.inverseView * vec4<f32>(viewSpace.xyz / viewSpace.w, 0.0);
  
  var ray: CameraRay;
  ray.origin = uniforms.inverseView[3].xyz;
  ray.direction = normalize(worldSpace.xyz);
  
  return ray;
}

fn intersectScene(ray: CameraRay) -> vec4<f32> {
  var closestHit = 1e6;
  var hitNormal = vec3<f32>(0.0);
  var hitColor = vec3<f32>(0.5);
  
  let gridCenter = (uniforms.gridMin + uniforms.gridMax) * 0.5;
  let gridSize = uniforms.gridMax - uniforms.gridMin;
  let halfSize = max(max(gridSize.x, gridSize.y), gridSize.z) * 0.5;
  
  let oc = ray.origin - gridCenter;
  let a = dot(ray.direction, ray.direction);
  let b = 2.0 * dot(oc, ray.direction);
  let c = dot(oc, oc) - halfSize * halfSize;
  let discriminant = b * b - 4.0 * a * c;
  
  if (discriminant < 0.0) {
    return vec4<f32>(0.0, 0.0, 0.0, -1.0);
  }
  
  let t = (-b - sqrt(discriminant)) / (2.0 * a);
  if (t > 0.0 && t < closestHit) {
    let hitPos = ray.origin + ray.direction * t;
    hitNormal = normalize(hitPos - gridCenter);
    
    let voxelSample = sampleVoxelGrid(hitPos + hitNormal * uniforms.voxelSize);
    if (voxelSample.a > 0.0) {
      hitColor = voxelSample.rgb;
    }
    
    closestHit = t;
  }
  
  return vec4<f32>(hitNormal, closestHit);
}

@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) globalId: vec2<u32>) {
  if (globalId.x >= uniforms.frameWidth || globalId.y >= uniforms.frameHeight) {
    return;
  }
  
  let uv = vec2<f32>(
    (f32(globalId.x) + 0.5) / f32(uniforms.frameWidth),
    1.0 - (f32(globalId.y) + 0.5) / f32(uniforms.frameHeight)
  );
  
  let ray = getCameraRay(uv);
  
  let hit = intersectScene(ray);
  
  var finalColor = vec4<f32>(0.02, 0.02, 0.05, 1.0);
  
  if (hit.w > 0.0) {
    let hitPos = ray.origin + ray.direction * hit.w;
    let hitNormal = hit.xyz;
    
    let baseColor = sampleVoxelGrid(hitPos + hitNormal * uniforms.voxelSize * 0.5).rgb;
    
    if (uniforms.showVoxels != 0u) {
      finalColor = vec4<f32>(baseColor, 1.0);
    } else {
      var indirectDiffuse = vec3<f32>(0.0);
      
      let coneAngle = 0.4;
      let directions = generateConeDirections(hitNormal);
      var validCones = 0u;
      
      for (var i: u32 = 0u; i < 6u; i++) {
        let coneDir = directions[i];
        if (dot(coneDir, hitNormal) > 0.1) {
          indirectDiffuse += coneTrace(hitPos + hitNormal * uniforms.voxelSize * 2.0, coneDir, coneAngle);
          validCones++;
        }
      }
      
      if (validCones > 0u) {
        indirectDiffuse /= f32(validCones);
      }
      indirectDiffuse *= uniforms.indirectIntensity;
      
      let ambient = vec3<f32>(0.05);
      finalColor = vec4<f32>(baseColor * (ambient + indirectDiffuse), 1.0);
    }
  }
  
  textureStore(texture_out, vec2<i32>(globalId), finalColor);
}
