import { gpuDevice } from '../webgpu/device.js';
import vctShader from '../shaders/vct.wgsl?raw';

export class VCTRenderer {
  constructor() {
    this.width = 0;
    this.height = 0;
    this.renderWidth = 0;
    this.renderHeight = 0;
    this.resolutionScale = 0.5;
    
    this.indirectLightTexture = null;
    this.uniformBuffer = null;
    
    this.bindGroup = null;
    this.bindGroupLayout = null;
    this.pipeline = null;
    
    this.coneSteps = 64;
    this.indirectIntensity = 1.0;
    this.showVoxels = false;
  }

  init(width, height, voxelBuffer, voxelInfo) {
    const device = gpuDevice.getDevice();
    
    this.width = width;
    this.height = height;
    this.updateRenderResolution();
    
    this.createBuffers(voxelBuffer);
    this.createBindGroupLayout();
    this.createPipeline();
    this.createBindGroup(voxelBuffer);
    this.updateUniforms(voxelInfo);
    
    return this;
  }

  updateRenderResolution() {
    this.renderWidth = Math.floor(this.width * this.resolutionScale);
    this.renderHeight = Math.floor(this.height * this.resolutionScale);
    this.renderWidth = Math.max(1, this.renderWidth);
    this.renderHeight = Math.max(1, this.renderHeight);
  }

  createBuffers(voxelBuffer) {
    const device = gpuDevice.getDevice();
    
    this.uniformBuffer = device.createBuffer({
      size: 256,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
    });
    
    this.createIndirectLightTexture();
  }

  createIndirectLightTexture() {
    const device = gpuDevice.getDevice();
    
    if (this.indirectLightTexture) {
      this.indirectLightTexture.destroy();
    }
    
    this.indirectLightTexture = device.createTexture({
      size: { width: this.renderWidth, height: this.renderHeight },
      format: 'rgba16float',
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING
    });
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
          storageTexture: { format: 'rgba16float' }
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
        module: device.createShaderModule({ code: vctShader }),
        entryPoint: 'main'
      }
    });
  }

  createBindGroup(voxelBuffer) {
    const device = gpuDevice.getDevice();
    
    this.bindGroup = device.createBindGroup({
      layout: this.bindGroupLayout,
      entries: [
        { binding: 0, resource: { buffer: this.uniformBuffer } },
        { binding: 1, resource: { buffer: voxelBuffer } },
        { binding: 2, resource: this.indirectLightTexture.createView() }
      ]
    });
  }

  updateUniforms(voxelInfo) {
    const device = gpuDevice.getDevice();
    
    const { gridSize, voxelSize, gridMin, gridMax, camera } = voxelInfo;
    
    const inverseView = new Float32Array(16);
    const inverseProjection = new Float32Array(16);
    
    const inverseViewMatrix = camera.matrixWorld.elements;
    inverseView.set(inverseViewMatrix);
    
    const projMatrix4 = new THREE.Matrix4();
    projMatrix4.copy(camera.projectionMatrix);
    projMatrix4.invert();
    inverseProjection.set(projMatrix4.elements);
    
    const uniformData = new Float32Array(64);
    let offset = 0;
    
    uniformData[offset++] = this.renderWidth;
    uniformData[offset++] = this.renderHeight;
    uniformData[offset++] = gridSize;
    uniformData[offset++] = voxelSize;
    
    uniformData[offset++] = gridMin.x;
    uniformData[offset++] = gridMin.y;
    uniformData[offset++] = gridMin.z;
    uniformData[offset++] = 0;
    
    uniformData[offset++] = gridMax.x;
    uniformData[offset++] = gridMax.y;
    uniformData[offset++] = gridMax.z;
    uniformData[offset++] = 0;
    
    uniformData.set(inverseView, offset);
    offset += 16;
    
    uniformData.set(inverseProjection, offset);
    offset += 16;
    
    uniformData[offset++] = this.coneSteps;
    uniformData[offset++] = this.indirectIntensity;
    uniformData[offset++] = this.showVoxels ? 1 : 0;
    
    device.queue.writeBuffer(this.uniformBuffer, 0, uniformData);
  }

  render(commandEncoder) {
    const pass = commandEncoder.beginComputePass();
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, this.bindGroup);
    
    const workgroupsX = Math.ceil(this.renderWidth / 16);
    const workgroupsY = Math.ceil(this.renderHeight / 16);
    pass.dispatchWorkgroups(workgroupsX, workgroupsY);
    
    pass.end();
  }

  resize(width, height, voxelBuffer) {
    this.width = width;
    this.height = height;
    
    const oldRenderWidth = this.renderWidth;
    const oldRenderHeight = this.renderHeight;
    
    this.updateRenderResolution();
    
    if (oldRenderWidth !== this.renderWidth || oldRenderHeight !== this.renderHeight) {
      this.createIndirectLightTexture();
      this.createBindGroup(voxelBuffer);
    }
  }

  setResolutionScale(scale) {
    this.resolutionScale = Math.max(0.25, Math.min(1.0, scale));
  }

  setConeSteps(steps) {
    this.coneSteps = steps;
  }

  setIndirectIntensity(intensity) {
    this.indirectIntensity = intensity;
  }

  setShowVoxels(show) {
    this.showVoxels = show;
  }

  getIndirectLightTexture() {
    return this.indirectLightTexture;
  }

  destroy() {
    if (this.indirectLightTexture) this.indirectLightTexture.destroy();
    if (this.uniformBuffer) this.uniformBuffer.destroy();
  }
}
