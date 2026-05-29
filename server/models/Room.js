
const mongoose = require('mongoose');

const clientSessionSchema = new mongoose.Schema({
  socketId: { type: String, required: true },
  joinedAt: { type: Date, default: Date.now },
  leftAt: { type: Date, default: null },
  isActive: { type: Boolean, default: true }
});

const roomSchema = new mongoose.Schema({
  roomId: {
    type: String,
    required: true,
    unique: true,
    uppercase: true,
    trim: true,
    index: true
  },
  hostSocketId: {
    type: String,
    default: null
  },
  isActive: {
    type: Boolean,
    default: true
  },
  clients: [clientSessionSchema],
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
});

// Update the updatedAt timestamp on every save
roomSchema.pre('save', function (next) {
  this.updatedAt = new Date();
  next();
});

// Virtual: count of active clients
roomSchema.virtual('activeClientCount').get(function () {
  return this.clients.filter(c => c.isActive).length;
});

// Ensure virtuals are included in JSON output
roomSchema.set('toJSON', { virtuals: true });
roomSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('Room', roomSchema);
