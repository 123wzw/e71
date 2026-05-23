export class WebGPUDevice {
  constructor() {
    this.device = null;
    this.adapter = null;
    this.context = null;
    this.canvas = null;
    this.format = null;
  }

  async init(canvas) {
    this.canvas = canvas;
    
    if (!navigator.gpu) {
      throw new Error('WebGPU is not supported in this browser');
    }

    this.adapter = await navigator.gpu.requestAdapter({
      powerPreference: 'high-performance'
    });

    if (!this.adapter) {
      throw new Error('No GPU adapter found');
    }

    this.device = await this.adapter.requestDevice({
      requiredFeatures: [],
      requiredLimits: {
        maxComputeWorkgroupStorageSize: 32768,
        maxComputeWorkgroupsPerDimension: 65535,
        maxStorageBufferBindingSize: 268435456,
      }
    });

    this.device.lost.then((info) => {
      console.error(`WebGPU device lost: ${info.message}`);
    });

    this.context = canvas.getContext('webgpu');
    this.format = navigator.gpu.getPreferredCanvasFormat();
    
    this.context.configure({
      device: this.device,
      format: this.format,
      alphaMode: 'premultiplied',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_DST
    });

    return this.device;
  }

  getDevice() {
    return this.device;
  }

  getContext() {
    return this.context;
  }

  getFormat() {
    return this.format;
  }

  getCanvasSize() {
    return {
      width: this.canvas.width,
      height: this.canvas.height
    };
  }

  resize(width, height) {
    this.canvas.width = width;
    this.canvas.height = height;
  }

  createBuffer(size, usage, mappedAtCreation = false) {
    return this.device.createBuffer({
      size,
      usage,
      mappedAtCreation
    });
  }

  createUniformBuffer(data) {
    const buffer = this.device.createBuffer({
      size: data.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
    });
    this.device.queue.writeBuffer(buffer, 0, data);
    return buffer;
  }

  createStorageBuffer(size) {
    return this.device.createBuffer({
      size,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC
    });
  }

  createTexture(width, height, format, usage) {
    return this.device.createTexture({
      size: { width, height },
      format,
      usage,
      dimension: '2d'
    });
  }

  create3DTexture(width, height, depth, format, usage) {
    return this.device.createTexture({
      size: { width, height, depthOrArrayLayers: depth },
      format,
      usage,
      dimension: '3d'
    });
  }

  createBindGroupLayout(entries) {
    return this.device.createBindGroupLayout({ entries });
  }

  createBindGroup(layout, entries) {
    return this.device.createBindGroup({ layout, entries });
  }

  createPipelineLayout(bindGroupLayouts) {
    return this.device.createPipelineLayout({ bindGroupLayouts });
  }

  createComputePipeline(computeShader, layout) {
    return this.device.createComputePipeline({
      layout,
      compute: {
        module: this.device.createShaderModule({ code: computeShader }),
        entryPoint: 'main'
      }
    });
  }

  createRenderPipeline(vertexShader, fragmentShader, layout, targets = [{ format: this.format }]) {
    return this.device.createRenderPipeline({
      layout,
      vertex: {
        module: this.device.createShaderModule({ code: vertexShader }),
        entryPoint: 'main'
      },
      fragment: {
        module: this.device.createShaderModule({ code: fragmentShader }),
        entryPoint: 'main',
        targets
      },
      primitive: {
        topology: 'triangle-list',
        cullMode: 'none'
      }
    });
  }

  getCommandEncoder() {
    return this.device.createCommandEncoder();
  }

  submit(commands) {
    this.device.queue.submit(commands);
  }

  writeBuffer(buffer, offset, data) {
    this.device.queue.writeBuffer(buffer, offset, data);
  }
}

export const gpuDevice = new WebGPUDevice();
