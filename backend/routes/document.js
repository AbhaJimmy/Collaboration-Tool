const express = require('express');
const router = express.Router();
const Document = require('../models/document');
const Comment = require('../models/comment');
const User = require('../models/user');

// Get document by ID
router.get('/:documentId', async (req, res) => {
  try {
    const document = await Document.findOne({ documentId: req.params.documentId })
      .populate('owner collaborators.user');
    
    if (!document) {
      return res.status(404).json({ error: 'Document not found' });
    }

    const comments = await Comment.find({ documentId: req.params.documentId })
      .sort({ createdAt: -1 });

    res.json({
      document,
      comments
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Create new document
router.post('/', async (req, res) => {
  try {
    const { title, content, ownerId } = req.body;
    
    const document = new Document({
      documentId: generateDocumentId(),
      title,
      content,
      owner: ownerId
    });

    await document.save();
    res.status(201).json(document);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Update document title
router.put('/:documentId/title', async (req, res) => {
  try {
    const { title } = req.body;
    const document = await Document.findOneAndUpdate(
      { documentId: req.params.documentId },
      { title, lastModified: new Date() },
      { new: true }
    );

    if (!document) {
      return res.status(404).json({ error: 'Document not found' });
    }

    res.json(document);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Add comment
router.post('/:documentId/comments', async (req, res) => {
  try {
    const { userId, userName, content, position } = req.body;
    
    const comment = new Comment({
      documentId: req.params.documentId,
      userId,
      userName,
      content,
      position
    });

    await comment.save();
    res.status(201).json(comment);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get document comments
router.get('/:documentId/comments', async (req, res) => {
  try {
    const comments = await Comment.find({ documentId: req.params.documentId })
      .sort({ createdAt: -1 });
    
    res.json(comments);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Add collaborator
router.post('/:documentId/collaborators', async (req, res) => {
  try {
    const { userId, role } = req.body;
    
    const document = await Document.findOne({ documentId: req.params.documentId });
    
    if (!document) {
      return res.status(404).json({ error: 'Document not found' });
    }

    // Check if user is already a collaborator
    const existingCollaborator = document.collaborators.find(
      collab => collab.user.toString() === userId
    );

    if (!existingCollaborator) {
      document.collaborators.push({
        user: userId,
        role: role || 'viewer'
      });
      
      await document.save();
    }

    res.json(document);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

function generateDocumentId() {
  return 'doc-' + Math.random().toString(36).substr(2, 9);
}

module.exports = router;