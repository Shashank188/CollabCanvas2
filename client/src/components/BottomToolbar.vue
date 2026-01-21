<template>
  <div class="bottom-toolbar">
    <div class="toolbar-group history-group">
      <button 
        class="toolbar-btn undo-btn" 
        :class="{ enabled: canUndo }"
        :disabled="!canUndo"
        @click="undo"
        title="Undo (Ctrl+Z)"
      >
        <div class="btn-icon-wrapper">
          <svg viewBox="0 0 28 28" fill="none" stroke="currentColor">
            <path d="M4 12h14a6 6 0 0 1 6 6v2" stroke-width="2.5" stroke-linecap="round"/>
            <path d="M4 12l6-6" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
            <path d="M4 12l6 6" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </div>
        <span class="btn-label">Undo</span>
      </button>
      
      <button 
        class="toolbar-btn redo-btn" 
        :class="{ enabled: canRedo }"
        :disabled="!canRedo"
        @click="redo"
        title="Redo (Ctrl+Shift+Z)"
      >
        <div class="btn-icon-wrapper">
          <svg viewBox="0 0 28 28" fill="none" stroke="currentColor">
            <path d="M24 12H10a6 6 0 0 0-6 6v2" stroke-width="2.5" stroke-linecap="round"/>
            <path d="M24 12l-6-6" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
            <path d="M24 12l-6 6" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </div>
        <span class="btn-label">Redo</span>
      </button>
    </div>

    <div class="separator"></div>

    <div class="toolbar-group zoom-group">
      <button 
        class="toolbar-btn zoom-btn" 
        @click="zoomOut"
        :disabled="zoomLevel <= 0.1"
        title="Zoom Out (-)"
      >
        <div class="btn-icon-wrapper small">
          <svg viewBox="0 0 28 28" fill="none" stroke="currentColor">
            <circle cx="12" cy="12" r="9" stroke-width="2" fill="currentColor" fill-opacity="0.1"/>
            <line x1="22" y1="22" x2="18" y2="18" stroke-width="2.5" stroke-linecap="round"/>
            <line x1="8" y1="12" x2="16" y2="12" stroke-width="2.5" stroke-linecap="round"/>
          </svg>
        </div>
      </button>
      
      <div class="zoom-display" @click="resetZoom" title="Click to reset to 100%">
        <span class="zoom-icon">🔍</span>
        <span class="zoom-value">{{ zoomPercent }}%</span>
      </div>
      
      <button 
        class="toolbar-btn zoom-btn" 
        @click="zoomIn"
        :disabled="zoomLevel >= 5"
        title="Zoom In (+)"
      >
        <div class="btn-icon-wrapper small">
          <svg viewBox="0 0 28 28" fill="none" stroke="currentColor">
            <circle cx="12" cy="12" r="9" stroke-width="2" fill="currentColor" fill-opacity="0.1"/>
            <line x1="22" y1="22" x2="18" y2="18" stroke-width="2.5" stroke-linecap="round"/>
            <line x1="12" y1="8" x2="12" y2="16" stroke-width="2.5" stroke-linecap="round"/>
            <line x1="8" y1="12" x2="16" y2="12" stroke-width="2.5" stroke-linecap="round"/>
          </svg>
        </div>
      </button>
    </div>

    <div class="separator"></div>

    <div class="toolbar-group">
      <button 
        class="toolbar-btn reset-btn" 
        @click="resetView"
        title="Reset View (Center canvas)"
      >
        <div class="btn-icon-wrapper">
          <svg viewBox="0 0 28 28" fill="none" stroke="currentColor">
            <rect x="4" y="4" width="8" height="8" rx="1" stroke-width="2" fill="currentColor" fill-opacity="0.15"/>
            <rect x="16" y="4" width="8" height="8" rx="1" stroke-width="2" fill="currentColor" fill-opacity="0.15"/>
            <rect x="4" y="16" width="8" height="8" rx="1" stroke-width="2" fill="currentColor" fill-opacity="0.15"/>
            <rect x="16" y="16" width="8" height="8" rx="1" stroke-width="2" fill="currentColor" fill-opacity="0.15"/>
            <circle cx="14" cy="14" r="3" stroke-width="2" fill="currentColor" fill-opacity="0.3"/>
          </svg>
        </div>
        <span class="btn-label">Reset View</span>
      </button>
    </div>

    <div class="spacer"></div>

    <div class="toolbar-info">
      <div class="info-badge" v-if="shapesCount > 0">
        <span class="badge-icon">📐</span>
        <span class="badge-value">{{ shapesCount }}</span>
        <span class="badge-label">shape{{ shapesCount !== 1 ? 's' : '' }}</span>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useCanvasStore } from '../stores/canvasStore';

const store = useCanvasStore();

const canUndo = computed(() => store.canUndo);
const canRedo = computed(() => store.canRedo);
const zoomLevel = computed(() => store.zoomLevel);
const zoomPercent = computed(() => Math.round(store.zoomLevel * 100));
const shapesCount = computed(() => store.shapes.length);

function undo() {
  store.undo();
}

function redo() {
  store.redo();
}

function zoomIn() {
  store.zoomIn();
}

function zoomOut() {
  store.zoomOut();
}

function resetZoom() {
  store.setZoom(1);
}

function resetView() {
  store.resetView();
}
</script>

<style scoped>
.bottom-toolbar {
  display: flex;
  align-items: center;
  padding: 10px 20px;
  background: linear-gradient(180deg, #1a1f3c 0%, #16213e 100%);
  border-top: 1px solid #0f3460;
  gap: 12px;
}

.toolbar-group {
  display: flex;
  align-items: center;
  gap: 6px;
}

.history-group {
  gap: 8px;
}

.toolbar-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  background: rgba(15, 52, 96, 0.4);
  border: 2px solid transparent;
  border-radius: 10px;
  color: #94a3b8;
  cursor: pointer;
  transition: all 0.2s ease;
  font-size: 12px;
}

.toolbar-btn:hover:not(:disabled) {
  background: rgba(52, 152, 219, 0.2);
  border-color: rgba(52, 152, 219, 0.4);
  color: #3498db;
  transform: translateY(-1px);
}

.toolbar-btn:active:not(:disabled) {
  transform: translateY(0);
}

.toolbar-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
  background: rgba(15, 52, 96, 0.2);
}

.toolbar-btn.enabled {
  background: rgba(52, 152, 219, 0.15);
  color: #64b5f6;
}

.btn-icon-wrapper {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  background: rgba(0, 0, 0, 0.2);
  border-radius: 6px;
}

.btn-icon-wrapper.small {
  width: 24px;
  height: 24px;
}

.toolbar-btn:hover:not(:disabled) .btn-icon-wrapper {
  background: rgba(52, 152, 219, 0.2);
}

.toolbar-btn svg {
  width: 22px;
  height: 22px;
  flex-shrink: 0;
}

.btn-icon-wrapper.small svg {
  width: 20px;
  height: 20px;
}

.btn-label {
  font-weight: 600;
  font-size: 11px;
  letter-spacing: 0.3px;
}

.separator {
  width: 1px;
  height: 32px;
  background: linear-gradient(180deg, transparent, #0f3460, transparent);
  margin: 0 10px;
}

.zoom-group {
  gap: 4px;
}

.zoom-group .toolbar-btn {
  padding: 6px;
}

.zoom-display {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 80px;
  padding: 8px 12px;
  background: rgba(15, 52, 96, 0.5);
  border: 1px solid rgba(15, 52, 96, 0.8);
  border-radius: 8px;
  color: #e2e8f0;
  font-size: 12px;
  font-weight: 600;
  text-align: center;
  cursor: pointer;
  transition: all 0.2s;
}

.zoom-display:hover {
  background: rgba(52, 152, 219, 0.15);
  border-color: rgba(52, 152, 219, 0.3);
}

.zoom-icon {
  font-size: 14px;
}

.zoom-value {
  color: #3498db;
  font-weight: 700;
  min-width: 38px;
}

.spacer {
  flex: 1;
}

.toolbar-info {
  display: flex;
  align-items: center;
  gap: 12px;
}

.info-badge {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  background: rgba(46, 204, 113, 0.1);
  border: 1px solid rgba(46, 204, 113, 0.3);
  border-radius: 20px;
}

.badge-icon {
  font-size: 14px;
}

.badge-value {
  color: #2ecc71;
  font-weight: 700;
  font-size: 13px;
}

.badge-label {
  color: #64748b;
  font-size: 11px;
  font-weight: 500;
}
</style>
