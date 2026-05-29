import React from 'react';
import { Link } from 'react-router-dom';

function Navbar({ title, icon, status = 'offline', statusText = 'Disconnected', roomId, extraStatus }) {
  const dotClass = status === 'live' ? 'status-dot--live' 
    : status === 'connecting' ? 'status-dot--connecting' 
    : 'status-dot--offline';

  return (
    <nav className="navbar">
      <Link to="/" className="navbar__brand">
        <div className="navbar__logo">{icon || '📡'}</div>
        <span className="navbar__title">{title || 'Dual-Stream'}</span>
      </Link>
      <div className="navbar__status">
        <span className={`status-dot ${dotClass}`}></span>
        <span>{statusText}</span>
        {roomId && (
          <span className="badge" style={{ marginLeft: '8px' }}>{roomId}</span>
        )}
        {extraStatus}
      </div>
    </nav>
  );
}

export default Navbar;
