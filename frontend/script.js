// DOM Elements
const editor = document.querySelector(".editor-content");
const presenceCursors = document.querySelectorAll(".presence-cursor");
const typingIndicator = document.querySelector(".typing-indicator");
const commentField = document.querySelector(".comment-field");
const commentBtn = document.querySelector(".comment-btn");
const docTitleInput = document.querySelector(".document-title");
const commentsList = document.querySelector(".comments-list");
const collaboratorsList = document.querySelector(".collaborators-list");

// Socket.io connection
const socket = io("http://localhost:5000");

// Current document ID and user
const CURRENT_DOCUMENT_ID = "doc-123";
const CURRENT_USER = {
  id: "user-" + Math.random().toString(36).substr(2, 9),
  name: getRandomName() // Generate random name for demo
};

let isTyping = false;
let typingTimeout;
const connectedUsers = new Map(); // Track connected users

// Random names for demo
function getRandomName() {
  const names = ["Alex Taylor", "Jordan Smith", "Casey Johnson", "Riley Brown", "Morgan Wilson"];
  return names[Math.floor(Math.random() * names.length)];
}

// Initialize collaboration
function initializeCollaboration() {
  socket.emit("join-document", {
    documentId: CURRENT_DOCUMENT_ID,
    userId: CURRENT_USER.id,
    userName: CURRENT_USER.name
  });

  // Add current user to collaborators list
  addCollaboratorToUI({
    userId: CURRENT_USER.id,
    userName: CURRENT_USER.name,
    role: 'editor'
  });

  loadDocumentData();
}

// Socket event handlers
socket.on("connect", () => {
  console.log("Connected to server:", socket.id);
  showNotification("Connected to collaboration server");
  initializeCollaboration();
});

socket.on("disconnect", () => {
  showNotification("Disconnected from server");
});

socket.on("text-update", (data) => {
  // Apply remote changes to editor (if not from current user)
  if (data.userId !== CURRENT_USER.id) {
    const currentSelection = window.getSelection();
    const currentRange = currentSelection.rangeCount > 0 ? currentSelection.getRangeAt(0) : null;
    
    editor.innerHTML = data.content;
    highlightRemoteEdit(data.userName);
    
    // Restore cursor position if possible
    if (currentRange) {
      currentSelection.removeAllRanges();
      currentSelection.addRange(currentRange);
    }
  }
});

socket.on("user-joined", (data) => {
  console.log("User joined:", data.userName);
  showNotification(`🎉 ${data.userName} joined the document`);
  addCollaboratorToUI(data);
  connectedUsers.set(data.userId, data);
});

socket.on("user-left", (data) => {
  console.log("User left:", data.userName);
  showNotification(`👋 ${data.userName} left the document`);
  removeCollaboratorFromUI(data.userId);
  connectedUsers.delete(data.userId);
});

socket.on("current-collaborators", (collaborators) => {
  console.log("Current collaborators:", collaborators);
  collaborators.forEach(collab => {
    if (collab.userId !== CURRENT_USER.id) {
      addCollaboratorToUI(collab);
      connectedUsers.set(collab.userId, collab);
    }
  });
});

socket.on("user-cursor-move", (data) => {
  updateRemoteCursor(data);
});

socket.on("user-typing-start", (data) => {
  showTypingIndicator(data.userName);
});

socket.on("user-typing-stop", (data) => {
  hideTypingIndicator(data.userName);
});

socket.on("comment-added", (comment) => {
  addCommentToDOM(comment);
  saveComments();
});

socket.on("title-updated", (data) => {
  docTitleInput.value = data.title;
  updateDocumentHeader(data.title);
  showNotification(`📝 Title updated by ${data.updatedBy}`);
});

// Editor event handlers
editor.addEventListener("input", (e) => {
  const content = editor.innerHTML;
  
  // Send changes to server
  socket.emit("text-change", {
    documentId: CURRENT_DOCUMENT_ID,
    content: content,
    userId: CURRENT_USER.id
  });

  // Handle typing indicator
  if (!isTyping) {
    isTyping = true;
    socket.emit("typing-start", { documentId: CURRENT_DOCUMENT_ID });
  }
  
  clearTimeout(typingTimeout);
  typingTimeout = setTimeout(() => {
    isTyping = false;
    socket.emit("typing-stop", { documentId: CURRENT_DOCUMENT_ID });
  }, 1000);

  saveToLocalStorage('documentContent', content);
});

// Track cursor movement
editor.addEventListener("click", (e) => {
  updateCursorPosition();
});

editor.addEventListener("keyup", (e) => {
  updateCursorPosition();
});

function updateCursorPosition() {
  const position = getCaretPosition();
  socket.emit("cursor-move", {
    documentId: CURRENT_DOCUMENT_ID,
    position: position,
    selection: window.getSelection().toString()
  });
}

// Document title handling
docTitleInput.addEventListener("input", (e) => {
  socket.emit("title-change", {
    documentId: CURRENT_DOCUMENT_ID,
    title: e.target.value
  });
  saveToLocalStorage('documentTitle', e.target.value);
});

// Comment handling
commentBtn.addEventListener("click", () => {
  const commentText = commentField.value.trim();
  if (commentText) {
    socket.emit("new-comment", {
      documentId: CURRENT_DOCUMENT_ID,
      comment: {
        content: commentText
      }
    });
    commentField.value = "";
  }
});

commentField.addEventListener("keypress", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    commentBtn.click();
  }
});

// Formatting shortcuts
editor.addEventListener("keydown", (e) => {
  // Bold - Ctrl+B
  if (e.ctrlKey && e.key === "b") {
    e.preventDefault();
    document.execCommand("bold", false, null);
  }

  // Italic - Ctrl+I
  if (e.ctrlKey && e.key === "i") {
    e.preventDefault();
    document.execCommand("italic", false, null);
  }

  // Underline - Ctrl+U
  if (e.ctrlKey && e.key === "u") {
    e.preventDefault();
    document.execCommand("underline", false, null);
  }
});

// Helper functions
function loadDocumentData() {
  // Load from localStorage first for immediate display
  const savedContent = localStorage.getItem('documentContent');
  const savedTitle = localStorage.getItem('documentTitle');
  const savedComments = localStorage.getItem('documentComments');
  
  if (savedContent) editor.innerHTML = savedContent;
  if (savedTitle) docTitleInput.value = savedTitle;
  if (savedComments) loadCommentsFromStorage(JSON.parse(savedComments));
  
  // Then load from server
  fetch(`http://localhost:5000/api/documents/${CURRENT_DOCUMENT_ID}`)
    .then(response => {
      if (!response.ok) throw new Error('Network response was not ok');
      return response.json();
    })
    .then(data => {
      if (data.document) {
        // Only update if server has newer content
        if (data.document.content && data.document.content !== editor.innerHTML) {
          editor.innerHTML = data.document.content;
        }
        if (data.document.title && data.document.title !== docTitleInput.value) {
          docTitleInput.value = data.document.title;
        }
        
        // Load collaborators from server
        if (data.document.collaborators) {
          data.document.collaborators.forEach(collab => {
            if (collab.userId !== CURRENT_USER.id) {
              addCollaboratorToUI(collab);
            }
          });
        }
        
        // Load comments from server
        if (data.comments && data.comments.length > 0) {
          commentsList.innerHTML = '';
          data.comments.forEach(comment => addCommentToDOM(comment));
          saveComments();
        }
      }
    })
    .catch(error => {
      console.error('Error loading document from server:', error);
      // Continue with local storage data
    });
}

function addCommentToDOM(comment) {
  const commentEl = document.createElement('div');
  commentEl.className = 'comment';
  commentEl.innerHTML = `
    <div class="comment-header">
      <div class="comment-avatar">${getInitials(comment.userName)}</div>
      <div class="comment-author">${comment.userName}</div>
      <div class="comment-time">${formatTime(comment.createdAt)}</div>
    </div>
    <div class="comment-text">${comment.content}</div>
  `;
  commentsList.prepend(commentEl);
}

function addCollaboratorToUI(userData) {
  const existingCollaborator = document.querySelector(`[data-user-id="${userData.userId}"]`);
  
  if (!existingCollaborator) {
    const collaboratorEl = document.createElement('li');
    collaboratorEl.className = 'collaborator';
    collaboratorEl.setAttribute('data-user-id', userData.userId);
    collaboratorEl.innerHTML = `
      <div class="user-avatar">
        ${getInitials(userData.userName)}
        <div class="online-status"></div>
      </div>
      <div class="user-info">
        <div class="user-name">${userData.userName}</div>
        <div class="user-role">${userData.role || 'Editor'}</div>
      </div>
    `;
    collaboratorsList.appendChild(collaboratorEl);
    
    // Add presence cursor
    addPresenceCursor(userData);
  }
}

function removeCollaboratorFromUI(userId) {
  const collaborator = document.querySelector(`[data-user-id="${userId}"]`);
  if (collaborator) {
    collaborator.remove();
  }
  
  // Remove presence cursor
  const cursor = document.querySelector(`[data-cursor-user="${userId}"]`);
  if (cursor) {
    cursor.remove();
  }
}

function addPresenceCursor(userData) {
  const cursorEl = document.createElement('div');
  cursorEl.className = 'presence-cursor';
  cursorEl.setAttribute('data-cursor-user', userData.userId);
  cursorEl.setAttribute('title', `${userData.userName}'s cursor`);
  cursorEl.style.cssText = `
    position: absolute;
    width: 2px;
    height: 20px;
    background: #ea4335;
    pointer-events: none;
    z-index: 10;
    transition: left 0.1s ease, top 0.1s ease;
  `;
  
  document.querySelector('.editor').appendChild(cursorEl);
}

function updateRemoteCursor(data) {
  const cursor = document.querySelector(`[data-cursor-user="${data.userId}"]`);
  if (cursor) {
    // Simplified cursor positioning - in real app you'd calculate exact position
    const randomLeft = 50 + (Math.random() * 500);
    const randomTop = 100 + (Math.random() * 300);
    cursor.style.left = `${randomLeft}px`;
    cursor.style.top = `${randomTop}px`;
    cursor.style.display = 'block';
    
    // Hide cursor after 2 seconds of inactivity
    clearTimeout(cursor.timeout);
    cursor.timeout = setTimeout(() => {
      cursor.style.display = 'none';
    }, 2000);
  }
}

function showTypingIndicator(userName) {
  typingIndicator.style.display = 'flex';
  typingIndicator.innerHTML = `
    <div class="typing-dots">
      <div class="typing-dot"></div>
      <div class="typing-dot"></div>
      <div class="typing-dot"></div>
    </div>
    ${userName} is typing...
  `;
  
  // Auto-hide after 3 seconds
  clearTimeout(typingIndicator.timeout);
  typingIndicator.timeout = setTimeout(() => {
    hideTypingIndicator(userName);
  }, 3000);
}

function hideTypingIndicator(userName) {
  typingIndicator.style.display = 'none';
}

function highlightRemoteEdit(userName) {
  // Visual feedback for remote edits
  editor.style.backgroundColor = 'rgba(66, 133, 244, 0.1)';
  setTimeout(() => {
    editor.style.backgroundColor = '';
  }, 500);
}

function getCaretPosition() {
  // Simplified caret position
  return window.getSelection().anchorOffset || 0;
}

function formatTime(timestamp) {
  const date = new Date(timestamp);
  const now = new Date();
  const diffMs = now - date;
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins} minute${diffMins > 1 ? 's' : ''} ago`;
  if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`;
  return date.toLocaleDateString();
}

function getInitials(name) {
  return name.split(' ').map(n => n[0]).join('').toUpperCase();
}

function showNotification(message) {
  // Create notification container if it doesn't exist
  let notificationContainer = document.querySelector('.notification-container');
  if (!notificationContainer) {
    notificationContainer = document.createElement('div');
    notificationContainer.className = 'notification-container';
    notificationContainer.style.cssText = `
      position: fixed;
      top: 20px;
      right: 20px;
      z-index: 10000;
      display: flex;
      flex-direction: column;
      gap: 10px;
    `;
    document.body.appendChild(notificationContainer);
  }
  
  const notification = document.createElement('div');
  notification.className = 'notification';
  notification.style.cssText = `
    background: #4285f4;
    color: white;
    padding: 12px 16px;
    border-radius: 8px;
    box-shadow: 0 4px 12px rgba(0,0,0,0.15);
    font-size: 14px;
    max-width: 300px;
    word-wrap: break-word;
    animation: slideIn 0.3s ease;
    border-left: 4px solid #34a853;
  `;
  
  notification.textContent = message;
  notificationContainer.appendChild(notification);
  
  // Auto-remove after 4 seconds
  setTimeout(() => {
    notification.style.animation = 'slideOut 0.3s ease';
    setTimeout(() => {
      if (notification.parentNode) {
        notification.parentNode.removeChild(notification);
      }
    }, 300);
  }, 4000);
}

function updateDocumentHeader(title) {
  const docTitle = document.querySelector('.document-meta h1');
  if (docTitle) {
    docTitle.textContent = title;
  }
}

// Local storage functions
function saveToLocalStorage(key, value) {
  localStorage.setItem(key, value);
}

function saveComments() {
  const comments = [];
  document.querySelectorAll('.comment').forEach(commentEl => {
    const author = commentEl.querySelector('.comment-author').textContent;
    const text = commentEl.querySelector('.comment-text').textContent;
    const time = commentEl.querySelector('.comment-time').textContent;
    comments.push({ author, text, time });
  });
  localStorage.setItem('documentComments', JSON.stringify(comments));
}

function loadCommentsFromStorage(savedComments) {
  commentsList.innerHTML = '';
  savedComments.forEach(comment => {
    const commentEl = document.createElement('div');
    commentEl.className = 'comment';
    commentEl.innerHTML = `
      <div class="comment-header">
        <div class="comment-avatar">${getInitials(comment.author)}</div>
        <div class="comment-author">${comment.author}</div>
        <div class="comment-time">${comment.time}</div>
      </div>
      <div class="comment-text">${comment.text}</div>
    `;
    commentsList.appendChild(commentEl);
  });
}

// Add CSS animations for notifications
const style = document.createElement('style');
style.textContent = `
  @keyframes slideIn {
    from {
      transform: translateX(100%);
      opacity: 0;
    }
    to {
      transform: translateX(0);
      opacity: 1;
    }
  }
  
  @keyframes slideOut {
    from {
      transform: translateX(0);
      opacity: 1;
    }
    to {
      transform: translateX(100%);
      opacity: 0;
    }
  }
`;
document.head.appendChild(style);

// Initialize
document.addEventListener("DOMContentLoaded", () => {
  editor.focus();
  
  // Show welcome message
  setTimeout(() => {
    showNotification(`Welcome ${CURRENT_USER.name}! Start collaborating in real-time.`);
  }, 1000);
});
// // DOM Elements
// const editor = document.querySelector(".editor-content");
// const presenceCursors = document.querySelectorAll(".presence-cursor");
// const typingIndicator = document.querySelector(".typing-indicator");
// const commentField = document.querySelector(".comment-field");
// const commentBtn = document.querySelector(".comment-btn");
// const docTitleInput = document.querySelector(".document-title");
// const commentsList = document.querySelector(".comments-list");

// // Socket.io connection - use the correct CDN in your HTML
// const socket = io("http://localhost:5000");

// // Current document ID and user
// const CURRENT_DOCUMENT_ID = "doc-123";
// const CURRENT_USER = {
//   id: "user-" + Math.random().toString(36).substr(2, 9),
//   name: "You" // This would be dynamic in a real app
// };

// let isTyping = false;
// let typingTimeout;

// // Initialize collaboration
// function initializeCollaboration() {
//   socket.emit("join-document", {
//     documentId: CURRENT_DOCUMENT_ID,
//     userId: CURRENT_USER.id,
//     userName: CURRENT_USER.name
//   });

//   loadDocumentData();
// }

// // Socket event handlers
// socket.on("connect", () => {
//   console.log("Connected to server:", socket.id);
//   initializeCollaboration();
// });

// socket.on("text-update", (data) => {
//   // Apply remote changes to editor (if not from current user)
//   if (data.userId !== CURRENT_USER.id) {
//     editor.innerHTML = data.content;
//     highlightRemoteEdit(data.userName);
//   }
// });

// socket.on("user-joined", (data) => {
//   console.log("User joined:", data.userName);
//   showNotification(`${data.userName} joined the document`);
//   addCollaboratorToUI(data);
// });

// socket.on("user-left", (data) => {
//   console.log("User left:", data.userName);
//   showNotification(`${data.userName} left the document`);
//   removeCollaboratorFromUI(data.userId);
// });

// socket.on("user-cursor-move", (data) => {
//   updateRemoteCursor(data);
// });

// socket.on("user-typing-start", (data) => {
//   showTypingIndicator(data.userName);
// });

// socket.on("user-typing-stop", (data) => {
//   hideTypingIndicator(data.userName);
// });

// socket.on("comment-added", (comment) => {
//   addCommentToDOM(comment);
//   saveComments();
// });

// socket.on("title-updated", (data) => {
//   docTitleInput.value = data.title;
//   updateDocumentHeader(data.title);
//   showNotification(`Title updated by ${data.updatedBy}`);
// });

// socket.on("current-collaborators", (collaborators) => {
//   console.log("Current collaborators:", collaborators);
//   collaborators.forEach(collab => addCollaboratorToUI(collab));
// });

// // Editor event handlers
// editor.addEventListener("input", (e) => {
//   const content = editor.innerHTML;
  
//   // Send changes to server
//   socket.emit("text-change", {
//     documentId: CURRENT_DOCUMENT_ID,
//     content: content,
//     userId: CURRENT_USER.id
//   });

//   // Handle typing indicator
//   if (!isTyping) {
//     isTyping = true;
//     socket.emit("typing-start", { documentId: CURRENT_DOCUMENT_ID });
//   }
  
//   clearTimeout(typingTimeout);
//   typingTimeout = setTimeout(() => {
//     isTyping = false;
//     socket.emit("typing-stop", { documentId: CURRENT_DOCUMENT_ID });
//   }, 1000);

//   saveToLocalStorage('documentContent', content);
// });

// // Track cursor movement (simplified)
// editor.addEventListener("click", (e) => {
//   const position = getCaretPosition();
//   socket.emit("cursor-move", {
//     documentId: CURRENT_DOCUMENT_ID,
//     position: position,
//     selection: ""
//   });
// });

// editor.addEventListener("keyup", (e) => {
//   const position = getCaretPosition();
//   socket.emit("cursor-move", {
//     documentId: CURRENT_DOCUMENT_ID,
//     position: position,
//     selection: window.getSelection().toString()
//   });
// });

// // Document title handling
// docTitleInput.addEventListener("input", (e) => {
//   socket.emit("title-change", {
//     documentId: CURRENT_DOCUMENT_ID,
//     title: e.target.value
//   });
//   saveToLocalStorage('documentTitle', e.target.value);
// });

// // Comment handling
// commentBtn.addEventListener("click", () => {
//   const commentText = commentField.value.trim();
//   if (commentText) {
//     socket.emit("new-comment", {
//       documentId: CURRENT_DOCUMENT_ID,
//       comment: {
//         content: commentText
//       }
//     });
//     commentField.value = "";
//   }
// });

// commentField.addEventListener("keypress", (e) => {
//   if (e.key === "Enter" && !e.shiftKey) {
//     e.preventDefault();
//     commentBtn.click();
//   }
// });

// // Formatting shortcuts
// editor.addEventListener("keydown", (e) => {
//   // Bold - Ctrl+B
//   if (e.ctrlKey && e.key === "b") {
//     e.preventDefault();
//     document.execCommand("bold", false, null);
//   }

//   // Italic - Ctrl+I
//   if (e.ctrlKey && e.key === "i") {
//     e.preventDefault();
//     document.execCommand("italic", false, null);
//   }

//   // Underline - Ctrl+U
//   if (e.ctrlKey && e.key === "u") {
//     e.preventDefault();
//     document.execCommand("underline", false, null);
//   }
// });

// // Helper functions
// function loadDocumentData() {
//   // Load from localStorage first for immediate display
//   const savedContent = localStorage.getItem('documentContent');
//   const savedTitle = localStorage.getItem('documentTitle');
//   const savedComments = localStorage.getItem('documentComments');
  
//   if (savedContent) editor.innerHTML = savedContent;
//   if (savedTitle) docTitleInput.value = savedTitle;
//   if (savedComments) loadCommentsFromStorage(JSON.parse(savedComments));
  
//   // Then load from server
//   fetch(`http://localhost:5000/api/documents/${CURRENT_DOCUMENT_ID}`)
//     .then(response => {
//       if (!response.ok) throw new Error('Network response was not ok');
//       return response.json();
//     })
//     .then(data => {
//       if (data.document) {
//         // Only update if server has newer content
//         if (data.document.content && data.document.content !== editor.innerHTML) {
//           editor.innerHTML = data.document.content;
//         }
//         if (data.document.title && data.document.title !== docTitleInput.value) {
//           docTitleInput.value = data.document.title;
//         }
        
//         // Load comments from server
//         if (data.comments && data.comments.length > 0) {
//           commentsList.innerHTML = '';
//           data.comments.forEach(comment => addCommentToDOM(comment));
//           saveComments();
//         }
//       }
//     })
//     .catch(error => {
//       console.error('Error loading document from server:', error);
//       // Continue with local storage data
//     });
// }

// function addCommentToDOM(comment) {
//   const commentEl = document.createElement('div');
//   commentEl.className = 'comment';
//   commentEl.innerHTML = `
//     <div class="comment-header">
//       <div class="comment-avatar">${getInitials(comment.userName)}</div>
//       <div class="comment-author">${comment.userName}</div>
//       <div class="comment-time">${formatTime(comment.createdAt)}</div>
//     </div>
//     <div class="comment-text">${comment.content}</div>
//   `;
//   commentsList.prepend(commentEl);
// }

// function addCollaboratorToUI(userData) {
//   const collaboratorsList = document.querySelector('.collaborators-list');
//   const existingCollaborator = Array.from(collaboratorsList.children).find(
//     item => item.querySelector('.user-name')?.textContent === userData.userName
//   );
  
//   if (!existingCollaborator) {
//     const collaboratorEl = document.createElement('li');
//     collaboratorEl.className = 'collaborator';
//     collaboratorEl.innerHTML = `
//       <div class="user-avatar">
//         ${getInitials(userData.userName)}
//         <div class="online-status"></div>
//       </div>
//       <div class="user-info">
//         <div class="user-name">${userData.userName}</div>
//         <div class="user-role">Editor</div>
//       </div>
//     `;
//     collaboratorsList.appendChild(collaboratorEl);
//   }
// }

// function removeCollaboratorFromUI(userId) {
//   // Simplified removal - in real app you'd track by userId
//   const collaborators = document.querySelectorAll('.collaborator');
//   collaborators.forEach(collab => {
//     // This is simplified - you'd need better user tracking
//     if (collab.textContent.includes(userId)) {
//       collab.remove();
//     }
//   });
// }

// function updateRemoteCursor(data) {
//   // Simple cursor simulation
//   const cursor = document.querySelector(`[data-user="${data.userId}"]`);
//   if (!cursor) {
//     // Create new cursor indicator
//     const cursorEl = document.createElement('div');
//     cursorEl.className = 'presence-cursor';
//     cursorEl.style.position = 'absolute';
//     cursorEl.style.width = '2px';
//     cursorEl.style.height = '20px';
//     cursorEl.style.background = '#ea4335';
//     cursorEl.style.left = `${data.position * 10}px`; // Simplified positioning
//     cursorEl.setAttribute('data-user', data.userId);
//     cursorEl.title = `${data.userName}'s cursor`;
    
//     editor.appendChild(cursorEl);
//   }
// }

// function showTypingIndicator(userName) {
//   typingIndicator.style.display = 'flex';
//   typingIndicator.innerHTML = `
//     <div class="typing-dots">
//       <div class="typing-dot"></div>
//       <div class="typing-dot"></div>
//       <div class="typing-dot"></div>
//     </div>
//     ${userName} is typing...
//   `;
// }

// function hideTypingIndicator(userName) {
//   typingIndicator.style.display = 'none';
// }

// function highlightRemoteEdit(userName) {
//   // Visual feedback for remote edits
//   editor.style.backgroundColor = 'rgba(66, 133, 244, 0.1)';
//   setTimeout(() => {
//     editor.style.backgroundColor = '';
//   }, 500);
//   showNotification(`${userName} made changes`);
// }

// function getCaretPosition() {
//   // Simplified caret position
//   return window.getSelection().anchorOffset || 0;
// }

// function formatTime(timestamp) {
//   const date = new Date(timestamp);
//   const now = new Date();
//   const diffMs = now - date;
//   const diffMins = Math.floor(diffMs / 60000);
  
//   if (diffMins < 1) return 'Just now';
//   if (diffMins < 60) return `${diffMins} minutes ago`;
//   return date.toLocaleTimeString();
// }

// function getInitials(name) {
//   return name.split(' ').map(n => n[0]).join('').toUpperCase();
// }

// function showNotification(message) {
//   // Simple notification system
//   const notification = document.createElement('div');
//   notification.style.cssText = `
//     position: fixed;
//     top: 20px;
//     right: 20px;
//     background: #4285f4;
//     color: white;
//     padding: 10px 15px;
//     border-radius: 4px;
//     z-index: 1000;
//     font-size: 14px;
//   `;
//   notification.textContent = message;
//   document.body.appendChild(notification);
  
//   setTimeout(() => {
//     notification.remove();
//   }, 3000);
// }

// function updateDocumentHeader(title) {
//   const docTitle = document.querySelector('.document-meta h1');
//   if (docTitle) {
//     docTitle.textContent = title;
//   }
// }

// // Local storage functions
// function saveToLocalStorage(key, value) {
//   localStorage.setItem(key, value);
// }

// function saveComments() {
//   const comments = [];
//   document.querySelectorAll('.comment').forEach(commentEl => {
//     const author = commentEl.querySelector('.comment-author').textContent;
//     const text = commentEl.querySelector('.comment-text').textContent;
//     const time = commentEl.querySelector('.comment-time').textContent;
//     comments.push({ author, text, time });
//   });
//   localStorage.setItem('documentComments', JSON.stringify(comments));
// }

// function loadCommentsFromStorage(savedComments) {
//   commentsList.innerHTML = '';
//   savedComments.forEach(comment => {
//     const commentEl = document.createElement('div');
//     commentEl.className = 'comment';
//     commentEl.innerHTML = `
//       <div class="comment-header">
//         <div class="comment-avatar">${getInitials(comment.author)}</div>
//         <div class="comment-author">${comment.author}</div>
//         <div class="comment-time">${comment.time}</div>
//       </div>
//       <div class="comment-text">${comment.text}</div>
//     `;
//     commentsList.appendChild(commentEl);
//   });
// }

// // Initialize
// document.addEventListener("DOMContentLoaded", () => {
//   editor.focus();
  
//   // Add some sample collaborative editing highlights
//   setTimeout(() => {
//     const firstParagraph = editor.querySelector("p");
//     if (firstParagraph) {
//       const highlight = document.createElement("span");
//       highlight.className = "selection-highlight";
//       highlight.textContent = " customer acquisition ";
//       firstParagraph.innerHTML = firstParagraph.innerHTML.replace(
//         "customer acquisition",
//         highlight.outerHTML
//       );
//     }
//   }, 1000);
// });
// // DOM Elements
// const editor = document.querySelector(".editor-content");
// const presenceCursors = document.querySelectorAll(".presence-cursor");
// const typingIndicator = document.querySelector(".typing-indicator");
// const commentField = document.querySelector(".comment-field");
// const commentBtn = document.querySelector(".comment-btn");
// const docTitleInput = document.querySelector(".document-title");
// const commentsList = document.querySelector(".comments-list");

// // Socket.io connection
// const socket = io("http://localhost:5000");

// // Current document ID (in real app, this would come from URL)
// const CURRENT_DOCUMENT_ID = "doc-123";
// const CURRENT_USER = {
//   id: "user-" + Math.random().toString(36).substr(2, 9),
//   name: "Current User"
// };

// // Initialize collaboration
// socket.emit("join-document", {
//   documentId: CURRENT_DOCUMENT_ID,
//   userId: CURRENT_USER.id,
//   userName: CURRENT_USER.name
// });

// // Socket event handlers
// socket.on("connect", () => {
//   console.log("Connected to server:", socket.id);
//   loadDocumentData();
// });

// socket.on("text-update", (data) => {
//   // Apply remote changes to editor
//   if (data.userId !== CURRENT_USER.id) {
//     editor.innerHTML = data.content;
//     highlightRemoteEdit(data.userName);
//   }
// });

// socket.on("user-joined", (data) => {
//   console.log("User joined:", data.userName);
//   addCollaboratorToUI(data);
// });

// socket.on("user-left", (data) => {
//   console.log("User left:", data.userName);
//   removeCollaboratorFromUI(data.userId);
// });

// socket.on("user-cursor-move", (data) => {
//   updateRemoteCursor(data);
// });

// socket.on("user-typing-start", (data) => {
//   showTypingIndicator(data.userName);
// });

// socket.on("user-typing-stop", (data) => {
//   hideTypingIndicator(data.userName);
// });

// socket.on("comment-added", (comment) => {
//   addCommentToDOM(comment);
// });

// socket.on("title-updated", (data) => {
//   docTitleInput.value = data.title;
//   updateDocumentHeader(data.title);
// });

// // Editor event handlers
// editor.addEventListener("input", (e) => {
//   const content = editor.innerHTML;
  
//   // Send changes to server
//   socket.emit("text-change", {
//     documentId: CURRENT_DOCUMENT_ID,
//     content: content,
//     userId: CURRENT_USER.id
//   });

//   // Show typing indicator
//   socket.emit("typing-start", { documentId: CURRENT_DOCUMENT_ID });
  
//   // Debounce typing stop
//   clearTimeout(window.typingTimeout);
//   window.typingTimeout = setTimeout(() => {
//     socket.emit("typing-stop", { documentId: CURRENT_DOCUMENT_ID });
//   }, 1000);

//   saveToLocalStorage('documentContent', content);
// });

// // Track cursor movement
// editor.addEventListener("mousemove", (e) => {
//   const position = getCaretPosition();
//   socket.emit("cursor-move", {
//     documentId: CURRENT_DOCUMENT_ID,
//     position: position,
//     selection: window.getSelection().toString()
//   });
// });

// // Document title handling
// docTitleInput.addEventListener("input", (e) => {
//   socket.emit("title-change", {
//     documentId: CURRENT_DOCUMENT_ID,
//     title: e.target.value
//   });
//   saveToLocalStorage('documentTitle', e.target.value);
// });

// // Comment handling
// commentBtn.addEventListener("click", () => {
//   const commentText = commentField.value.trim();
//   if (commentText) {
//     socket.emit("new-comment", {
//       documentId: CURRENT_DOCUMENT_ID,
//       comment: {
//         content: commentText,
//         position: 0 // In real app, track text position
//       }
//     });
//     commentField.value = "";
//   }
// });

// // Helper functions
// function loadDocumentData() {
//   // Load from localStorage first
//   const savedContent = localStorage.getItem('documentContent');
//   const savedTitle = localStorage.getItem('documentTitle');
  
//   if (savedContent) editor.innerHTML = savedContent;
//   if (savedTitle) docTitleInput.value = savedTitle;
  
//   // Then load from server
//   fetch(`/api/documents/${CURRENT_DOCUMENT_ID}`)
//     .then(response => response.json())
//     .then(data => {
//       if (data.document) {
//         editor.innerHTML = data.document.content || editor.innerHTML;
//         docTitleInput.value = data.document.title || docTitleInput.value;
        
//         // Load comments
//         data.comments.forEach(comment => addCommentToDOM(comment));
//       }
//     })
//     .catch(error => console.error('Error loading document:', error));
// }

// function addCommentToDOM(comment) {
//   const commentEl = document.createElement('div');
//   commentEl.className = 'comment';
//   commentEl.innerHTML = `
//     <div class="comment-header">
//       <div class="comment-avatar">${comment.userName.charAt(0)}</div>
//       <div class="comment-author">${comment.userName}</div>
//       <div class="comment-time">${formatTime(comment.createdAt)}</div>
//     </div>
//     <div class="comment-text">${comment.content}</div>
//   `;
//   commentsList.prepend(commentEl);
// }

// function addCollaboratorToUI(userData) {
//   // Add collaborator to sidebar
//   const collaboratorsList = document.querySelector('.collaborators-list');
//   const collaboratorEl = document.createElement('li');
//   collaboratorEl.className = 'collaborator';
//   collaboratorEl.innerHTML = `
//     <div class="user-avatar">
//       ${userData.userName.charAt(0)}
//       <div class="online-status"></div>
//     </div>
//     <div class="user-info">
//       <div class="user-name">${userData.userName}</div>
//       <div class="user-role">Editor</div>
//     </div>
//   `;
//   collaboratorsList.appendChild(collaboratorEl);
// }

// function updateRemoteCursor(data) {
//   // Update cursor position for remote users
//   // Implementation depends on your cursor tracking system
// }

// function showTypingIndicator(userName) {
//   typingIndicator.style.display = 'flex';
//   typingIndicator.innerHTML = `
//     <div class="typing-dots">
//       <div class="typing-dot"></div>
//       <div class="typing-dot"></div>
//       <div class="typing-dot"></div>
//     </div>
//     ${userName} is typing...
//   `;
// }

// function hideTypingIndicator(userName) {
//   typingIndicator.style.display = 'none';
// }

// function highlightRemoteEdit(userName) {
//   // Visual feedback for remote edits
//   editor.style.backgroundColor = 'rgba(66, 133, 244, 0.1)';
//   setTimeout(() => {
//     editor.style.backgroundColor = '';
//   }, 500);
// }

// function getCaretPosition() {
//   // Simplified caret position - in real app use Rangy or similar
//   return window.getSelection().anchorOffset;
// }

// function formatTime(timestamp) {
//   return new Date(timestamp).toLocaleTimeString();
// }

// function saveToLocalStorage(key, value) {
//   localStorage.setItem(key, value);
// }

// // Initialize
// document.addEventListener("DOMContentLoaded", () => {
//   editor.focus();
// });
// NEW CODE
// class CollaborationApp {
//     constructor() {
//         this.socket = null;
//         this.currentDocumentId = null;
//         this.username = '';
//         this.isConnected = false;
        
//         this.initializeElements();
//         this.setupEventListeners();
//         this.setupSocket();
//     }

//     initializeElements() {
//         this.editor = document.getElementById('editor');
//         this.usernameInput = document.getElementById('usernameInput');
//         this.documentIdInput = document.getElementById('documentIdInput');
//         this.joinBtn = document.getElementById('joinBtn');
//         this.usersList = document.getElementById('usersList');
//         this.saveBtn = document.getElementById('saveBtn');
//         this.connectionStatus = document.getElementById('connectionStatus');
//         this.userCount = document.getElementById('userCount');
//         this.documentIdDisplay = document.getElementById('documentIdDisplay');
        
//         // Toolbar elements
//         this.boldBtn = document.getElementById('boldBtn');
//         this.italicBtn = document.getElementById('italicBtn');
//         this.underlineBtn = document.getElementById('underlineBtn');
//         this.fontSize = document.getElementById('fontSize');
//     }

//     setupEventListeners() {
//         this.joinBtn.addEventListener('click', () => this.joinDocument());
//         this.saveBtn.addEventListener('click', () => this.saveDocument());
        
//         // Editor events
//         this.editor.addEventListener('input', (e) => this.handleTextChange(e));
//         this.editor.addEventListener('keyup', (e) => this.updateCursorPosition());
//         this.editor.addEventListener('click', () => this.updateCursorPosition());
        
//         // Toolbar events
//         this.boldBtn.addEventListener('click', () => this.formatText('bold'));
//         this.italicBtn.addEventListener('click', () => this.formatText('italic'));
//         this.underlineBtn.addEventListener('click', () => this.formatText('underline'));
//         this.fontSize.addEventListener('change', (e) => this.formatText('fontSize', e.target.value));
        
//         // Enter key to join
//         this.usernameInput.addEventListener('keypress', (e) => {
//             if (e.key === 'Enter') this.joinDocument();
//         });
//         this.documentIdInput.addEventListener('keypress', (e) => {
//             if (e.key === 'Enter') this.joinDocument();
//         });
//     }

//     setupSocket() {
//         this.socket = io();
        
//         this.socket.on('connect', () => {
//             this.isConnected = true;
//             this.updateConnectionStatus('Connected', true);
//         });

//         this.socket.on('disconnect', () => {
//             this.isConnected = false;
//             this.updateConnectionStatus('Disconnected', false);
//         });

//         this.socket.on('document-content', (content) => {
//             this.editor.innerHTML = content;
//         });

//         this.socket.on('text-update', (changes) => {
//             this.applyRemoteChanges(changes);
//         });

//         this.socket.on('users-updated', (users) => {
//             this.updateUsersList(users);
//         });

//         this.socket.on('user-joined', (username) => {
//             this.showNotification(`${username} joined the document`);
//         });

//         this.socket.on('user-left', (username) => {
//             this.showNotification(`${username} left the document`);
//         });

//         this.socket.on('cursor-update', (userId, position, username) => {
//             this.showRemoteCursor(userId, position, username);
//         });
//     }

//     joinDocument() {
//         this.username = this.usernameInput.value.trim();
//         let documentId = this.documentIdInput.value.trim();
        
//         if (!this.username) {
//             alert('Please enter your name');
//             return;
//         }
        
//         if (!documentId) {
//             // Create new document
//             documentId = this.generateDocumentId();
//             this.documentIdInput.value = documentId;
//         }
        
//         this.currentDocumentId = documentId;
//         this.socket.emit('join-document', documentId, this.username);
        
//         this.documentIdDisplay.textContent = `Document: ${documentId}`;
//         this.joinBtn.disabled = true;
//         this.usernameInput.disabled = true;
//         this.documentIdInput.disabled = true;
        
//         this.showNotification(`Joined document: ${documentId}`);
//     }

//     handleTextChange(e) {
//         if (!this.currentDocumentId || !this.isConnected) return;
        
//         // For simplicity, we're sending the entire content
//         // In production, you'd want to send operational transforms
//         const changes = {
//             type: 'replace',
//             content: this.editor.innerHTML,
//             timestamp: Date.now()
//         };
        
//         this.socket.emit('text-change', this.currentDocumentId, changes);
//         this.updateCursorPosition();
//     }

//     applyRemoteChanges(changes) {
//         // Save current cursor position
//         const selection = window.getSelection();
//         const range = selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
        
//         // Apply changes
//         if (changes.type === 'replace') {
//             this.editor.innerHTML = changes.content;
//         }
        
//         // Restore cursor position if possible
//         if (range) {
//             selection.removeAllRanges();
//             selection.addRange(range);
//         }
//     }

//     updateCursorPosition() {
//         if (!this.currentDocumentId || !this.username) return;
        
//         const selection = window.getSelection();
//         if (selection.rangeCount > 0) {
//             const range = selection.getRangeAt(0);
//             const position = this.getCursorPosition(range);
            
//             this.socket.emit('cursor-position', this.currentDocumentId, position, this.username);
//         }
//     }

//     getCursorPosition(range) {
//         // Simplified cursor position calculation
//         // In production, use a more robust method
//         const preCaretRange = range.cloneRange();
//         preCaretRange.selectNodeContents(this.editor);
//         preCaretRange.setEnd(range.endContainer, range.endOffset);
//         return preCaretRange.toString().length;
//     }

//     showRemoteCursor(userId, position, username) {
//         // Remove existing cursor for this user
//         const existingCursor = document.getElementById(`cursor-${userId}`);
//         if (existingCursor) {
//             existingCursor.remove();
//         }
        
//         // Implementation for showing remote cursors would be more complex
//         // This is a simplified version
//         console.log(`User ${username} cursor at position ${position}`);
//     }

//     updateUsersList(users) {
//         this.usersList.innerHTML = '';
//         users.forEach(username => {
//             const li = document.createElement('li');
//             li.textContent = username;
//             this.usersList.appendChild(li);
//         });
//         this.userCount.textContent = `${users.length} users online`;
//     }

//     updateConnectionStatus(status, isConnected) {
//         this.connectionStatus.innerHTML = 
//             `<span class="connection-indicator ${isConnected ? 'connected' : 'disconnected'}"></span>${status}`;
//     }

//     async saveDocument() {
//         if (!this.currentDocumentId) return;
        
//         try {
//             const response = await fetch(`/api/documents/${this.currentDocumentId}`, {
//                 method: 'PUT',
//                 headers: {
//                     'Content-Type': 'application/json',
//                 },
//                 body: JSON.stringify({
//                     content: this.editor.innerHTML
//                 })
//             });
            
//             if (response.ok) {
//                 this.showNotification('Document saved successfully!');
//             } else {
//                 throw new Error('Failed to save document');
//             }
//         } catch (error) {
//             this.showNotification('Error saving document');
//             console.error('Save error:', error);
//         }
//     }

//     formatText(command, value = null) {
//         document.execCommand(command, false, value);
//         this.editor.focus();
//     }

//     generateDocumentId() {
//         return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
//     }

//     showNotification(message) {
//         // Simple notification system
//         console.log('Notification:', message);
//         // You could implement a proper toast notification here
//         alert(message); // Temporary simple notification
//     }
// }

// // Initialize the application when the page loads
// document.addEventListener('DOMContentLoaded', () => {
//     new CollaborationApp();
// });
// OLD CODE
// // DOM Elements
// const editor = document.querySelector(".editor-content");
// const presenceCursors = document.querySelectorAll(".presence-cursor");
// const typingIndicator = document.querySelector(".typing-indicator");
// const commentField = document.querySelector(".comment-field");
// const commentBtn = document.querySelector(".comment-btn");
// const docTitleInput = document.querySelector(".document-title");
// const commentsList = document.querySelector(".comments-list"); 
// import { io } from "socket.io-client";
// const socket = io("http://localhost:5000");

// socket.on("connect", () => {
//   console.log("Connected to server:", socket.id);
// });

// // Join a document room
// socket.emit("join-document", "doc-123");

// // Send text changes
// socket.emit("text-change", {
//   documentId: "doc-123",
//   content: "Hello world!",
//   userId: "user-456"
// });

// // Simulate real-time collaboration features
// function simulateCollaboration() {
//   // Random cursor movement simulation
//   setInterval(() => {
//     presenceCursors.forEach((cursor) => {
//       if (Math.random() > 0.3) {
//         cursor.classList.toggle("active");
//       }
//     });
//   }, 2000);

//   // Simulate typing indicator
//   setInterval(() => {
//     typingIndicator.style.display = Math.random() > 0.5 ? "flex" : "none";
//   }, 5000);

//   // Simulate live edits
//   setInterval(() => {
//     if (Math.random() > 0.7) {
//       const paragraphs = editor.querySelectorAll("p");
//       if (paragraphs.length > 0) {
//         const randomPara =
//           paragraphs[Math.floor(Math.random() * paragraphs.length)];
//         const words = [
//           "updated",
//           "revised",
//           "enhanced",
//           "modified",
//           "improved",
//         ];
//         const randomWord = words[Math.floor(Math.random() * words.length)];

//         if (!randomPara.textContent.includes(randomWord)) {
//           randomPara.textContent += ` [${randomWord}]`;
//         }
//       }
//     }
//   }, 8000);
// }

// // Formatting shortcuts
// editor.addEventListener("keydown", (e) => {
//   // Bold - Ctrl+B
//   if (e.ctrlKey && e.key === "b") {
//     e.preventDefault();
//     document.execCommand("bold", false, null);
//   }

//   // Italic - Ctrl+I
//   if (e.ctrlKey && e.key === "i") {
//     e.preventDefault();
//     document.execCommand("italic", false, null);
//   }

//   // Underline - Ctrl+U
//   if (e.ctrlKey && e.key === "u") {
//     e.preventDefault();
//     document.execCommand("underline", false, null);
//   }
// });

// // Save document content
// function saveDocumentContent() {
//   localStorage.setItem("documentContent", editor.innerHTML);
// }

// // Load document content
// function loadDocumentContent() {
//   const savedContent = localStorage.getItem("documentContent");
//   if (savedContent) editor.innerHTML = savedContent;
// }

// // Save document title
// function saveDocumentTitle() {
//   localStorage.setItem("documentTitle", docTitleInput.value);
// }

// // Load document title
// function loadDocumentTitle() {
//   const savedTitle = localStorage.getItem("documentTitle");
//   if (savedTitle) docTitleInput.value = savedTitle;
// }

// // Save comments to localStorage
// function saveComments() {
//     const comments = [];
//     document.querySelectorAll('.comment').forEach(commentEl => {
//         const author = commentEl.querySelector('.comment-author').textContent;
//         const text = commentEl.querySelector('.comment-text').textContent;
//         const time = commentEl.querySelector('.comment-time').textContent;
//         comments.push({ author, text, time });
//     });
//     localStorage.setItem('documentComments', JSON.stringify(comments));
// }

// // Load comments from localStorage
// function loadComments() {
//     const savedComments = JSON.parse(localStorage.getItem('documentComments') || '[]');
//     commentsList.innerHTML = ''; // Clear existing
//     savedComments.forEach(comment => {
//         const commentEl = document.createElement('div');
//         commentEl.className = 'comment';
//         commentEl.innerHTML = `
//             <div class="comment-header">
//                 <div class="comment-avatar">${comment.author.charAt(0)}</div>
//                 <div class="comment-author">${comment.author}</div>
//                 <div class="comment-time">${comment.time}</div>
//             </div>
//             <div class="comment-text">${comment.text}</div>
//         `;
//         commentsList.appendChild(commentEl);
//     });
// }

// // Helper: Add comment to DOM
// function addCommentToDOM(comment) {
//     const commentEl = document.createElement('div');
//     commentEl.className = 'comment';
//     commentEl.innerHTML = `
//         <div class="comment-header">
//             <div class="comment-avatar">${comment.author.charAt(0)}</div>
//             <div class="comment-author">${comment.author}</div>
//             <div class="comment-time">${comment.time}</div>
//         </div>
//         <div class="comment-text">${comment.text}</div>
//     `;
//     commentsList.prepend(commentEl);
// }

// // Load all saved data
// function loadAllData() {
//   loadDocumentContent();
//   loadDocumentTitle();
//   loadComments(); // Now loading comments!
// }

// // Add a new comment
// commentBtn.addEventListener('click', () => {
//     const commentText = commentField.value.trim();
//     if (commentText) {
//         const newComment = {
//             author: 'You',
//             text: commentText,
//             time: 'Just now'
//         };
//         addCommentToDOM(newComment);
//         commentField.value = '';
//         saveComments(); // Save after adding
//     }
// });

// // Event listeners for auto-saving
// editor.addEventListener("input", saveDocumentContent);
// docTitleInput.addEventListener("input", saveDocumentTitle);

// // Initialize
// document.addEventListener("DOMContentLoaded", loadAllData);
// editor.focus();
// simulateCollaboration();

// // Add some sample collaborative editing highlights
// setTimeout(() => {
//   const firstParagraph = editor.querySelector("p");
//   if (firstParagraph) {
//     const highlight = document.createElement("span");
//     highlight.className = "selection-highlight";
//     highlight.textContent = " customer acquisition ";
//     firstParagraph.innerHTML = firstParagraph.innerHTML.replace(
//       "customer acquisition",
//       highlight.outerHTML
//     );
//   }
// }, 1000);