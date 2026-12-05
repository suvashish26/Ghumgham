import { ExternalLink, LocateFixed, Minus, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { OutingPlan, PlaceRecord } from '../../shared/types.js';
import type { NeighborhoodItem } from '../api/client.js';

const BOUNDS = {
  minLat: 27.664,
  maxLat: 27.743,
  minLng: 85.285,
  maxLng: 85.372,
};

const WIDTH = 820;
const HEIGHT = 560;

function project(lat: number, lng: number): { x: number; y: number } {
  const x = ((lng - BOUNDS.minLng) / (BOUNDS.maxLng - BOUNDS.minLng)) * WIDTH;
  const y = ((BOUNDS.maxLat - lat) / (BOUNDS.maxLat - BOUNDS.minLat)) * HEIGHT;
  return { x, y };
}

export function MiniMapPreview({ plan, spots }: { plan?: OutingPlan; spots: PlaceRecord[] }) {
  const pts = useMemo(() => {
    const list =
      plan && plan.stops.length > 0
        ? plan.stops.map((s) => s.place)
        : spots.slice(0, 3);
    if (list.length === 0) return [];
    const lats = list.map((p) => p.lat);
    const lngs = list.map((p) => p.lng);
    const minLat = Math.min(...lats) - 0.006;
    const maxLat = Math.max(...lats) + 0.006;
    const minLng = Math.min(...lngs) - 0.006;
    const maxLng = Math.max(...lngs) + 0.006;
    return list.map((p, idx) => ({
      id: p.id,
      order: idx + 1,
      x: 16 + ((p.lng - minLng) / Math.max(0.001, maxLng - minLng)) * 108,
      y: 16 + ((maxLat - p.lat) / Math.max(0.001, maxLat - minLat)) * 72,
    }));
  }, [plan, spots]);

  const line = pts.map((p) => `${p.x},${p.y}`).join(' ');

  return (
    <div className="mini-map-tile">
      <svg viewBox="0 0 140 104" width="100%" height="100%">
        <rect width="140" height="104" fill="#F3F1EA" />
        {/* Light street grid */}
        <path
          d="M0 30 L140 24 M0 68 L140 74 M40 0 L48 104 M98 0 L90 104"
          stroke="#FFFFFF"
          strokeWidth="3.5"
        />
        <path
          d="M12 92 Q68 62 128 18"
          fill="none"
          stroke="#DCE6EE"
          strokeWidth="4"
        />
        {pts.length >= 2 && (
          <polyline
            points={line}
            fill="none"
            stroke="#FF5B19"
            strokeWidth="2.5"
            strokeDasharray="4 3"
          />
        )}
        {pts.map((pt) => (
          <g key={pt.id}>
            <circle cx={pt.x} cy={pt.y} r="7.5" fill="#FF5B19" stroke="#FFFFFF" strokeWidth="2" />
            <text
              x={pt.x}
              y={pt.y + 3}
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="8.5"
              fontWeight="700"
            >
              {pt.order}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

interface ValleyMapProps {
  neighborhoods: NeighborhoodItem[];
  plan?: OutingPlan;
  spots: PlaceRecord[];
  selectedPlaceId: string | null;
  onSelectPlace: (placeId: string) => void;
  onSelectNeighborhood?: (name: string) => void;
}

export function ValleyMap({
  neighborhoods,
  plan,
  spots,
  selectedPlaceId,
  onSelectPlace,
  onSelectNeighborhood,
}: ValleyMapProps) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState<{ x: number; y: number } | null>(null);

  const displayPlaces = useMemo(() => {
    if (plan && plan.stops.length > 0) {
      return plan.stops.map((s) => ({
        place: s.place,
        order: s.order,
      }));
    }
    return spots.map((place, idx) => ({
      place,
      order: idx + 1,
    }));
  }, [plan, spots]);

  const polylinePoints = useMemo(() => {
    if (!plan || plan.stops.length < 2) return '';
    const roadPoints: string[] = [];
    const pushPoint = (lat: number, lng: number) => {
      const pt = project(lat, lng);
      roadPoints.push(`${pt.x.toFixed(1)},${pt.y.toFixed(1)}`);
    };
    let prevPlace = plan.stops[0]?.place;
    for (const stop of plan.stops) {
      const geometry = stop.legFromPrev?.geometry;
      if (geometry && geometry.length > 0) {
        for (const [lat, lng] of geometry) pushPoint(lat, lng);
      } else if (prevPlace && prevPlace !== stop.place) {
        pushPoint(prevPlace.lat, prevPlace.lng);
        pushPoint(stop.place.lat, stop.place.lng);
      }
      prevPlace = stop.place;
    }
    if (roadPoints.length >= 2) return roadPoints.join(' ');
    return plan.stops
      .map((s) => {
        const pt = project(s.place.lat, s.place.lng);
        return `${pt.x},${pt.y}`;
      })
      .join(' ');
  }, [plan]);

  const bagmatiPath = useMemo(() => {
    const coords = [
      [27.728, 85.366],
      [27.710, 85.351],
      [27.694, 85.335],
      [27.688, 85.318],
      [27.685, 85.302],
      [27.674, 85.291],
    ];
    return coords
      .map(([lat, lng], idx) => {
        const p = project(lat, lng);
        return `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
      })
      .join(' ');
  }, []);

  const ringRoadPath = useMemo(() => {
    const coords = [
      [27.736, 85.304],
      [27.740, 85.324],
      [27.727, 85.349],
      [27.703, 85.353],
      [27.677, 85.344],
      [27.667, 85.321],
      [27.674, 85.301],
      [27.701, 85.293],
      [27.736, 85.304],
    ];
    return coords
      .map(([lat, lng], idx) => {
        const p = project(lat, lng);
        return `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
      })
      .join(' ');
  }, []);

  const mapsLink =
    plan?.fullRouteMapsUrl ||
    (spots[0]?.googleMapsUri ?? 'https://www.google.com/maps/@27.705,85.320,13z');

  return (
    <div
      style={{
        position: 'relative',
        flex: 1,
        width: '100%',
        height: '100%',
        userSelect: 'none',
        cursor: dragging ? 'grabbing' : 'grab',
      }}
      onMouseDown={(e) => setDragging({ x: e.clientX - pan.x, y: e.clientY - pan.y })}
      onMouseMove={(e) => {
        if (!dragging) return;
        setPan({ x: e.clientX - dragging.x, y: e.clientY - dragging.y });
      }}
      onMouseUp={() => setDragging(null)}
      onMouseLeave={() => setDragging(null)}
    >
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        width="100%"
        height="100%"
        preserveAspectRatio="xMidYMid slice"
      >
        <rect width={WIDTH} height={HEIGHT} fill="#EFECE4" />

        <g
          transform={`translate(${pan.x} ${pan.y}) translate(${WIDTH / 2} ${HEIGHT / 2}) scale(${zoom}) translate(${-WIDTH / 2} ${-HEIGHT / 2})`}
        >
          {/* Warm light street grid blocks */}
          {[90, 180, 270, 360, 450].map((y) => (
            <line key={`y-${y}`} x1={0} y1={y} x2={WIDTH} y2={y} stroke="#F8F7F3" strokeWidth={5} />
          ))}
          {[130, 260, 410, 560, 700].map((x) => (
            <line key={`x-${x}`} x1={x} y1={0} x2={x} y2={HEIGHT} stroke="#F8F7F3" strokeWidth={5} />
          ))}
          <line x1={60} y1={40} x2={760} y2={480} stroke="#F8F7F3" strokeWidth={3.5} />
          <line x1={80} y1={490} x2={740} y2={70} stroke="#F8F7F3" strokeWidth={3.5} />

          {/* Bagmati River */}
          <path d={bagmatiPath} fill="none" stroke="#C9DFED" strokeWidth={8} strokeLinecap="round" />

          {/* Ring Road */}
          <path
            d={ringRoadPath}
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={7}
            strokeLinejoin="round"
          />
          <path
            d={ringRoadPath}
            fill="none"
            stroke="#DFDAD0"
            strokeWidth={1.6}
            strokeDasharray="6 4"
          />

          {/* Neighborhood Markers */}
          {neighborhoods.map((n) => {
            const pt = project(n.lat, n.lng);
            return (
              <g
                key={n.name}
                style={{ cursor: onSelectNeighborhood ? 'pointer' : 'default' }}
                onClick={(e) => {
                  if (!onSelectNeighborhood) return;
                  e.stopPropagation();
                  onSelectNeighborhood(n.name);
                }}
              >
                <circle cx={pt.x} cy={pt.y} r={3.5} fill="#9CA3AF" stroke="#FFFFFF" strokeWidth={1.5} />
                <text
                  x={pt.x + 7}
                  y={pt.y + 4}
                  fill="#6B7280"
                  fontSize={11.5}
                  fontWeight={600}
                >
                  {n.name}
                </text>
              </g>
            );
          })}

          {/* Route Polyline in vibrant #FF5B19 */}
          {polylinePoints && (
            <>
              <polyline
                points={polylinePoints}
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={7}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <polyline
                points={polylinePoints}
                fill="none"
                stroke="#FF5B19"
                strokeWidth={3.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </>
          )}

          {/* Leg transit badges */}
          {plan?.stops.map((stop, idx) => {
            if (idx === 0 || !stop.legFromPrev) return null;
            const prev = plan.stops[idx - 1].place;
            const a = project(prev.lat, prev.lng);
            const b = project(stop.place.lat, stop.place.lng);
            const mx = (a.x + b.x) / 2;
            const my = (a.y + b.y) / 2;
            return (
              <g key={`leg-${stop.order}`}>
                <rect
                  x={mx - 28}
                  y={my - 11}
                  width={56}
                  height={22}
                  rx={11}
                  fill="#FFFFFF"
                  stroke="#ECEAE4"
                  strokeWidth={1}
                />
                <text
                  x={mx}
                  y={my + 4}
                  textAnchor="middle"
                  fill="#18181B"
                  fontSize={10.5}
                  fontWeight={600}
                >
                  {stop.legFromPrev.estimatedMinutes} min
                </text>
              </g>
            );
          })}

          {/* Numbered Stop / Spot Pins */}
          {displayPlaces.map(({ place, order }) => {
            const pt = project(place.lat, place.lng);
            const isSelected = selectedPlaceId === place.id;
            return (
              <g
                key={place.id}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectPlace(place.id);
                }}
                style={{ cursor: 'pointer' }}
              >
                {isSelected && (
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={22}
                    fill="rgba(255, 91, 25, 0.18)"
                    stroke="#FF5B19"
                    strokeWidth={1.5}
                  />
                )}
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isSelected ? 15 : 13}
                  fill="#FF5B19"
                  stroke="#FFFFFF"
                  strokeWidth={3}
                />
                <text
                  x={pt.x}
                  y={pt.y + 4.5}
                  textAnchor="middle"
                  fill="#FFFFFF"
                  fontSize={12}
                  fontWeight={700}
                >
                  {order}
                </text>
                <g transform={`translate(${pt.x}, ${pt.y - 23})`}>
                  <rect
                    x={-68}
                    y={-12}
                    width={136}
                    height={20}
                    rx={10}
                    fill={isSelected ? '#18181B' : 'rgba(255,255,255,0.95)'}
                    stroke={isSelected ? '#18181B' : '#ECEAE4'}
                  />
                  <text
                    x={0}
                    y={2}
                    textAnchor="middle"
                    fill={isSelected ? '#FFFFFF' : '#18181B'}
                    fontSize={10.5}
                    fontWeight={600}
                  >
                    {place.name.length > 20 ? `${place.name.slice(0, 19)}…` : place.name}
                  </text>
                </g>
              </g>
            );
          })}
        </g>
      </svg>

      {/* Bottom-left Map Controls */}
      <div
        style={{
          position: 'absolute',
          left: 16,
          bottom: 16,
          display: 'flex',
          gap: 6,
          zIndex: 12,
        }}
      >
        <button
          type="button"
          className="circle-icon-btn"
          title="Zoom in"
          onClick={() => setZoom((z) => Math.min(2.6, Number((z + 0.3).toFixed(2))))}
        >
          <Plus size={16} />
        </button>
        <button
          type="button"
          className="circle-icon-btn"
          title="Zoom out"
          onClick={() => setZoom((z) => Math.max(0.8, Number((z - 0.3).toFixed(2))))}
        >
          <Minus size={16} />
        </button>
        <button
          type="button"
          className="circle-icon-btn"
          title="Reset map view"
          onClick={() => {
            setZoom(1);
            setPan({ x: 0, y: 0 });
          }}
        >
          <LocateFixed size={15} />
        </button>
        <a
          href={mapsLink}
          target="_blank"
          rel="noreferrer"
          className="overlay-pill-dark"
          style={{ textDecoration: 'none' }}
        >
          Open in Google Maps
          <ExternalLink size={12} />
        </a>
      </div>

      <div
        style={{
          position: 'absolute',
          right: 14,
          bottom: 16,
          zIndex: 12,
          fontSize: 10.5,
          color: '#6B7280',
          background: 'rgba(255,255,255,0.88)',
          padding: '3px 9px',
          borderRadius: 9999,
        }}
      >
        Route data ©{' '}
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
          style={{ color: '#6B7280', textDecoration: 'underline' }}
        >
          OpenStreetMap
        </a>{' '}
        contributors · OSRM
      </div>
    </div>
  );
}
