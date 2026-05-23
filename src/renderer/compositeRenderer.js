import { gpuDevice } from '../webgpu/device.js';
import compositeShader from '../shaders/composite.wgsl?raw';

export class CompositeRenderer {
  constructor() {
    this.sampler = null;
    this.bindGroup = null;
    this.bindGroupLayout = null;
    this.pipeline = null;
  }

  init(indirectLightTexture) {
    const device = gpuDevice.getDevice();
    
    this.createSampler();
    this.createBindGroupLayout();
    this.createPipeline();
    this.createBindGroup(indirectLightTexture);
    
    return this;
  }

  createSampler() {
    const device = gpuDevice.getDevice();
    
    this.sampler = device.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      addressModeU: 'clamp-to-edge',
      addressModeV: 'clamp-to-edge'
    });
  }

  createBindGroupLayout() {
    const device = gpuDevice.getDevice();
    
    this.bindGroupLayout = device.createBindGroupLayout({
      entries: [
        {
          binding: 0,
          visibility: GPUShaderStage.FRAGMENT,
          texture: { sampleType: 'float' }
        },
        {
          binding: 1,
          visibility: GPUShaderStage.FRAGMENT,
          sampler: { type: 'filtering' }
        }
      ]
    });
  }

  createPipeline() {
    const device = gpuDevice.getDevice();
    
    const pipelineLayout = device.createPipelineLayout({
      bindGroupLayouts: [this.bindGroupLayout]
    });
    
    const shaderModule = device.createShaderModule({ code: compositeShader });
    
    this.pipeline = device.createRenderPipeline({
      layout: pipelineLayout,
      vertex: {
        module: shaderModule,
        entryPoint: 'vertexMain'
      },
      fragment: {
        module: shaderModule,
        entryPoint: 'fragmentMain',
        targets: [{
          format: gpuDevice.getFormat(),
          blend: {
            color: {
              srcFactor: 'src-alpha',
              dstFactor: 'one-minus-src-alpha',
              operation: 'add'
            },
            alpha: {
              srcFactor: 'src-alpha',
              dstFactor: 'one-minus-src-alpha',
              operation: 'add'
            }
          }
        }]
      },
      primitive: {
        topology: 'triangle-list'
      }
    });
  }

  createBindGroup(indirectLightTexture) {
    const device = gpuDevice.getDevice();
    
    this.bindGroup = device.createBindGroup({
      layout: this.bindGroupLayout,
      entries: [
        { binding: 0, resource: indirectLightTexture.createView() },
        { binding: 1, resource: this.sampler }
      ]
    });
  }

  updateTexture(indirectLightTexture) {
    const device = gpuDevice.getDevice();
    
    this.bindGroup = device.createBindGroup({
      layout: this.bindGroupLayout,
      entries: [
        { binding: 0, resource: indirectLightTexture.createView() },
        { binding: 1, resource: this.sampler }
      ]
    });
  }

  render(commandEncoder, textureView) {
    const renderPass = commandEncoder.beginRenderPass({
      colorAttachments: [{
        view: textureView,
        clearValue: { r: 0.02, g: 0.02, b: 0.05, a: 1.0 },
        loadOp: 'clear',
        storeOp: 'store'
      }]
    });
    
    renderPass.setPipeline(this.pipeline);
    renderPass.setBindGroup(0, this.bindGroup);
    renderPass.draw(6);
    
    renderPass.end();
  }

  destroy() {
    if (this.sampler) this.sampler.destroy();
  }
}
