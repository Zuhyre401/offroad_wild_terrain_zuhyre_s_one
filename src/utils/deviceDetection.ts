import { useEffect, useState } from 'react';

export type DeviceClass = 'desktop' | 'tablet' | 'phone';

export interface DeviceProfile {
  isTouchDevice: boolean;
  isPhone: boolean;
  isTablet: boolean;
  deviceClass: DeviceClass;
  isPortrait: boolean;
  viewportWidth: number;
  viewportHeight: number;
}

export function detectDeviceProfile(): DeviceProfile {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      isTouchDevice: false,
      isPhone: false,
      isTablet: false,
      deviceClass: 'desktop',
      isPortrait: false,
      viewportWidth: 1440,
      viewportHeight: 900,
    };
  }

  const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 1024;
  const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 768;
  const isPortrait = viewportHeight > viewportWidth;

  const hasTouchPoints = (navigator.maxTouchPoints ?? 0) > 0;
  const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const noHover = window.matchMedia?.('(hover: none)').matches ?? false;
  const ua = navigator.userAgent || '';
  const mobileUa = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  const ipadOs = /Macintosh/i.test(ua) && hasTouchPoints;

  const isTouchDevice = hasTouchPoints || coarsePointer || noHover || mobileUa || ipadOs;
  const minEdge = Math.min(viewportWidth, viewportHeight);

  let deviceClass: DeviceClass = 'desktop';
  if (isTouchDevice) {
    deviceClass = minEdge >= 720 || /iPad|Tablet/i.test(ua) || ipadOs ? 'tablet' : 'phone';
  }

  return {
    isTouchDevice,
    isPhone: deviceClass === 'phone',
    isTablet: deviceClass === 'tablet',
    deviceClass,
    isPortrait,
    viewportWidth,
    viewportHeight,
  };
}

export function useDeviceProfile(): DeviceProfile {
  const [profile, setProfile] = useState<DeviceProfile>(() => detectDeviceProfile());

  useEffect(() => {
    const update = () => {
      setProfile(detectDeviceProfile());
    };

    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  return profile;
}
