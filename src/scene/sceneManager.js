import * as THREE from 'three';

export class SceneManager {
  constructor() {
    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.meshes = [];
    this.vertexData = [];
    this.indexData = [];
    this.materialData = [];
    this.boundingBox = new THREE.Box3();
  }

  init() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      60,
      window.innerWidth / window.innerHeight,
      0.1,
      1000
    );
    this.camera.position.set(5, 3, 5);
    this.camera.lookAt(0, 0, 0);

    return this;
  }

  loadScene(sceneName = 'cornell') {
    this.clearScene();
    
    switch (sceneName) {
      case 'cornell':
        this.createCornellBox();
        break;
      case 'sponza':
        this.createSponzaScene();
        break;
      case 'sanmiguel':
        this.createSanMiguelScene();
        break;
      default:
        this.createCornellBox();
    }

    this.extractMeshData();
    this.computeBoundingBox();
    
    return this;
  }

  clearScene() {
    this.meshes = [];
    this.vertexData = [];
    this.indexData = [];
    this.materialData = [];
    
    while (this.scene.children.length > 0) {
      const child = this.scene.children[0];
      this.scene.remove(child);
    }
  }

  createCornellBox() {
    const materials = {
      white: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }),
      red: new THREE.MeshStandardMaterial({ color: 0xff0000, roughness: 0.8 }),
      green: new THREE.MeshStandardMaterial({ color: 0x00ff00, roughness: 0.8 }),
      blue: new THREE.MeshStandardMaterial({ color: 0x0000ff, roughness: 0.8 }),
      yellow: new THREE.MeshStandardMaterial({ color: 0xffff00, emissive: 0xffff00, emissiveIntensity: 2 }),
      gray: new THREE.MeshStandardMaterial({ color: 0x888888, roughness: 0.3, metalness: 0.5 })
    };

    const roomSize = 5;
    const halfSize = roomSize / 2;

    const floorGeo = new THREE.PlaneGeometry(roomSize, roomSize);
    const floor = new THREE.Mesh(floorGeo, materials.white);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -halfSize;
    floor.receiveShadow = true;
    this.scene.add(floor);
    this.meshes.push(floor);

    const ceilingGeo = new THREE.PlaneGeometry(roomSize, roomSize);
    const ceiling = new THREE.Mesh(ceilingGeo, materials.white);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = halfSize;
    this.scene.add(ceiling);
    this.meshes.push(ceiling);

    const backWallGeo = new THREE.PlaneGeometry(roomSize, roomSize);
    const backWall = new THREE.Mesh(backWallGeo, materials.white);
    backWall.position.z = -halfSize;
    this.scene.add(backWall);
    this.meshes.push(backWall);

    const leftWallGeo = new THREE.PlaneGeometry(roomSize, roomSize);
    const leftWall = new THREE.Mesh(leftWallGeo, materials.red);
    leftWall.rotation.y = Math.PI / 2;
    leftWall.position.x = -halfSize;
    this.scene.add(leftWall);
    this.meshes.push(leftWall);

    const rightWallGeo = new THREE.PlaneGeometry(roomSize, roomSize);
    const rightWall = new THREE.Mesh(rightWallGeo, materials.green);
    rightWall.rotation.y = -Math.PI / 2;
    rightWall.position.x = halfSize;
    this.scene.add(rightWall);
    this.meshes.push(rightWall);

    const lightGeo = new THREE.PlaneGeometry(1, 1);
    const light = new THREE.Mesh(lightGeo, materials.yellow);
    light.rotation.x = Math.PI / 2;
    light.position.y = halfSize - 0.01;
    this.scene.add(light);
    this.meshes.push(light);

    const box1Geo = new THREE.BoxGeometry(1.5, 2, 1.5);
    const box1 = new THREE.Mesh(box1Geo, materials.gray);
    box1.position.set(-1, -halfSize + 1, -0.5);
    box1.castShadow = true;
    box1.receiveShadow = true;
    this.scene.add(box1);
    this.meshes.push(box1);

    const box2Geo = new THREE.BoxGeometry(1.2, 1.2, 1.2);
    const box2 = new THREE.Mesh(box2Geo, materials.blue);
    box2.position.set(1, -halfSize + 0.6, 1);
    box2.rotation.y = Math.PI / 4;
    box2.castShadow = true;
    box2.receiveShadow = true;
    this.scene.add(box2);
    this.meshes.push(box2);

    const sphereGeo = new THREE.SphereGeometry(0.6, 32, 32);
    const sphere = new THREE.Mesh(sphereGeo, new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.1,
      metalness: 0.9
    }));
    sphere.position.set(0.5, -halfSize + 0.6, -1);
    sphere.castShadow = true;
    sphere.receiveShadow = true;
    this.scene.add(sphere);
    this.meshes.push(sphere);

    const pointLight = new THREE.PointLight(0xffffff, 1, 10);
    pointLight.position.set(0, halfSize - 0.5, 0);
    this.scene.add(pointLight);
  }

  createSponzaScene() {
    const materials = {
      stone: new THREE.MeshStandardMaterial({ color: 0xd4c4a8, roughness: 0.9 }),
      pillar: new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.85 }),
      floor: new THREE.MeshStandardMaterial({ color: 0xc4b896, roughness: 0.8 }),
      cloth: new THREE.MeshStandardMaterial({ color: 0xff4444, roughness: 0.7, side: THREE.DoubleSide }),
      gold: new THREE.MeshStandardMaterial({ color: 0xffd700, roughness: 0.3, metalness: 0.9 })
    };

    const floorGeo = new THREE.PlaneGeometry(10, 10);
    const floor = new THREE.Mesh(floorGeo, materials.floor);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);
    this.meshes.push(floor);

    const pillarGeo = new THREE.CylinderGeometry(0.3, 0.4, 6, 16);
    const pillarPositions = [
      [-3, 0, -3], [3, 0, -3],
      [-3, 0, 3], [3, 0, 3],
      [-1.5, 0, 0], [1.5, 0, 0]
    ];

    pillarPositions.forEach(pos => {
      const pillar = new THREE.Mesh(pillarGeo, materials.pillar);
      pillar.position.set(pos[0], pos[1] + 3, pos[2]);
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      this.scene.add(pillar);
      this.meshes.push(pillar);
    });

    const curtainGeo = new THREE.PlaneGeometry(2, 5);
    const curtain1 = new THREE.Mesh(curtainGeo, materials.cloth);
    curtain1.position.set(0, 2.5, -4.5);
    this.scene.add(curtain1);
    this.meshes.push(curtain1);

    const sphereGeo = new THREE.SphereGeometry(0.5, 32, 32);
    const sphere = new THREE.Mesh(sphereGeo, materials.gold);
    sphere.position.set(0, 1, 0);
    sphere.castShadow = true;
    this.scene.add(sphere);
    this.meshes.push(sphere);

    const pointLight = new THREE.PointLight(0xffffff, 1.5, 15);
    pointLight.position.set(0, 5, 0);
    this.scene.add(pointLight);
  }

  createSanMiguelScene() {
    const materials = {
      wall: new THREE.MeshStandardMaterial({ color: 0xf5e6d0, roughness: 0.9 }),
      floor: new THREE.MeshStandardMaterial({ color: 0x8b7355, roughness: 0.85 }),
      wood: new THREE.MeshStandardMaterial({ color: 0x654321, roughness: 0.7 }),
      gold: new THREE.MeshStandardMaterial({ color: 0xffd700, roughness: 0.2, metalness: 0.95 }),
      glass: new THREE.MeshStandardMaterial({ color: 0x87ceeb, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.5 })
    };

    const floorGeo = new THREE.PlaneGeometry(8, 8);
    const floor = new THREE.Mesh(floorGeo, materials.floor);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -2;
    floor.receiveShadow = true;
    this.scene.add(floor);
    this.meshes.push(floor);

    const wall1Geo = new THREE.PlaneGeometry(8, 6);
    const wall1 = new THREE.Mesh(wall1Geo, materials.wall);
    wall1.position.z = -4;
    wall1.position.y = 1;
    this.scene.add(wall1);
    this.meshes.push(wall1);

    const wall2Geo = new THREE.PlaneGeometry(8, 6);
    const wall2 = new THREE.Mesh(wall2Geo, materials.wall);
    wall2.rotation.y = Math.PI / 2;
    wall2.position.x = -4;
    wall2.position.y = 1;
    this.scene.add(wall2);
    this.meshes.push(wall2);

    const tableGeo = new THREE.BoxGeometry(3, 0.2, 2);
    const table = new THREE.Mesh(tableGeo, materials.wood);
    table.position.set(0, -0.5, 0);
    table.castShadow = true;
    table.receiveShadow = true;
    this.scene.add(table);
    this.meshes.push(table);

    const legGeo = new THREE.BoxGeometry(0.15, 1.5, 0.15);
    const legPositions = [
      [-1.35, -1.25, 0.85], [1.35, -1.25, 0.85],
      [-1.35, -1.25, -0.85], [1.35, -1.25, -0.85]
    ];

    legPositions.forEach(pos => {
      const leg = new THREE.Mesh(legGeo, materials.wood);
      leg.position.set(...pos);
      leg.castShadow = true;
      this.scene.add(leg);
      this.meshes.push(leg);
    });

    const vaseGeo = new THREE.CylinderGeometry(0.1, 0.15, 0.5, 16);
    const vase = new THREE.Mesh(vaseGeo, materials.gold);
    vase.position.set(-0.5, -0.1, 0);
    vase.castShadow = true;
    this.scene.add(vase);
    this.meshes.push(vase);

    const glassGeo = new THREE.CylinderGeometry(0.12, 0.08, 0.3, 16);
    const glass = new THREE.Mesh(glassGeo, materials.glass);
    glass.position.set(0.5, -0.25, 0.3);
    glass.castShadow = true;
    this.scene.add(glass);
    this.meshes.push(glass);

    const pointLight = new THREE.PointLight(0xfff8e7, 1.2, 12);
    pointLight.position.set(0, 3, 0);
    this.scene.add(pointLight);
  }

  extractMeshData() {
    this.vertexData = [];
    this.indexData = [];
    this.materialData = [];
    
    let indexOffset = 0;

    this.meshes.forEach((mesh, meshIndex) => {
      const geometry = mesh.geometry;
      geometry.computeVertexNormals();
      
      const positionAttribute = geometry.getAttribute('position');
      const normalAttribute = geometry.getAttribute('normal');
      const uvAttribute = geometry.getAttribute('uv');
      
      const material = mesh.material;
      const color = material.color || new THREE.Color(0xffffff);
      const emissive = material.emissive || new THREE.Color(0x000000);
      const emissiveIntensity = material.emissiveIntensity || 0;
      const roughness = material.roughness || 0.5;
      const metalness = material.metalness || 0;

      const worldMatrix = mesh.matrixWorld;
      const normalMatrix = new THREE.Matrix3().getNormalMatrix(worldMatrix);

      const vertices = [];
      for (let i = 0; i < positionAttribute.count; i++) {
        const position = new THREE.Vector3(
          positionAttribute.getX(i),
          positionAttribute.getY(i),
          positionAttribute.getZ(i)
        );
        position.applyMatrix4(worldMatrix);

        const normal = new THREE.Vector3(
          normalAttribute ? normalAttribute.getX(i) : 0,
          normalAttribute ? normalAttribute.getY(i) : 1,
          normalAttribute ? normalAttribute.getZ(i) : 0
        );
        normal.applyMatrix3(normalMatrix).normalize();

        const uv = uvAttribute ? [uvAttribute.getX(i), uvAttribute.getY(i)] : [0, 0];

        vertices.push({
          position: [position.x, position.y, position.z],
          normal: [normal.x, normal.y, normal.z],
          uv,
          materialIndex: meshIndex
        });
      }

      let indices = [];
      if (geometry.index) {
        for (let i = 0; i < geometry.index.count; i++) {
          indices.push(geometry.index.getX(i) + indexOffset);
        }
      } else {
        for (let i = 0; i < positionAttribute.count; i++) {
          indices.push(i + indexOffset);
        }
      }

      vertices.forEach(v => {
        this.vertexData.push(
          v.position[0], v.position[1], v.position[2],
          v.normal[0], v.normal[1], v.normal[2],
          v.uv[0], v.uv[1],
          v.materialIndex
        );
      });

      this.indexData.push(...indices);
      indexOffset += vertices.length;

      this.materialData.push(
        color.r, color.g, color.b,
        emissive.r * emissiveIntensity, emissive.g * emissiveIntensity, emissive.b * emissiveIntensity,
        roughness,
        metalness
      );
    });

    console.log(`Extracted ${this.vertexData.length / 9} vertices, ${this.indexData.length} indices, ${this.materialData.length / 8} materials`);
  }

  computeBoundingBox() {
    this.boundingBox = new THREE.Box3();
    
    this.meshes.forEach(mesh => {
      const box = new THREE.Box3().setFromObject(mesh);
      this.boundingBox.union(box);
    });

    const center = new THREE.Vector3();
    this.boundingBox.getCenter(center);
    const size = new THREE.Vector3();
    this.boundingBox.getSize(size);
    
    console.log(`Scene bounds: center (${center.x.toFixed(2)}, ${center.y.toFixed(2)}, ${center.z.toFixed(2)}), size (${size.x.toFixed(2)}, ${size.y.toFixed(2)}, ${size.z.toFixed(2)})`);
  }

  getVertexData() {
    return new Float32Array(this.vertexData);
  }

  getIndexData() {
    return new Uint32Array(this.indexData);
  }

  getMaterialData() {
    return new Float32Array(this.materialData);
  }

  getBoundingBox() {
    return this.boundingBox;
  }

  getScene() {
    return this.scene;
  }

  getCamera() {
    return this.camera;
  }

  resize(aspect) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }
}

export const sceneManager = new SceneManager();
