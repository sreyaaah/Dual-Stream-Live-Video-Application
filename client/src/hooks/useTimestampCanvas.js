import { useRef, useCallback, useEffect } from 'react';

export function useTimestampCanvas() {
  const animFrameRef = useRef(null);
  const isRunningRef = useRef(false);

  
  const startOverlay = useCallback((videoEl, canvasEl) => {
    if (isRunningRef.current) return;
    isRunningRef.current = true;

    const ctx = canvasEl.getContext('2d');

    function renderFrame() {
      if (!isRunningRef.current) return;

      // Match canvas size to video dimensions
      if (videoEl.videoWidth && videoEl.videoHeight) {
        if (canvasEl.width !== videoEl.videoWidth || canvasEl.height !== videoEl.videoHeight) {
          canvasEl.width = videoEl.videoWidth;
          canvasEl.height = videoEl.videoHeight;
        }

        // Draw the webcam frame
        ctx.drawImage(videoEl, 0, 0, canvasEl.width, canvasEl.height);

        // Generate timestamp text
        const now = new Date();
        const hours = String(now.getHours()).padStart(2, '0');
        const mins = String(now.getMinutes()).padStart(2, '0');
        const secs = String(now.getSeconds()).padStart(2, '0');
        const timestamp = `${hours}:${mins}:${secs}`;

        // Calculate font size relative to canvas (responsive)
        const fontSize = Math.max(20, Math.floor(canvasEl.height * 0.05));
        const padding = Math.floor(fontSize * 0.6);
        const x = canvasEl.width - padding;
        const y = canvasEl.height - padding;

        // Draw semi-transparent background pill
        ctx.font = `bold ${fontSize}px 'JetBrains Mono', 'Fira Code', monospace`;
        const textMetrics = ctx.measureText(timestamp);
        const bgWidth = textMetrics.width + padding * 2;
        const bgHeight = fontSize + padding;

        ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
        ctx.beginPath();
        const bgX = x - textMetrics.width - padding;
        const bgY = y - fontSize - padding * 0.3;
        const radius = fontSize * 0.35;
        ctx.roundRect(bgX - padding * 0.5, bgY - padding * 0.3, bgWidth, bgHeight, radius);
        ctx.fill();

        // Draw timestamp text with glow effect
        ctx.shadowColor = 'rgba(99, 102, 241, 0.6)';
        ctx.shadowBlur = 8;
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        ctx.fillText(timestamp, x, y);

        // Reset shadow
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
      }

      animFrameRef.current = requestAnimationFrame(renderFrame);
    }

    renderFrame();
  }, []);

  const stopOverlay = useCallback(() => {
    isRunningRef.current = false;
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
  }, []);

  const getCanvasStream = useCallback((canvasEl, fps = 30) => {
    return canvasEl.captureStream(fps);
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopOverlay();
    };
  }, [stopOverlay]);

  return { startOverlay, stopOverlay, getCanvasStream };
}
