import { useRef, useEffect, useState } from 'react';
import { Monitor, Loader2 } from 'lucide-react';

/**
 * Standalone screen share viewer page for Electron child window.
 * Receives screen share stream from VoicePanelPage via local WebRTC relay.
 * Signaling uses BroadcastChannel 'screen-share-relay'.
 * Route: /screen-share-viewer
 */
export default function ScreenSharePage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const bcRef = useRef<BroadcastChannel | null>(null);
  const [hasStream, setHasStream] = useState(false);
  const [connecting, setConnecting] = useState(true);

  useEffect(() => {
    const bc = new BroadcastChannel('screen-share-relay');
    bcRef.current = bc;

    const setupPC = () => {
      if (pcRef.current) {
        pcRef.current.close();
      }
      const pc = new RTCPeerConnection();
      pcRef.current = pc;

      pc.ontrack = (e) => {
        console.log('[ScreenSharePage] Received track:', e.track.kind);
        if (videoRef.current && e.streams[0]) {
          videoRef.current.srcObject = e.streams[0];
          setHasStream(true);
          setConnecting(false);
        }
      };

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          bc.postMessage({ type: 'ice-viewer', candidate: e.candidate });
        }
      };

      pc.onconnectionstatechange = () => {
        console.log('[ScreenSharePage] Connection state:', pc.connectionState);
        if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
          setHasStream(false);
        }
      };

      return pc;
    };

    bc.onmessage = async (e) => {
      const data = e.data;

      if (data.type === 'offer') {
        console.log('[ScreenSharePage] Received offer, creating answer');
        const pc = setupPC();
        await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        bc.postMessage({ type: 'answer', sdp: pc.localDescription });
      } else if (data.type === 'ice-panel') {
        if (pcRef.current && pcRef.current.remoteDescription) {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(data.candidate));
        }
      } else if (data.type === 'stream-ended') {
        console.log('[ScreenSharePage] Stream ended');
        if (videoRef.current) {
          videoRef.current.srcObject = null;
        }
        setHasStream(false);
        setConnecting(false);
        if (pcRef.current) {
          pcRef.current.close();
          pcRef.current = null;
        }
      }
    };

    // Tell panel we're ready to receive
    bc.postMessage({ type: 'viewer-ready' });
    console.log('[ScreenSharePage] Viewer ready, waiting for stream');

    return () => {
      if (pcRef.current) {
        pcRef.current.close();
        pcRef.current = null;
      }
      bc.close();
      bcRef.current = null;
    };
  }, []);

  return (
    <div
      className="h-screen w-screen flex items-center justify-center select-none"
      style={{ backgroundColor: '#000' }}
    >
      {/* Drag handle for frameless window */}
      <div
        className="absolute top-0 left-0 right-0 h-5 cursor-move z-10"
        style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
      />

      {connecting && !hasStream && (
        <div className="flex flex-col items-center gap-3">
          <Loader2 size={32} className="text-blue-400 animate-spin" />
          <span className="text-sm" style={{ color: '#6d6f78' }}>
            화면 공유 연결 중...
          </span>
        </div>
      )}
      {!connecting && !hasStream && (
        <div className="flex flex-col items-center gap-3">
          <Monitor size={48} style={{ color: '#3f4147' }} />
          <span className="text-sm" style={{ color: '#6d6f78' }}>
            화면 공유가 없습니다
          </span>
        </div>
      )}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={`w-full h-full object-contain ${hasStream ? '' : 'hidden'}`}
        style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
      />
    </div>
  );
}
