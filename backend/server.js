const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const cors = require('cors');
const mongoose = require('mongoose');

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
  cors: {
    origin: "*", // Allow all origins for development
    methods: ["GET", "POST"]
  }
});

// Middleware
app.use(cors());
app.use(express.json());

// MongoDB connection (without deprecated options)
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/collabsync';

mongoose.connect(MONGODB_URI)
  .then(() => console.log('Connected to MongoDB'))
  .catch(err => console.error('MongoDB connection error:', err));

// Simple in-memory storage for development (replace with MongoDB models later)
const documents = new Map();
const comments = new Map();
const connectedUsers = new Map();
const documentRooms = new Map();

// Initialize sample document
documents.set('doc-123', {
  documentId: 'doc-123',
  title: 'Project Proposal Document',
  content: `<h1>Project Proposal: Q4 Marketing Initiative</h1>
<p>This document outlines the proposed marketing strategy for Q4 2023, focusing on customer acquisition and brand awareness.</p>
<h2>Executive Summary</h2>
<p>The Q4 initiative aims to increase market share by 15% through targeted digital campaigns and strategic partnerships. We anticipate a 25% growth in qualified leads and a 30% increase in brand recognition.</p>
<h2>Target Audience</h2>
<p>Our primary focus will be on professionals aged 25-45 in the technology sector, with secondary targeting towards small business owners in urban areas.</p>
<h2>Proposed Channels</h2>
<p>• Social Media Marketing (LinkedIn, Twitter)</p>
<p>• Content Marketing (Blog, Whitepapers)</p>
<p>• Email Campaigns</p>
<p>• Webinars and Virtual Events</p>`,
  owner: 'user-1',
  lastModified: new Date(),
  collaborators: [
    { userId: 'user-1', userName: 'John Smith', role: 'owner' },
    { userId: 'user-2', userName: 'Sarah Davis', role: 'editor' },
    { userId: 'user-3', userName: 'Mike Johnson', role: 'commenter' },
    { userId: 'user-4', userName: 'Emily Wilson', role: 'viewer' }
  ]
});

// Initialize sample comments
comments.set('doc-123', [
  {
    id: 'comment-1',
    documentId: 'doc-123',
    userId: 'user-2',
    userName: 'Sarah Davis',
    content: 'Should we also consider TikTok for reaching younger demographics? The engagement rates there have been impressive.',
    createdAt: new Date(Date.now() - 2 * 60 * 1000) // 2 minutes ago
  },
  {
    id: 'comment-2',
    documentId: 'doc-123',
    userId: 'user-3',
    userName: 'Mike Johnson',
    content: 'Great start! I suggest we add a section about budget allocation for each channel. Also, have we considered influencer partnerships?',
    createdAt: new Date(Date.now() - 5 * 60 * 1000) // 5 minutes ago
  },
  {
    id: 'comment-3',
    documentId: 'doc-123',
    userId: 'user-1',
    userName: 'John Smith',
    content: "Let's make sure we include KPIs for each channel so we can measure success effectively. Also, timeline for implementation?",
    createdAt: new Date(Date.now() - 10 * 60 * 1000) // 10 minutes ago
  }
]);

// REST API Routes
app.get('/api/documents/:documentId', (req, res) => {
  const document = documents.get(req.params.documentId);
  if (!document) {
    return res.status(404).json({ error: 'Document not found' });
  }

  const documentComments = comments.get(req.params.documentId) || [];
  
  res.json({
    document,
    comments: documentComments
  });
});

app.post('/api/documents', (req, res) => {
  const { title, content, ownerId } = req.body;
  const documentId = 'doc-' + Math.random().toString(36).substr(2, 9);
  
  const newDocument = {
    documentId,
    title: title || 'Untitled Document',
    content: content || '',
    owner: ownerId,
    lastModified: new Date(),
    collaborators: []
  };
  
  documents.set(documentId, newDocument);
  res.status(201).json(newDocument);
});

app.put('/api/documents/:documentId/title', (req, res) => {
  const document = documents.get(req.params.documentId);
  if (!document) {
    return res.status(404).json({ error: 'Document not found' });
  }

  document.title = req.body.title;
  document.lastModified = new Date();
  
  res.json(document);
});

app.post('/api/documents/:documentId/comments', (req, res) => {
  const { userId, userName, content } = req.body;
  
  if (!comments.has(req.params.documentId)) {
    comments.set(req.params.documentId, []);
  }
  
  const newComment = {
    id: 'comment-' + Math.random().toString(36).substr(2, 9),
    documentId: req.params.documentId,
    userId,
    userName,
    content,
    createdAt: new Date()
  };
  
  comments.get(req.params.documentId).unshift(newComment);
  res.status(201).json(newComment);
});

app.get('/api/documents/:documentId/comments', (req, res) => {
  const documentComments = comments.get(req.params.documentId) || [];
  res.json(documentComments);
});

// Socket.io Handlers
io.on('connection', (socket) => {
  console.log('User connected:', socket.id);

  // Join document room
  socket.on('join-document', (data) => {
    const { documentId, userId, userName } = data;
    
    // Add user to document room
    socket.join(documentId);
    
    // Track connected users
    connectedUsers.set(socket.id, { userId, userName, documentId });
    
    // Add to document rooms tracking
    if (!documentRooms.has(documentId)) {
      documentRooms.set(documentId, new Set());
    }
    documentRooms.get(documentId).add(socket.id);

    // Notify others about new user
    socket.to(documentId).emit('user-joined', {
      userId,
      userName,
      socketId: socket.id,
      timestamp: new Date()
    });

    // Send current collaborators to the new user
    const collaborators = Array.from(documentRooms.get(documentId))
      .map(socketId => connectedUsers.get(socketId))
      .filter(user => user && user.userId !== userId);

    socket.emit('current-collaborators', collaborators);

    console.log(`User ${userName} joined document ${documentId}`);
  });

  // Handle text changes
  socket.on('text-change', (data) => {
    const { documentId, content, userId } = data;
    const user = connectedUsers.get(socket.id);

    if (user && user.documentId === documentId) {
      // Update document content
      const document = documents.get(documentId);
      if (document) {
        document.content = content;
        document.lastModified = new Date();
      }

      // Broadcast changes to other users in the room
      socket.to(documentId).emit('text-update', {
        content,
        userId,
        userName: user.userName,
        timestamp: new Date()
      });

      console.log(`Document ${documentId} updated by ${user.userName}`);
    }
  });

  // Handle cursor movement
  socket.on('cursor-move', (data) => {
    const { documentId, position, selection } = data;
    const user = connectedUsers.get(socket.id);

    if (user && user.documentId === documentId) {
      socket.to(documentId).emit('user-cursor-move', {
        userId: user.userId,
        userName: user.userName,
        socketId: socket.id,
        position,
        selection,
        timestamp: new Date()
      });
    }
  });

  // Handle typing indicator
  socket.on('typing-start', (data) => {
    const { documentId } = data;
    const user = connectedUsers.get(socket.id);

    if (user && user.documentId === documentId) {
      socket.to(documentId).emit('user-typing-start', {
        userId: user.userId,
        userName: user.userName
      });
    }
  });

  socket.on('typing-stop', (data) => {
    const { documentId } = data;
    const user = connectedUsers.get(socket.id);

    if (user && user.documentId === documentId) {
      socket.to(documentId).emit('user-typing-stop', {
        userId: user.userId,
        userName: user.userName
      });
    }
  });

  // Handle new comments
  socket.on('new-comment', (data) => {
    const { documentId, comment } = data;
    const user = connectedUsers.get(socket.id);

    if (user && user.documentId === documentId) {
      // Add comment to storage
      if (!comments.has(documentId)) {
        comments.set(documentId, []);
      }
      
      const newComment = {
        id: 'comment-' + Math.random().toString(36).substr(2, 9),
        documentId,
        userId: user.userId,
        userName: user.userName,
        content: comment.content,
        createdAt: new Date()
      };
      
      comments.get(documentId).unshift(newComment);

      // Broadcast to all users in the document
      io.to(documentId).emit('comment-added', newComment);

      console.log(`New comment added by ${user.userName} in document ${documentId}`);
    }
  });

  // Handle title changes
  socket.on('title-change', (data) => {
    const { documentId, title } = data;
    const user = connectedUsers.get(socket.id);

    if (user && user.documentId === documentId) {
      const document = documents.get(documentId);
      if (document) {
        document.title = title;
        document.lastModified = new Date();
      }

      socket.to(documentId).emit('title-updated', {
        title,
        updatedBy: user.userName,
        timestamp: new Date()
      });

      console.log(`Document title updated to "${title}" by ${user.userName}`);
    }
  });

  // Handle disconnect
  socket.on('disconnect', () => {
    const user = connectedUsers.get(socket.id);
    
    if (user) {
      const { documentId, userId, userName } = user;
      
      // Remove from tracking
      connectedUsers.delete(socket.id);
      
      if (documentRooms.has(documentId)) {
        documentRooms.get(documentId).delete(socket.id);
      }

      // Notify others about user leaving
      socket.to(documentId).emit('user-left', {
        userId,
        userName,
        timestamp: new Date()
      });

      console.log(`User ${userName} left document ${documentId}`);
    }
  });
});

// Basic health check
app.get('/health', (req, res) => {
  res.json({ 
    status: 'OK', 
    message: 'CollabSync Backend is running',
    connectedUsers: connectedUsers.size,
    activeDocuments: documentRooms.size
  });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Health check: http://localhost:${PORT}/health`);
});
// const express = require('express');
// const http = require('http');
// const socketIo = require('socket.io');
// const cors = require('cors');
// const mongoose = require('mongoose');

// const documentRoutes = require('./routes/documents');
// const { setupSocketHandlers } = require('./utils/socketHandlers');

// const app = express();
// const server = http.createServer(app);
// const io = socketIo(server, {
//   cors: {
//     origin: "http://localhost:3000", // Update with your frontend URL
//     methods: ["GET", "POST"]
//   }
// });

// // Middleware
// app.use(cors());
// app.use(express.json());

// // Routes
// app.use('/api/documents', documentRoutes);

// // MongoDB connection
// const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/collabsync';
// mongoose.connect(MONGODB_URI, {
//   useNewUrlParser: true,
//   useUnifiedTopology: true,
// });

// mongoose.connection.on('connected', () => {
//   console.log('Connected to MongoDB');
// });

// // Socket.io setup
// setupSocketHandlers(io);

// // Basic health check
// app.get('/health', (req, res) => {
//   res.json({ status: 'OK', message: 'CollabSync Backend is running' });
// });

// const PORT = process.env.PORT || 5000;
// server.listen(PORT, () => {
//   console.log(`Server running on port ${PORT}`);
// });
// const express = require('express');
// const http = require('http');
// const socketIo = require('socket.io');
// const cors = require('cors');
// require('dotenv').config();

// // Initialize Express app
// const app = express();
// const PORT = process.env.PORT || 5000;

// // Create HTTP server using Express app
// const server = http.createServer(app);

// // Initialize Socket.io with CORS configuration
// const io = socketIo(server, {
//   cors: {
//     origin: "http://localhost:3000", // Your frontend URL
//     methods: ["GET", "POST"],
//     credentials: true
//   }
// });

// // Middleware Configuration
// app.use(cors({
//   origin: "http://localhost:3000", // Frontend URL
//   credentials: true
// }));

// // JSON parsing middleware - allows reading JSON from request bodies
// app.use(express.json());

// // URL-encoded data parsing (for form data)
// app.use(express.urlencoded({ extended: true }));

// // Basic health check route
// app.get('/api/health', (req, res) => {
//   res.json({ 
//     status: 'Server is running!', 
//     timestamp: new Date().toISOString() 
//   });
// });

// // Socket.io Connection Handling
// io.on('connection', (socket) => {
//   console.log('🔌 New client connected:', socket.id);

//   // Handle joining a document room
//   socket.on('join-document', (documentId) => {
//     socket.join(documentId);
//     console.log(`User ${socket.id} joined document ${documentId}`);
    
//     // Notify others in the room
//     socket.to(documentId).emit('user-joined', {
//       userId: socket.id,
//       message: 'A new user joined the document'
//     });
//   });

//   // Handle real-time text changes
//   socket.on('text-change', (data) => {
//     const { documentId, content, userId } = data;
//     console.log(`Text change in document ${documentId} by user ${userId}`);
    
//     // Broadcast to all other users in the document room
//     socket.to(documentId).emit('text-update', {
//       content,
//       userId,
//       timestamp: new Date().toISOString()
//     });
//   });

//   // Handle cursor position updates
//   socket.on('cursor-move', (data) => {
//     const { documentId, position, userId } = data;
    
//     socket.to(documentId).emit('cursor-update', {
//       userId,
//       position,
//       timestamp: new Date().toISOString()
//     });
//   });

//   // Handle typing indicators
//   socket.on('user-typing', (data) => {
//     const { documentId, isTyping, userId } = data;
    
//     socket.to(documentId).emit('typing-indicator', {
//       userId,
//       isTyping,
//       username: `User-${userId.slice(0, 4)}`
//     });
//   });

//   // Handle disconnection
//   socket.on('disconnect', () => {
//     console.log('Client disconnected:', socket.id);
//   });
// });

// // API Routes
// app.get('/api/documents', (req, res) => {
//   res.json({ message: 'List of documents endpoint' });
// });

// app.post('/api/documents', (req, res) => {
//   const { title, content } = req.body;
//   res.json({ 
//     message: 'Document created successfully',
//     document: { title, content, id: Date.now() }
//   });
// });

// // Error handling middleware
// app.use((err, req, res, next) => {
//   console.error(err.stack);
//   res.status(500).json({ error: 'Something went wrong!' });
// });

// // 404 handler for undefined routes
// app.use('*', (req, res) => {
//   res.status(404).json({ error: 'Route not found' });
// });

// // Function to start server with port fallback
// function startServer(port) {
//   server.listen(port, () => {
//     console.log(`Server running on port ${port}`);
//     console.log(`Health check: http://localhost:${port}/api/health`);
//     console.log(`Socket.io ready for real-time connections`);
//   }).on('error', (err) => {
//     if (err.code === 'EADDRINUSE') {
//       console.log(`Port ${port} is busy, trying ${port + 1}...`);
//       startServer(port + 1);
//     } else {
//       console.error('Server error:', err);
//     }
//   });
// }

// // Graceful shutdown
// process.on('SIGINT', () => {
//   console.log('\nShutting down server');
//   server.close(() => {
//     console.log('Server closed');
//     process.exit(0);
//   });
// });

// // Start the server (ONCE!)
// startServer(PORT);

// module.exports = { app, io, server };

// new code for this entire file
// const express = require('express');
// const http = require('http');
// const socketIo = require('socket.io');
// const cors = require('cors');
// const path = require('path');
// require('dotenv').config();

// const app = express();
// const server = http.createServer(app);
// const io = socketIo(server, {
//   cors: {
//     origin: process.env.CLIENT_URL || "http://localhost:3000",
//     methods: ["GET", "POST"]
//   }
// });
// // const path = require("path");

// app.use(express.static(path.join(__dirname, "../frontend")));

// app.get("/", (req, res) => {
//   res.sendFile(path.join(__dirname, "../frontend/index.html"));
// });


// // Middleware
// app.use(cors());
// app.use(express.json());
// app.use(express.static(path.join(__dirname, '../frontend')));

// // Store active documents and users
// const documents = new Map();
// const users = new Map();

// // Routes
// app.use('/api', require('./routes'));

// // Socket.io for real-time collaboration
// io.on('connection', (socket) => {
//   console.log('User connected:', socket.id);

//   socket.on('join-document', (documentId, username) => {
//     socket.join(documentId);
    
//     if (!documents.has(documentId)) {
//       documents.set(documentId, {
//         content: '',
//         users: new Set()
//       });
//     }
    
//     const document = documents.get(documentId);
//     document.users.add(socket.id);
//     users.set(socket.id, { username, documentId });
    
//     // Send current document content to the new user
//     socket.emit('document-content', document.content);
    
//     // Notify other users about new user
//     socket.to(documentId).emit('user-joined', username);
    
//     // Update user list
//     const userList = Array.from(document.users).map(userId => users.get(userId).username);
//     io.to(documentId).emit('users-updated', userList);
    
//     console.log(`${username} joined document ${documentId}`);
//   });

//   socket.on('text-change', (documentId, changes) => {
//     const document = documents.get(documentId);
//     if (document) {
//       // Apply changes to document content
//       document.content = applyChanges(document.content, changes);
      
//       // Broadcast changes to other users in the same document
//       socket.to(documentId).emit('text-update', changes);
//     }
//   });

//   socket.on('cursor-position', (documentId, position, username) => {
//     socket.to(documentId).emit('cursor-update', socket.id, position, username);
//   });

//   socket.on('disconnect', () => {
//     const user = users.get(socket.id);
//     if (user) {
//       const document = documents.get(user.documentId);
//       if (document) {
//         document.users.delete(socket.id);
        
//         // Notify other users
//         socket.to(user.documentId).emit('user-left', user.username);
        
//         // Update user list
//         const userList = Array.from(document.users).map(userId => users.get(userId).username);
//         io.to(user.documentId).emit('users-updated', userList);
        
//         // Remove document if no users
//         if (document.users.size === 0) {
//           documents.delete(user.documentId);
//         }
//       }
//       users.delete(socket.id);
//     }
//     console.log('User disconnected:', socket.id);
//   });
// });

// // Helper function to apply text changes
// function applyChanges(content, changes) {
//   // Simple implementation - in production, use operational transforms
//   if (changes.type === 'insert') {
//     return content.slice(0, changes.position) + changes.text + content.slice(changes.position);
//   } else if (changes.type === 'delete') {
//     return content.slice(0, changes.position) + content.slice(changes.position + changes.length);
//   }
//   return content;
// }

// const PORT = process.env.PORT || 3000;
// server.listen(PORT, () => {
//   console.log(`Server running on port ${PORT}`);
// });

//NEW CODE 2
// const express = require('express');
// const http = require('http');
// const socketIo = require('socket.io');
// const cors = require('cors');
// const path = require('path');
// require('dotenv').config();

// const app = express();
// const server = http.createServer(app);

// const io = socketIo(server, {
//   cors: {
//     origin: "http://localhost:3000",
//     methods: ["GET", "POST"]
//   }
// });

// // ✅ MIDDLEWARE FIRST
// app.use(cors());
// app.use(express.json());

// // ✅ SERVE FRONTEND PROPERLY — ONLY ONCE!
// app.use(express.static(path.join(__dirname, "../frontend")));

// app.get("/", (req, res) => {
//   res.sendFile(path.join(__dirname, "../frontend/index.html"));
// });

// // Store active documents and users
// const documents = new Map();
// const users = new Map();

// // Routes
// app.use('/api', require('./routes'));

// // Socket.io for real-time collaboration
// io.on('connection', (socket) => {
//   console.log('User connected:', socket.id);

//   socket.on('join-document', (documentId, username) => {
//     socket.join(documentId);

//     if (!documents.has(documentId)) {
//       documents.set(documentId, {
//         content: '',
//         users: new Set()
//       });
//     }

//     const document = documents.get(documentId);
//     document.users.add(socket.id);
//     users.set(socket.id, { username, documentId });

//     socket.emit('document-content', document.content);
//     socket.to(documentId).emit('user-joined', username);

//     const userList = Array.from(document.users).map(userId => users.get(userId).username);
//     io.to(documentId).emit('users-updated', userList);
//   });

//   socket.on('text-change', (documentId, changes) => {
//     const document = documents.get(documentId);
//     if (document) {
//       document.content = applyChanges(document.content, changes);
//       socket.to(documentId).emit('text-update', changes);
//     }
//   });

//   socket.on('cursor-position', (documentId, position, username) => {
//     socket.to(documentId).emit('cursor-update', socket.id, position, username);
//   });

//   socket.on('disconnect', () => {
//     const user = users.get(socket.id);
//     if (user) {
//       const document = documents.get(user.documentId);
//       if (document) {
//         document.users.delete(socket.id);

//         socket.to(user.documentId).emit('user-left', user.username);

//         const userList = Array.from(document.users).map(userId => users.get(userId).username);
//         io.to(user.documentId).emit('users-updated', userList);

//         if (document.users.size === 0) {
//           documents.delete(user.documentId);
//         }
//       }
//       users.delete(socket.id);
//     }

//     console.log('User disconnected:', socket.id);
//   });
// });

// function applyChanges(content, changes) {
//   if (changes.type === 'insert') {
//     return content.slice(0, changes.position) + changes.text + content.slice(changes.position);
//   } else if (changes.type === 'delete') {
//     return content.slice(0, changes.position) + content.slice(changes.position + changes.length);
//   }
//   return content;
// }

// const PORT = process.env.PORT || 3000;
// server.listen(PORT, () => {
//   console.log(`Server running on port ${PORT}`);
// });


// NEW CODE FOR package.json
// {
//   "name": "collaboration-tool-backend",
//   "version": "1.0.0",
//   "description": "Real-time collaboration tool backend",
//   "main": "server.js",
//   "scripts": {
//     "start": "node server.js",
//     "dev": "nodemon server.js"
//   },
//   "dependencies": {
//     "express": "^4.18.2",
//     "socket.io": "^4.7.2",
//     "cors": "^2.8.5",
//     "dotenv": "^16.3.1"
//   },
//   "devDependencies": {
//     "nodemon": "^3.0.1"
//   },
//   "keywords": ["real-time", "collaboration", "socket.io"],
//   "author": "Your Name",
//   "license": "MIT"
// }

// OLD CODE FOR package.json
// {
//   "name": "backend",
//   "version": "1.0.0",
//   "description": "Document editor for collaboration",
//   "main": "index.js",
//   "scripts": {
//     "test": "echo \"Error: no test specified\" && exit 1",
//     "start": "node server.js",
//     "dev": "node server.js"
//   },
//   "author": "Abha",
//   "license": "ISC",
//   "dependencies": {
//     "dotenv": "^17.2.2",
//     "express.js": "^1.0.0",
//     "jsonwebtoken": "^9.0.2",
//     "mongoose": "^8.18.2",
//     "nodemon": "^3.1.4",
//     "socket.io": "^4.8.1"
//   },
//   "devDependencies": {
//     "cors": "^2.8.5"
//   }
// }