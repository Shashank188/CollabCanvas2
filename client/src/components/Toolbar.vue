<template>
  <div class="toolbar">
    <!-- Select Tool -->
    <button 
      class="tool-btn"
      :class="{ active: currentTool === 'select' }"
      @click="setTool('select')"
      title="Select (V)"
    >
      <svg class="tool-icon" viewBox="0 0 24 24" fill="none">
        <path d="M4 4L10 20L12.5 13.5L19 11L4 4Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
        <path d="M12.5 13.5L18 19" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
      </svg>
      <span class="tool-label">Select</span>
    </button>

    <!-- Rectangle Tool -->
    <button 
      class="tool-btn"
      :class="{ active: currentTool === 'rectangle' }"
      @click="setTool('rectangle')"
      title="Rectangle (R)"
    >
      <svg class="tool-icon" viewBox="0 0 24 24" fill="none">
        <rect x="3" y="5" width="18" height="14" rx="2" stroke="currentColor" stroke-width="2" fill="currentColor" fill-opacity="0.15"/>
      </svg>
      <span class="tool-label">Rect</span>
    </button>

    <!-- Circle Tool -->
    <button 
      class="tool-btn"
      :class="{ active: currentTool === 'circle' }"
      @click="setTool('circle')"
      title="Circle (C)"
    >
      <svg class="tool-icon" viewBox="0 0 24 24" fill="none">
        <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2" fill="currentColor" fill-opacity="0.15"/>
      </svg>
      <span class="tool-label">Circle</span>
    </button>

    <!-- Line Tool -->
    <button 
      class="tool-btn"
      :class="{ active: currentTool === 'line' }"
      @click="setTool('line')"
      title="Line (L)"
    >
      <svg class="tool-icon" viewBox="0 0 24 24" fill="none">
        <line x1="5" y1="19" x2="19" y2="5" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>
        <circle cx="5" cy="19" r="2" fill="currentColor"/>
        <circle cx="19" cy="5" r="2" fill="currentColor"/>
      </svg>
      <span class="tool-label">Line</span>
    </button>

    <!-- Arrow Tool -->
    <button 
      class="tool-btn"
      :class="{ active: currentTool === 'arrow' }"
      @click="setTool('arrow')"
      title="Arrow (A)"
    >
      <svg class="tool-icon" viewBox="0 0 24 24" fill="none">
        <line x1="5" y1="19" x2="17" y2="7" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
        <polyline points="11 5 19 5 19 13" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
      </svg>
      <span class="tool-label">Arrow</span>
    </button>

    <!-- Text Tool -->
    <button 
      class="tool-btn"
      :class="{ active: currentTool === 'text' }"
      @click="setTool('text')"
      title="Text (T)"
    >
      <svg class="tool-icon" viewBox="0 0 24 24" fill="none">
        <path d="M5 7V5H19V7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        <line x1="12" y1="5" x2="12" y2="19" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
        <line x1="9" y1="19" x2="15" y2="19" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
      </svg>
      <span class="tool-label">Text</span>
    </button>

    <div class="separator"></div>

    <!-- Fill Color Picker with Popup -->
    <div class="color-picker-wrapper">
      <button 
        class="tool-btn color-btn"
        title="Fill Color"
      >
        <div class="color-preview" :style="{ backgroundColor: currentStyles.fillColor === 'transparent' ? '#1a1a2e' : currentStyles.fillColor }">
          <span v-if="currentStyles.fillColor === 'transparent'" class="no-fill-icon">✕</span>
        </div>
        <span class="tool-label">Fill</span>
      </button>
      <div class="color-popup">
        <div class="popup-header">Fill Color</div>
        <div class="color-grid">
          <button
            v-for="color in colorPalette"
            :key="'fill-' + color"
            class="color-swatch"
            :class="{ active: currentStyles.fillColor === color, transparent: color === 'transparent' }"
            :style="{ backgroundColor: color === 'transparent' ? '#1a1a2e' : color }"
            @click="setStyle('fillColor', color)"
            :title="color"
          >
            <span v-if="color === 'transparent'" class="no-fill">✕</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Stroke Color Picker with Popup -->
    <div class="color-picker-wrapper">
      <button 
        class="tool-btn color-btn"
        title="Stroke Color"
      >
        <div class="color-preview stroke-preview" :style="{ borderColor: currentStyles.strokeColor }"></div>
        <span class="tool-label">Stroke</span>
      </button>
      <div class="color-popup">
        <div class="popup-header">Stroke Color</div>
        <div class="color-grid">
          <button
            v-for="color in strokeColorPalette"
            :key="'stroke-' + color"
            class="color-swatch"
            :class="{ active: currentStyles.strokeColor === color }"
            :style="{ backgroundColor: color }"
            @click="setStyle('strokeColor', color)"
            :title="color"
          ></button>
        </div>
        <div class="stroke-width-control">
          <label>Width: {{ currentStyles.strokeWidth }}px</label>
          <input 
            type="range" 
            min="1" 
            max="20"
            :value="currentStyles.strokeWidth"
            @input="setStyle('strokeWidth', parseInt($event.target.value))"
          />
        </div>
      </div>
    </div>

    <div class="separator"></div>

    <!-- Delete Button -->
    <button 
      class="tool-btn delete-btn"
      :disabled="!selectedShape"
      @click="deleteSelected"
      title="Delete (Del)"
    >
      <svg class="tool-icon" viewBox="0 0 24 24" fill="none">
        <path d="M4 6H20" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
        <path d="M18 6V18C18 19.1 17.1 20 16 20H8C6.9 20 6 19.1 6 18V6" stroke="currentColor" stroke-width="2" fill="currentColor" fill-opacity="0.1"/>
        <path d="M9 6V4C9 3.45 9.45 3 10 3H14C14.55 3 15 3.45 15 4V6" stroke="currentColor" stroke-width="2"/>
        <line x1="10" y1="10" x2="10" y2="16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
        <line x1="14" y1="10" x2="14" y2="16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
      </svg>
      <span class="tool-label">Delete</span>
    </button>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useCanvasStore } from '../stores/canvasStore';

const store = useCanvasStore();

const currentTool = computed(() => store.currentTool);
const currentStyles = computed(() => store.currentStyles);
const selectedShape = computed(() => store.selectedShape);

// Color palette - 10 colors for fill (includes transparent)
const colorPalette = [
  'transparent',
  '#e74c3c', // Red
  '#e67e22', // Orange
  '#f1c40f', // Yellow
  '#2ecc71', // Green
  '#1abc9c', // Teal
  '#3498db', // Blue
  '#9b59b6', // Purple
  '#34495e', // Dark gray
  '#ffffff', // White
];

// Stroke colors (no transparent option)
const strokeColorPalette = [
  '#c0392b', // Dark red
  '#e74c3c', // Red
  '#e67e22', // Orange
  '#f1c40f', // Yellow
  '#27ae60', // Green
  '#16a085', // Teal
  '#2980b9', // Blue
  '#8e44ad', // Purple
  '#2c3e50', // Dark
  '#ffffff', // White
];

function setTool(tool) {
  store.setTool(tool);
}

function setStyle(name, value) {
  store.setStyle(name, value);
}

function deleteSelected() {
  if (store.selectedShapeId) {
    store.removeShape(store.selectedShapeId);
  }
}
</script>

<style scoped>
.toolbar {
  display: flex;
  flex-direction: column;
  width: 64px;
  background: linear-gradient(180deg, #1a1f3c 0%, #16213e 100%);
  border-right: 1px solid #0f3460;
  padding: 6px 4px;
  gap: 3px;
  overflow: hidden;
}

/* Tool Button Base */
.tool-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 44px;
  border: 2px solid transparent;
  border-radius: 8px;
  background: rgba(15, 52, 96, 0.3);
  color: #94a3b8;
  cursor: pointer;
  transition: all 0.15s ease;
  padding: 3px;
  position: relative;
}

.tool-btn:hover {
  background: rgba(52, 152, 219, 0.25);
  color: #3498db;
  border-color: rgba(52, 152, 219, 0.4);
}

.tool-btn.active {
  background: linear-gradient(135deg, rgba(52, 152, 219, 0.4) 0%, rgba(52, 152, 219, 0.2) 100%);
  color: #3498db;
  border-color: #3498db;
  box-shadow: 0 0 8px rgba(52, 152, 219, 0.3);
}

.tool-btn.active::before {
  content: '';
  position: absolute;
  left: -2px;
  top: 50%;
  transform: translateY(-50%);
  width: 3px;
  height: 18px;
  background: #3498db;
  border-radius: 0 3px 3px 0;
}

/* Tool Icons */
.tool-icon {
  width: 22px;
  height: 22px;
  flex-shrink: 0;
}

.tool-label {
  font-size: 7px;
  font-weight: 600;
  margin-top: 1px;
  letter-spacing: 0.2px;
  text-transform: uppercase;
}

/* Separator */
.separator {
  height: 1px;
  background: #0f3460;
  margin: 3px 0;
}

/* Color Picker with Popup */
.color-picker-wrapper {
  position: relative;
}

.color-btn {
  width: 56px;
}

.color-preview {
  width: 22px;
  height: 22px;
  border-radius: 5px;
  border: 2px solid rgba(255, 255, 255, 0.3);
  display: flex;
  align-items: center;
  justify-content: center;
}

.color-preview.stroke-preview {
  background: transparent !important;
  border-width: 3px;
}

.no-fill-icon {
  color: #64748b;
  font-size: 10px;
  font-weight: bold;
}

/* Color Popup - appears on hover */
.color-popup {
  position: absolute;
  left: 100%;
  top: 0;
  margin-left: 8px;
  background: #1a1f3c;
  border: 1px solid #0f3460;
  border-radius: 12px;
  padding: 12px;
  min-width: 160px;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4);
  opacity: 0;
  visibility: hidden;
  transform: translateX(-10px);
  transition: all 0.2s ease;
  z-index: 1000;
}

.color-picker-wrapper:hover .color-popup {
  opacity: 1;
  visibility: visible;
  transform: translateX(0);
}

.popup-header {
  font-size: 11px;
  font-weight: 600;
  color: #e2e8f0;
  margin-bottom: 10px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.color-grid {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 6px;
}

.color-swatch {
  width: 26px;
  height: 26px;
  border: 2px solid transparent;
  border-radius: 6px;
  cursor: pointer;
  transition: all 0.15s;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}

.color-swatch:hover {
  transform: scale(1.15);
  border-color: rgba(255, 255, 255, 0.6);
}

.color-swatch.active {
  border-color: #3498db;
  box-shadow: 0 0 0 2px rgba(52, 152, 219, 0.5);
}

.color-swatch.transparent {
  border: 2px dashed #64748b;
}

.color-swatch .no-fill {
  color: #64748b;
  font-size: 12px;
  font-weight: bold;
}

/* Stroke Width Control in Popup */
.stroke-width-control {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid #0f3460;
}

.stroke-width-control label {
  display: block;
  font-size: 10px;
  color: #94a3b8;
  margin-bottom: 6px;
}

.stroke-width-control input[type="range"] {
  width: 100%;
  height: 6px;
  -webkit-appearance: none;
  background: #0f3460;
  border-radius: 3px;
}

.stroke-width-control input[type="range"]::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #3498db;
  cursor: pointer;
  border: 2px solid #fff;
}

/* Delete Button */
.delete-btn {
  background: rgba(231, 76, 60, 0.1);
  margin-top: auto;
}

.delete-btn:hover:not(:disabled) {
  background: rgba(231, 76, 60, 0.25);
  color: #e74c3c;
  border-color: rgba(231, 76, 60, 0.4);
}

.delete-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
  background: rgba(15, 52, 96, 0.2);
}
</style>
