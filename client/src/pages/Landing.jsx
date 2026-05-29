import React, { useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

function Landing() {
  const navigate = useNavigate();
  const [roomId, setRoomId] = useState(generateRoomId());
  const [loading, setLoading] = useState(false);

  function generateRoomId() {
    const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    let id = '';
    for (let i = 0; i < 6; i++) {
      id += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return id;
  }

  const handleNavigate = useCallback(async (role) => {
    const trimmed = roomId.trim().toUpperCase();
    if (!trimmed) return;

    setLoading(true);
    try {
      // Create room via REST API (MongoDB persistence)
      await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId: trimmed })
      });
    } catch (err) {
      console.warn('Could not create room via API (server may be starting):', err.message);
      // Continue anyway — Socket.IO will handle room creation as fallback
    }
    setLoading(false);

    const page = role === 'host' ? '/host' : '/client';
    navigate(`${page}?room=${encodeURIComponent(trimmed)}`);
  }, [roomId, navigate]);

  return (
    <div className="landing">
      <div className="landing__hero">
        <div className="landing__icon">📡</div>
        <h1 className="landing__title">
          <span>Dual-Stream</span> Live Video
        </h1>
        <p className="landing__subtitle">
          Capture your webcam and screen simultaneously. Stream both feeds in real-time
          with a live timestamp overlay to a host dashboard.
        </p>

        <div className="landing__actions">
          {/* Room ID Input */}
          <div className="input-group">
            <label className="input-group__label" htmlFor="roomIdInput">
              Room ID
            </label>
            <div className="landing__room-form">
              <input
                type="text"
                id="roomIdInput"
                className="input"
                placeholder="Enter room code..."
                maxLength={20}
                autoComplete="off"
                spellCheck={false}
                value={roomId}
                onChange={(e) => setRoomId(e.target.value.toUpperCase())}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleNavigate('client');
                }}
              />
              <button
                className="btn btn--secondary"
                onClick={() => setRoomId(generateRoomId())}
                title="Generate random room ID"
              >
                🎲
              </button>
            </div>
          </div>

          {/* Role Selection Cards */}
          <div className="landing__role-buttons">
            <button
              className="role-card"
              onClick={() => handleNavigate('client')}
              disabled={loading || !roomId.trim()}
              id="joinAsClient"
            >
              <div className="role-card__icon">📹</div>
              <div className="role-card__title">Join as Client</div>
              <div className="role-card__desc">
                Share your webcam &amp; screen to the host dashboard
              </div>
            </button>

            <button
              className="role-card"
              onClick={() => handleNavigate('host')}
              disabled={loading || !roomId.trim()}
              id="joinAsHost"
            >
              <div className="role-card__icon">🖥️</div>
              <div className="role-card__title">Open Host Dashboard</div>
              <div className="role-card__desc">
                View all incoming live video streams in real-time
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Landing;
