import * as THREE from 'three';

export type WeatherCondition = 'clear' | 'mist' | 'rain';

export interface AtmosphereSnapshot {
  weather: WeatherCondition;
  weatherLabel: string;
  timeOfDayHours: number;
  formattedClock: string;
  rainWetness: number;
  isNight: boolean;
  camUnderwater: boolean;
  camSubmergedM: number;
}

export const WEATHER_LABELS: Record<WeatherCondition, string> = {
  clear: 'Clear Alpine',
  mist: 'Mountain Mist',
  rain: 'Alpine Rain',
};

const _sunDir = new THREE.Vector3();
const _cSkyTop = new THREE.Color();
const _cSkyHorizon = new THREE.Color();
const _cSunGlow = new THREE.Color();
const _cFog = new THREE.Color();
const _cDayTop = new THREE.Color('#3c6ea8');
const _cDayHoriz = new THREE.Color('#a3c0d1');
const _cSunsetTop = new THREE.Color('#2d3354');
const _cSunsetHoriz = new THREE.Color('#df8b57');
const _cNightTop = new THREE.Color('#090e1c');
const _cNightHoriz = new THREE.Color('#182334');
const _cRainTint = new THREE.Color('#4d5e69');
const _cMistTint = new THREE.Color('#97a7ad');
const _cUnderwaterFog = new THREE.Color('#0d3b47');
const _cUnderwaterSky = new THREE.Color('#368291');
const _cUnderwaterBed = new THREE.Color('#071e24');
const _cUnderwaterSun = new THREE.Color('#9cdde8');
const _cSunBase = new THREE.Color('#fff3d1');
const _cSunSunset = new THREE.Color('#ff8a47');
const _cCloudDay = new THREE.Color('#f4f7f9');
const _cCloudSunset = new THREE.Color('#f7a268');
const _cCloudRain = new THREE.Color('#5f6d78');
const _cCloudNight = new THREE.Color('#273245');
const _cShadowBase = new THREE.Color('#7f909d');
const _cShadowRain = new THREE.Color('#3e4954');
const _cShadowNight = new THREE.Color('#131b2b');
const _cLightDay = new THREE.Color('#fff1d2');
const _cLightSunset = new THREE.Color('#ff9d5c');
const _cLightNight = new THREE.Color('#95b2e0');
const _cGroundDay = new THREE.Color('#3d4332');
const _cGroundNight = new THREE.Color('#1a1f22');

export class EnvironmentAtmosphere {
  public readonly group = new THREE.Group();

  private skyDome: THREE.Mesh;
  private skyMat: THREE.ShaderMaterial;
  private cloudLayer: THREE.Mesh;
  private cloudMat: THREE.ShaderMaterial;
  private rainLines: THREE.LineSegments;
  private rainGeo: THREE.BufferGeometry;
  private rainMat: THREE.LineBasicMaterial;
  private rainPositions: Float32Array;
  private rainDropCount: number;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private scene: THREE.Scene;

  private timeOfDayHours = 10.4; // Start at crisp mid-morning light
  private autoCycleTime = true;
  private weather: WeatherCondition = 'clear';
  private rainIntensity = 0;
  private mistIntensity = 0;
  private rainWetness = 0.05;
  private elapsed = 0;
  private weatherCycleClock = 0;
  private weatherManualOverride = false;
  private camSubmergedM = 0;

  constructor(
    scene: THREE.Scene,
    sunLight: THREE.DirectionalLight,
    hemiLight: THREE.HemisphereLight,
    rimLight: THREE.DirectionalLight,
    mobileOptimized = false,
  ) {
    this.scene = scene;
    this.sunLight = sunLight;
    this.hemiLight = hemiLight;
    this.rimLight = rimLight;

    // 1. Procedural Sky Dome Gradient Shader (sun glow + day/sunset/night transition)
    const skyGeo = new THREE.SphereGeometry(1850, mobileOptimized ? 16 : 24, mobileOptimized ? 12 : 16);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTopColor: { value: new THREE.Color('#3c6ea8') },
        uHorizonColor: { value: new THREE.Color('#a3c0d1') },
        uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.4).normalize() },
        uSunColor: { value: new THREE.Color('#fff2c2') },
        uNightFactor: { value: 0 },
      },
      vertexShader: `
        varying vec3 vLocalPos;
        void main() {
          vLocalPos = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uNightFactor;
        varying vec3 vLocalPos;

        float starHash(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }

        void main() {
          float h = clamp(vLocalPos.y, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uTopColor, pow(h, 0.52));

          float sunAmt = max(dot(normalize(vLocalPos), normalize(uSunDir)), 0.0);
          col += uSunColor * pow(sunAmt, 14.0) * 0.34 * (1.0 - uNightFactor);
          col += uSunColor * smoothstep(0.997, 0.9994, sunAmt) * 0.85 * (1.0 - uNightFactor);

          if (uNightFactor > 0.15 && h > 0.08) {
            vec3 grid = floor(vLocalPos * 260.0);
            float s = starHash(grid);
            if (s > 0.9965) {
              col += vec3(0.85, 0.9, 1.0) * uNightFactor * smoothstep(0.08, 0.35, h) * 0.8;
            }
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyDome = new THREE.Mesh(skyGeo, this.skyMat);
    this.group.add(this.skyDome);

    // 2. Dynamic Drifting Mountain Cloud Canopy
    const cloudGeo = new THREE.PlaneGeometry(2400, 2400);
    cloudGeo.rotateX(Math.PI / 2);
    this.cloudMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uDensity: { value: 0.45 },
        uCloudColor: { value: new THREE.Color('#f4f7f9') },
        uShadowColor: { value: new THREE.Color('#7f909d') },
      },
      vertexShader: `
        varying vec2 vUv;
        varying float vDist;
        void main() {
          vUv = uv;
          vDist = length(position.xz);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uDensity;
        uniform vec3 uCloudColor;
        uniform vec3 uShadowColor;
        varying vec2 vUv;
        varying float vDist;

        float h21(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x),
            mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }
        float fbm(vec2 p) {
          float s = 0.0;
          float a = 0.5;
          for (int i = 0; i < ${mobileOptimized ? 3 : 4}; i++) {
            s += vnoise(p) * a;
            p *= 2.04;
            a *= 0.5;
          }
          return s;
        }
        void main() {
          vec2 p = vUv * 7.5 + vec2(uTime * 0.012, uTime * 0.006);
          float n = fbm(p);
          float mask = smoothstep(1.0 - uDensity, 1.0 - uDensity + 0.32, n);
          float radialFade = 1.0 - smoothstep(650.0, 1180.0, vDist);
          vec3 col = mix(uShadowColor, uCloudColor, smoothstep(0.35, 0.85, n));
          gl_FragColor = vec4(col, mask * radialFade * 0.68);
        }
      `,
    });
    this.cloudLayer = new THREE.Mesh(cloudGeo, this.cloudMat);
    this.cloudLayer.position.y = 265;
    this.group.add(this.cloudLayer);

    // 3. 3D Falling Rain Streaks anchored around vehicle/camera
    this.rainDropCount = mobileOptimized ? 260 : 560;
    this.rainPositions = new Float32Array(this.rainDropCount * 6);
    for (let i = 0; i < this.rainDropCount; i++) {
      const rx = (Math.random() - 0.5) * 44;
      const ry = Math.random() * 26;
      const rz = (Math.random() - 0.5) * 44;
      const idx = i * 6;
      this.rainPositions[idx] = rx;
      this.rainPositions[idx + 1] = ry;
      this.rainPositions[idx + 2] = rz;
      this.rainPositions[idx + 3] = rx - 0.14;
      this.rainPositions[idx + 4] = ry - 0.95;
      this.rainPositions[idx + 5] = rz - 0.08;
    }
    this.rainGeo = new THREE.BufferGeometry();
    this.rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    this.rainMat = new THREE.LineBasicMaterial({
      color: '#c9ddec',
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(this.rainGeo, this.rainMat);
    this.rainLines.visible = false;
    this.rainLines.frustumCulled = false;
    this.group.add(this.rainLines);

    scene.add(this.group);
    this.applyLightingAndFog();
  }

  public setWeather(next: WeatherCondition, manual = true): void {
    this.weather = next;
    this.weatherManualOverride = manual;
  }

  public cycleWeather(): WeatherCondition {
    const order: WeatherCondition[] = ['clear', 'mist', 'rain'];
    const idx = order.indexOf(this.weather);
    const next = order[(idx + 1) % order.length];
    this.setWeather(next, true);
    return next;
  }

  public setTimeOfDay(hours: number): void {
    this.timeOfDayHours = ((hours % 24) + 24) % 24;
  }

  public cycleTimePreset(): number {
    // Morning -> Noon -> Golden Sunset -> Night
    const presets = [10.0, 14.5, 18.2, 22.5];
    const current = this.timeOfDayHours;
    const next = presets.find((p) => p > current + 0.8) ?? presets[0];
    this.timeOfDayHours = next;
    return next;
  }

  public getRainWetness(): number {
    return this.rainWetness;
  }

  public getWeather(): WeatherCondition {
    return this.weather;
  }

  public getRainIntensity(): number {
    return this.rainIntensity;
  }

  public getSnapshot(): AtmosphereSnapshot {
    const h = Math.floor(this.timeOfDayHours);
    const m = Math.floor((this.timeOfDayHours - h) * 60);
    const formattedClock = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    const isNight = this.timeOfDayHours < 6.0 || this.timeOfDayHours >= 19.3;
    return {
      weather: this.weather,
      weatherLabel: WEATHER_LABELS[this.weather],
      timeOfDayHours: this.timeOfDayHours,
      formattedClock,
      rainWetness: this.rainWetness,
      isNight,
      camUnderwater: this.camSubmergedM > 0.05,
      camSubmergedM: this.camSubmergedM,
    };
  }

  public update(
    dt: number,
    anchorX: number,
    anchorY: number,
    anchorZ: number,
    fogBoostMultiplier = 1,
    camSubmergedM = 0,
  ): void {
    this.elapsed += dt;
    this.camSubmergedM = Math.max(0, camSubmergedM);

    // Gentle day/night cycle (~1 game-hour every 60 seconds)
    if (this.autoCycleTime) {
      this.timeOfDayHours = (this.timeOfDayHours + dt / 60) % 24;
    }

    // Dynamic ambient weather shifts every ~95 seconds if player hasn't manually locked weather
    if (!this.weatherManualOverride) {
      this.weatherCycleClock += dt;
      if (this.weatherCycleClock > 95) {
        this.weatherCycleClock = 0;
        const r = Math.random();
        this.weather = r < 0.56 ? 'clear' : r < 0.8 ? 'mist' : 'rain';
      }
    }

    const targetRain = this.weather === 'rain' ? 1 : 0;
    const targetMist = this.weather === 'mist' ? 1 : this.weather === 'rain' ? 0.45 : 0;
    this.rainIntensity = THREE.MathUtils.damp(this.rainIntensity, targetRain, 1.2, dt);
    this.mistIntensity = THREE.MathUtils.damp(this.mistIntensity, targetMist, 1.0, dt);

    const targetWetness = this.weather === 'rain' ? 0.9 : this.weather === 'mist' ? 0.25 : 0.04;
    this.rainWetness = THREE.MathUtils.damp(
      this.rainWetness,
      targetWetness,
      this.weather === 'rain' ? 0.35 : 0.14,
      dt,
    );

    // Keep sky dome & clouds centered around player horizontally
    this.skyDome.position.set(anchorX, anchorY, anchorZ);
    this.cloudLayer.position.set(anchorX, anchorY + 265, anchorZ);
    this.cloudMat.uniforms.uTime.value = this.elapsed;

    // Animate rain particle streaks near vehicle/camera (suppress inside water)
    if (this.rainIntensity > 0.04 && this.camSubmergedM < 0.12) {
      this.rainLines.visible = true;
      this.rainLines.position.set(anchorX, anchorY - 3, anchorZ);
      this.rainMat.opacity = 0.42 * this.rainIntensity;
      const fallStep = 26 * dt;
      for (let i = 0; i < this.rainDropCount; i++) {
        const idx = i * 6;
        let y = this.rainPositions[idx + 1] - fallStep;
        let x = this.rainPositions[idx] - fallStep * 0.12;
        if (y < -2) {
          y = 22 + Math.random() * 4;
          x = (Math.random() - 0.5) * 44;
          this.rainPositions[idx + 2] = (Math.random() - 0.5) * 44;
        }
        this.rainPositions[idx] = x;
        this.rainPositions[idx + 1] = y;
        this.rainPositions[idx + 3] = x - 0.14;
        this.rainPositions[idx + 4] = y - 0.95;
        this.rainPositions[idx + 5] = this.rainPositions[idx + 2] - 0.08;
      }
      this.rainGeo.attributes.position.needsUpdate = true;
    } else {
      this.rainLines.visible = false;
    }

    this.applyLightingAndFog(anchorX, anchorY, anchorZ, fogBoostMultiplier);
  }

  private applyLightingAndFog(
    anchorX = 0,
    anchorY = 4,
    anchorZ = 0,
    fogBoostMultiplier = 1,
  ): void {
    // Solar elevation angle from 6:00 sunrise -> 12:00 zenith -> 18:00 sunset
    const solarAngle = ((this.timeOfDayHours - 6) / 24) * Math.PI * 2;
    const sunElev = Math.sin(solarAngle); // +1 noon, 0 horizon, -1 midnight
    const sunAz = Math.cos(solarAngle);

    _sunDir.set(sunAz * 0.72, Math.max(-0.4, sunElev), 0.45).normalize();

    const dayAmount = THREE.MathUtils.clamp((sunElev + 0.1) / 0.45, 0, 1);
    const sunsetBand = Math.exp(-Math.pow((sunElev - 0.08) / 0.18, 2));
    const nightFactor = 1 - dayAmount;

    // Sky palette blend
    _cSkyTop.copy(_cNightTop).lerp(_cDayTop, dayAmount).lerp(_cSunsetTop, sunsetBand * 0.75);
    _cSkyHorizon.copy(_cNightHoriz).lerp(_cDayHoriz, dayAmount).lerp(_cSunsetHoriz, sunsetBand * 0.85);

    // Overcast / rain / mist desaturation
    const weatherMute = Math.min(1, this.mistIntensity * 0.55 + this.rainIntensity * 0.72);
    if (weatherMute > 0.01) {
      _cSkyTop.lerp(_cRainTint, weatherMute * 0.65);
      _cSkyHorizon.lerp(_cMistTint, weatherMute * 0.7);
    }

    _cSunGlow.copy(_cSunBase).lerp(_cSunSunset, sunsetBand);
    this.skyMat.uniforms.uTopColor.value.copy(_cSkyTop);
    this.skyMat.uniforms.uHorizonColor.value.copy(_cSkyHorizon);
    this.skyMat.uniforms.uSunDir.value.copy(_sunDir);
    this.skyMat.uniforms.uSunColor.value.copy(_cSunGlow);
    this.skyMat.uniforms.uNightFactor.value = nightFactor;

    // Cloud coverage & tint
    this.cloudMat.uniforms.uDensity.value = 0.42 + this.mistIntensity * 0.28 + this.rainIntensity * 0.44;
    this.cloudMat.uniforms.uCloudColor.value
      .copy(_cCloudDay)
      .lerp(_cCloudSunset, sunsetBand * 0.65)
      .lerp(_cCloudRain, this.rainIntensity * 0.72)
      .lerp(_cCloudNight, nightFactor * 0.85);
    this.cloudMat.uniforms.uShadowColor.value
      .copy(_cShadowBase)
      .lerp(_cShadowRain, this.rainIntensity * 0.65)
      .lerp(_cShadowNight, nightFactor * 0.88);

    // Directional Sun / Moon light
    const lightDirY = sunElev > -0.05 ? Math.max(0.18, sunElev) : 0.45; // Moonlight fallback from above at night
    this.sunLight.position.set(
      anchorX + _sunDir.x * 115,
      anchorY + lightDirY * 125,
      anchorZ + _sunDir.z * 115,
    );
    this.sunLight.target.position.set(anchorX, anchorY, anchorZ);
    this.sunLight.target.updateMatrixWorld();

    const sunStrength =
      sunElev > -0.04
        ? (0.55 + dayAmount * 1.7) * (1 - this.rainIntensity * 0.45 - this.mistIntensity * 0.25)
        : 0.48; // Crisp moonlit night readability
    this.sunLight.intensity = sunStrength;
    this.sunLight.color
      .copy(_cLightDay)
      .lerp(_cLightSunset, sunsetBand * 0.75)
      .lerp(_cLightNight, nightFactor * 0.9);

    this.hemiLight.intensity = 0.34 + dayAmount * 0.48;
    this.hemiLight.color.copy(_cSkyHorizon);
    this.hemiLight.groundColor.copy(_cGroundDay).lerp(_cGroundNight, nightFactor * 0.65);
    this.rimLight.intensity = 0.22 + dayAmount * 0.28;

    this.scene.environmentIntensity = 0.32 + dayAmount * 0.42 - this.rainIntensity * 0.1;

    // Horizon Fog matching sky horizon gradient (smoothly transitions to deep alpine underwater fog)
    const underwaterT = THREE.MathUtils.clamp((this.camSubmergedM - 0.02) / 0.35, 0, 1);
    if (underwaterT > 0.001) {
      const daylightScale = 0.42 + dayAmount * 0.58;
      this.sunLight.intensity *= 1 - underwaterT * 0.32;
      this.sunLight.color.lerp(_cUnderwaterSun, underwaterT * 0.65);
      this.hemiLight.intensity = THREE.MathUtils.lerp(this.hemiLight.intensity, 0.58 * daylightScale, underwaterT);
      this.hemiLight.color.lerp(_cUnderwaterSky, underwaterT * 0.85);
      this.hemiLight.groundColor.lerp(_cUnderwaterBed, underwaterT * 0.9);
      this.scene.environmentIntensity *= 1 - underwaterT * 0.35;
    }

    _cFog.copy(_cSkyHorizon);
    if (underwaterT > 0.001) {
      const uwColor = _cSunGlow.copy(_cUnderwaterFog).multiplyScalar(0.45 + dayAmount * 0.55);
      _cFog.lerp(uwColor, underwaterT);
    }
    const fog = this.scene.fog as THREE.FogExp2 | null;
    if (fog) {
      fog.color.copy(_cFog);
      const baseDensity = 0.00115 + nightFactor * 0.00055;
      const weatherDensity = this.mistIntensity * 0.0023 + this.rainIntensity * 0.0017;
      const airDensity = (baseDensity + weatherDensity) * fogBoostMultiplier;
      fog.density = THREE.MathUtils.lerp(airDensity, 0.068, underwaterT);
    }
  }

  public dispose(): void {
    this.skyDome.geometry.dispose();
    this.skyMat.dispose();
    this.cloudLayer.geometry.dispose();
    this.cloudMat.dispose();
    this.rainGeo.dispose();
    this.rainMat.dispose();
  }
}
