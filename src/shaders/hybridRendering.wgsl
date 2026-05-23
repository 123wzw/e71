struct RayPayload {
  color: vec3<f32>,
  hitDistance: f32,
  hitNormal: vec3<f32>
};

struct Uniforms {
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
  showVoxels: u32,
  reflectionSamples: u32,
  reflectionQuality: f32,
  shadowSamples: u32,
  shadowSoftness: f32,
  enableRT: u32,
  frameIndex: u32
};

struct LightSource {
  position: vec3<f32>,
  color: vec3<f32>,
  intensity: f32,
  radius: f32
};

@group(0) @binding(0) var<uniform> uniforms: Uniforms;
@group(0) @binding(1) var<storage, read> voxelGrid: array<u32>;
@group(0) @binding(2) var<storage, read> materials: array<vec4<f32>>;
@group(0) @binding(3) var texture_out: texture_storage_2d<rgba16float, write>;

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

fn getCameraRay(uv: vec2<f32>) -> vec2<vec3<f32>> {
  let clipSpace = vec4<f32>(uv * 2.0 - vec2<f32>(1.0), 0.0, 1.0);
  let viewSpace = uniforms.inverseProjection * clipSpace;
  let worldSpace = uniforms.inverseView * vec4<f32>(viewSpace.xyz / viewSpace.w, 0.0);
  
  let origin = uniforms.inverseView[3].xyz;
  let direction = normalize(worldSpace.xyz);
  
  return vec2<vec3<f32>>(origin, direction);
}

fn rayMarchScene(origin: vec3<f32>, direction: vec3<f32>, maxDist: f32) -> vec4<f32> {
  var closestHit = maxDist;
  var hitNormal = vec3<f32>(0.0);
  var hitColor = vec3<f32>(0.0);
  
  let stepSize = uniforms.voxelSize * 0.5;
  var t = 0.0;
  
  for (var i: u32 = 0u; i < 512u; i++) {
    let pos = origin + direction * t;
    
    if (pos.x < uniforms.gridMin.x || pos.x > uniforms.gridMax.x ||
        pos.y < uniforms.gridMin.y || pos.y > uniforms.gridMax.y ||
        pos.z < uniforms.gridMin.z || pos.z > uniforms.gridMax.z) {
      break;
    }
    
    let voxel = sampleVoxelGrid(pos);
    
    if (voxel.a > 0.5) {
      let prevPos = origin + direction * max(0.0, t - stepSize);
      var found = false;
      
      for (var j: u32 = 0u; j < 8u; j++) {
        let midT = t - stepSize * (f32(j) + 0.5) / 8.0;
        let midPos = origin + direction * midT;
        let midVoxel = sampleVoxelGrid(midPos);
        
        if (midVoxel.a < 0.5 && !found) {
          closestHit = midT + stepSize / 16.0;
          hitColor = voxel.rgb;
          
          let eps = uniforms.voxelSize * 0.1;
          let nx = sampleVoxelGrid(midPos + vec3<f32>(eps, 0.0, 0.0)).a - sampleVoxelGrid(midPos - vec3<f32>(eps, 0.0, 0.0)).a;
          let ny = sampleVoxelGrid(midPos + vec3<f32>(0.0, eps, 0.0)).a - sampleVoxelGrid(midPos - vec3<f32>(0.0, eps, 0.0)).a;
          let nz = sampleVoxelGrid(midPos + vec3<f32>(0.0, 0.0, eps)).a - sampleVoxelGrid(midPos - vec3<f32>(0.0, 0.0, eps)).a;
          hitNormal = normalize(vec3<f32>(nx, ny, nz));
          
          found = true;
          break;
        }
      }
      
      if (found) {
        break;
      }
    }
    
    t += stepSize;
    
    if (t > maxDist) {
      break;
    }
  }
  
  return vec4<f32>(hitNormal, closestHit);
}

fn generateJitter(index: u32, count: u32, frameOffset: f32) -> vec2<f32> {
  let angle = (f32(index) / f32(count) + frameOffset) * 6.28318;
  let radius = sqrt(f32(index) / f32(count));
  return vec2<f32>(cos(angle) * radius, sin(angle) * radius);
}

fn traceReflection(origin: vec3<f32>, normal: vec3<f32>, viewDir: vec3<f32>, roughness: f32) -> vec3<f32> {
  let reflectDir = reflect(-viewDir, normal);
  
  var accumulatedColor = vec3<f32>(0.0);
  var totalWeight = 0.0;
  
  let frameOffset = f32(uniforms.frameIndex % 8u) / 8.0;
  let samples = max(1u, uniforms.reflectionSamples);
  
  for (var i: u32 = 0u; i < samples; i++) {
    let jitter = generateJitter(i, samples, frameOffset) * roughness * 0.3;
    
    var rayDir = reflectDir;
    rayDir.x += jitter.x;
    rayDir.y += jitter.y;
    rayDir = normalize(rayDir);
    
    if (dot(rayDir, normal) < 0.0) {
      continue;
    }
    
    let hit = rayMarchScene(origin + normal * uniforms.voxelSize * 2.0, rayDir, 50.0);
    
    if (hit.w < 50.0) {
      let hitPos = origin + rayDir * hit.w;
      let hitVoxel = sampleVoxelGrid(hitPos);
      
      let distAtten = 1.0 / (1.0 + hit.w * 0.1);
      let weight = distAtten;
      
      accumulatedColor += hitVoxel.rgb * weight;
      totalWeight += weight;
    } else {
      let skyColor = mix(vec3<f32>(0.5, 0.7, 1.0), vec3<f32>(0.2, 0.3, 0.5), rayDir.y * 0.5 + 0.5);
      accumulatedColor += skyColor * 0.5;
      totalWeight += 0.5;
    }
  }
  
  if (totalWeight > 0.0) {
    accumulatedColor /= totalWeight;
  }
  
  return accumulatedColor;
}

fn traceSoftShadow(hitPos: vec3<f32>, normal: vec3<f32>, lightPos: vec3<f32>) -> f32 {
  let toLight = lightPos - hitPos;
  let lightDist = length(toLight);
  let lightDir = toLight / lightDist;
  
  if (dot(normal, lightDir) < 0.0) {
    return 0.0;
  }
  
  var visibility = 0.0;
  let frameOffset = f32(uniforms.frameIndex % 8u) / 8.0;
  let samples = max(1u, uniforms.shadowSamples);
  let softness = uniforms.shadowSoftness * 0.5;
  
  for (var i: u32 = 0u; i < samples; i++) {
    let jitter = generateJitter(i, samples, frameOffset) * softness;
    
    var rayDir = lightDir;
    rayDir.x += jitter.x;
    rayDir.y += jitter.y;
    rayDir = normalize(rayDir);
    
    let hit = rayMarchScene(hitPos + normal * uniforms.voxelSize * 2.0, rayDir, lightDist * 0.95);
    
    if (hit.w >= lightDist * 0.95) {
      visibility += 1.0;
    }
  }
  
  return visibility / f32(samples);
}

fn getAmbientOcclusion(pos: vec3<f32>, normal: vec3<f32>) -> f32 {
  var occlusion = 0.0;
  let samples = 8u;
  let maxDist = uniforms.voxelSize * 5.0;
  
  for (var i: u32 = 0u; i < samples; i++) {
    let angle = f32(i) / f32(samples) * 6.28318;
    var sampleDir = vec3<f32>(cos(angle), 0.5, sin(angle));
    sampleDir = normalize(sampleDir + normal);
    
    let hit = rayMarchScene(pos + normal * uniforms.voxelSize, sampleDir, maxDist);
    
    if (hit.w < maxDist) {
      occlusion += 1.0 - (hit.w / maxDist);
    }
  }
  
  return 1.0 - clamp(occlusion / f32(samples), 0.0, 0.7);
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
  let origin = ray[0];
  let direction = ray[1];
  
  let hit = rayMarchScene(origin, direction, 100.0);
  
  var finalColor = vec3<f32>(0.02, 0.02, 0.05);
  
  if (hit.w < 100.0) {
    let hitPos = origin + direction * hit.w;
    let normal = hit.xyz;
    let viewDir = -direction;
    
    let voxel = sampleVoxelGrid(hitPos + normal * uniforms.voxelSize * 0.5);
    let baseColor = voxel.rgb;
    
    let lightPos = vec3<f32>(0.0, 4.0, 0.0);
    let lightColor = vec3<f32>(1.0, 0.95, 0.9);
    let lightIntensity = 3.0;
    
    let toLight = lightPos - hitPos;
    let lightDist = length(toLight);
    let lightDir = toLight / lightDist;
    
    let NdotL = max(dot(normal, lightDir), 0.0);
    let visibility = traceSoftShadow(hitPos, normal, lightPos);
    let attenuation = 1.0 / (1.0 + lightDist * 0.05 + lightDist * lightDist * 0.01);
    
    let diffuse = baseColor * NdotL * lightColor * lightIntensity * attenuation * visibility;
    
    var indirectDiffuse = vec3<f32>(0.0);
    let coneAngle = 0.4;
    
    let tangent = normalize(cross(normal, vec3<f32>(0.0, 1.0, 0.0)));
    let bitangent = cross(normal, tangent);
    
    var coneDirs = array<vec3<f32>, 6>(
      normalize(normal + tangent * 0.5 + bitangent * 0.5),
      normalize(normal + tangent * 0.5 - bitangent * 0.5),
      normalize(normal - tangent * 0.5 + bitangent * 0.5),
      normalize(normal - tangent * 0.5 - bitangent * 0.5),
      normalize(normal + tangent * 0.7),
      normalize(normal - tangent * 0.7)
    );
    
    for (var i: u32 = 0u; i < 6u; i++) {
      let coneDir = coneDirs[i];
      if (dot(coneDir, normal) > 0.1) {
        var coneColor = vec3<f32>(0.0);
        var coneWeight = 0.0;
        
        let stepSize = uniforms.voxelSize * 2.0;
        var conePos = hitPos + normal * uniforms.voxelSize * 2.0;
        
        for (var step: u32 = 0u; step < uniforms.coneSteps; step++) {
          let sample = sampleVoxelGrid(conePos);
          if (sample.a > 0.0) {
            let weight = 1.0 - coneWeight;
            coneColor += sample.rgb * weight;
            coneWeight += weight;
            if (coneWeight >= 0.95) { break; }
          }
          conePos += coneDir * stepSize;
        }
        
        indirectDiffuse += coneColor * dot(coneDir, normal);
      }
    }
    indirectDiffuse = indirectDiffuse / 6.0 * uniforms.indirectIntensity;
    
    let roughness = 0.3;
    let metalness = 0.1;
    let reflection = traceReflection(hitPos, normal, viewDir, roughness);
    
    let fresnel = pow(1.0 - max(dot(normal, viewDir), 0.0), 5.0);
    let reflectionAmount = mix(0.04, 1.0, metalness) + fresnel * (1.0 - metalness);
    
    let ao = getAmbientOcclusion(hitPos, normal);
    let ambient = baseColor * 0.05 * ao;
    
    finalColor = diffuse + (ambient + indirectDiffuse) * baseColor * ao;
    finalColor = mix(finalColor, reflection, reflectionAmount * 0.5);
    
    if (uniforms.showVoxels != 0u) {
      finalColor = baseColor;
    }
  }
  
  finalColor = finalColor / (finalColor + vec3<f32>(1.0));
  
  textureStore(texture_out, vec2<i32>(globalId), vec4<f32>(finalColor, 1.0));
}
