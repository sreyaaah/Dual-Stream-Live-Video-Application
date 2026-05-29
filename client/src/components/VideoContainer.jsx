import React from 'react';

function VideoContainer({
  label,
  statusClass = 'status-dot--offline',
  showPlaceholder = false,
  placeholderIcon = '📷',
  placeholderText = 'No video feed',
  placeholderHint = '',
  children
}) {
  return (
    <div className="video-container">
      <div className="video-container__label">
        <span className={`status-dot ${statusClass}`}></span>
        {label}
      </div>
      {children}
      {showPlaceholder && (
        <div className="video-container__placeholder">
          <div className="video-container__placeholder-icon">{placeholderIcon}</div>
          <span>{placeholderText}</span>
          {placeholderHint && (
            <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
              {placeholderHint}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export default VideoContainer;
