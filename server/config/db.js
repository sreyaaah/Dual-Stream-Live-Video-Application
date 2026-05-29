

const mongoose = require('mongoose');

const connectDB = async () => {
  try {
    const uri = process.env.MONGODB_URI || 'mongodb://localhost:27017/dual-stream';
    
    const conn = await mongoose.connect(uri);

    console.log(`  ✅  MongoDB connected: ${conn.connection.host}/${conn.connection.name}`);
    return conn;
  } catch (error) {
    console.error(`  ❌  MongoDB connection error: ${error.message}`);
    console.error('  ⚠️  Server will continue without database persistence.');
    console.error('  💡  Make sure MongoDB is running locally or set MONGODB_URI in .env');
    return null;
  }
};

module.exports = connectDB;
