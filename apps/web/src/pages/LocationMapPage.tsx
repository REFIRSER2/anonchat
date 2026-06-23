import { useParams, useNavigate } from 'react-router-dom';
import LocationMap from '../components/LocationMap';

export default function LocationMapPage() {
  const { roomId, sessionId } = useParams<{ roomId: string; sessionId: string }>();
  const navigate = useNavigate();

  if (!roomId || !sessionId) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-dark-bg text-dark-text-secondary">
        Invalid location session
      </div>
    );
  }

  const handleClose = () => {
    // In Electron child window, close the window
    if ((window as any).electronAPI?.closeWindow) {
      (window as any).electronAPI.closeWindow();
    } else {
      // In browser, navigate back
      navigate(`/room/${roomId}`);
    }
  };

  return (
    <div className="h-screen w-screen">
      <LocationMap sessionId={sessionId} roomId={roomId} onClose={handleClose} />
    </div>
  );
}
