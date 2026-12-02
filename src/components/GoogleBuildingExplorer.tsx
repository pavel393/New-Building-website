import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AdvancedMarker,
  AltitudeMode,
  APILoadingStatus,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useApiLoadingStatus,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  GestureHandling,
  Map3D,
  Map3DRef,
  MapMode,
  Marker3D,
  Popover,
} from '@vis.gl/react-google-maps/3d';
import {
  Compass,
  Eye,
  EyeOff,
  Globe,
  Layers,
  Loader2,
  MapPin,
  Navigation,
  RefreshCw,
  RotateCw,
  StopCircle,
} from 'lucide-react';

const GMP_ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];

export const GOOGLE_MAPS_API_KEY =
  (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';

export interface ResolvedBuildingPlace {
  id: string;
  displayName: string;
  formattedAddress: string;
  lat: number;
  lng: number;
}

interface BuildingLocationContextValue {
  hasApiKey: boolean;
  place: ResolvedBuildingPlace | null;
  resolving: boolean;
  error: string | null;
  retryResolve: () => void;
}

const BuildingLocationContext = createContext<BuildingLocationContextValue>({
  hasApiKey: false,
  place: null,
  resolving: false,
  error: null,
  retryResolve: () => {},
});

export function useResolvedBuildingPlace(): BuildingLocationContextValue {
  return useContext(BuildingLocationContext);
}

function BuildingPlaceResolver({
  addressQuery,
  children,
}: {
  addressQuery: string;
  children: React.ReactNode;
}) {
  const apiStatus = useApiLoadingStatus();
  const placesLib = useMapsLibrary('places');
  const [place, setPlace] = useState<ResolvedBuildingPlace | null>(null);
  const [resolving, setResolving] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const retryResolve = useCallback(() => {
    setError(null);
    setResolving(true);
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    if (
      apiStatus === APILoadingStatus.FAILED ||
      apiStatus === APILoadingStatus.AUTH_FAILURE
    ) {
      setResolving(false);
      setError(
        'Unable to authenticate Google Maps Platform. Verify your API key restrictions and enabled APIs in Google Cloud.'
      );
    }
  }, [apiStatus]);

  useEffect(() => {
    if (!placesLib) return;
    let cancelled = false;

    const resolvePlace = async () => {
      setResolving(true);
      setError(null);
      try {
        const query = addressQuery.toLowerCase().includes('pacific')
          ? addressQuery
          : `The Pacific Building, ${addressQuery}`;

        const { places } = await placesLib.Place.searchByText({
          textQuery: query,
          fields: ['id', 'displayName', 'formattedAddress', 'location'],
          region: 'us',
          language: 'en-US',
          maxResultCount: 1,
          internalUsageAttributionIds: GMP_ATTRIBUTION_IDS,
        });

        if (cancelled) return;
        const match = places?.[0];
        if (!match || !match.location) {
          setError('Unable to locate building coordinates via Google Places API.');
          setResolving(false);
          return;
        }

        setPlace({
          id: match.id || 'pacific-building',
          displayName: match.displayName || 'The Pacific Building',
          formattedAddress: match.formattedAddress || addressQuery,
          lat: match.location.lat(),
          lng: match.location.lng(),
        });
        setResolving(false);
      } catch (err) {
        if (cancelled) return;
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'Unable to load building location from Places API (New). Ensure Places API (New) and Maps JavaScript API are enabled on your Cloud project.';
        setError(message);
        setResolving(false);
      }
    };

    void resolvePlace();
    return () => {
      cancelled = true;
    };
  }, [placesLib, addressQuery, attempt]);

  const contextValue = useMemo<BuildingLocationContextValue>(
    () => ({
      hasApiKey: true,
      place,
      resolving,
      error,
      retryResolve,
    }),
    [place, resolving, error, retryResolve]
  );

  return (
    <BuildingLocationContext.Provider value={contextValue}>
      {children}
    </BuildingLocationContext.Provider>
  );
}

export const GoogleMapsShell: React.FC<{
  addressQuery: string;
  children: React.ReactNode;
}> = ({ addressQuery, children }) => {
  if (!GOOGLE_MAPS_API_KEY) {
    return (
      <BuildingLocationContext.Provider
        value={{
          hasApiKey: false,
          place: null,
          resolving: false,
          error: 'Google Maps API key is not configured.',
          retryResolve: () => {},
        }}
      >
        {children}
      </BuildingLocationContext.Provider>
    );
  }

  return (
    <APIProvider
      apiKey={GOOGLE_MAPS_API_KEY}
      libraries={['maps3d', 'places', 'streetView', 'marker', 'maps']}
      language="en"
      region="US"
    >
      <BuildingPlaceResolver addressQuery={addressQuery}>
        {children}
      </BuildingPlaceResolver>
    </APIProvider>
  );
};

function hasWebGL2Support(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

type Camera3DPreset = 'corner' | 'yamhill' | 'rooftop' | 'district';

interface GoogleBuilding3DViewProps {
  onFallbackToFloorStack?: () => void;
  onFallbackToStreetView?: () => void;
  onInspectFloors?: () => void;
}

export const GoogleBuilding3DView: React.FC<GoogleBuilding3DViewProps> = ({
  onFallbackToFloorStack,
  onFallbackToStreetView,
  onInspectFloors,
}) => {
  const { hasApiKey, place, resolving, error, retryResolve } =
    useResolvedBuildingPlace();
  const map3dRef = useRef<Map3DRef | null>(null);
  const [markerEl, setMarkerEl] =
    useState<google.maps.maps3d.Marker3DInteractiveElement | null>(null);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [hybridLabels, setHybridLabels] = useState(true);
  const [dockOpen, setDockOpen] = useState(false);
  const [preset, setPreset] = useState<Camera3DPreset>('corner');
  const [isOrbiting, setIsOrbiting] = useState(false);
  const [map3dError, setMap3dError] = useState<string | null>(null);
  const [webglReady] = useState<boolean>(() => hasWebGL2Support());

  const handleMarkerRef = useCallback(
    (
      marker:
        | google.maps.maps3d.Marker3DElement
        | google.maps.maps3d.Marker3DInteractiveElement
        | null
    ) => {
      if (marker && 'addEventListener' in marker) {
        setMarkerEl(marker as google.maps.maps3d.Marker3DInteractiveElement);
      } else {
        setMarkerEl(null);
      }
    },
    []
  );

  const flyToPreset = useCallback(
    (nextPreset: Camera3DPreset) => {
      if (!place || !map3dRef.current) return;
      setIsOrbiting(false);
      map3dRef.current.stopCameraAnimation();
      setPreset(nextPreset);

      const cameraByPreset: Record<Camera3DPreset, google.maps.maps3d.CameraOptions> = {
        corner: {
          center: { lat: place.lat, lng: place.lng, altitude: 26 },
          range: 220,
          heading: 38,
          tilt: 64,
          roll: 0,
        },
        yamhill: {
          center: { lat: place.lat, lng: place.lng, altitude: 14 },
          range: 135,
          heading: 18,
          tilt: 72,
          roll: 0,
        },
        rooftop: {
          center: { lat: place.lat, lng: place.lng, altitude: 44 },
          range: 120,
          heading: 142,
          tilt: 52,
          roll: 0,
        },
        district: {
          center: { lat: place.lat, lng: place.lng, altitude: 28 },
          range: 560,
          heading: 325,
          tilt: 58,
          roll: 0,
        },
      };

      map3dRef.current.flyCameraTo({
        endCamera: cameraByPreset[nextPreset],
        durationMillis: 1100,
      });
    },
    [place]
  );

  const toggleOrbit = useCallback(() => {
    if (!place || !map3dRef.current) return;
    if (isOrbiting) {
      map3dRef.current.stopCameraAnimation();
      setIsOrbiting(false);
      return;
    }
    setIsOrbiting(true);
    map3dRef.current.flyCameraAround({
      camera: {
        center: { lat: place.lat, lng: place.lng, altitude: 26 },
        range: 215,
        heading: 38,
        tilt: 64,
        roll: 0,
      },
      durationMillis: 24000,
      repeatCount: 1,
    });
  }, [isOrbiting, place]);

  if (!hasApiKey || !webglReady || error || map3dError) {
    const message = !hasApiKey
      ? 'Google Maps API key is not configured for Photorealistic 3D.'
      : !webglReady
      ? 'Your browser environment does not support WebGL2 required for Photorealistic 3D tiles.'
      : map3dError || error || 'Unable to load Photorealistic 3D view.';

    return (
      <div className="w-full h-full flex flex-col items-center justify-center text-center p-8 bg-slate-50 dark:bg-[#0D111A] space-y-4">
        <div className="w-11 h-11 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131926] flex items-center justify-center text-blue-600 dark:text-blue-400">
          <Globe className="w-5 h-5" />
        </div>
        <div className="space-y-1.5 max-w-md">
          <p className="text-sm font-semibold text-slate-950 dark:text-white">
            Photorealistic 3D Unavailable
          </p>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            {message}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          {error && (
            <button
              type="button"
              onClick={retryResolve}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-xs font-semibold"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry
            </button>
          )}
          {onFallbackToStreetView && (
            <button
              type="button"
              onClick={onFallbackToStreetView}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/[0.05]"
            >
              <Navigation className="w-3.5 h-3.5" />
              Open Street View
            </button>
          )}
          {onFallbackToFloorStack && (
            <button
              type="button"
              onClick={onFallbackToFloorStack}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/[0.05]"
            >
              <Layers className="w-3.5 h-3.5" />
              Floor Stack
            </button>
          )}
        </div>
      </div>
    );
  }

  if (resolving || !place) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center gap-3 bg-slate-50 dark:bg-[#0D111A] text-slate-500 dark:text-slate-400">
        <Loader2 className="w-6 h-6 animate-spin text-blue-600 dark:text-blue-400" />
        <p className="text-xs font-medium">
          Loading Photorealistic 3D Tiles for Downtown Portland...
        </p>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full">
      <Map3D
        ref={map3dRef}
        style={{ width: '100%', height: '100%' }}
        mode={hybridLabels ? MapMode.HYBRID : MapMode.SATELLITE}
        gestureHandling={GestureHandling.COOPERATIVE}
        defaultCenter={{ lat: place.lat, lng: place.lng, altitude: 26 }}
        defaultRange={220}
        defaultHeading={38}
        defaultTilt={64}
        defaultRoll={0}
        internalUsageAttributionIds={GMP_ATTRIBUTION_IDS}
        onAnimationEnd={() => setIsOrbiting(false)}
        onError={() =>
          setMap3dError(
            'Unable to initialize Photorealistic 3D tiles. Check WebGL support or Maps API permissions.'
          )
        }
      >
        <Marker3D
          ref={handleMarkerRef}
          position={{ lat: place.lat, lng: place.lng, altitude: 44 }}
          altitudeMode={AltitudeMode.RELATIVE_TO_GROUND}
          extruded
          label={place.displayName}
          title={`${place.displayName} · ${place.formattedAddress}`}
          onClick={() => setPopoverOpen((prev) => !prev)}
        />

        {popoverOpen && markerEl && (
          <Popover
            open
            anchor={markerEl}
            onClose={() => setPopoverOpen(false)}
          >
            <div className="p-3 min-w-[220px] max-w-[260px] text-slate-900 space-y-1.5">
              <p className="text-xs font-semibold text-blue-600">
                {place.displayName}
              </p>
              <p className="text-[11px] text-slate-600 leading-snug">
                {place.formattedAddress}
              </p>
              <div className="pt-1 flex flex-wrap gap-1.5">
                {onInspectFloors && (
                  <button
                    type="button"
                    onClick={onInspectFloors}
                    className="px-2.5 py-1 rounded-md bg-slate-950 text-white text-[11px] font-semibold hover:opacity-90"
                  >
                    Floor Listings
                  </button>
                )}
                {onFallbackToStreetView && (
                  <button
                    type="button"
                    onClick={onFallbackToStreetView}
                    className="px-2.5 py-1 rounded-md border border-slate-200 text-slate-700 text-[11px] font-medium hover:bg-slate-100"
                  >
                    Street View
                  </button>
                )}
              </div>
            </div>
          </Popover>
        )}
      </Map3D>

      {/* Collapsible Photorealistic 3D Camera Dock */}
      <div className="absolute bottom-3.5 left-1/2 -translate-x-1/2 z-10 w-[min(780px,94%)] flex flex-col items-center pointer-events-none">
        <button
          type="button"
          onClick={() => setDockOpen((v) => !v)}
          className="pointer-events-auto mb-1.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/92 dark:bg-[#10141D]/92 backdrop-blur-md border border-slate-200/80 dark:border-white/[0.08] text-[11px] font-medium text-slate-700 dark:text-slate-200 shadow-sm hover:bg-white dark:hover:bg-[#161B26] whitespace-nowrap"
        >
          {dockOpen ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
          {dockOpen ? 'Hide 3D Controls' : '3D Camera Angles'}
        </button>

        {dockOpen && (
          <div className="pointer-events-auto w-full px-3.5 py-2.5 rounded-xl bg-white/94 dark:bg-[#10141D]/94 backdrop-blur-md border border-slate-200/80 dark:border-white/[0.08] shadow-sm flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { id: 'corner', label: '6th & Yamhill' },
                  { id: 'yamhill', label: '520 Entry' },
                  { id: 'rooftop', label: 'Roof Garden' },
                  { id: 'district', label: 'Downtown' },
                ] as { id: Camera3DPreset; label: string }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => flyToPreset(item.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    preset === item.id && !isOrbiting
                      ? 'bg-slate-950 text-white dark:bg-white dark:text-slate-950'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleOrbit}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  isOrbiting
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                }`}
              >
                {isOrbiting ? (
                  <>
                    <StopCircle className="w-3.5 h-3.5" />
                    Stop Orbit
                  </>
                ) : (
                  <>
                    <RotateCw className="w-3.5 h-3.5" />
                    Orbit 360°
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setHybridLabels((v) => !v)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0"
              >
                <Compass className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                {hybridLabels ? 'Hide Labels' : 'Street Labels'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

interface GoogleStreetViewPanelProps {
  onFallbackToFloorStack?: () => void;
}

export const GoogleStreetViewPanel: React.FC<GoogleStreetViewPanelProps> = ({
  onFallbackToFloorStack,
}) => {
  const { hasApiKey, place, resolving, error, retryResolve } =
    useResolvedBuildingPlace();
  const streetViewLib = useMapsLibrary('streetView');
  const panoContainerRef = useRef<HTMLDivElement | null>(null);
  const panoInstanceRef = useRef<google.maps.StreetViewPanorama | null>(null);
  const [svStatus, setSvStatus] = useState<'loading' | 'ready' | 'unavailable'>(
    'loading'
  );
  const [svAngle, setSvAngle] = useState<'front' | 'corner' | 'upward'>('front');

  useEffect(() => {
    if (!streetViewLib || !place || !panoContainerRef.current) return;
    let cancelled = false;
    setSvStatus('loading');

    const svService = new streetViewLib.StreetViewService();
    const target = { lat: place.lat, lng: place.lng };

    svService
      .getPanorama({
        location: target,
        radius: 85,
        preference: streetViewLib.StreetViewPreference.NEAREST,
        source: streetViewLib.StreetViewSource.OUTDOOR,
      })
      .then(({ data }) => {
        if (cancelled || !panoContainerRef.current) return;
        const panoId = data.location?.pano;
        if (!panoId) {
          setSvStatus('unavailable');
          return;
        }

        const pano = new streetViewLib.StreetViewPanorama(
          panoContainerRef.current,
          {
            pano: panoId,
            pov: { heading: 190, pitch: 18 },
            zoom: 0,
            visible: true,
            addressControl: true,
            linksControl: true,
            panControl: true,
            zoomControl: true,
            fullscreenControl: true,
            enableCloseButton: false,
            motionTracking: false,
            motionTrackingControl: true,
          }
        );

        panoInstanceRef.current = pano;
        setSvStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setSvStatus('unavailable');
      });

    return () => {
      cancelled = true;
      panoInstanceRef.current = null;
    };
  }, [streetViewLib, place]);

  const applyPovAngle = (angle: 'front' | 'corner' | 'upward') => {
    setSvAngle(angle);
    const pano = panoInstanceRef.current;
    if (!pano) return;
    if (angle === 'front') {
      pano.setPov({ heading: 190, pitch: 16 });
      pano.setZoom(0);
    } else if (angle === 'corner') {
      pano.setPov({ heading: 235, pitch: 22 });
      pano.setZoom(0.4);
    } else {
      pano.setPov({ heading: 205, pitch: 42 });
      pano.setZoom(0.2);
    }
  };

  if (!hasApiKey || error || svStatus === 'unavailable') {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center text-center p-8 bg-slate-50 dark:bg-[#0D111A] space-y-4">
        <div className="w-11 h-11 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131926] flex items-center justify-center text-blue-600 dark:text-blue-400">
          <Navigation className="w-5 h-5" />
        </div>
        <div className="space-y-1.5 max-w-md">
          <p className="text-sm font-semibold text-slate-950 dark:text-white">
            Street View Unavailable
          </p>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            {error ||
              'Street View imagery could not be loaded for this location right now.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={retryResolve}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-xs font-semibold"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
          {onFallbackToFloorStack && (
            <button
              type="button"
              onClick={onFallbackToFloorStack}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              <Layers className="w-3.5 h-3.5" />
              Floor Stack
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full min-h-[240px]">
      {(resolving || svStatus === 'loading') && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-slate-50 dark:bg-[#0D111A] text-slate-500 dark:text-slate-400">
          <Loader2 className="w-6 h-6 animate-spin text-blue-600 dark:text-blue-400" />
          <p className="text-xs font-medium">
            Loading 360° Google Street View along SW Yamhill St...
          </p>
        </div>
      )}

      <div ref={panoContainerRef} className="w-full h-full min-h-[240px]" />

      {svStatus === 'ready' && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 inline-flex items-center gap-1 p-1 rounded-xl bg-white/92 dark:bg-[#10141D]/92 backdrop-blur-md border border-slate-200/80 dark:border-white/[0.08] shadow-sm">
          {(
            [
              { id: 'front', label: 'Facade Look' },
              { id: 'corner', label: 'Corner Elevation' },
              { id: 'upward', label: 'Look Up' },
            ] as { id: 'front' | 'corner' | 'upward'; label: string }[]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => applyPovAngle(item.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                svAngle === item.id
                  ? 'bg-slate-950 text-white dark:bg-white dark:text-slate-950'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export const PacificLocationMap: React.FC<{
  address: string;
  isDarkMode: boolean;
}> = ({ address, isDarkMode }) => {
  const { hasApiKey, place, resolving, error, retryResolve } =
    useResolvedBuildingPlace();
  const [viewMode, setViewMode] = useState<'map' | 'streetview'>('map');
  const [infoOpen, setInfoOpen] = useState(true);
  const [markerRef, setMarkerRef] =
    useState<google.maps.marker.AdvancedMarkerElement | null>(null);

  if (!hasApiKey) return null;

  return (
    <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#10141D] overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200/80 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <MapPin className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <div>
            <h2 className="font-display text-base font-semibold text-slate-950 dark:text-white">
              Downtown Portland Location & Street View
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {place?.formattedAddress || address}
            </p>
          </div>
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#090B10] border border-slate-200/80 dark:border-white/[0.08]">
          <button
            type="button"
            onClick={() => setViewMode('map')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              viewMode === 'map'
                ? 'bg-slate-950 text-white dark:bg-white dark:text-slate-950'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            District Map
          </button>
          <button
            type="button"
            onClick={() => setViewMode('streetview')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              viewMode === 'streetview'
                ? 'bg-slate-950 text-white dark:bg-white dark:text-slate-950'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            360° Street View
          </button>
        </div>
      </div>

      <div className="w-full h-[380px] relative">
        {viewMode === 'streetview' ? (
          <GoogleStreetViewPanel />
        ) : error ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-3 p-6 text-center bg-slate-50 dark:bg-[#0D111A]">
            <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md">
              {error}
            </p>
            <button
              type="button"
              onClick={retryResolve}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-950 text-white dark:bg-white dark:text-slate-950 text-xs font-semibold"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry Map
            </button>
          </div>
        ) : resolving || !place ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-slate-50 dark:bg-[#0D111A] text-slate-500 dark:text-slate-400">
            <Loader2 className="w-5 h-5 animate-spin text-blue-600 dark:text-blue-400" />
            <span className="text-xs">Loading Google Map...</span>
          </div>
        ) : (
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultCenter={{ lat: place.lat, lng: place.lng }}
            defaultZoom={17}
            gestureHandling="cooperative"
            colorScheme={isDarkMode ? 'DARK' : 'LIGHT'}
            internalUsageAttributionIds={GMP_ATTRIBUTION_IDS}
            style={{ width: '100%', height: '100%' }}
          >
            <AdvancedMarker
              ref={setMarkerRef}
              position={{ lat: place.lat, lng: place.lng }}
              title={place.displayName}
              onClick={() => setInfoOpen((prev) => !prev)}
            >
              <Pin
                background="#2563EB"
                borderColor="#1E40AF"
                glyphColor="#FFFFFF"
              />
            </AdvancedMarker>

            {infoOpen && markerRef && (
              <InfoWindow
                anchor={markerRef}
                onCloseClick={() => setInfoOpen(false)}
              >
                <div className="p-1 text-slate-900 space-y-1 max-w-[220px]">
                  <p className="text-xs font-semibold text-slate-950">
                    {place.displayName}
                  </p>
                  <p className="text-[11px] text-slate-600">
                    {place.formattedAddress}
                  </p>
                </div>
              </InfoWindow>
            )}
          </GoogleMap>
        )}
      </div>
    </div>
  );
};
