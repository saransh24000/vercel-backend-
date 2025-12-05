require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const mongoose = require('mongoose');
const connectDB = require('./config/database');
const User = require('./models/User');
const Channel = require('./models/Channel');
const Message = require('./models/Message');

// Connect to MongoDB
connectDB().catch(err => {
  console.error('Failed to connect to MongoDB:', err.message);
  console.log('Server will continue but database operations may fail');
  console.log('Make sure MongoDB is running or check DATABASE_URL in .env');
});

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: process.env.CORS_ORIGIN || "http://localhost:3000",
    methods: ["GET", "POST"],
    credentials: true
  }
});

// CORS configuration
app.use(cors({
  origin: process.env.CORS_ORIGIN || "http://localhost:3000",
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "user-id", "username"],
  credentials: true
}));

app.use(express.json());

// In-memory storage for online users (socketId mapping)
const onlineUsers = new Map(); // userId -> socketId

// Initialize default channels
const initializeDefaultChannels = async () => {
  try {
    const generalChannel = await Channel.findOne({ name: 'general' });
    if (!generalChannel) {
      await Channel.create({
        name: 'general',
        isPrivate: false,
        memberCount: 0,
      });
      console.log('Default channel "general" created');
    }

    const randomChannel = await Channel.findOne({ name: 'random' });
    if (!randomChannel) {
      await Channel.create({
        name: 'random',
        isPrivate: false,
        memberCount: 0,
      });
      console.log('Default channel "random" created');
    }
  } catch (error) {
    console.error('Error initializing default channels:', error);
  }
};

// Initialize channels when server starts
initializeDefaultChannels();

// Email validation function
const isValidEmail = (email) => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
};

// Auth Routes
app.post('/api/auth/signup', async (req, res) => {
  try {
    console.log('Signup request body:', req.body);
    const { email, password, username } = req.body;

    // Check if all fields are provided
    if (!email || !password || !username) {
      console.log('Missing fields:', { email: !!email, password: !!password, username: !!username });
      return res.status(400).json({ error: 'All fields are required' });
    }

    // Validate email format
    if (!isValidEmail(email)) {
      console.log('Invalid email format:', email);
      return res.status(400).json({ error: 'Please enter a valid email address' });
    }

    if (password.length < 6) {
      console.log('Password too short:', password.length);
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    if (!username || username.trim().length < 3) {
      console.log('Username too short:', username);
      return res.status(400).json({ error: 'Username must be at least 3 characters' });
    }

    // Check MongoDB connection
    if (mongoose.connection.readyState !== 1) {
      console.error('MongoDB not connected. ReadyState:', mongoose.connection.readyState);
      return res.status(503).json({ error: 'Database not connected. Please check MongoDB connection.' });
    }

    // Check if user already exists
    const existingUser = await User.findOne({ email: email.toLowerCase() });
    if (existingUser) {
      console.log('User already exists:', email);
      return res.status(400).json({ error: 'User with this email already exists. Please sign in instead.' });
    }

    console.log('Creating new user...');
    let newUser;
    try {
      newUser = await User.create({
        email: email.toLowerCase().trim(),
        username: username.trim(),
        password, // In production, hash this password
      });
      console.log('User created successfully:', newUser._id.toString());
    } catch (dbError) {
      console.error('Database error creating user:', dbError);
      if (dbError.code === 11000) {
        return res.status(400).json({ error: 'User with this email already exists. Please sign in instead.' });
      }
      if (dbError.name === 'MongoServerError' || dbError.message.includes('Mongo')) {
        return res.status(503).json({ error: 'Database error. Please check MongoDB connection.' });
      }
      throw dbError;
    }

    res.json({ 
      user: {
        id: newUser._id.toString(),
        email: newUser.email,
        username: newUser.username,
        createdAt: newUser.createdAt,
      }
    });
  } catch (error) {
    console.error('Signup error:', error);
    if (error.code === 11000) {
      return res.status(400).json({ error: 'User already exists. Please sign in instead.' });
    }
    res.status(500).json({ error: error.message || 'Server error' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    // Validate email format
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address' });
    }

    // Find user by email - only existing users can login
    const foundUser = await User.findOne({ email: email.toLowerCase() });

    if (!foundUser) {
      return res.status(401).json({ error: 'User not found. Please sign up first to create an account.' });
    }

    // In production, verify password hash here
    // For now, we just check if password is provided
    if (!password) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    res.json({ 
      user: {
        id: foundUser._id.toString(),
        email: foundUser.email,
        username: foundUser.username,
        createdAt: foundUser.createdAt,
      }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// Channels Routes
app.get('/api/channels', async (req, res) => {
  try {
    const channels = await Channel.find().sort({ createdAt: 1 });
    const channelsArray = channels.map(channel => {
      // Use actual members array length for accurate count
      const actualMemberCount = channel.members && channel.members.length > 0 
        ? channel.members.length 
        : channel.memberCount;
      return {
        id: channel._id.toString(),
        name: channel.name,
        isPrivate: channel.isPrivate,
        memberCount: actualMemberCount,
        createdAt: channel.createdAt,
      };
    });
    res.json({ channels: channelsArray });
  } catch (error) {
    console.error('Get channels error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/channels', async (req, res) => {
  try {
    const { name, isPrivate } = req.body;
    const userId = req.headers['user-id'];

    if (!name) {
      return res.status(400).json({ error: 'Channel name is required' });
    }

    // Check if channel already exists
    const existingChannel = await Channel.findOne({ name: name.toLowerCase() });
    if (existingChannel) {
      return res.status(400).json({ error: 'Channel already exists' });
    }

    const newChannel = await Channel.create({
      name: name.toLowerCase(),
      isPrivate: isPrivate || false,
      memberCount: 0,
      members: [],
    });

    // Add creator as first member
    if (userId) {
      newChannel.members.push(userId);
      newChannel.memberCount = newChannel.members.length; // Set count based on members array
      await newChannel.save();
      console.log('Channel created with creator as member. Member count:', newChannel.memberCount);
    }

    const channelData = {
      id: newChannel._id.toString(),
      name: newChannel.name,
      isPrivate: newChannel.isPrivate,
      memberCount: newChannel.members.length, // Use actual members array length
      createdAt: newChannel.createdAt,
    };

    io.emit('channel:created', channelData);
    res.json({ channel: channelData });
  } catch (error) {
    console.error('Create channel error:', error);
    if (error.code === 11000) {
      return res.status(400).json({ error: 'Channel already exists' });
    }
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/channels/:channelId/join', async (req, res) => {
  try {
    const { channelId } = req.params;
    const userId = req.headers['user-id'];

    if (!userId) {
      return res.status(401).json({ error: 'User ID required' });
    }

    const channel = await Channel.findById(channelId);
    if (!channel) {
      return res.status(404).json({ error: 'Channel not found' });
    }

    // Check if user is already a member (convert both to strings for comparison)
    const isAlreadyMember = channel.members.some(memberId => 
      memberId.toString() === userId.toString()
    );
    
    if (!isAlreadyMember) {
      // Add user to members array only if not already a member
      channel.members.push(userId);
      // Update memberCount based on actual members array length
      channel.memberCount = channel.members.length;
      await channel.save();
      console.log('User joined channel:', userId, 'New member count:', channel.memberCount);
    } else {
      console.log('User already a member of channel:', userId, 'Current count:', channel.memberCount);
      // Still return current count even if already a member
    }

    // Always return updated channel data with correct member count
    const channelData = {
      id: channel._id.toString(),
      name: channel.name,
      isPrivate: channel.isPrivate,
      memberCount: channel.members.length, // Always use actual members array length
      createdAt: channel.createdAt,
    };

    io.emit('channel:updated', channelData);
    res.json({ channel: channelData });
  } catch (error) {
    console.error('Join channel error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/channels/:channelId/leave', async (req, res) => {
  try {
    const { channelId } = req.params;
    const userId = req.headers['user-id'];

    const channel = await Channel.findById(channelId);
    if (!channel) {
      return res.status(404).json({ error: 'Channel not found' });
    }

    // Remove user from members (only if they are a member)
    const initialLength = channel.members.length;
    channel.members = channel.members.filter(id => id.toString() !== userId.toString());
    
    // Only update if user was actually removed
    if (channel.members.length < initialLength) {
      channel.memberCount = channel.members.length; // Update count based on actual members
      await channel.save();
      console.log('User left channel:', userId, 'New member count:', channel.memberCount);
    } else {
      console.log('User was not a member of channel:', userId);
    }

    const channelData = {
      id: channel._id.toString(),
      name: channel.name,
      isPrivate: channel.isPrivate,
      memberCount: channel.memberCount,
      createdAt: channel.createdAt,
    };

    io.emit('channel:updated', channelData);
    res.json({ channel: channelData });
  } catch (error) {
    console.error('Leave channel error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// Messages Routes
app.get('/api/channels/:channelId/messages', async (req, res) => {
  try {
    const { channelId } = req.params;
    const { page = 0, limit = 20 } = req.query;

    const pageNum = parseInt(page);
    const limitNum = parseInt(limit);
    const skip = pageNum * limitNum;
    
    const totalMessages = await Message.countDocuments({ channelId });
    
    // For page 0: Get most recent messages (newest first, then reverse for display)
    // For page > 0: Get older messages (oldest first in that page)
    let channelMessages;
    
    if (pageNum === 0) {
      // First page: Get most recent messages, sorted newest to oldest
      channelMessages = await Message.find({ channelId })
        .sort({ createdAt: -1 })
        .limit(limitNum);
      // Reverse to show oldest first in the page (so newest appear at bottom)
      channelMessages.reverse();
    } else {
      // Older pages: Get messages older than the oldest message from previous page
      // We need to calculate the offset from the end
      const messagesToSkip = totalMessages - skip - limitNum;
      if (messagesToSkip < 0) {
        // No more messages
        channelMessages = [];
      } else {
        channelMessages = await Message.find({ channelId })
          .sort({ createdAt: 1 }) // Oldest first
          .skip(Math.max(0, messagesToSkip))
          .limit(limitNum);
      }
    }

    const messagesArray = channelMessages.map(message => ({
      id: message._id.toString(),
      channelId: message.channelId.toString(),
      userId: message.userId.toString(),
      username: message.username,
      content: message.content,
      createdAt: message.createdAt,
    }));

    const hasMore = skip + limitNum < totalMessages;

    res.json({
      messages: messagesArray,
      hasMore: hasMore,
      page: pageNum,
      total: totalMessages,
    });
  } catch (error) {
    console.error('Get messages error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/channels/:channelId/messages', async (req, res) => {
  try {
    const { channelId } = req.params;
    const { content } = req.body;
    const userId = req.headers['user-id'];
    const username = req.headers['username'];

    if (!content || !content.trim()) {
      return res.status(400).json({ error: 'Message content is required' });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(401).json({ error: 'User not found' });
    }

    // Verify channel exists
    const channel = await Channel.findById(channelId);
    if (!channel) {
      return res.status(404).json({ error: 'Channel not found' });
    }

    const newMessage = await Message.create({
      channelId,
      userId,
      username: username || user.username,
      content: content.trim(),
    });

    const messageData = {
      id: newMessage._id.toString(),
      channelId: newMessage.channelId.toString(),
      userId: newMessage.userId.toString(),
      username: newMessage.username,
      content: newMessage.content,
      createdAt: newMessage.createdAt,
    };

    // Broadcast to all connected clients
    io.emit('message:new', messageData);
    res.json({ message: messageData });
  } catch (error) {
    console.error('Send message error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// Online Users Routes
app.get('/api/users/online', async (req, res) => {
  try {
    const onlineUserIds = Array.from(onlineUsers.keys());
    const users = await User.find({ _id: { $in: onlineUserIds } });
    
    const onlineUsersArray = users.map(user => ({
      id: user._id.toString(),
      username: user.username,
      lastSeen: new Date().toISOString(),
    }));

    res.json({ onlineUsers: onlineUsersArray });
  } catch (error) {
    console.error('Get online users error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// All Users Routes
app.get('/api/users/all', async (req, res) => {
  try {
    console.log('Fetching all users from database...');
    const allUsers = await User.find().sort({ username: 1 });
    console.log('Found', allUsers.length, 'users in database');
    
    const usersArray = allUsers.map(user => ({
      id: user._id.toString(),
      username: user.username,
      email: user.email,
      createdAt: user.createdAt,
    }));

    console.log('Returning users array with', usersArray.length, 'users:', usersArray.map(u => u.username));
    res.json({ users: usersArray });
  } catch (error) {
    console.error('Get all users error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// Socket.io connection handling
io.on('connection', async (socket) => {
  console.log('User connected:', socket.id);

  socket.on('user:online', async (userId) => {
    try {
      console.log('Received user:online event for userId:', userId);
      
      // Verify user exists in database before adding to online users
      const user = await User.findById(userId);
      if (!user) {
        console.log('Invalid user ID:', userId);
        return;
      }

      console.log('Adding user to online list:', user.username, 'with socket.id:', socket.id);
      onlineUsers.set(userId, socket.id);
      socket.userId = userId;

      // Get all online users from database
      const onlineUserIds = Array.from(onlineUsers.keys());
      console.log('Total online user IDs:', onlineUserIds.length, onlineUserIds);
      
      if (onlineUserIds.length === 0) {
        console.log('No online users found');
        io.emit('users:updated', []);
        return;
      }
      
      const users = await User.find({ _id: { $in: onlineUserIds } });
      console.log('Found users in database:', users.length, 'users:', users.map(u => u.username));
      
      const onlineUsersArray = users.map(user => ({
        id: user._id.toString(),
        username: user.username,
        lastSeen: new Date().toISOString(),
      }));

      console.log('Broadcasting users:updated to ALL clients with', onlineUsersArray.length, 'users:', onlineUsersArray.map(u => u.username));
      // Broadcast to ALL connected clients
      io.emit('users:updated', onlineUsersArray);
    } catch (error) {
      console.error('User online error:', error);
    }
  });

  socket.on('disconnect', async () => {
    try {
      if (socket.userId) {
        console.log('User disconnecting:', socket.userId);
        onlineUsers.delete(socket.userId);

        // Get all remaining online users from database
        const onlineUserIds = Array.from(onlineUsers.keys());
        console.log('Remaining online user IDs after disconnect:', onlineUserIds);
        
        const users = await User.find({ _id: { $in: onlineUserIds } });
        const onlineUsersArray = users.map(user => ({
          id: user._id.toString(),
          username: user.username,
          lastSeen: new Date().toISOString(),
        }));

        console.log('Emitting users:updated after disconnect with', onlineUsersArray.length, 'users');
        io.emit('users:updated', onlineUsersArray);
      }
      console.log('User disconnected:', socket.id);
    } catch (error) {
      console.error('User disconnect error:', error);
    }
  });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
