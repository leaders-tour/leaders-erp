import { GoogleMap, useGoogleMap, type GoogleMapProps } from '@react-google-maps/api';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { DEFAULT_GOOGLE_MAP_TYPE_ID } from '../lib/google-maps-loader';

type MapType = typeof DEFAULT_GOOGLE_MAP_TYPE_ID | 'roadmap';

function MapTypeControl({ value, onChange }: { value: MapType; onChange: (value: MapType) => void }) {
  const map = useGoogleMap();
  const [host] = useState(() => document.createElement('div'));

  useEffect(() => {
    const controls = map?.controls[google.maps.ControlPosition.RIGHT_BOTTOM];
    if (!controls) return;
    controls.push(host);
    return () => {
      const index = controls.getArray().indexOf(host);
      if (index >= 0) controls.removeAt(index);
    };
  }, [map, host]);

  return createPortal(
    <div role="group" aria-label="지도 보기 방식" className="m-2 flex gap-0.5 rounded-lg border border-slate-200 bg-white p-1 shadow-sm">
      {([['hybrid', '위성'], ['roadmap', '지도']] as const).map(([type, label]) => (
        <button key={type} type="button" aria-pressed={value === type} onClick={() => onChange(type)}
          className="h-8 rounded-md px-3 text-xs font-semibold text-slate-600 hover:bg-slate-100 aria-pressed:bg-slate-900 aria-pressed:text-white">
          {label}
        </button>
      ))}
    </div>,
    host,
  );
}

export function ErpMap({ options, children, ...props }: Omit<GoogleMapProps, 'mapTypeId'>) {
  const [mapTypeId, setMapTypeId] = useState<MapType>(DEFAULT_GOOGLE_MAP_TYPE_ID);
  const mapOptions = useMemo(() => ({
    ...options,
    mapTypeId,
    mapTypeControl: false,
  }), [options, mapTypeId]);

  return (
    <GoogleMap {...props} options={mapOptions}>
      {children}
      <MapTypeControl value={mapTypeId} onChange={setMapTypeId} />
    </GoogleMap>
  );
}
