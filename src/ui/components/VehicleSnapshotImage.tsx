import React, { useEffect, useState } from 'react';
import { VehicleConfig, VehicleCustomization } from '../../vehicles/configs/types';
import { StudioAngle, vehicleSnapshotService } from '../../vehicles/VehicleSnapshotGenerator';

interface VehicleSnapshotImageProps {
  vehicle: VehicleConfig;
  customization: VehicleCustomization;
  angle?: StudioAngle;
  className?: string;
  alt?: string;
}

export const VehicleSnapshotImage: React.FC<VehicleSnapshotImageProps> = ({
  vehicle,
  customization,
  angle = 'front34',
  className = '',
  alt,
}) => {
  const cached = vehicleSnapshotService.getCached(vehicle, angle, customization);
  const [src, setSrc] = useState<string>(cached ?? '');
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let active = true;
    setUnavailable(false);
    const hit = vehicleSnapshotService.getCached(vehicle, angle, customization);
    if (hit) {
      setSrc(hit);
      return;
    }
    vehicleSnapshotService.requestSnapshotAsync(vehicle, angle, customization, (url) => {
      if (!active) return;
      if (url) {
        setSrc(url);
      } else {
        setUnavailable(true);
      }
    });
    return () => {
      active = false;
    };
  }, [vehicle, angle, customization]);

  if (!src) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#181D19] px-3 text-center text-xs font-mono-num text-[#A3AAA0] ${className}`}
      >
        {unavailable ? (
          <>
            <span className="font-semibold text-[#F3F4EF]">{vehicle.shortName}</span>
            <span className="mt-0.5 text-[10px] text-[#A5C96B]">{vehicle.category}</span>
          </>
        ) : (
          'Rendering 3D Studio Preview...'
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt ?? `${vehicle.name} studio preview`}
      referrerPolicy="no-referrer"
      className={className}
    />
  );
};
