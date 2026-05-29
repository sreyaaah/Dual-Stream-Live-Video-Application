import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import Navbar from '../components/Navbar';
import VideoContainer from '../components/VideoContainer';
import { ToastContainer, useToast } from '../components/Toast';
import { useSignaling } from '../hooks/useSignaling';

const RTC_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ]
};

function HostDashboard() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const roomId = searchParams.get('room');

  // Redirect if no room ID
  useEffect(() => {
    if (!roomId) navigate('/');
  }, [roomId, navigate]);

  // ─── State ──────────────────────────────────────────────────
  const [clients, setClients] = useState(new Map()); // clientId → { streams }
  const { toasts, showToast } = useToast();

  // ─── Signaling ──────────────────────────────────────────────
  const { isConnected, on, emit } = useSignaling(roomId, 'host');

  // ─── Refs ───────────────────────────────────────────────────
  const peerConnectionsRef = useRef(new Map()); // clientId → RTCPeerConnection
  const clientsRef = useRef(new Map());

  // Keep ref in sync with state for use in callbacks
  useEffect(() => {
    clientsRef.current = clients;
  }, [clients]);

  // ─── Create Peer Connection for a Client ────────────────────
  const createPeerConnection = useCallback((clientId) => {
    // Close existing connection if any
    if (peerConnectionsRef.current.has(clientId)) {
      peerConnectionsRef.current.get(clientId).close();
    }

    const pc = new RTCPeerConnection(RTC_CONFIG);
    peerConnectionsRef.current.set(clientId, pc);

    pc.ontrack = (event) => {
      console.log(`[WebRTC] Track received from ${clientId}:`, event.track.kind);

      const stream = event.streams[0];
      if (!stream) return;

      // Update client state with the streams
      setClients(prev => {
        const next = new Map(prev);
        const existing = next.get(clientId) || { streams: [] };

        // Add stream if not already in the array
        const hasStream = existing.streams.some(s => s.id === stream.id);
        
        let newStreams = existing.streams;
        if (!hasStream) {
          newStreams = [...existing.streams, stream];
        }

        next.set(clientId, { ...existing, streams: newStreams });
        return next;
      });
    };

    // ICE candidate relay
    pc.onicecandidate = (event) => {
      if (event.candidate) {
        emit('ice-candidate', {
          targetId: clientId,
          candidate: event.candidate
        });
      }
    };

    // Connection state monitoring
    pc.onconnectionstatechange = () => {
      console.log(`[WebRTC] Client ${clientId} connection: ${pc.connectionState}`);
      if (pc.connectionState === 'connected') {
        showToast(`Client ${clientId.slice(0, 6)} connected`, 'success');
      } else if (pc.connectionState === 'failed') {
        showToast(`Connection failed with client ${clientId.slice(0, 6)}`, 'error');
      }
    };

    return pc;
  }, [emit, showToast]);

  // ─── Signaling Event Handlers ───────────────────────────────
  useEffect(() => {
    if (!isConnected) return;

    // New client joined the room
    on('client-joined', ({ clientId }) => {
      console.log('[Signal] Client joined:', clientId);
      showToast(`Client ${clientId.slice(0, 6)}... joined`, 'info');

      // Add client to state
      setClients(prev => {
        const next = new Map(prev);
        if (!next.has(clientId)) {
          next.set(clientId, { streams: [] });
        }
        return next;
      });

      // Signal that we're ready to receive an offer from this client
      emit('ready-for-offer', { clientId });
    });

    // Receive SDP offer from client
    on('offer', async ({ senderId, offer }) => {
      console.log('[Signal] Offer received from:', senderId);

      const pc = createPeerConnection(senderId);

      try {
        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);

        emit('answer', {
          targetId: senderId,
          answer: pc.localDescription
        });
        console.log('[WebRTC] Answer sent to:', senderId);
      } catch (err) {
        console.error('[WebRTC] Error handling offer:', err);
        showToast('Error connecting to client', 'error');
      }
    });

    // ICE candidates from clients
    on('ice-candidate', async ({ senderId, candidate }) => {
      const pc = peerConnectionsRef.current.get(senderId);
      if (pc && candidate) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (err) {
          console.warn('[WebRTC] Error adding ICE candidate:', err);
        }
      }
    });

    // Client disconnected
    on('client-left', ({ clientId }) => {
      console.log('[Signal] Client left:', clientId);
      showToast(`Client ${clientId.slice(0, 6)}... disconnected`, 'warning');

      // Close peer connection
      const pc = peerConnectionsRef.current.get(clientId);
      if (pc) {
        pc.close();
        peerConnectionsRef.current.delete(clientId);
      }

      // Remove from state
      setClients(prev => {
        const next = new Map(prev);
        next.delete(clientId);
        return next;
      });
    });

  }, [isConnected, on, emit, createPeerConnection, showToast]);

  // ─── Cleanup on Unmount ─────────────────────────────────────
  useEffect(() => {
    return () => {
      peerConnectionsRef.current.forEach((pc) => pc.close());
      peerConnectionsRef.current.clear();
    };
  }, []);

  // ─── Determine status ───────────────────────────────────────
  const clientCount = clients.size;
  const navStatus = isConnected ? (clientCount > 0 ? 'live' : 'live') : 'offline';
  const navStatusText = isConnected ? 'Connected' : 'Disconnected';

  // ─── Render ─────────────────────────────────────────────────
  return (
    <>
      <Navbar
        title="Dual-Stream — Host Dashboard"
        icon="🖥️"
        status={navStatus}
        statusText={navStatusText}
        roomId={roomId}
        extraStatus={
          <span className="badge" style={{ marginLeft: '4px' }}>
            {clientCount} client{clientCount !== 1 ? 's' : ''}
          </span>
        }
      />

      <main className="page-content">
        {/* Header */}
        <div className="host-header">
          <div className="host-header__info">
            <h2>
              📡 Live Streams
              {clientCount > 0 && (
                <span className="badge badge--live">
                  <span className="status-dot status-dot--live"></span> RECEIVING
                </span>
              )}
            </h2>
            <p className="host-header__room">
              Room: <strong style={{ color: 'var(--color-text-primary)' }}>{roomId}</strong>
            </p>
          </div>
          <Link to="/" className="btn btn--secondary">← Back to Home</Link>
        </div>

        {/* Clients Grid */}
        <div className="clients-grid">
          {clientCount === 0 ? (
            /* Empty State */
            <div className="empty-state">
              <div className="empty-state__icon">📡</div>
              <div className="empty-state__title">Waiting for clients...</div>
              <div className="empty-state__desc" style={{ maxWidth: '400px' }}>
                Share your Room ID with clients so they can connect and start streaming.
                Their webcam and screen feeds will appear here in real-time.
              </div>
              <div style={{ marginTop: 'var(--space-xl)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 'var(--space-sm)' }}>
                <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.1em' }}>
                  Room Code
                </span>
                <div className="empty-state__room-code">{roomId}</div>
              </div>
            </div>
          ) : (
            /* Client Cards */
            Array.from(clients.entries()).map(([clientId, clientState]) => (
              <ClientCard
                key={clientId}
                clientId={clientId}
                streams={clientState.streams || []}
              />
            ))
          )}
        </div>
      </main>

      <ToastContainer toasts={toasts} />
    </>
  );
}
function ClientCard({ clientId, streams }) {
  const webcamStream = streams[0] || null;
  const screenStream = streams[1] || null;

  const webcamRef = useRef(null);
  const screenRef = useRef(null);

  // Attach webcam stream to video element
  useEffect(() => {
    if (webcamRef.current && webcamStream) {
      webcamRef.current.srcObject = webcamStream;
    }
  }, [webcamStream]);

  // Attach screen stream to video element
  useEffect(() => {
    if (screenRef.current && screenStream) {
      screenRef.current.srcObject = screenStream;
    }
  }, [screenStream]);

  const shortId = clientId.slice(0, 8);

  return (
    <div className="client-card">
      <div className="client-card__header">
        <div className="client-card__name">
          <span className={`status-dot ${webcamStream ? 'status-dot--live' : 'status-dot--connecting'}`}></span>
          👤 Client {shortId}
        </div>
        <span className="badge badge--live">
          <span className="status-dot status-dot--live"></span> LIVE
        </span>
      </div>

      <div className="client-card__streams">
        {/* Webcam Feed (with embedded timestamp from client) */}
        <VideoContainer
          label="WEBCAM + TIMESTAMP"
          statusClass={webcamStream ? 'status-dot--live' : 'status-dot--connecting'}
          showPlaceholder={!webcamStream}
          placeholderIcon="📷"
          placeholderText="Waiting for webcam..."
        >
          <video ref={webcamRef} autoPlay playsInline muted />
        </VideoContainer>

        {/* Screen Share Feed */}
        <VideoContainer
          label="SCREEN SHARE"
          statusClass={screenStream ? 'status-dot--live' : 'status-dot--connecting'}
          showPlaceholder={!screenStream}
          placeholderIcon="🖥️"
          placeholderText="Waiting for screen..."
        >
          <video ref={screenRef} autoPlay playsInline muted />
        </VideoContainer>
      </div>
    </div>
  );
}

export default HostDashboard;
