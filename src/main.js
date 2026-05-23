import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { gpuDevice } from './webgpu/device.js';
import { sceneManager } from './scene/sceneManager.js';
import { Voxelizer } from './vct/voxelizer.js';
import { HybridRenderer } from './raytracing/hybridRenderer.js';
import { CompositeRenderer } from './renderer/compositeRenderer.js';

class Application {
  constructor() {
    this.canvas = null;
    this.width = 0;
    this.height = 0;
    
    this.voxelizer = null;
    this.hybridRenderer = null;
    this.compositeRenderer = null;
    
    this.controls = null;
    this.isInitialized = false;
    
    this.frameCount = 0;
    this.lastFpsTime = 0;
    this.fps = 0;
    
    this.voxelizationTime = 0;
    this.rtTime = 0;
    
    this.voxelizationSkipFrame = 0;
    this.voxelizationSkipInterval = 2;
    this.forceVoxelizationUpdate = false;
    
    this.settings = {
      voxelResolution: 128,
      coneSteps: 64,
      indirectIntensity: 1.0,
      resolutionScale: 0.5,
      showVoxels: false,
      currentScene: 'cornell',
      reflectionSamples: 4,
      shadowSamples: 4,
      shadowSoftness: 0.5
    };
  }

  async init() {
    this.canvas = document.getElementById('renderCanvas');
    this.resize();
    
    window.addEventListener('resize', () => this.resize());
    
    try {
      await gpuDevice.init(this.canvas);
      console.log('WebGPU initialized successfully');
    } catch (error) {
      console.error('Failed to initialize WebGPU:', error);
      alert('WebGPU is not supported in this browser. Please use a WebGPU-enabled browser like Chrome.');
      return;
    }
    
    sceneManager.init();
    this.setupControls();
    this.setupUI();
    
    await this.loadScene(this.settings.currentScene);
    
    this.isInitialized = true;
    this.animate();
    
    console.log('Application initialized with Hybrid RT+VCT rendering');
  }

  setupControls() {
    this.controls = new OrbitControls(sceneManager.getCamera(), this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.05;
    this.controls.screenSpacePanning = false;
    this.controls.minDistance = 1;
    this.controls.maxDistance = 50;
    
    this.controls.addEventListener('change', () => {
      this.forceVoxelizationUpdate = true;
    });
  }

  setupUI() {
    const indirectSlider = document.getElementById('indirectIntensity');
    const indirectValue = document.getElementById('indirectValue');
    indirectSlider.addEventListener('input', (e) => {
      this.settings.indirectIntensity = parseFloat(e.target.value);
      indirectValue.textContent = this.settings.indirectIntensity.toFixed(1);
      if (this.hybridRenderer) {
        this.hybridRenderer.setIndirectIntensity(this.settings.indirectIntensity);
      }
    });

    const resolutionScaleSlider = document.getElementById('resolutionScale');
    const resolutionValue = document.getElementById('resolutionValue');
    resolutionScaleSlider.addEventListener('input', (e) => {
      this.settings.resolutionScale = parseInt(e.target.value) / 100;
      resolutionValue.textContent = e.target.value + '%';
      if (this.hybridRenderer && this.voxelizer) {
        this.hybridRenderer.setResolutionScale(this.settings.resolutionScale);
        this.hybridRenderer.resize(this.width, this.height, this.voxelizer.getVoxelBuffer());
        if (this.compositeRenderer) {
          this.compositeRenderer.updateTexture(this.hybridRenderer.getOutputTexture());
        }
      }
    });

    const resolutionSelect = document.getElementById('voxelResolution');
    resolutionSelect.addEventListener('change', (e) => {
      this.settings.voxelResolution = parseInt(e.target.value);
      this.reloadScene();
    });

    const stepsSlider = document.getElementById('coneSteps');
    const stepsValue = document.getElementById('stepsValue');
    stepsSlider.addEventListener('input', (e) => {
      this.settings.coneSteps = parseInt(e.target.value);
      stepsValue.textContent = this.settings.coneSteps;
      if (this.hybridRenderer) {
        this.hybridRenderer.setConeSteps(this.settings.coneSteps);
      }
    });

    const skipSlider = document.getElementById('voxelSkipInterval');
    const skipValue = document.getElementById('skipValue');
    skipSlider.addEventListener('input', (e) => {
      this.voxelizationSkipInterval = parseInt(e.target.value);
      skipValue.textContent = this.voxelizationSkipInterval;
    });

    const reflectionSamplesSlider = document.getElementById('reflectionSamples');
    const reflectionSamplesValue = document.getElementById('reflectionSamplesValue');
    reflectionSamplesSlider.addEventListener('input', (e) => {
      this.settings.reflectionSamples = parseInt(e.target.value);
      reflectionSamplesValue.textContent = this.settings.reflectionSamples;
      if (this.hybridRenderer) {
        this.hybridRenderer.setReflectionSamples(this.settings.reflectionSamples);
      }
    });

    const shadowSamplesSlider = document.getElementById('shadowSamples');
    const shadowSamplesValue = document.getElementById('shadowSamplesValue');
    shadowSamplesSlider.addEventListener('input', (e) => {
      this.settings.shadowSamples = parseInt(e.target.value);
      shadowSamplesValue.textContent = this.settings.shadowSamples;
      if (this.hybridRenderer) {
        this.hybridRenderer.setShadowSamples(this.settings.shadowSamples);
      }
    });

    const shadowSoftnessSlider = document.getElementById('shadowSoftness');
    const shadowSoftnessValue = document.getElementById('shadowSoftnessValue');
    shadowSoftnessSlider.addEventListener('input', (e) => {
      this.settings.shadowSoftness = parseFloat(e.target.value);
      shadowSoftnessValue.textContent = this.settings.shadowSoftness.toFixed(1);
      if (this.hybridRenderer) {
        this.hybridRenderer.setShadowSoftness(this.settings.shadowSoftness);
      }
    });

    const showVoxelsCheckbox = document.getElementById('showVoxels');
    showVoxelsCheckbox.addEventListener('change', (e) => {
      this.settings.showVoxels = e.target.checked;
      if (this.hybridRenderer) {
        this.hybridRenderer.setShowVoxels(this.settings.showVoxels);
      }
    });

    const sceneSelect = document.getElementById('sceneSelect');
    sceneSelect.addEventListener('change', (e) => {
      this.settings.currentScene = e.target.value;
      this.reloadScene();
    });
  }

  async loadScene(sceneName) {
    console.log(`Loading scene: ${sceneName}`);
    
    this.cleanupResources();
    
    sceneManager.loadScene(sceneName);
    
    const vertices = sceneManager.getVertexData();
    const indices = sceneManager.getIndexData();
    const materials = sceneManager.getMaterialData();
    const boundingBox = sceneManager.getBoundingBox();
    
    const sceneData = { vertices, indices, materials };
    
    const voxelStartTime = performance.now();
    
    this.voxelizer = new Voxelizer(this.settings.voxelResolution);
    this.voxelizer.init(sceneData, boundingBox);
    
    const voxelEndTime = performance.now();
    this.voxelizationTime = voxelEndTime - voxelStartTime;
    document.getElementById('voxelTime').textContent = this.voxelizationTime.toFixed(1);
    
    this.hybridRenderer = new HybridRenderer();
    this.hybridRenderer.setResolutionScale(this.settings.resolutionScale);
    this.hybridRenderer.init(
      this.width,
      this.height,
      this.voxelizer.getVoxelBuffer(),
      {
        gridSize: this.voxelizer.getGridSize(),
        voxelSize: this.voxelizer.getVoxelSize(),
        gridMin: this.voxelizer.getGridMin(),
        gridMax: this.voxelizer.getGridMax(),
        camera: sceneManager.getCamera()
      }
    );
    this.hybridRenderer.setConeSteps(this.settings.coneSteps);
    this.hybridRenderer.setIndirectIntensity(this.settings.indirectIntensity);
    this.hybridRenderer.setShowVoxels(this.settings.showVoxels);
    this.hybridRenderer.setReflectionSamples(this.settings.reflectionSamples);
    this.hybridRenderer.setShadowSamples(this.settings.shadowSamples);
    this.hybridRenderer.setShadowSoftness(this.settings.shadowSoftness);
    
    this.compositeRenderer = new CompositeRenderer();
    this.compositeRenderer.init(
      this.hybridRenderer.getOutputTexture()
    );
  }

  cleanupResources() {
    if (this.voxelizer) {
      this.voxelizer.destroy();
      this.voxelizer = null;
    }
    if (this.hybridRenderer) {
      this.hybridRenderer.destroy();
      this.hybridRenderer = null;
    }
    if (this.compositeRenderer) {
      this.compositeRenderer.destroy();
      this.compositeRenderer = null;
    }
  }

  async reloadScene() {
    await this.loadScene(this.settings.currentScene);
  }

  resize() {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    
    if (this.canvas) {
      gpuDevice.resize(this.width, this.height);
      sceneManager.resize(this.width / this.height);
      
      if (this.hybridRenderer && this.voxelizer) {
        this.hybridRenderer.resize(this.width, this.height, this.voxelizer.getVoxelBuffer());
        
        if (this.compositeRenderer) {
          this.compositeRenderer.updateTexture(this.hybridRenderer.getOutputTexture());
        }
      }
    }
  }

  animate() {
    requestAnimationFrame(() => this.animate());
    
    if (!this.isInitialized) return;
    
    this.controls.update();
    
    this.frameCount++;
    const now = performance.now();
    if (now - this.lastFpsTime >= 1000) {
      this.fps = this.frameCount;
      this.frameCount = 0;
      this.lastFpsTime = now;
      document.getElementById('fps').textContent = this.fps;
    }
    
    this.render();
  }

  render() {
    const device = gpuDevice.getDevice();
    const context = gpuDevice.getContext();
    
    if (!this.voxelizer || !this.hybridRenderer || !this.compositeRenderer) return;
    
    const commandEncoder = device.createCommandEncoder();
    
    const shouldUpdateVoxelization = this.forceVoxelizationUpdate || 
                                      this.voxelizationSkipFrame % this.voxelizationSkipInterval === 0;
    
    if (shouldUpdateVoxelization) {
      this.voxelizer.clearVoxelGrid(commandEncoder);
      
      const voxelStartTime = performance.now();
      this.voxelizer.voxelize(commandEncoder);
      const voxelEndTime = performance.now();
      
      this.voxelizationTime = (this.voxelizationTime * 0.9) + ((voxelEndTime - voxelStartTime) * 0.1);
      document.getElementById('voxelTime').textContent = this.voxelizationTime.toFixed(1);
      
      this.forceVoxelizationUpdate = false;
    }
    
    this.voxelizationSkipFrame++;
    
    const voxelInfo = {
      gridSize: this.voxelizer.getGridSize(),
      voxelSize: this.voxelizer.getVoxelSize(),
      gridMin: this.voxelizer.getGridMin(),
      gridMax: this.voxelizer.getGridMax(),
      camera: sceneManager.getCamera()
    };
    this.hybridRenderer.updateUniforms(voxelInfo);
    
    const rtStartTime = performance.now();
    this.hybridRenderer.render(commandEncoder);
    const rtEndTime = performance.now();
    
    this.rtTime = (this.rtTime * 0.9) + ((rtEndTime - rtStartTime) * 0.1);
    document.getElementById('vctTime').textContent = this.rtTime.toFixed(1);
    
    const textureView = context.getCurrentTexture().createView();
    this.compositeRenderer.render(commandEncoder, textureView);
    
    device.queue.submit([commandEncoder.finish()]);
  }
}

const app = new Application();
window.addEventListener('DOMContentLoaded', () => {
  app.init();
});
