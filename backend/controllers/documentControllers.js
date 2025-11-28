class DocumentController {
  constructor() {
    this.documents = new Map();
  }

  createDocument(title = 'Untitled Document') {
    const id = this.generateId();
    const document = {
      id,
      title,
      content: '',
      createdAt: new Date(),
      updatedAt: new Date()
    };
    
    this.documents.set(id, document);
    return document;
  }

  getDocument(id) {
    return this.documents.get(id);
  }

  updateDocument(id, content) {
    const document = this.documents.get(id);
    if (document) {
      document.content = content;
      document.updatedAt = new Date();
      return document;
    }
    return null;
  }

  deleteDocument(id) {
    return this.documents.delete(id);
  }

  generateId() {
    return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
  }
}

module.exports = DocumentController;