const Document = require('../models/document');
const User = require('../models/user');

const connectedUsers = new Map(); // socketId -> user data
const documentRooms = new Map(); // documentId -> set of socketIds

function setupSocketHandlers(io) {
  io.on('connection', (socket) => {
    console.log('User connected:', socket.id);

    // Join document room
    socket.on('join-document', async (data) => {
      const { documentId, userId, userName } = data;
      
      try {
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
      } catch (error) {
        console.error('Error joining document:', error);
      }
    });

    // Handle text changes
    socket.on('text-change', async (data) => {
      const { documentId, content, userId, operations } = data;
      const user = connectedUsers.get(socket.id);

      if (user && user.documentId === documentId) {
        try {
          // Broadcast changes to other users in the room
          socket.to(documentId).emit('text-update', {
            content,
            operations,
            userId,
            userName: user.userName,
            timestamp: new Date()
          });

          // Update document in database (debounced in real implementation)
          await Document.findOneAndUpdate(
            { documentId },
            { 
              content,
              lastModified: new Date()
            }
          );

        } catch (error) {
          console.error('Error updating document:', error);
        }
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
    socket.on('new-comment', async (data) => {
      const { documentId, comment } = data;
      const user = connectedUsers.get(socket.id);

      if (user && user.documentId === documentId) {
        try {
          // Save comment to database
          const newComment = new Comment({
            documentId,
            userId: user.userId,
            userName: user.userName,
            content: comment.content,
            position: comment.position
          });

          await newComment.save();

          // Broadcast to all users in the document
          io.to(documentId).emit('comment-added', newComment);

        } catch (error) {
          console.error('Error saving comment:', error);
        }
      }
    });

    // Handle title changes
    socket.on('title-change', async (data) => {
      const { documentId, title } = data;
      const user = connectedUsers.get(socket.id);

      if (user && user.documentId === documentId) {
        try {
          await Document.findOneAndUpdate(
            { documentId },
            { title, lastModified: new Date() }
          );

          socket.to(documentId).emit('title-updated', {
            title,
            updatedBy: user.userName,
            timestamp: new Date()
          });

        } catch (error) {
          console.error('Error updating title:', error);
        }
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
}

module.exports = { setupSocketHandlers };