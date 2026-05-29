import { useEffect, useRef, useState, useCallback } from 'react';
import { io } from 'socket.io-client';

export function useSignaling(roomId, role) {
  const socketRef = useRef(null);
  const [isConnected, setIsConnected] = useState(false);
  const [roomInfo, setRoomInfo] = useState(null);
  const listenersRef = useRef(new Map());

  // Connect to signaling server
  useEffect(() => {
    if (!roomId || !role) return;

    // Connect to the same origin (proxied by Vite in dev, same server in prod)
    const socket = io(window.location.origin, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000
    });

    socketRef.current = socket;

    socket.on('connect', () => {
      console.log('[Signaling] Connected:', socket.id);
      setIsConnected(true);

      // Join the room
      socket.emit('join-room', { roomId, role });
    });

    socket.on('room-joined', (info) => {
      console.log('[Signaling] Room joined:', info);
      setRoomInfo(info);
    });

    socket.on('disconnect', () => {
      console.log('[Signaling] Disconnected');
      setIsConnected(false);
    });

    socket.on('connect_error', (err) => {
      console.error('[Signaling] Connection error:', err.message);
      setIsConnected(false);
    });

    return () => {
      console.log('[Signaling] Cleaning up socket');
      socket.disconnect();
      socketRef.current = null;
    };
  }, [roomId, role]);

  // Register event listener
  const on = useCallback((event, handler) => {
    const socket = socketRef.current;
    if (!socket) return;

    // Remove previous handler for this event if exists
    const prevHandler = listenersRef.current.get(event);
    if (prevHandler) {
      socket.off(event, prevHandler);
    }

    socket.on(event, handler);
    listenersRef.current.set(event, handler);
  }, []);

  // Emit event
  const emit = useCallback((event, data) => {
    const socket = socketRef.current;
    if (socket && socket.connected) {
      socket.emit(event, data);
    }
  }, []);

  return {
    socket: socketRef.current,
    isConnected,
    roomInfo,
    on,
    emit
  };
}
