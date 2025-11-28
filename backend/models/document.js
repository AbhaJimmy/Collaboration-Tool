const mongoose = require('mongoose');

const documentSchema = new mongoose.Schema({
  documentId: {
    type: String,
    required: true,
    unique: true
  },
  title: {
    type: String,
    required: true,
    default: 'Untitled Document'
  },
  content: {
    type: String,
    default: ''
  },
  owner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  collaborators: [{
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    role: {
      type: String,
      enum: ['editor', 'commenter', 'viewer'],
      default: 'viewer'
    },
    joinedAt: {
      type: Date,
      default: Date.now
    }
  }],
  isPublic: {
    type: Boolean,
    default: false
  },
  lastModified: {
    type: Date,
    default: Date.now
  },
  version: {
    type: Number,
    default: 1
  }
}, {
  timestamps: true
});

module.exports = mongoose.model('Document', documentSchema);
// class Document {
//   constructor(id, title, content = '', createdBy) {
//     this.id = id;
//     this.title = title;
//     this.content = content;
//     this.createdBy = createdBy;
//     this.createdAt = new Date();
//     this.updatedAt = new Date();
//     this.collaborators = [];
//   }

//   addCollaborator(userId) {
//     if (!this.collaborators.includes(userId)) {
//       this.collaborators.push(userId);
//     }
//   }

//   removeCollaborator(userId) {
//     this.collaborators = this.collaborators.filter(id => id !== userId);
//   }

//   updateContent(newContent) {
//     this.content = newContent;
//     this.updatedAt = new Date();
//   }

//   toJSON() {
//     return {
//       id: this.id,
//       title: this.title,
//       content: this.content,
//       createdBy: this.createdBy,
//       createdAt: this.createdAt,
//       updatedAt: this.updatedAt,
//       collaborators: this.collaborators
//     };
//   }
// }

// module.exports = Document;