const express = require('express');
const router = express.Router();

// Get document by ID
router.get('/documents/:id', (req, res) => {
  const documentId = req.params.id;
  // In a real application, you would fetch from database
  res.json({
    id: documentId,
    content: '',
    createdAt: new Date().toISOString()
  });
});

// Create new document
router.post('/documents', (req, res) => {
  const { title } = req.body;
  const documentId = generateDocumentId();
  
  // In a real application, you would save to database
  res.json({
    id: documentId,
    title: title || 'Untitled Document',
    createdAt: new Date().toISOString()
  });
});

// Save document
router.put('/documents/:id', (req, res) => {
  const documentId = req.params.id;
  const { content } = req.body;
  
  // In a real application, you would save to database
  console.log(`Saving document ${documentId}`);
  
  res.json({
    success: true,
    message: 'Document saved successfully'
  });
});

function generateDocumentId() {
  return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
}

module.exports = router;