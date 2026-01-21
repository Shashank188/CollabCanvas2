<template>
  <div class="properties-panel">
    <h3>Properties</h3>
    
    <div class="property-section">
      <h4>Position</h4>
      <div class="property-row">
        <label>X</label>
        <input 
          type="number" 
          :value="Math.round(shape.x)" 
          @input="updateProperty('x', parseFloat($event.target.value))"
        />
      </div>
      <div class="property-row">
        <label>Y</label>
        <input 
          type="number" 
          :value="Math.round(shape.y)" 
          @input="updateProperty('y', parseFloat($event.target.value))"
        />
      </div>
    </div>

    <div class="property-section" v-if="hasSize">
      <h4>Size</h4>
      <div class="property-row" v-if="shape.width !== undefined">
        <label>Width</label>
        <input 
          type="number" 
          :value="Math.round(shape.width)" 
          @input="updateProperty('width', parseFloat($event.target.value))"
          min="1"
        />
      </div>
      <div class="property-row" v-if="shape.height !== undefined">
        <label>Height</label>
        <input 
          type="number" 
          :value="Math.round(shape.height)" 
          @input="updateProperty('height', parseFloat($event.target.value))"
          min="1"
        />
      </div>
      <div class="property-row" v-if="shape.radius !== undefined">
        <label>Radius</label>
        <input 
          type="number" 
          :value="Math.round(shape.radius)" 
          @input="updateProperty('radius', parseFloat($event.target.value))"
          min="1"
        />
      </div>
    </div>

    <div class="property-section" v-if="isLine">
      <h4>End Point</h4>
      <div class="property-row">
        <label>X2</label>
        <input 
          type="number" 
          :value="Math.round(shape.x2)" 
          @input="updateProperty('x2', parseFloat($event.target.value))"
        />
      </div>
      <div class="property-row">
        <label>Y2</label>
        <input 
          type="number" 
          :value="Math.round(shape.y2)" 
          @input="updateProperty('y2', parseFloat($event.target.value))"
        />
      </div>
    </div>

    <div class="property-section">
      <h4>Transform</h4>
      <div class="property-row">
        <label>Rotation</label>
        <input 
          type="number" 
          :value="Math.round(shape.rotation || 0)" 
          @input="updateProperty('rotation', parseFloat($event.target.value))"
        />
        <span class="unit">°</span>
      </div>
    </div>

    <div class="property-section">
      <h4>Style</h4>
      <div class="property-row full">
        <label>Fill Color</label>
        <div class="color-palette">
          <button
            v-for="color in fillColorPalette"
            :key="'fill-' + color"
            class="color-swatch"
            :class="{ active: shape.fillColor === color, transparent: color === 'transparent' }"
            :style="{ backgroundColor: color === 'transparent' ? '#1a1a2e' : color }"
            @click="updateProperty('fillColor', color)"
            :title="color"
          >
            <span v-if="color === 'transparent'" class="no-fill">✕</span>
          </button>
        </div>
      </div>
      <div class="property-row full">
        <label>Stroke Color</label>
        <div class="color-palette">
          <button
            v-for="color in strokeColorPalette"
            :key="'stroke-' + color"
            class="color-swatch"
            :class="{ active: shape.strokeColor === color }"
            :style="{ backgroundColor: color }"
            @click="updateProperty('strokeColor', color)"
            :title="color"
          ></button>
        </div>
      </div>
      <div class="property-row">
        <label>Stroke Width</label>
        <input 
          type="number" 
          :value="shape.strokeWidth || 2" 
          @input="updateProperty('strokeWidth', parseFloat($event.target.value))"
          min="0"
          max="50"
        />
      </div>
      <div class="property-row">
        <label>Opacity</label>
        <input 
          type="range" 
          :value="(shape.opacity || 1) * 100" 
          @input="updateProperty('opacity', parseFloat($event.target.value) / 100)"
          min="0"
          max="100"
        />
        <span class="value">{{ Math.round((shape.opacity || 1) * 100) }}%</span>
      </div>
    </div>

    <div class="property-section" v-if="isText">
      <h4>Text</h4>
      <div class="property-row full">
        <textarea 
          :value="shape.textContent || ''"
          @input="updateProperty('textContent', $event.target.value)"
          placeholder="Enter text..."
        ></textarea>
      </div>
      <div class="property-row">
        <label>Font Size</label>
        <input 
          type="number" 
          :value="shape.fontSize || 24" 
          @input="updateProperty('fontSize', parseInt($event.target.value))"
          min="8"
          max="200"
        />
      </div>
      <div class="property-row">
        <label>Font</label>
        <select 
          :value="shape.fontFamily || 'Arial'"
          @input="updateProperty('fontFamily', $event.target.value)"
        >
          <option value="Arial">Arial</option>
          <option value="Helvetica">Helvetica</option>
          <option value="Times New Roman">Times New Roman</option>
          <option value="Georgia">Georgia</option>
          <option value="Courier New">Courier New</option>
          <option value="Verdana">Verdana</option>
        </select>
      </div>
    </div>

    <div class="property-section">
      <h4>Layer</h4>
      <div class="property-row">
        <label>Z-Index</label>
        <input 
          type="number" 
          :value="shape.zIndex || 0" 
          @input="updateProperty('zIndex', parseInt($event.target.value))"
        />
      </div>
    </div>

    <div class="actions">
      <button class="delete-btn" @click="deleteShape">
        Delete Shape
      </button>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useCanvasStore } from '../stores/canvasStore';
import { SHAPE_TYPES } from '../utils/shapes';

const store = useCanvasStore();

const shape = computed(() => store.selectedShape);

const hasSize = computed(() => {
  if (!shape.value) return false;
  return shape.value.width !== undefined || 
         shape.value.height !== undefined || 
         shape.value.radius !== undefined;
});

const isLine = computed(() => {
  if (!shape.value) return false;
  return shape.value.type === SHAPE_TYPES.LINE || 
         shape.value.type === SHAPE_TYPES.ARROW;
});

const isText = computed(() => {
  if (!shape.value) return false;
  return shape.value.type === SHAPE_TYPES.TEXT;
});

// Color palettes
const fillColorPalette = [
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

function updateProperty(property, value) {
  if (shape.value) {
    store.updateShape(shape.value.id, { [property]: value });
  }
}

function deleteShape() {
  if (shape.value) {
    store.removeShape(shape.value.id);
  }
}
</script>

<style scoped>
.properties-panel {
  width: 220px;
  background: #16213e;
  border-left: 1px solid #0f3460;
  padding: 15px;
  overflow-y: auto;
  color: #e2e8f0;
}

h3 {
  font-size: 14px;
  font-weight: 600;
  margin-bottom: 15px;
  padding-bottom: 10px;
  border-bottom: 1px solid #0f3460;
}

.property-section {
  margin-bottom: 20px;
}

h4 {
  font-size: 11px;
  font-weight: 500;
  color: #94a3b8;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin-bottom: 10px;
}

.property-row {
  display: flex;
  align-items: center;
  margin-bottom: 8px;
  gap: 8px;
}

.property-row.full {
  flex-direction: column;
  align-items: stretch;
}

.property-row label {
  font-size: 12px;
  color: #94a3b8;
  width: 70px;
  flex-shrink: 0;
}

.property-row input[type="number"],
.property-row input[type="text"],
.property-row select {
  flex: 1;
  background: #0f3460;
  border: 1px solid #1a4480;
  border-radius: 4px;
  padding: 6px 8px;
  color: #e2e8f0;
  font-size: 12px;
  outline: none;
}

.property-row input[type="number"]:focus,
.property-row input[type="text"]:focus,
.property-row select:focus {
  border-color: #3498db;
}

.property-row input[type="color"] {
  width: 60px;
  height: 28px;
  border: none;
  border-radius: 4px;
  cursor: pointer;
  padding: 0;
  background: transparent;
}

.property-row input[type="color"]::-webkit-color-swatch-wrapper {
  padding: 0;
}

.property-row input[type="color"]::-webkit-color-swatch {
  border: 2px solid #1a4480;
  border-radius: 4px;
}

.color-palette {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 6px;
  width: 100%;
  margin-top: 6px;
}

.color-swatch {
  width: 28px;
  height: 28px;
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
  transform: scale(1.1);
  border-color: rgba(255, 255, 255, 0.5);
}

.color-swatch.active {
  border-color: #3498db;
  box-shadow: 0 0 0 2px rgba(52, 152, 219, 0.4);
}

.color-swatch.transparent {
  border: 1px dashed #64748b;
}

.color-swatch .no-fill {
  color: #64748b;
  font-size: 12px;
  font-weight: bold;
}

.property-row input[type="range"] {
  flex: 1;
  height: 4px;
  -webkit-appearance: none;
  background: #0f3460;
  border-radius: 2px;
}

.property-row input[type="range"]::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: #3498db;
  cursor: pointer;
}

.property-row textarea {
  width: 100%;
  min-height: 60px;
  background: #0f3460;
  border: 1px solid #1a4480;
  border-radius: 4px;
  padding: 8px;
  color: #e2e8f0;
  font-size: 12px;
  resize: vertical;
  outline: none;
  font-family: inherit;
}

.property-row textarea:focus {
  border-color: #3498db;
}

.property-row .unit,
.property-row .value {
  font-size: 11px;
  color: #94a3b8;
  width: 30px;
  text-align: right;
}

.actions {
  margin-top: 20px;
  padding-top: 15px;
  border-top: 1px solid #0f3460;
}

.delete-btn {
  width: 100%;
  padding: 10px;
  background: rgba(231, 76, 60, 0.2);
  color: #e74c3c;
  border: 1px solid rgba(231, 76, 60, 0.3);
  border-radius: 6px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s;
}

.delete-btn:hover {
  background: rgba(231, 76, 60, 0.3);
}
</style>
