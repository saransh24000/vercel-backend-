const mongoose = require('mongoose');

const connectDB = async () => {
  try {
    const dbUrl = process.env.DATABASE_URL || 'mongodb://localhost:27017/teamchat';
    console.log('Connecting to MongoDB:', dbUrl.replace(/\/\/.*@/, '//***:***@')); // Hide credentials in logs
    
    const conn = await mongoose.connect(dbUrl, {
      // Remove deprecated options for newer mongoose versions
    });

    console.log(`MongoDB Connected: ${conn.connection.host}`);
    console.log(`Database: ${conn.connection.name}`);
  } catch (error) {
    console.error('MongoDB connection error:', error.message);
    console.error('Make sure MongoDB is running or check your DATABASE_URL in .env file');
    // Don't exit in development, allow server to start
    // process.exit(1);
  }
};

module.exports = connectDB;

