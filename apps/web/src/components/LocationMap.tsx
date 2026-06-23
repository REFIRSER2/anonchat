import { useState, useEffect, useRef, useCallback } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { X, Users, MapPin } from 'lucide-react';
import { getSocket, SERVER_EVENTS, SOCKET_EVENTS, useAuthStore } from '@anon-chat/shared';
import type { AuthState } from '@anon-chat/shared';

// Fix Leaflet default marker icon issue with bundlers
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

interface Participant {
  userId: string;
  nickname: string;
  avatarUrl?: string | null;
  lat?: number;
  lng?: number;
  timestamp?: number;
}

/** Create an avatar marker icon with profile picture */
function createAvatarMarkerIcon(
  color: string,
  label: string,
  avatarUrl?: string | null,
): L.DivIcon {
  // Build avatar HTML: circular profile image if URL available, colored circle fallback
  const avatarHtml = avatarUrl
    ? `<img
        src="${avatarUrl}"
        style="
          width: 36px;
          height: 36px;
          border-radius: 50%;
          border: 3px solid ${color};
          box-shadow: 0 2px 8px rgba(0,0,0,0.4);
          object-fit: cover;
          background: #1a1a2e;
        "
        onerror="this.style.display='none';this.nextElementSibling.style.display='flex'"
      /><div style="
          display: none;
          width: 36px;
          height: 36px;
          border-radius: 50%;
          border: 3px solid ${color};
          box-shadow: 0 2px 8px rgba(0,0,0,0.4);
          background: ${color};
          color: white;
          font-size: 14px;
          font-weight: 700;
          align-items: center;
          justify-content: center;
        ">${label.charAt(0).toUpperCase()}</div>`
    : `<div style="
          width: 36px;
          height: 36px;
          border-radius: 50%;
          border: 3px solid ${color};
          box-shadow: 0 2px 8px rgba(0,0,0,0.4);
          background: ${color};
          color: white;
          font-size: 14px;
          font-weight: 700;
          display: flex;
          align-items: center;
          justify-content: center;
        ">${label.charAt(0).toUpperCase()}</div>`;

  return L.divIcon({
    className: 'location-marker',
    html: `
      <div style="
        display: flex;
        flex-direction: column;
        align-items: center;
        transform: translate(-50%, -100%);
      ">
        <div style="
          background: ${color};
          color: white;
          font-size: 10px;
          font-weight: 600;
          padding: 1px 6px;
          border-radius: 8px;
          white-space: nowrap;
          margin-bottom: 3px;
          box-shadow: 0 2px 6px rgba(0,0,0,0.3);
          border: 1.5px solid rgba(255,255,255,0.3);
          max-width: 100px;
          overflow: hidden;
          text-overflow: ellipsis;
        ">${label}</div>
        ${avatarHtml}
        <div style="
          width: 0;
          height: 0;
          border-left: 6px solid transparent;
          border-right: 6px solid transparent;
          border-top: 8px solid ${color};
          margin-top: -2px;
        "></div>
      </div>
    `,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

/** Participant with a confirmed position (for map rendering & FitBounds) */
interface PositionedParticipant {
  userId: string;
  nickname: string;
  lat: number;
  lng: number;
  timestamp: number;
}

/** Auto-fit map to show all participants */
function FitBounds({ participants }: { participants: PositionedParticipant[] }) {
  const map = useMap();

  useEffect(() => {
    if (participants.length === 0) return;

    const bounds = L.latLngBounds(
      participants.map((p) => [p.lat, p.lng] as [number, number])
    );

    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [50, 50], maxZoom: 16 });
    }
  }, [map, participants]);

  return null;
}

/** Pan map to a target position */
function MapPanTo({ position }: { position: [number, number] | null }) {
  const map = useMap();
  useEffect(() => {
    if (position) {
      map.flyTo(position, 16, { duration: 0.5 });
    }
  }, [map, position]);
  return null;
}

/** Haversine distance between two coordinates in meters */
function haversineDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000; // meters
  const toRad = (deg: number) => deg * Math.PI / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLon/2) * Math.sin(dLon/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
}

/** Format distance for display */
function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)}m`;
  return `${(meters / 1000).toFixed(1)}km`;
}

/** Check if a participant has a valid position */
function hasPosition(p: Participant): p is Participant & { lat: number; lng: number; timestamp: number } {
  return typeof p.lat === 'number' && typeof p.lng === 'number' && !isNaN(p.lat) && !isNaN(p.lng);
}

const PARTICIPANT_COLORS = [
  '#3b82f6', // blue
  '#ef4444', // red
  '#22c55e', // green
  '#f59e0b', // amber
  '#8b5cf6', // violet
  '#ec4899', // pink
  '#06b6d4', // cyan
  '#f97316', // orange
];

interface LocationMapProps {
  sessionId: string;
  roomId: string;
  onClose?: () => void;
}

export default function LocationMap({ sessionId, roomId, onClose }: LocationMapProps) {
  const currentUserId = useAuthStore((s: AuthState) => s.user?.id);
  const [participants, setParticipants] = useState<Map<string, Participant>>(new Map());
  const [myPosition, setMyPosition] = useState<{ lat: number; lng: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shareMyLocation, setShareMyLocation] = useState<boolean | null>(null); // null = not decided yet
  const [showMemberPanel, setShowMemberPanel] = useState(true);
  const [panTarget, setPanTarget] = useState<[number, number] | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const updateIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const latestPositionRef = useRef<{ lat: number; lng: number } | null>(null);
  const colorMapRef = useRef<Map<string, string>>(new Map());

  const getColorForUser = useCallback((userId: string) => {
    if (!colorMapRef.current.has(userId)) {
      const idx = colorMapRef.current.size % PARTICIPANT_COLORS.length;
      colorMapRef.current.set(userId, PARTICIPANT_COLORS[idx]);
    }
    return colorMapRef.current.get(userId)!;
  }, []);

  // Clear panTarget after panning
  useEffect(() => {
    if (panTarget) {
      const timer = setTimeout(() => setPanTarget(null), 600);
      return () => clearTimeout(timer);
    }
  }, [panTarget]);

  useEffect(() => {
    const socket = getSocket();

    // Join the location session
    socket.emit(SOCKET_EVENTS.LOCATION_JOIN, { sessionId });

    // Listen for position updates
    const handlePositionUpdate = (data: {
      sessionId: string;
      userId: string;
      nickname: string;
      avatarUrl?: string | null;
      lat: number;
      lng: number;
      timestamp: number;
    }) => {
      if (data.sessionId !== sessionId) return;
      setParticipants((prev) => {
        const next = new Map(prev);
        const existing = prev.get(data.userId);
        next.set(data.userId, {
          userId: data.userId,
          nickname: data.nickname,
          avatarUrl: data.avatarUrl ?? existing?.avatarUrl ?? null,
          lat: data.lat,
          lng: data.lng,
          timestamp: data.timestamp,
        });
        return next;
      });
    };

    // When a new user joins, add them to the participant list immediately
    // Their position will be populated when they send their first location:update
    const handleUserJoined = (data: {
      sessionId: string;
      userId: string;
      nickname: string;
      avatarUrl?: string | null;
    }) => {
      if (data.sessionId !== sessionId) return;
      setParticipants((prev) => {
        // Only add if not already tracked (don't overwrite existing position data)
        if (prev.has(data.userId)) return prev;
        const next = new Map(prev);
        next.set(data.userId, {
          userId: data.userId,
          nickname: data.nickname,
          avatarUrl: data.avatarUrl ?? null,
          // lat, lng, timestamp intentionally omitted - no position yet
        });
        return next;
      });
    };

    const handleUserLeft = (data: { sessionId: string; userId: string }) => {
      if (data.sessionId !== sessionId) return;
      setParticipants((prev) => {
        const next = new Map(prev);
        next.delete(data.userId);
        return next;
      });
    };

    socket.on(SERVER_EVENTS.LOCATION_POSITION_UPDATE, handlePositionUpdate);
    socket.on(SERVER_EVENTS.LOCATION_USER_JOINED, handleUserJoined);
    socket.on(SERVER_EVENTS.LOCATION_USER_LEFT, handleUserLeft);

    // Only request geolocation and send updates if user chose to share
    if (shareMyLocation) {
      // Request browser geolocation
      if (!navigator.geolocation) {
        setError('Geolocation is not supported by this browser');
      } else {
        // For Electron desktop app, retry on timeout since permission granting may be slow
        let retryCount = 0;
        const maxRetries = 2;

        const requestPosition = () => {
          watchIdRef.current = navigator.geolocation.watchPosition(
            (pos) => {
              const { latitude: lat, longitude: lng } = pos.coords;
              setMyPosition({ lat, lng });
              latestPositionRef.current = { lat, lng };
              setError(null);
              retryCount = 0; // reset on success
            },
            (err) => {
              console.error('Geolocation error:', err);
              if (err.code === 3 && retryCount < maxRetries) {
                // Timeout error - retry with lower accuracy (helps on Electron)
                retryCount++;
                console.log(`Geolocation timeout, retrying (${retryCount}/${maxRetries})...`);
                if (watchIdRef.current !== null) {
                  navigator.geolocation.clearWatch(watchIdRef.current);
                }
                watchIdRef.current = navigator.geolocation.watchPosition(
                  (pos) => {
                    const { latitude: lat, longitude: lng } = pos.coords;
                    setMyPosition({ lat, lng });
                    latestPositionRef.current = { lat, lng };
                    setError(null);
                  },
                  (retryErr) => {
                    console.error('Geolocation retry error:', retryErr);
                    setError(
                      retryErr.code === 1
                        ? '위치 권한이 거부되었습니다. 브라우저 설정에서 위치 권한을 허용해주세요.'
                        : retryErr.code === 3
                          ? '위치를 가져오는 데 시간이 초과되었습니다. 위치 서비스가 활성화되어 있는지 확인해주세요.'
                          : '위치를 가져올 수 없습니다.'
                    );
                  },
                  {
                    enableHighAccuracy: false, // lower accuracy for faster response
                    maximumAge: 30000,
                    timeout: 20000,
                  }
                );
              } else {
                setError(
                  err.code === 1
                    ? '위치 권한이 거부되었습니다. 브라우저 설정에서 위치 권한을 허용해주세요.'
                    : err.code === 3
                      ? '위치를 가져오는 데 시간이 초과되었습니다. 위치 서비스가 활성화되어 있는지 확인해주세요.'
                      : '위치를 가져올 수 없습니다.'
                );
              }
            },
            {
              enableHighAccuracy: true,
              maximumAge: 5000,
              timeout: 15000,
            }
          );
        };

        requestPosition();
      }

      // Send position updates every 3 seconds
      updateIntervalRef.current = setInterval(() => {
        if (latestPositionRef.current) {
          socket.emit(SOCKET_EVENTS.LOCATION_UPDATE, {
            sessionId,
            lat: latestPositionRef.current.lat,
            lng: latestPositionRef.current.lng,
          });
        }
      }, 3000);
    }

    return () => {
      // Leave location session
      socket.emit(SOCKET_EVENTS.LOCATION_LEAVE, { sessionId });

      // Remove listeners
      socket.off(SERVER_EVENTS.LOCATION_POSITION_UPDATE, handlePositionUpdate);
      socket.off(SERVER_EVENTS.LOCATION_USER_JOINED, handleUserJoined);
      socket.off(SERVER_EVENTS.LOCATION_USER_LEFT, handleUserLeft);

      // Stop geolocation watch
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }

      // Stop update interval
      if (updateIntervalRef.current !== null) {
        clearInterval(updateIntervalRef.current);
      }
    };
  }, [sessionId, shareMyLocation]);

  // All remote participants (including those without position yet, for sidebar)
  const allOtherParticipants = Array.from(participants.values()).filter(
    (p) => p.userId !== currentUserId
  );

  // Only participants with valid positions (for map markers and distance calculations)
  const positionedOtherParticipants = allOtherParticipants.filter(hasPosition);

  // Total count: always include self since they joined the session
  const totalParticipants = new Set([
    currentUserId || 'me',
    ...Array.from(participants.keys()),
  ]).size;

  // Default center: Seoul (fallback if no position yet)
  const center: [number, number] = myPosition
    ? [myPosition.lat, myPosition.lng]
    : [37.5665, 126.978];

  return (
    <div className="flex h-full w-full bg-dark-bg relative">
      {/* Privacy modal - ask before sharing location */}
      {shareMyLocation === null && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[2000] p-4">
          <div className="bg-dark-bg-elevated border border-dark-border rounded-2xl w-full max-w-sm overflow-hidden">
            <div className="p-5 text-center">
              <div className="w-12 h-12 rounded-full bg-blue-500/20 flex items-center justify-center mx-auto mb-3">
                <MapPin size={24} className="text-blue-400" />
              </div>
              <h3 className="text-base font-semibold text-dark-text mb-1">위치 공유 참가</h3>
              <p className="text-xs text-dark-text-secondary">내 위치를 다른 멤버에게 공유하시겠습니까?</p>
              <p className="text-[10px] text-dark-text-tertiary mt-1">공유하지 않으면 다른 멤버의 위치만 볼 수 있습니다</p>
            </div>
            <div className="flex border-t border-dark-border">
              <button onClick={() => setShareMyLocation(false)}
                className="flex-1 py-3 text-sm text-dark-text-secondary hover:bg-dark-bg-tertiary transition-colors border-r border-dark-border">
                보기만 하기
              </button>
              <button onClick={() => setShareMyLocation(true)}
                className="flex-1 py-3 text-sm font-semibold text-blue-400 hover:bg-dark-bg-tertiary transition-colors">
                위치 공유하기
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Member list panel (left sidebar) */}
      {showMemberPanel && (
        <div className="w-[250px] flex-shrink-0 bg-dark-bg-elevated border-r border-dark-border flex flex-col">
          <div className="p-3 border-b border-dark-border flex items-center justify-between">
            <h3 className="text-sm font-semibold text-dark-text flex items-center gap-2">
              <Users size={14} />
              참여자 ({totalParticipants})
            </h3>
            <button onClick={() => setShowMemberPanel(false)} className="p-1 hover:bg-dark-bg-tertiary rounded-lg text-dark-text-tertiary">
              <X size={14} />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto">
            {/* Self */}
            {currentUserId && (
              <button onClick={() => myPosition && setPanTarget([myPosition.lat, myPosition.lng])}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 hover:bg-dark-bg-tertiary transition-colors text-left">
                <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ background: getColorForUser(currentUserId) }} />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-dark-text truncate">Me (나)</p>
                  <p className="text-[10px] text-dark-text-tertiary">
                    {shareMyLocation === false ? '보기만 참여 중' : myPosition ? '위치 공유 중' : '위치 대기 중'}
                  </p>
                </div>
              </button>
            )}
            {/* Others */}
            {allOtherParticipants.map((p) => {
              const pHasPos = hasPosition(p);
              const dist = myPosition && pHasPos
                ? haversineDistance(myPosition.lat, myPosition.lng, p.lat!, p.lng!)
                : null;
              return (
                <button
                  key={p.userId}
                  onClick={() => pHasPos && setPanTarget([p.lat!, p.lng!])}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 hover:bg-dark-bg-tertiary transition-colors text-left"
                >
                  {p.avatarUrl ? (
                    <img
                      src={p.avatarUrl}
                      className="w-5 h-5 rounded-full flex-shrink-0 object-cover"
                      style={{ border: `2px solid ${getColorForUser(p.userId)}` }}
                      onError={(e) => {
                        // Fallback to color dot on error
                        const target = e.currentTarget;
                        target.style.display = 'none';
                        const fallback = target.nextElementSibling as HTMLElement;
                        if (fallback) fallback.style.display = 'block';
                      }}
                    />
                  ) : null}
                  <div
                    className="w-3 h-3 rounded-full flex-shrink-0"
                    style={{
                      background: getColorForUser(p.userId),
                      display: p.avatarUrl ? 'none' : 'block',
                    }}
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-dark-text truncate">{p.nickname}</p>
                    <p className="text-[10px] text-dark-text-tertiary">
                      {!pHasPos
                        ? '참여 중 (위치 대기)'
                        : dist !== null
                          ? formatDistance(dist)
                          : '거리 계산 중'}
                    </p>
                  </div>
                </button>
              );
            })}
            {allOtherParticipants.length === 0 && !myPosition && (
              <p className="text-xs text-dark-text-tertiary text-center py-4">아직 참여자가 없습니다</p>
            )}
          </div>
        </div>
      )}

      {/* Map area */}
      <div className="flex-1 flex flex-col relative">
        {/* Toggle member panel button (when hidden) */}
        {!showMemberPanel && (
          <button onClick={() => setShowMemberPanel(true)}
            className="absolute top-4 left-4 z-[1000] bg-dark-bg-elevated/95 backdrop-blur border border-dark-border rounded-xl p-2 shadow-lg hover:bg-dark-bg-tertiary transition-colors">
            <Users size={16} className="text-dark-text-secondary" />
          </button>
        )}

        {/* Map */}
        <div className="flex-1 relative">
          {error && (
            <div className="absolute top-4 left-1/2 -translate-x-1/2 z-[1000] bg-red-500/90 text-white text-xs px-4 py-2 rounded-lg shadow-lg max-w-xs text-center">
              {error}
            </div>
          )}

          <MapContainer
            center={center}
            zoom={15}
            className="h-full w-full"
            zoomControl={false}
            attributionControl={false}
          >
            <TileLayer
              url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
            />

            {/* My marker */}
            {myPosition && (
              <Marker
                position={[myPosition.lat, myPosition.lng]}
                icon={createAvatarMarkerIcon(
                  currentUserId ? getColorForUser(currentUserId) : '#3b82f6',
                  'Me',
                  // Current user's own avatar: get from the participants map if server echoed it
                  currentUserId ? participants.get(currentUserId)?.avatarUrl : null,
                )}
              >
                <Popup>
                  <span style={{ color: '#000', fontWeight: 600 }}>My Location</span>
                </Popup>
              </Marker>
            )}

            {/* Other participants (only those with valid positions) */}
            {positionedOtherParticipants.map((p) => (
                <Marker
                  key={p.userId}
                  position={[p.lat, p.lng]}
                  icon={createAvatarMarkerIcon(
                    getColorForUser(p.userId),
                    p.nickname,
                    p.avatarUrl,
                  )}
                >
                  <Popup>
                    <span style={{ color: '#000', fontWeight: 600 }}>{p.nickname}</span>
                  </Popup>
                </Marker>
              ))}

            <FitBounds participants={[
              ...(myPosition ? [{ userId: 'me', nickname: 'Me', lat: myPosition.lat, lng: myPosition.lng, timestamp: Date.now() }] : []),
              ...positionedOtherParticipants,
            ]} />

            <MapPanTo position={panTarget} />
          </MapContainer>
        </div>

        {/* Bottom bar */}
        <div className="absolute bottom-0 left-0 right-0 z-[1000]">
          <div className="mx-4 mb-4 bg-dark-bg-elevated/95 backdrop-blur border border-dark-border rounded-2xl px-4 py-3 flex items-center justify-between shadow-lg">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-blue-500/20 flex items-center justify-center">
                <Users size={16} className="text-blue-400" />
              </div>
              <div>
                <p className="text-xs font-semibold text-dark-text">
                  {totalParticipants}명 참여 중
                </p>
                <p className="text-[10px] text-dark-text-tertiary">
                  실시간 위치 공유
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="flex items-center gap-1.5 px-4 py-2 bg-red-500/20 hover:bg-red-500/30 text-red-400 rounded-xl text-xs font-semibold transition-colors"
            >
              <X size={14} />
              나가기
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
