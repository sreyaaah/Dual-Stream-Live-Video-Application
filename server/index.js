
require('dotenv').config();

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const path = require('path');
const connectDB = require('./config/db');
const Room = require('./models/Room');

// ─── Configuration ───────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
const CLIENT_BUILD_DIR = path.join(__dirname, '..', 'client', 'dist');

// ─── In-Memory Room State (for real-time signaling) ──────────────
// This map is used for fast Socket.IO lookups; MongoDB stores the
// persistent record. Both are kept in sync.
const liveRooms = new Map();

function getLiveRoom(roomId) {
  if (!liveRooms.has(roomId)) {
    liveRooms.set(roomId, {
      host: null,
      clients: new Set()
    });
  }
  return liveRooms.get(roomId);
}

function cleanupLiveRoom(roomId) {
  const room = liveRooms.get(roomId);
  if (room && !room.host && room.clients.size === 0) {
    liveRooms.delete(roomId);
  }
}

// ─── Express Setup ───────────────────────────────────────────────
const app = express();
app.use(cors());
app.use(express.json());

// ─── REST API Routes ─────────────────────────────────────────────

/**
 * POST /api/rooms
 * Create a new room or return existing one
 */
app.post('/api/rooms', async (req, res) => {
  try {
    const { roomId } = req.body;
    if (!roomId) {
      return res.status(400).json({ error: 'Room ID is required' });
    }

    const normalizedId = roomId.toUpperCase().trim();

    // Check if room already exists in MongoDB
    let room = await Room.findOne({ roomId: normalizedId });
    
    if (room) {
      // Reactivate if inactive
      if (!room.isActive) {
        room.isActive = true;
        room.hostSocketId = null;
        room.clients = [];
        await room.save();
      }
      return res.json({ room, created: false });
    }

    // Create new room
    room = new Room({ roomId: normalizedId });
    await room.save();

    console.log(`[API] Room created: ${normalizedId}`);
    return res.status(201).json({ room, created: true });
  } catch (error) {
    console.error('[API] Error creating room:', error.message);
    // If MongoDB is down, still allow room creation (in-memory only)
    return res.status(200).json({ 
      room: { roomId: req.body.roomId?.toUpperCase(), isActive: true },
      created: true,
      persisted: false 
    });
  }
});

/**
 * GET /api/rooms/:roomId
 * Get room info
 */
app.get('/api/rooms/:roomId', async (req, res) => {
  try {
    const normalizedId = req.params.roomId.toUpperCase().trim();
    const room = await Room.findOne({ roomId: normalizedId });
    
    if (!room) {
      // Check in-memory as fallback
      const liveRoom = liveRooms.get(normalizedId);
      if (liveRoom) {
        return res.json({
          roomId: normalizedId,
          isActive: true,
          hostPresent: !!liveRoom.host,
          activeClientCount: liveRoom.clients.size
        });
      }
      return res.status(404).json({ error: 'Room not found' });
    }

    // Augment with live data
    const liveRoom = liveRooms.get(normalizedId);
    return res.json({
      ...room.toJSON(),
      hostPresent: liveRoom ? !!liveRoom.host : false,
      liveClientCount: liveRoom ? liveRoom.clients.size : 0
    });
  } catch (error) {
    console.error('[API] Error fetching room:', error.message);
    // Fallback to in-memory
    const liveRoom = liveRooms.get(req.params.roomId?.toUpperCase());
    return res.json({
      roomId: req.params.roomId?.toUpperCase(),
      isActive: !!liveRoom,
      hostPresent: liveRoom ? !!liveRoom.host : false,
      activeClientCount: liveRoom ? liveRoom.clients.size : 0
    });
  }
});

/**
 * GET /api/rooms
 * List all active rooms
 */
app.get('/api/rooms', async (req, res) => {
  try {
    const rooms = await Room.find({ isActive: true })
      .sort({ updatedAt: -1 })
      .limit(50);
    return res.json(rooms);
  } catch (error) {
    // Fallback: return live rooms from memory
    const rooms = [];
    liveRooms.forEach((room, roomId) => {
      rooms.push({
        roomId,
        isActive: true,
        hostPresent: !!room.host,
        activeClientCount: room.clients.size
      });
    });
    return res.json(rooms);
  }
});

// ─── Serve React build in production ─────────────────────────────
app.use(express.static(CLIENT_BUILD_DIR));
app.get('*', (req, res) => {
  // Don't catch API routes
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'API route not found' });
  }
  res.sendFile(path.join(CLIENT_BUILD_DIR, 'index.html'));
});

// ─── HTTP & Socket.IO Server ─────────────────────────────────────
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  },
  maxHttpBufferSize: 1e7
});

// ─── Socket.IO Event Handling ────────────────────────────────────
io.on('connection', (socket) => {
  console.log(`[Connect] Socket connected: ${socket.id}`);

  let currentRoom = null;
  let currentRole = null;

  /**
   * Event: join-room
   * Client or host joins a room for WebRTC signaling
   */
  socket.on('join-room', async ({ roomId, role }) => {
    if (!roomId || !role) {
      socket.emit('error-message', { message: 'Room ID and role are required.' });
      return;
    }

    const normalizedId = roomId.toUpperCase().trim();
    const liveRoom = getLiveRoom(normalizedId);
    currentRoom = normalizedId;
    currentRole = role;

    socket.join(normalizedId);

    if (role === 'host') {
      liveRoom.host = socket.id;
      console.log(`[Room] Host joined "${normalizedId}": ${socket.id}`);

      // Persist to MongoDB
      try {
        await Room.findOneAndUpdate(
          { roomId: normalizedId },
          { hostSocketId: socket.id, isActive: true },
          { upsert: true, new: true }
        );
      } catch (err) { /* MongoDB may be offline */ }

      // Notify host about existing clients
      liveRoom.clients.forEach((clientId) => {
        socket.emit('client-joined', { clientId });
      });

    } else if (role === 'client') {
      liveRoom.clients.add(socket.id);
      console.log(`[Room] Client joined "${normalizedId}": ${socket.id}`);

      // Persist client session to MongoDB
      try {
        await Room.findOneAndUpdate(
          { roomId: normalizedId },
          { 
            $push: { clients: { socketId: socket.id } },
            isActive: true 
          },
          { upsert: true }
        );
      } catch (err) { /* MongoDB may be offline */ }

      // Notify host
      if (liveRoom.host) {
        io.to(liveRoom.host).emit('client-joined', { clientId: socket.id });
      }
    }

    socket.emit('room-joined', {
      roomId: normalizedId,
      role,
      clientCount: liveRoom.clients.size,
      hostPresent: !!liveRoom.host
    });

    console.log(`[Room] "${normalizedId}" — Host: ${liveRoom.host ? 'yes' : 'no'}, Clients: ${liveRoom.clients.size}`);
  });

  // ─── WebRTC Signaling Relay ──────────────────────────────────

  socket.on('offer', ({ targetId, offer }) => {
    console.log(`[Signal] Offer: ${socket.id} → ${targetId}`);
    io.to(targetId).emit('offer', { senderId: socket.id, offer });
  });

  socket.on('answer', ({ targetId, answer }) => {
    console.log(`[Signal] Answer: ${socket.id} → ${targetId}`);
    io.to(targetId).emit('answer', { senderId: socket.id, answer });
  });

  socket.on('ice-candidate', ({ targetId, candidate }) => {
    io.to(targetId).emit('ice-candidate', { senderId: socket.id, candidate });
  });

  socket.on('ready-for-offer', ({ clientId }) => {
    console.log(`[Signal] Host ready for offer from ${clientId}`);
    io.to(clientId).emit('create-offer', { hostId: socket.id });
  });

  // ─── Disconnect Handling ─────────────────────────────────────

  socket.on('disconnect', async () => {
    console.log(`[Disconnect] ${socket.id} (${currentRole} in ${currentRoom})`);

    if (currentRoom) {
      const liveRoom = liveRooms.get(currentRoom);
      if (!liveRoom) return;

      if (currentRole === 'host') {
        liveRoom.host = null;
        liveRoom.clients.forEach((clientId) => {
          io.to(clientId).emit('host-disconnected');
        });

        // Update MongoDB
        try {
          await Room.findOneAndUpdate(
            { roomId: currentRoom },
            { hostSocketId: null }
          );
        } catch (err) { /* MongoDB may be offline */ }

      } else if (currentRole === 'client') {
        liveRoom.clients.delete(socket.id);
        if (liveRoom.host) {
          io.to(liveRoom.host).emit('client-left', { clientId: socket.id });
        }

        // Update MongoDB — mark client session as inactive
        try {
          await Room.findOneAndUpdate(
            { roomId: currentRoom, 'clients.socketId': socket.id },
            { $set: { 'clients.$.isActive': false, 'clients.$.leftAt': new Date() } }
          );
        } catch (err) { /* MongoDB may be offline */ }
      }

      cleanupLiveRoom(currentRoom);
    }
  });
});

// ─── Start Server ────────────────────────────────────────────────
async function start() {
  // Connect to MongoDB (non-blocking — server runs even if DB is down)
  await connectDB();

  server.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

start();
