import { gpuDevice } from '../webgpu/device.js';

export class AccelerationStructureManager {
  constructor() {
    this.tlas = null;
    this.blasList = [];
    this.tlasBuffer = null;
    this.tlasScratchBuffer = null;
  }

  init(sceneData) {
    const device = gpuDevice.getDevice();
    
    if (!device.features.has('ray-tracing')) {
      console.warn('Ray tracing feature not available, falling back to VCT only');
      return false;
    }
    
    this.buildBLAS(sceneData);
    this.buildTLAS();
    
    return true;
  }

  buildBLAS(sceneData) {
    const device = gpuDevice.getDevice();
    const { vertices, indices } = sceneData;
    
    const vertexBuffer = device.createBuffer({
      size: vertices.byteLength,
      usage: GPUBufferUsage.BLAS_INPUT | GPUBufferUsage.COPY_DST,
      mappedAtCreation: true
    });
    new Float32Array(vertexBuffer.getMappedRange()).set(vertices);
    vertexBuffer.unmap();
    
    const indexBuffer = device.createBuffer({
      size: indices.byteLength,
      usage: GPUBufferUsage.BLAS_INPUT | GPUBufferUsage.COPY_DST,
      mappedAtCreation: true
    });
    new Uint32Array(indexBuffer.getMappedRange()).set(indices);
    indexBuffer.unmap();
    
    const blasGeometry = {
      geometryType: 'triangles',
      vertexFormat: 'float32x3',
      vertexData: vertexBuffer,
      vertexStride: 36,
      maxVertex: vertices.length / 9,
      indexFormat: 'uint32',
      indexData: indexBuffer,
      indexCount: indices.length
    };
    
    const blasSize = device.accelerationStructureComputeSize({
      type: 'bottom-level',
      geometries: [blasGeometry]
    });
    
    const blasScratchBuffer = device.createBuffer({
      size: blasSize.buildScratchSize,
      usage: GPUBufferUsage.SCRATCH
    });
    
    const blasBuffer = device.createBuffer({
      size: blasSize.accelerationStructureSize,
      usage: GPUBufferUsage.ACCELERATION_STRUCTURE | GPUBufferUsage.COPY_DST
    });
    
    const blas = device.createAccelerationStructure({
      type: 'bottom-level',
      buffer: blasBuffer
    });
    
    const commandEncoder = device.createCommandEncoder();
    
    commandEncoder.buildAccelerationStructure(blas, [blasGeometry], blasScratchBuffer);
    
    device.queue.submit([commandEncoder.finish()]);
    
    this.blasList.push({
      blas,
      vertexBuffer,
      indexBuffer,
      transform: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])
    });
    
    return blas;
  }

  buildTLAS() {
    const device = gpuDevice.getDevice();
    
    const instances = this.blasList.map((blasEntry, index) => ({
      blas: blasEntry.blas,
      transform: blasEntry.transform,
      customIndex: index,
      mask: 0xFF
    }));
    
    const tlasSize = device.accelerationStructureComputeSize({
      type: 'top-level',
      instances
    });
    
    this.tlasScratchBuffer = device.createBuffer({
      size: tlasSize.buildScratchSize,
      usage: GPUBufferUsage.SCRATCH
    });
    
    this.tlasBuffer = device.createBuffer({
      size: tlasSize.accelerationStructureSize,
      usage: GPUBufferUsage.ACCELERATION_STRUCTURE | GPUBufferUsage.COPY_DST | GPUBufferUsage.SHADER_DEVICE_ADDRESS
    });
    
    this.tlas = device.createAccelerationStructure({
      type: 'top-level',
      buffer: this.tlasBuffer
    });
    
    const instanceBuffer = device.createBuffer({
      size: instances.length * 64,
      usage: GPUBufferUsage.INPUT | GPUBufferUsage.COPY_DST,
      mappedAtCreation: true
    });
    
    const instanceData = new Float32Array(instanceBuffer.getMappedRange());
    instances.forEach((inst, i) => {
      instanceData.set(inst.transform, i * 16);
    });
    instanceBuffer.unmap();
    
    const commandEncoder = device.createCommandEncoder();
    
    commandEncoder.buildAccelerationStructure(this.tlas, instances, this.tlasScratchBuffer);
    
    device.queue.submit([commandEncoder.finish()]);
    
    instanceBuffer.destroy();
  }

  getTLAS() {
    return this.tlas;
  }

  getTLASBuffer() {
    return this.tlasBuffer;
  }

  destroy() {
    this.blasList.forEach(blasEntry => {
      blasEntry.vertexBuffer.destroy();
      blasEntry.indexBuffer.destroy();
    });
    
    if (this.tlasBuffer) this.tlasBuffer.destroy();
    if (this.tlasScratchBuffer) this.tlasScratchBuffer.destroy();
    
    this.blasList = [];
    this.tlas = null;
  }
}
