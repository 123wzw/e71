import { gpuDevice } from '../webgpu/device.js';
import voxelizationShader from '../shaders/voxelization.wgsl?raw';

export class Voxelizer {
  constructor(gridSize = 128) {
    this.gridSize = gridSize;
    this.voxelSize = 0;
    this.gridMin = null;
    this.gridMax = null;
    
    this.voxelBuffer = null;
    this.vertexBuffer = null;
    this.indexBuffer = null;
    this.materialBuffer = null;
    this.uniformBuffer = null;
    
    this.bindGroup = null;
    this.bindGroupLayout = null;
    this.pipeline = null;
    
    this.triangleCount = 0;
  }

  init(sceneData, boundingBox) {
    const device = gpuDevice.getDevice();
    
    this.calculateGridBounds(boundingBox);
    this.createBuffers(sceneData);
    this.createBindGroupLayout();
    this.createPipeline();
    this.createBindGroup();
    
    return this;
  }

  calculateGridBounds(boundingBox) {
    const size = boundingBox.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z);
    
    const padding = maxDim * 0.1;
    
    this.gridMin = new THREE.Vector3(
      boundingBox.min.x - padding,
      boundingBox.min.y - padding,
      boundingBox.min.z - padding
    );
    
    this.gridMax = new THREE.Vector3(
      boundingBox.max.x + padding,
      boundingBox.max.y + padding,
      boundingBox.max.z + padding
    );
    
    this.voxelSize = maxDim / this.gridSize;
    
    console.log(`Voxel grid: ${this.gridSize}^3, voxel size: ${this.voxelSize.toFixed(4)}`);
    console.log(`Grid bounds: (${this.gridMin.x.toFixed(2)}, ${this.gridMin.y.toFixed(2)}, ${this.gridMin.z.toFixed(2)}) - (${this.gridMax.x.toFixed(2)}, ${this.gridMax.y.toFixed(2)}, ${this.gridMax.z.toFixed(2)})`);
  }

  createBuffers(sceneData) {
    const device = gpuDevice.getDevice();
    
    const { vertices, indices, materials } = sceneData;
    
    this.triangleCount = indices.length / 3;
    
    const vertexBufferSize = vertices.byteLength;
    const indexBufferSize = indices.byteLength;
    const materialBufferSize = materials.byteLength;
    const voxelBufferSize = this.gridSize * this.gridSize * this.gridSize * 4;
    
    console.log(`Buffers: vertex ${vertexBufferSize} bytes, index ${indexBufferSize} bytes, material ${materialBufferSize} bytes, voxel grid ${(voxelBufferSize / 1024 / 1024).toFixed(2)} MB`);
    
    this.vertexBuffer = device.createBuffer({
      size: vertexBufferSize,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      mappedAtCreation: true
    });
    new Float32Array(this.vertexBuffer.getMappedRange()).set(vertices);
    this.vertexBuffer.unmap();
    
    this.indexBuffer = device.createBuffer({
      size: indexBufferSize,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      mappedAtCreation: true
    });
    new Uint32Array(this.indexBuffer.getMappedRange()).set(indices);
    this.indexBuffer.unmap();
    
    this.materialBuffer = device.createBuffer({
      size: materialBufferSize,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      mappedAtCreation: true
    });
    new Float32Array(this.materialBuffer.getMappedRange()).set(materials);
    this.materialBuffer.unmap();
    
    this.voxelBuffer = device.createBuffer({
      size: voxelBufferSize,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST
    });
    
    const uniformData = new Float32Array([
      this.gridSize,
      this.voxelSize,
      this.gridMin.x, this.gridMin.y, this.gridMin.z,
      this.gridMax.x, this.gridMax.y, this.gridMax.z,
      this.triangleCount,
      0, 0, 0
    ]);
    
    this.uniformBuffer = device.createBuffer({
      size: uniformData.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
    });
    device.queue.writeBuffer(this.uniformBuffer, 0, uniformData);
  }

  createBindGroupLayout() {
    const device = gpuDevice.getDevice();
    
    this.bindGroupLayout = device.createBindGroupLayout({
      entries: [
        {
          binding: 0,
          visibility: GPUShaderStage.COMPUTE,
          buffer: { type: 'uniform' }
        },
        {
          binding: 1,
          visibility: GPUShaderStage.COMPUTE,
          buffer: { type: 'read-only-storage' }
        },
        {
          binding: 2,
          visibility: GPUShaderStage.COMPUTE,
          buffer: { type: 'read-only-storage' }
        },
        {
          binding: 3,
          visibility: GPUShaderStage.COMPUTE,
          buffer: { type: 'read-only-storage' }
        },
        {
          binding: 4,
          visibility: GPUShaderStage.COMPUTE,
          buffer: { type: 'storage' }
        }
      ]
    });
  }

  createPipeline() {
    const device = gpuDevice.getDevice();
    
    const pipelineLayout = device.createPipelineLayout({
      bindGroupLayouts: [this.bindGroupLayout]
    });
    
    this.pipeline = device.createComputePipeline({
      layout: pipelineLayout,
      compute: {
        module: device.createShaderModule({ code: voxelizationShader }),
        entryPoint: 'main'
      }
    });
  }

  createBindGroup() {
    const device = gpuDevice.getDevice();
    
    this.bindGroup = device.createBindGroup({
      layout: this.bindGroupLayout,
      entries: [
        { binding: 0, resource: { buffer: this.uniformBuffer } },
        { binding: 1, resource: { buffer: this.vertexBuffer } },
        { binding: 2, resource: { buffer: this.indexBuffer } },
        { binding: 3, resource: { buffer: this.materialBuffer } },
        { binding: 4, resource: { buffer: this.voxelBuffer } }
      ]
    });
  }

  voxelize(commandEncoder) {
    const pass = commandEncoder.beginComputePass();
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, this.bindGroup);
    
    const workgroups = Math.ceil(this.gridSize / 8);
    pass.dispatchWorkgroups(workgroups, workgroups, workgroups);
    
    pass.end();
  }

  clearVoxelGrid(commandEncoder) {
    commandEncoder.clearBuffer(this.voxelBuffer);
  }

  getVoxelBuffer() {
    return this.voxelBuffer;
  }

  getGridSize() {
    return this.gridSize;
  }

  getVoxelSize() {
    return this.voxelSize;
  }

  getGridMin() {
    return this.gridMin;
  }

  getGridMax() {
    return this.gridMax;
  }

  destroy() {
    if (this.voxelBuffer) this.voxelBuffer.destroy();
    if (this.vertexBuffer) this.vertexBuffer.destroy();
    if (this.indexBuffer) this.indexBuffer.destroy();
    if (this.materialBuffer) this.materialBuffer.destroy();
    if (this.uniformBuffer) this.uniformBuffer.destroy();
  }
}
