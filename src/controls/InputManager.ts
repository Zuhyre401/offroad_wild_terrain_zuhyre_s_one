import { VehicleInput } from '../vehicles/VehicleController';

export interface TouchVehicleControls {
  throttle: number;
  brake: number;
  reverse: number;
  steer: number;
  handbrake: boolean;
}

export interface InputActionCallbacks {
  onToggleCamera: () => void;
  onToggleHeadlights: () => void;
  onToggleDiffLock: () => void;
  onCycleDriveMode?: () => void;
  onCycleGearSelection?: () => void;
  onHornChange?: (active: boolean) => void;
  onResetVehicle: (toBasecamp: boolean) => void;
  onTogglePause: () => void;
  onToggleHud?: () => void;
  onToggleMissionBoard?: () => void;
  onToggleMap?: () => void;
  onToggleWinchMode?: () => void;
  onWinchAttachOrDetach?: () => void;
  onWinchCycleAnchor?: () => void;
  onWinchActionChange?: (action: 'hold' | 'reel' | 'payout') => void;
  onCanvasTapNdc?: (ndcX: number, ndcY: number) => void;
  onOrbitDelta: (dx: number, dy: number) => void;
  onZoomDelta: (delta: number) => void;
  onFirstUserGesture?: () => void;
}

export class InputManager {
  private keys = new Set<string>();
  private callbacks: InputActionCallbacks;
  private activeCanvasPointers = new Map<number, { x: number; y: number; downX: number; downY: number }>();
  private prevPinchDist: number | null = null;
  private prevGamepadButtons: boolean[] = [];
  private targetElement: HTMLElement;

  // Modular touchscreen driving channel
  private touchInput: TouchVehicleControls = {
    throttle: 0,
    brake: 0,
    reverse: 0,
    steer: 0,
    handbrake: false,
  };

  private smoothSteer = 0;

  constructor(targetElement: HTMLElement, callbacks: InputActionCallbacks) {
    this.targetElement = targetElement;
    this.callbacks = callbacks;
    this.targetElement.style.touchAction = 'none';

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    targetElement.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    targetElement.addEventListener('wheel', this.handleWheel, { passive: true });
  }

  public setTouchInput(partial: Partial<TouchVehicleControls>): void {
    this.touchInput = { ...this.touchInput, ...partial };
  }

  public clearTouchInput(): void {
    this.touchInput = {
      throttle: 0,
      brake: 0,
      reverse: 0,
      steer: 0,
      handbrake: false,
    };
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.callbacks.onFirstUserGesture?.();
    const code = e.code;
    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      e.preventDefault();
    }

    if (!e.repeat) {
      if (code === 'KeyC') this.callbacks.onToggleCamera();
      else if (code === 'KeyL') this.callbacks.onToggleHeadlights();
      else if (code === 'KeyG') this.callbacks.onToggleDiffLock();
      else if (code === 'KeyM') this.callbacks.onCycleDriveMode?.();
      else if (code === 'KeyT') this.callbacks.onCycleGearSelection?.();
      else if (code === 'KeyB') this.callbacks.onToggleMissionBoard?.();
      else if (code === 'KeyN') this.callbacks.onToggleMap?.();
      else if (code === 'KeyV') this.callbacks.onToggleWinchMode?.();
      else if (code === 'KeyF') this.callbacks.onWinchAttachOrDetach?.();
      else if (code === 'KeyY') this.callbacks.onWinchCycleAnchor?.();
      else if (code === 'KeyE') this.callbacks.onWinchActionChange?.('reel');
      else if (code === 'KeyQ') this.callbacks.onWinchActionChange?.('payout');
      else if (code === 'KeyR') this.callbacks.onResetVehicle(e.shiftKey);
      else if (code === 'KeyH') this.callbacks.onToggleHud?.();
      else if (code === 'KeyX') this.callbacks.onHornChange?.(true);
      else if (code === 'Escape') this.callbacks.onTogglePause();
    }

    this.keys.add(code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
    if (e.code === 'KeyX') {
      this.callbacks.onHornChange?.(false);
    } else if (e.code === 'KeyE' || e.code === 'KeyQ') {
      const next = this.keys.has('KeyE')
        ? 'reel'
        : this.keys.has('KeyQ')
          ? 'payout'
          : 'hold';
      this.callbacks.onWinchActionChange?.(next);
    }
  };

  private handleBlur = (): void => {
    this.keys.clear();
    this.clearTouchInput();
    this.activeCanvasPointers.clear();
    this.prevPinchDist = null;
    this.callbacks.onHornChange?.(false);
    this.callbacks.onWinchActionChange?.('hold');
  };

  private handlePointerDown = (e: PointerEvent): void => {
    this.callbacks.onFirstUserGesture?.();
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;
    this.activeCanvasPointers.set(e.pointerId, {
      x: e.clientX,
      y: e.clientY,
      downX: e.clientX,
      downY: e.clientY,
    });
    if (this.activeCanvasPointers.size === 2) {
      this.prevPinchDist = this.computePinchDistance();
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    const prev = this.activeCanvasPointers.get(e.pointerId);
    if (!prev) return;

    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    prev.x = e.clientX;
    prev.y = e.clientY;

    if (this.activeCanvasPointers.size === 1) {
      this.callbacks.onOrbitDelta(dx, dy);
    } else if (this.activeCanvasPointers.size === 2) {
      const dist = this.computePinchDistance();
      if (this.prevPinchDist !== null && dist !== null) {
        this.callbacks.onZoomDelta((this.prevPinchDist - dist) * 0.032);
      }
      this.prevPinchDist = dist;
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    const prev = this.activeCanvasPointers.get(e.pointerId);
    if (!prev) return;
    const moved = Math.hypot(e.clientX - prev.downX, e.clientY - prev.downY);
    const wasSinglePointer = this.activeCanvasPointers.size === 1;
    this.activeCanvasPointers.delete(e.pointerId);
    if (this.activeCanvasPointers.size < 2) {
      this.prevPinchDist = null;
    }
    if (wasSinglePointer && moved < 6 && this.callbacks.onCanvasTapNdc) {
      const rect = this.targetElement.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        this.callbacks.onCanvasTapNdc(ndcX, ndcY);
      }
    }
  };

  private computePinchDistance(): number | null {
    if (this.activeCanvasPointers.size < 2) return null;
    const pts = Array.from(this.activeCanvasPointers.values());
    return Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  }

  private handleWheel = (e: WheelEvent): void => {
    this.callbacks.onZoomDelta(e.deltaY * 0.005);
  };

  public pollVehicleInput(dt: number): VehicleInput {
    let throttle = this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0;
    let brake = this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0;
    let reverse = 0;
    let rawSteer = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) rawSteer += 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) rawSteer -= 1;
    let handbrake = this.keys.has('Space');

    // Merge modular touchscreen driving controls
    const touchThrottle = Math.min(1, Math.max(0, this.touchInput.throttle));
    const touchBrake = Math.min(1, Math.max(0, this.touchInput.brake));
    const touchReverse = Math.min(1, Math.max(0, this.touchInput.reverse));

    if (touchBrake > 0.05) {
      brake = Math.max(brake, touchBrake);
      // Prevent accidental simultaneous touch gas+brake fighting the drivetrain
      if (throttle <= 0.05) throttle = 0;
    } else {
      throttle = Math.max(throttle, touchThrottle);
    }
    reverse = Math.max(reverse, touchReverse);

    if (Math.abs(this.touchInput.steer) > 0.01) {
      rawSteer = Math.max(-1, Math.min(1, rawSteer + this.touchInput.steer));
    }
    if (this.touchInput.handbrake) {
      handbrake = true;
    }

    // Poll standard Gamepad API if connected
    const gamepads = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = gamepads[0];
    if (gp) {
      const axisX = Math.abs(gp.axes[0] ?? 0) > 0.12 ? -(gp.axes[0] ?? 0) : 0;
      if (axisX !== 0) rawSteer = axisX;

      const rt = gp.buttons[7]?.value ?? 0;
      const lt = gp.buttons[6]?.value ?? 0;
      if (rt > 0.08) throttle = Math.max(throttle, rt);
      if (lt > 0.08) brake = Math.max(brake, lt);
      if (gp.buttons[0]?.pressed) handbrake = true;

      // Edge-triggered gamepad buttons
      const checkBtn = (idx: number, fn: () => void) => {
        const pressed = Boolean(gp.buttons[idx]?.pressed);
        if (pressed && !this.prevGamepadButtons[idx]) fn();
        this.prevGamepadButtons[idx] = pressed;
      };

      checkBtn(3, () => this.callbacks.onToggleCamera());
      checkBtn(2, () => this.callbacks.onToggleDiffLock());
      checkBtn(1, () => this.callbacks.onResetVehicle(false));
      checkBtn(9, () => this.callbacks.onTogglePause());
    }

    // Smooth steering ramp & natural auto-centering on release
    const rampRate = rawSteer !== 0 ? 7.2 : 8.5;
    const step = 1 - Math.exp(-rampRate * dt);
    this.smoothSteer += (rawSteer - this.smoothSteer) * step;
    if (rawSteer === 0 && Math.abs(this.smoothSteer) < 0.008) {
      this.smoothSteer = 0;
    }

    return {
      throttle,
      brake,
      reverse,
      steer: this.smoothSteer,
      handbrake,
    };
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.targetElement.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    this.targetElement.removeEventListener('wheel', this.handleWheel);
  }
}
