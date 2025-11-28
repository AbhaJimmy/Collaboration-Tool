const mongoose = require('mongoose');

const commentSchema = new mongoose.Schema({
  documentId: {
    type: String,
    required: true
  },
  userId: {
    type: String,
    required: true
  },
  userName: {
    type: String,
    required: true
  },
  userAvatar: {
    type: String,
    default: ''
  },
  content: {
    type: String,
    required: true
  },
  position: {
    // For positioning comments in the document
    start: Number,
    end: Number
  },
  resolved: {
    type: Boolean,
    default: false
  },
  replies: [{
    userId: String,
    userName: String,
    content: String,
    createdAt: {
      type: Date,
      default: Date.now
    }
  }]
}, {
  timestamps: true
});

module.exports = mongoose.model('Comment', commentSchema);