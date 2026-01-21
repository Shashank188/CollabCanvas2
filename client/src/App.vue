<template>
  <div class="app">
    <header class="header">
      <div class="logo">
        <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
          <rect width="32" height="32" rx="8" fill="#3498db"/>
          <path d="M8 8h16v16H8z" fill="none" stroke="white" stroke-width="2"/>
          <circle cx="16" cy="16" r="4" fill="white"/>
        </svg>
        <span>CollabCanvas</span>
      </div>
      
      <div class="canvas-info">
        <button class="canvas-btn" @click="showCanvasModal = true" title="Canvas options">
          <span class="canvas-name">{{ canvasName || 'Canvas' }}</span>
          <span class="canvas-id">{{ shortCanvasId }}</span>
        </button>
        <button class="copy-btn" @click="copyCanvasLink" title="Copy canvas link">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="9" y="9" width="13" height="13" rx="2"/>
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
          </svg>
        </button>
      </div>

      <div class="connection-status" :class="{ online: isOnline, connected: isConnected }">
        <span class="status-dot"></span>
        <span>{{ connectionStatusText }}</span>
      </div>
      
      <div class="active-users" v-if="activeUsers.length > 0">
        <div 
          v-for="user in activeUsers" 
          :key="user.id" 
          class="user-avatar"
          :style="{ backgroundColor: user.color }"
          :title="user.name"
        >
          {{ user.name?.charAt(0).toUpperCase() }}
        </div>
      </div>
    </header>
    
    <div class="main-content">
      <Toolbar />
      <div class="canvas-area">
        <CanvasView />
        <BottomToolbar />
      </div>
      <PropertiesPanel v-if="selectedShape" />
    </div>

    <div v-if="pendingChanges > 0" class="sync-indicator">
      {{ pendingChanges }} pending change{{ pendingChanges > 1 ? 's' : '' }}
    </div>

    <div v-if="linkCopied" class="toast">
      Canvas link copied to clipboard!
    </div>

    <!-- Canvas Modal -->
    <div v-if="showCanvasModal" class="modal-overlay" @click.self="showCanvasModal = false">
      <div class="modal">
        <h2>Canvas Options</h2>
        
        <div class="modal-section">
          <h3>Current Canvas</h3>
          <div class="current-canvas-info">
            <div class="info-row">
              <label>Canvas ID:</label>
              <code>{{ store.canvasId }}</code>
            </div>
            <div class="info-row">
              <label>Share URL:</label>
              <input type="text" :value="canvasUrl" readonly @click="$event.target.select()" />
            </div>
          </div>
        </div>

        <div class="modal-section">
          <h3>Join Canvas by ID</h3>
          <div class="join-form">
            <input 
              type="text" 
              v-model="joinCanvasId" 
              placeholder="Enter canvas ID or paste URL..."
              @keyup.enter="handleJoinCanvas"
            />
            <button @click="handleJoinCanvas" :disabled="!joinCanvasId.trim()">
              Join
            </button>
          </div>
        </div>

        <div class="modal-section">
          <h3>Create New Canvas</h3>
          <div class="join-form">
            <input 
              type="text" 
              v-model="newCanvasName" 
              placeholder="Canvas name (optional)"
              @keyup.enter="handleCreateCanvas"
            />
            <button @click="handleCreateCanvas">
              Create
            </button>
          </div>
        </div>

        <button class="close-btn" @click="showCanvasModal = false">Close</button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useCanvasStore } from './stores/canvasStore';
import Toolbar from './components/Toolbar.vue';
import CanvasView from './components/CanvasView.vue';
import PropertiesPanel from './components/PropertiesPanel.vue';
import BottomToolbar from './components/BottomToolbar.vue';

const store = useCanvasStore();

// Modal state
const showCanvasModal = ref(false);
const joinCanvasId = ref('');
const newCanvasName = ref('');
const linkCopied = ref(false);

const isOnline = computed(() => store.isOnline);
const isConnected = computed(() => store.isConnected);
const activeUsers = computed(() => store.activeUsers);
const selectedShape = computed(() => store.selectedShape);
const pendingChanges = computed(() => store.pendingChanges.length);
const canvasName = computed(() => store.canvasName);

const shortCanvasId = computed(() => {
  const id = store.canvasId;
  return id ? id.substring(0, 8) + '...' : '';
});

const canvasUrl = computed(() => {
  return `${window.location.origin}${window.location.pathname}#canvas=${store.canvasId}`;
});

const connectionStatusText = computed(() => {
  if (!isOnline.value) return 'Offline';
  if (store.isJoining) return 'Joining...';
  if (!isConnected.value) return 'Connecting...';
  return 'Connected';
});

onMounted(() => {
  store.initialize();
  window.addEventListener('keydown', handleKeyDown);
});

onUnmounted(() => {
  store.cleanup();
  window.removeEventListener('keydown', handleKeyDown);
});

function handleKeyDown(e) {
  // Don't handle if focus is on an input or modal is open
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || showCanvasModal.value) {
    return;
  }

  // Undo: Ctrl+Z or Cmd+Z
  if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) {
    e.preventDefault();
    store.undo();
    return;
  }

  // Redo: Ctrl+Shift+Z or Cmd+Shift+Z or Ctrl+Y
  if ((e.ctrlKey || e.metaKey) && (e.key === 'Z' || e.key === 'y')) {
    e.preventDefault();
    store.redo();
    return;
  }

  // Delete selected shape
  if ((e.key === 'Delete' || e.key === 'Backspace') && store.selectedShapeId) {
    e.preventDefault();
    store.removeShape(store.selectedShapeId);
  }

  // Escape to deselect or close modal
  if (e.key === 'Escape') {
    if (showCanvasModal.value) {
      showCanvasModal.value = false;
    } else {
      store.clearSelection();
    }
  }

  // Zoom shortcuts
  if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) {
    e.preventDefault();
    store.zoomIn();
  }
  if ((e.ctrlKey || e.metaKey) && e.key === '-') {
    e.preventDefault();
    store.zoomOut();
  }
  if ((e.ctrlKey || e.metaKey) && e.key === '0') {
    e.preventDefault();
    store.resetView();
  }
}

function extractCanvasId(input) {
  // Try to extract canvas ID from URL
  const urlMatch = input.match(/#canvas=([a-f0-9-]+)/i);
  if (urlMatch) {
    return urlMatch[1];
  }
  // Assume it's a raw canvas ID
  return input.trim();
}

async function handleJoinCanvas() {
  const id = extractCanvasId(joinCanvasId.value);
  if (id) {
    await store.joinCanvas(id);
    joinCanvasId.value = '';
    showCanvasModal.value = false;
  }
}

async function handleCreateCanvas() {
  await store.createNewCanvas(newCanvasName.value || 'New Canvas');
  newCanvasName.value = '';
  showCanvasModal.value = false;
}

async function copyCanvasLink() {
  try {
    await navigator.clipboard.writeText(canvasUrl.value);
    linkCopied.value = true;
    setTimeout(() => {
      linkCopied.value = false;
    }, 2000);
  } catch (err) {
    console.error('Failed to copy:', err);
  }
}
</script>

<style>
.app {
  display: flex;
  flex-direction: column;
  height: 100vh;
  background: #1a1a2e;
}

.header {
  display: flex;
  align-items: center;
  padding: 12px 20px;
  background: #16213e;
  border-bottom: 1px solid #0f3460;
  gap: 20px;
}

.logo {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 20px;
  font-weight: 600;
  color: white;
}

.canvas-info {
  display: flex;
  align-items: center;
  gap: 8px;
}

.canvas-btn {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  padding: 6px 12px;
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 8px;
  color: white;
  cursor: pointer;
  transition: all 0.2s;
}

.canvas-btn:hover {
  background: rgba(255, 255, 255, 0.15);
  border-color: rgba(255, 255, 255, 0.2);
}

.canvas-name {
  font-size: 13px;
  font-weight: 500;
}

.canvas-id {
  font-size: 10px;
  color: #94a3b8;
  font-family: monospace;
}

.copy-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 6px;
  color: #94a3b8;
  cursor: pointer;
  transition: all 0.2s;
}

.copy-btn:hover {
  background: rgba(52, 152, 219, 0.2);
  color: #3498db;
}

.copy-btn svg {
  width: 16px;
  height: 16px;
}

.connection-status {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  border-radius: 20px;
  background: rgba(231, 76, 60, 0.2);
  color: #e74c3c;
  font-size: 13px;
}

.connection-status.online {
  background: rgba(241, 196, 15, 0.2);
  color: #f1c40f;
}

.connection-status.connected {
  background: rgba(46, 204, 113, 0.2);
  color: #2ecc71;
}

.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: currentColor;
}

.active-users {
  display: flex;
  margin-left: auto;
  gap: -8px;
}

.user-avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: white;
  font-weight: 600;
  font-size: 14px;
  border: 2px solid #16213e;
  margin-left: -8px;
}

.user-avatar:first-child {
  margin-left: 0;
}

.main-content {
  display: flex;
  flex: 1;
  overflow: hidden;
}

.canvas-area {
  display: flex;
  flex-direction: column;
  flex: 1;
  overflow: hidden;
}

.sync-indicator {
  position: fixed;
  bottom: 20px;
  right: 20px;
  padding: 10px 16px;
  background: rgba(241, 196, 15, 0.9);
  color: #1a1a2e;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 500;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
}

.toast {
  position: fixed;
  bottom: 20px;
  left: 50%;
  transform: translateX(-50%);
  padding: 10px 20px;
  background: rgba(46, 204, 113, 0.9);
  color: white;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 500;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
  z-index: 1000;
}

/* Modal Styles */
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.7);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
}

.modal {
  background: #16213e;
  border-radius: 12px;
  padding: 24px;
  width: 90%;
  max-width: 500px;
  max-height: 90vh;
  overflow-y: auto;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5);
}

.modal h2 {
  color: white;
  margin: 0 0 20px 0;
  font-size: 20px;
}

.modal-section {
  margin-bottom: 24px;
  padding-bottom: 20px;
  border-bottom: 1px solid #0f3460;
}

.modal-section:last-of-type {
  border-bottom: none;
}

.modal-section h3 {
  color: #94a3b8;
  font-size: 12px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin: 0 0 12px 0;
}

.current-canvas-info {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.info-row {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.info-row label {
  color: #94a3b8;
  font-size: 12px;
}

.info-row code {
  background: #0f3460;
  padding: 8px 12px;
  border-radius: 6px;
  color: #3498db;
  font-size: 12px;
  word-break: break-all;
}

.info-row input[type="text"] {
  background: #0f3460;
  border: 1px solid #1a4480;
  padding: 8px 12px;
  border-radius: 6px;
  color: #e2e8f0;
  font-size: 12px;
  outline: none;
}

.join-form {
  display: flex;
  gap: 10px;
}

.join-form input {
  flex: 1;
  background: #0f3460;
  border: 1px solid #1a4480;
  padding: 10px 14px;
  border-radius: 8px;
  color: #e2e8f0;
  font-size: 14px;
  outline: none;
}

.join-form input:focus {
  border-color: #3498db;
}

.join-form button {
  padding: 10px 20px;
  background: #3498db;
  border: none;
  border-radius: 8px;
  color: white;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s;
}

.join-form button:hover:not(:disabled) {
  background: #2980b9;
}

.join-form button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.close-btn {
  width: 100%;
  padding: 12px;
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 8px;
  color: #94a3b8;
  font-size: 14px;
  cursor: pointer;
  transition: all 0.2s;
}

.close-btn:hover {
  background: rgba(255, 255, 255, 0.15);
  color: white;
}
</style>
