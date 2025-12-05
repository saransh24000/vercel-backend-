const mongoose = require('mongoose');

const channelSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
  },
  isPrivate: {
    type: Boolean,
    default: false,
  },
  memberCount: {
    type: Number,
    default: 0,
  },
  members: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  }],
}, {
  timestamps: true,
});

// Create unique index on name
channelSchema.index({ name: 1 }, { unique: true });

module.exports = mongoose.model('Channel', channelSchema);

