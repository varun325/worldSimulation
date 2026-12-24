import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

/** Analytic daylight sky plus a PMREM environment map rebuilt from it, so lighting and reflections follow the sun. */
export class SkyRig {
  sky = new Sky();
  sunDir = new THREE.Vector3(0.5, 0.7, 0.4).normalize();
  elevation = 42;
  private envSky = new Sky();
  private envScene = new THREE.Scene();
  private pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private lastEnvElev = -999;

  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene) {
    for (const s of [this.sky, this.envSky]) {
      s.scale.setScalar(1300);
      const u = s.material.uniforms;
      u.rayleigh.value = 1.6; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.82;
      u.cloudCoverage.value = 0.42; u.cloudDensity.value = 0.38; u.cloudElevation.value = 0.55;
    }
    this.envSky.material.uniforms.showSunDisc.value = 0;
    this.envSky.material.uniforms.cloudCoverage.value = 0.25;
    this.envSky.scale.setScalar(100);
    this.envScene.add(this.envSky);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    scene.add(this.sky);
    this.setSun(42, 35);
  }

  /** Elevation above the horizon and azimuth, both in degrees. */
  setSun(elevDeg: number, azimDeg: number) {
    this.elevation = elevDeg;
    const phi = THREE.MathUtils.degToRad(90 - elevDeg), theta = THREE.MathUtils.degToRad(azimDeg);
    this.sunDir.setFromSphericalCoords(1, phi, theta);
    this.sky.material.uniforms.sunPosition.value.copy(this.sunDir);
    this.envSky.material.uniforms.sunPosition.value.copy(this.sunDir);
  }

  /** Rebuild the image-based light when the sun has moved enough to matter. */
  updateEnv(force = false) {
    if (!force && Math.abs(this.elevation - this.lastEnvElev) < 2) return;
    this.lastEnvElev = this.elevation;
    const rt = this.pmrem.fromScene(this.envScene, 0, 0.1, 400);
    this.envRT?.dispose(); this.envRT = rt;
    this.scene.environment = rt.texture;
  }

  /** Keep the dome centred on the camera and let the clouds drift. */
  follow(camera: THREE.Camera, time: number) {
    this.sky.position.copy(camera.position);
    this.sky.material.uniforms.time.value = time;
  }
}
