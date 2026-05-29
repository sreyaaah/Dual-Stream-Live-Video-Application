import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import Navbar from '../components/Navbar';
import VideoContainer from '../components/VideoContainer';
import { ToastContainer, useToast } from '../components/Toast';
import { useSignaling } from '../hooks/useSignaling';
import { useTimestampCanvas } from '../hooks/useTimestampCanvas';

const RTC_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ]
};

function ClientPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const roomId = searchParams.get('room');

  // Redirect if no room ID
  useEffect(() => {
    if (!roomId) navigate('/');
  }, [roomId, navigate]);

  const [isStreaming, setIsStreaming] = useState(false);
  const [webcamActive, setWebcamActive] = useState(false);
  const [screenActive, setScreenActive] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState('Ready');

  const rawVideoRef = useRef(null);       
  const canvasRef = useRef(null);         
  const screenVideoRef = useRef(null);    
  const webcamStreamRef = useRef(null);   
  const screenStreamRef = useRef(null);   
  const peerConnectionRef = useRef(null); 
  const hostIdRef = useRef(null);         

  const { toasts, showToast } = useToast();
  const { isConnected, on, emit } = useSignaling(
    isStreaming ? roomId : null,
    isStreaming ? 'client' : null
  );
  const { startOverlay, stopOverlay, getCanvasStream } = useTimestampCanvas();

  const createPeerConnection = useCallback((hostId) => {
    // Close existing connection if any
    if (peerConnectionRef.current) {
      peerConnectionRef.current.close();
    }

    const pc = new RTCPeerConnection(RTC_CONFIG);
    peerConnectionRef.current = pc;
    hostIdRef.current = hostId;

    // Add webcam+timestamp track (from canvas stream)
    const canvasStream = getCanvasStream(canvasRef.current, 30);
    canvasStream.getTracks().forEach(track => {
      pc.addTrack(track, canvasStream);
    });

    // Add screen share tracks
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach(track => {
        pc.addTrack(track, screenStreamRef.current);
      });
    }

    // ICE candidate handling
    pc.onicecandidate = (event) => {
      if (event.candidate) {
        emit('ice-candidate', {
          targetId: hostId,
          candidate: event.candidate
        });
      }
    };

    // Connection state changes
    pc.onconnectionstatechange = () => {
      console.log('[WebRTC] Connection state:', pc.connectionState);
      switch (pc.connectionState) {
        case 'connected':
          setConnectionStatus('Connected');
          showToast('Connected to host!', 'success');
          break;
        case 'disconnected':
          setConnectionStatus('Disconnected');
          showToast('Disconnected from host', 'warning');
          break;
        case 'failed':
          setConnectionStatus('Failed');
          showToast('Connection failed', 'error');
          break;
      }
    };

    pc.oniceconnectionstatechange = () => {
      console.log('[WebRTC] ICE state:', pc.iceConnectionState);
    };

    return pc;
  }, [emit, getCanvasStream, showToast]);

  const createAndSendOffer = useCallback(async (hostId) => {
    try {
      const pc = createPeerConnection(hostId);

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      emit('offer', {
        targetId: hostId,
        offer: pc.localDescription
      });

      setConnectionStatus('Connecting...');
      console.log('[WebRTC] Offer sent to host:', hostId);
    } catch (err) {
      console.error('[WebRTC] Error creating offer:', err);
      showToast('Failed to create connection offer', 'error');
    }
  }, [createPeerConnection, emit, showToast]);

  // ─── Signaling Event Handlers ───────────────────────────────
  useEffect(() => {
    if (!isStreaming || !isConnected) return;

    // Host asks us to create an offer
    on('create-offer', ({ hostId }) => {
      console.log('[Signal] Host requesting offer:', hostId);
      createAndSendOffer(hostId);
    });

    // Host's SDP answer
    on('answer', async ({ senderId, answer }) => {
      const pc = peerConnectionRef.current;
      if (pc && pc.signalingState !== 'stable') {
        await pc.setRemoteDescription(new RTCSessionDescription(answer));
        console.log('[WebRTC] Remote description set from answer');
      }
    });

    // ICE candidates from host
    on('ice-candidate', async ({ senderId, candidate }) => {
      const pc = peerConnectionRef.current;
      if (pc && candidate) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (err) {
          console.warn('[WebRTC] Error adding ICE candidate:', err);
        }
      }
    });

    // Host disconnected
    on('host-disconnected', () => {
      showToast('Host disconnected', 'warning');
      setConnectionStatus('Host offline');
    });

  }, [isStreaming, isConnected, on, createAndSendOffer, showToast]);

  // ─── Start Streaming ───────────────────────────────────────
  const startStreaming = useCallback(async () => {
    try {
      setConnectionStatus('Starting...');

      // 1. Request webcam access
      showToast('Requesting webcam access...', 'info');
      const webcamStream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
        audio: false
      });
      webcamStreamRef.current = webcamStream;

      // Display raw webcam in hidden video element (source for canvas)
      if (rawVideoRef.current) {
        rawVideoRef.current.srcObject = webcamStream;
        await rawVideoRef.current.play();
      }

      // Start timestamp overlay on canvas
      if (rawVideoRef.current && canvasRef.current) {
        startOverlay(rawVideoRef.current, canvasRef.current);
      }
      setWebcamActive(true);
      showToast('Webcam active!', 'success');

      // 2. Request screen share
      showToast('Requesting screen share...', 'info');
      try {
        const screenStream = await navigator.mediaDevices.getDisplayMedia({
          video: { cursor: 'always', width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false
        });
        screenStreamRef.current = screenStream;

        // Handle user stopping screen share via browser UI
        screenStream.getVideoTracks()[0].onended = () => {
          setScreenActive(false);
          showToast('Screen share stopped', 'warning');
        };

        if (screenVideoRef.current) {
          screenVideoRef.current.srcObject = screenStream;
        }
        setScreenActive(true);
        showToast('Screen share active!', 'success');
      } catch (screenErr) {
        console.warn('Screen share denied or failed:', screenErr);
        showToast('Screen share was cancelled — streaming webcam only', 'warning');
      }

      // 3. Activate streaming (triggers Socket.IO connection via useSignaling)
      setIsStreaming(true);
      setConnectionStatus('Waiting for host...');

    } catch (err) {
      console.error('Error starting streams:', err);
      showToast(`Failed to start: ${err.message}`, 'error');
      setConnectionStatus('Error');
      cleanupStreams();
    }
  }, [startOverlay, showToast]);

  // ─── Stop Streaming ────────────────────────────────────────
  const cleanupStreams = useCallback(() => {
    // Stop overlay rendering
    stopOverlay();

    // Close peer connection
    if (peerConnectionRef.current) {
      peerConnectionRef.current.close();
      peerConnectionRef.current = null;
    }

    // Stop webcam tracks
    if (webcamStreamRef.current) {
      webcamStreamRef.current.getTracks().forEach(t => t.stop());
      webcamStreamRef.current = null;
    }

    // Stop screen share tracks
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach(t => t.stop());
      screenStreamRef.current = null;
    }

    // Clear video elements
    if (rawVideoRef.current) rawVideoRef.current.srcObject = null;
    if (screenVideoRef.current) screenVideoRef.current.srcObject = null;

    setWebcamActive(false);
    setScreenActive(false);
    setIsStreaming(false);
    setConnectionStatus('Stopped');
  }, [stopOverlay]);

  const stopStreaming = useCallback(() => {
    cleanupStreams();
    showToast('Streaming stopped', 'info');
  }, [cleanupStreams, showToast]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      cleanupStreams();
    };
  }, [cleanupStreams]);

  // ─── Determine navbar status ────────────────────────────────
  const navStatus = isConnected ? 'live' : isStreaming ? 'connecting' : 'offline';
  const navStatusText = isConnected ? 'Connected' : isStreaming ? 'Connecting...' : 'Disconnected';

  // ─── Render ─────────────────────────────────────────────────
  return (
    <>
      <Navbar
        title="Dual-Stream — Client"
        icon="📹"
        status={navStatus}
        statusText={navStatusText}
        roomId={roomId}
      />

      <main className="page-content">
        {/* Controls Bar */}
        <div className="client-controls fade-in">
          {!isStreaming ? (
            <button className="btn btn--primary btn--lg" onClick={startStreaming} id="startBtn">
              🚀 Start Streaming
            </button>
          ) : (
            <button className="btn btn--danger btn--lg" onClick={stopStreaming} id="stopBtn">
              ⏹ Stop Streaming
            </button>
          )}

          <div className="client-info">
            <span>Room: <strong>{roomId}</strong></span>
            <div className="client-info__divider"></div>
            <span>Status: <strong>{connectionStatus}</strong></span>
          </div>
        </div>

        {/* Video Streams */}
        <div className="streams-grid">
          {/* Webcam + Timestamp Feed */}
          <div className="glass-card fade-in-delay-1">
            <div className="stream-card__title">
              🎥 Webcam Feed
              {webcamActive && (
                <span className="badge badge--live">
                  <span className="status-dot status-dot--live"></span> LIVE
                </span>
              )}
            </div>
            <VideoContainer
              label="WEBCAM + TIMESTAMP"
              statusClass={webcamActive ? 'status-dot--live' : 'status-dot--offline'}
              showPlaceholder={!webcamActive}
              placeholderIcon="📷"
              placeholderText="Webcam feed will appear here"
              placeholderHint='Click "Start Streaming" to begin'
            >
              {/* Hidden video for raw webcam (source for canvas) */}
              <video
                ref={rawVideoRef}
                autoPlay
                playsInline
                muted
                style={{ display: 'none' }}
              />
              {/* Canvas with timestamp overlay (visible preview) */}
              <canvas ref={canvasRef} />
            </VideoContainer>
          </div>

          {/* Screen Share Feed */}
          <div className="glass-card fade-in-delay-2">
            <div className="stream-card__title">
              🖥️ Screen Share
              {screenActive && (
                <span className="badge badge--live">
                  <span className="status-dot status-dot--live"></span> LIVE
                </span>
              )}
            </div>
            <VideoContainer
              label="SCREEN SHARE"
              statusClass={screenActive ? 'status-dot--live' : 'status-dot--offline'}
              showPlaceholder={!screenActive}
              placeholderIcon="🖥️"
              placeholderText="Screen share will appear here"
              placeholderHint="You'll be prompted to select a screen"
            >
              <video
                ref={screenVideoRef}
                autoPlay
                playsInline
                muted
              />
            </VideoContainer>
          </div>
        </div>
      </main>

      <ToastContainer toasts={toasts} />
    </>
  );
}

export default ClientPage;
