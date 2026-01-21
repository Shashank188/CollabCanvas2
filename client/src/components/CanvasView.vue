<template>
  <div class="canvas-container" ref="containerRef">
    <canvas 
      ref="canvasRef"
      @mousedown="handleMouseDown"
      @mousemove="handleMouseMove"
      @mouseup="handleMouseUp"
      @mouseleave="handleMouseLeave"
      @dblclick="handleDoubleClick"
      @wheel="handleWheel"
      :style="{ cursor: cursorStyle }"
    ></canvas>
    
    <!-- Text input overlay -->
    <textarea
      v-if="isEditingText"
      ref="textInputRef"
      v-model="editingTextContent"
      class="text-input-overlay"
      :style="textInputStyle"
      @blur="finishTextEditing"
      @keydown.enter.exact="finishTextEditing"
      @keydown.escape="cancelTextEditing"
    ></textarea>
    
    <!-- Remote cursors -->
    <div 
      v-for="[oderId, cursor] in remoteCursorsArray" 
      :key="oderId"
      class="remote-cursor"
      :style="remoteCursorStyle(cursor)"
    >
      <svg viewBox="0 0 24 24" :fill="cursor.userColor">
        <path d="M3 3l7.07 16.97 2.51-7.39 7.39-2.51L3 3z"/>
      </svg>
      <span class="cursor-name" :style="{ backgroundColor: cursor.userColor }">
        {{ cursor.userName }}
      </span>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue';
import { useCanvasStore } from '../stores/canvasStore';
import { 
  TOOL_TYPES, 
  SHAPE_TYPES,
  drawShape, 
  isPointInShape, 
  getResizeHandle,
  getRotationHandle,
  getBoundingBox,
  calculateNewDimensions,
  calculateRotation,
  getCursorForHandle
} from '../utils/shapes';

const store = useCanvasStore();

// Refs
const containerRef = ref(null);
const canvasRef = ref(null);
const textInputRef = ref(null);
let ctx = null;
let animationFrameId = null;

// Canvas state
const canvasWidth = ref(0);
const canvasHeight = ref(0);

// Use store's zoom/pan values
const scale = computed(() => store.zoomLevel);
const panOffset = computed(() => store.panOffset);

// Interaction state
const isDragging = ref(false);
const isResizing = ref(false);
const isRotating = ref(false);
const isPanning = ref(false);
const isDrawing = ref(false);
const dragStart = ref({ x: 0, y: 0 });
const shapeStart = ref(null);
const shapeBeforeInteraction = ref(null); // Store shape state before drag/resize/rotate for undo
const activeHandle = ref(null);
const tempShape = ref(null);

// Text editing
const isEditingText = ref(false);
const editingTextContent = ref('');
const editingShapeId = ref(null);

// Computed
const currentTool = computed(() => store.currentTool);
const shapes = computed(() => store.sortedShapes);
const selectedShapeId = computed(() => store.selectedShapeId);
const selectedShape = computed(() => store.selectedShape);

// Remote cursors from store (as array for v-for)
const remoteCursorsArray = computed(() => {
  return Array.from(store.remoteCursors.entries());
});

// Remote selections - get which shapes are selected by other users
const remoteSelections = computed(() => {
  const selections = {};
  for (const [oderId, cursor] of store.remoteCursors.entries()) {
    if (cursor.selectedShapeId) {
      if (!selections[cursor.selectedShapeId]) {
        selections[cursor.selectedShapeId] = [];
      }
      selections[cursor.selectedShapeId].push({
        oderId,
        userName: cursor.userName,
        userColor: cursor.userColor
      });
    }
  }
  return selections;
});

const cursorStyle = computed(() => {
  if (isPanning.value) return 'grabbing';
  if (activeHandle.value) return getCursorForHandle(activeHandle.value);
  if (currentTool.value === TOOL_TYPES.SELECT) {
    if (selectedShape.value) return 'move';
    return 'default';
  }
  return 'crosshair';
});

const textInputStyle = computed(() => {
  if (!isEditingText.value || !editingShapeId.value) return {};
  
  const shape = shapes.value.find(s => s.id === editingShapeId.value);
  if (!shape) return {};
  
  return {
    left: (shape.x * scale.value + panOffset.value.x) + 'px',
    top: (shape.y * scale.value + panOffset.value.y) + 'px',
    fontSize: (shape.fontSize * scale.value) + 'px',
    fontFamily: shape.fontFamily,
    color: shape.strokeColor,
    minWidth: ((shape.width || 200) * scale.value) + 'px',
    transform: `rotate(${shape.rotation || 0}deg)`
  };
});

// Calculate remote cursor position in screen coordinates
function remoteCursorStyle(cursor) {
  const screenX = cursor.x * scale.value + panOffset.value.x;
  const screenY = cursor.y * scale.value + panOffset.value.y;
  return {
    left: screenX + 'px',
    top: screenY + 'px',
    '--cursor-color': cursor.userColor
  };
}

// Lifecycle
onMounted(() => {
  initCanvas();
  window.addEventListener('resize', handleResize);
  window.addEventListener('mouseup', handleGlobalMouseUp);
  startRenderLoop();
});

onUnmounted(() => {
  window.removeEventListener('resize', handleResize);
  window.removeEventListener('mouseup', handleGlobalMouseUp);
  if (animationFrameId) {
    cancelAnimationFrame(animationFrameId);
  }
});

// Global mouseup handler to catch drag end even when cursor is outside canvas
function handleGlobalMouseUp(e) {
  if (isDragging.value || isResizing.value || isRotating.value) {
    handleMouseUp(e);
  }
}

// Watch for shape changes
watch(shapes, () => {
  // Shapes changed, will be rendered in next frame
}, { deep: true });

// Canvas initialization
function initCanvas() {
  const canvas = canvasRef.value;
  const container = containerRef.value;
  
  if (!canvas || !container) return;
  
  ctx = canvas.getContext('2d');
  handleResize();
}

function handleResize() {
  const container = containerRef.value;
  const canvas = canvasRef.value;
  
  if (!container || !canvas) return;
  
  const rect = container.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  
  canvasWidth.value = rect.width;
  canvasHeight.value = rect.height;
  
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  canvas.style.width = rect.width + 'px';
  canvas.style.height = rect.height + 'px';
  
  ctx.scale(dpr, dpr);
}

// Render loop
function startRenderLoop() {
  function render() {
    draw();
    animationFrameId = requestAnimationFrame(render);
  }
  render();
}

function draw() {
  if (!ctx) return;
  
  // Clear canvas
  ctx.fillStyle = '#1a1a2e';
  ctx.fillRect(0, 0, canvasWidth.value, canvasHeight.value);
  
  // Draw grid
  drawGrid();
  
  // Apply transformations
  ctx.save();
  ctx.translate(panOffset.value.x, panOffset.value.y);
  ctx.scale(scale.value, scale.value);
  
  // Get remote selections
  const remoteSelectionsMap = remoteSelections.value;
  
  // Draw all shapes
  for (const shape of shapes.value) {
    const isSelected = shape.id === selectedShapeId.value;
    const remoteUsers = remoteSelectionsMap[shape.id];
    
    // Draw the shape
    drawShape(ctx, shape, isSelected, store.userColor);
    
    // Draw remote selection indicators
    if (remoteUsers && remoteUsers.length > 0 && !isSelected) {
      drawRemoteSelection(ctx, shape, remoteUsers);
    }
  }
  
  // Draw temp shape (while creating)
  if (tempShape.value) {
    drawShape(ctx, tempShape.value, false);
  }
  
  ctx.restore();
}

function drawGrid() {
  const gridSize = 20 * scale.value;
  const offsetX = panOffset.value.x % gridSize;
  const offsetY = panOffset.value.y % gridSize;
  
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.lineWidth = 1;
  
  // Vertical lines
  for (let x = offsetX; x < canvasWidth.value; x += gridSize) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvasHeight.value);
    ctx.stroke();
  }
  
  // Horizontal lines
  for (let y = offsetY; y < canvasHeight.value; y += gridSize) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvasWidth.value, y);
    ctx.stroke();
  }
}

// Draw remote user selection indicator on a shape
function drawRemoteSelection(ctx, shape, remoteUsers) {
  const bbox = getBoundingBox(shape);
  
  ctx.save();
  
  // Apply rotation if needed
  if (shape.rotation) {
    const centerX = bbox.x + bbox.width / 2;
    const centerY = bbox.y + bbox.height / 2;
    ctx.translate(centerX, centerY);
    ctx.rotate(shape.rotation * Math.PI / 180);
    ctx.translate(-centerX, -centerY);
  }
  
  // Use the first remote user's color for the selection border
  const primaryUser = remoteUsers[0];
  
  // Draw dashed selection border
  ctx.strokeStyle = primaryUser.userColor;
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  ctx.strokeRect(bbox.x - 4, bbox.y - 4, bbox.width + 8, bbox.height + 8);
  ctx.setLineDash([]);
  
  // Draw user name label
  ctx.font = '11px sans-serif';
  const labelText = remoteUsers.length === 1 
    ? primaryUser.userName 
    : `${primaryUser.userName} +${remoteUsers.length - 1}`;
  const textMetrics = ctx.measureText(labelText);
  const labelWidth = textMetrics.width + 10;
  const labelHeight = 18;
  const labelX = bbox.x - 4;
  const labelY = bbox.y - labelHeight - 6;
  
  // Label background
  ctx.fillStyle = primaryUser.userColor;
  ctx.beginPath();
  ctx.roundRect(labelX, labelY, labelWidth, labelHeight, 4);
  ctx.fill();
  
  // Label text
  ctx.fillStyle = 'white';
  ctx.textBaseline = 'middle';
  ctx.fillText(labelText, labelX + 5, labelY + labelHeight / 2);
  
  ctx.restore();
}

// Get canvas coordinates from mouse event
function getCanvasCoords(e) {
  const rect = canvasRef.value.getBoundingClientRect();
  const x = (e.clientX - rect.left - panOffset.value.x) / scale.value;
  const y = (e.clientY - rect.top - panOffset.value.y) / scale.value;
  return { x, y };
}

// Mouse event handlers
function handleMouseDown(e) {
  const coords = getCanvasCoords(e);
  dragStart.value = coords;
  
  // Middle mouse button or space + click for panning
  if (e.button === 1 || (e.button === 0 && e.altKey)) {
    isPanning.value = true;
    return;
  }
  
  if (currentTool.value === TOOL_TYPES.SELECT) {
    handleSelectMouseDown(coords, e);
  } else {
    handleDrawMouseDown(coords);
  }
}

function handleMouseMove(e) {
  const coords = getCanvasCoords(e);
  
  // Send cursor position to server
  store.sendCursorPosition(coords.x, coords.y);
  
  if (isPanning.value) {
    store.setPan(
      panOffset.value.x + e.movementX,
      panOffset.value.y + e.movementY
    );
    return;
  }
  
  if (currentTool.value === TOOL_TYPES.SELECT) {
    handleSelectMouseMove(coords, e);
  } else if (isDrawing.value) {
    handleDrawMouseMove(coords);
  }
}

function handleMouseUp(e) {
  if (isPanning.value) {
    isPanning.value = false;
    return;
  }
  
  if (currentTool.value !== TOOL_TYPES.SELECT && isDrawing.value) {
    handleDrawMouseUp();
  }
  
  // If we were dragging/resizing/rotating, commit the change to history
  if ((isDragging.value || isResizing.value || isRotating.value) && 
      selectedShape.value && shapeBeforeInteraction.value) {
    // Only add to history if the shape actually changed
    const before = shapeBeforeInteraction.value;
    const after = selectedShape.value;
    
    const hasChanged = 
      before.x !== after.x || 
      before.y !== after.y || 
      before.width !== after.width || 
      before.height !== after.height ||
      before.radius !== after.radius ||
      before.rotation !== after.rotation ||
      before.x2 !== after.x2 ||
      before.y2 !== after.y2;
    
    if (hasChanged) {
      // Manually add to undo history with start and end states
      store.addToHistory({
        type: 'update',
        shapeId: selectedShape.value.id,
        previousState: shapeBeforeInteraction.value,
        newState: {
          x: after.x,
          y: after.y,
          width: after.width,
          height: after.height,
          radius: after.radius,
          rotation: after.rotation,
          x2: after.x2,
          y2: after.y2
        }
      });
    }
  }
  
  isDragging.value = false;
  isResizing.value = false;
  isRotating.value = false;
  shapeStart.value = null;
  shapeBeforeInteraction.value = null;
  activeHandle.value = null;
}

function handleMouseLeave(e) {
  // Don't call handleMouseUp on mouseleave to preserve drag state
  // User might drag outside canvas temporarily
}

// Select tool handlers
function handleSelectMouseDown(coords, e) {
  const { x, y } = coords;
  
  // Check if clicking on a resize handle of selected shape
  if (selectedShape.value) {
    const rotationHandle = getRotationHandle(x, y, selectedShape.value);
    if (rotationHandle) {
      isRotating.value = true;
      shapeStart.value = { ...selectedShape.value };
      // Save full shape state for undo (only save start state, not intermediate)
      shapeBeforeInteraction.value = { ...selectedShape.value };
      return;
    }
    
    const handle = getResizeHandle(x, y, selectedShape.value);
    if (handle) {
      isResizing.value = true;
      activeHandle.value = handle;
      shapeStart.value = { ...selectedShape.value, ...getBoundingBox(selectedShape.value) };
      // Save full shape state for undo
      shapeBeforeInteraction.value = { ...selectedShape.value };
      return;
    }
  }
  
  // Check if clicking on a shape
  // Iterate in reverse to select topmost shape
  for (let i = shapes.value.length - 1; i >= 0; i--) {
    const shape = shapes.value[i];
    if (isPointInShape(x, y, shape)) {
      store.selectShape(shape.id);
      isDragging.value = true;
      shapeStart.value = { x: shape.x, y: shape.y, x2: shape.x2, y2: shape.y2 };
      // Save full shape state for undo (only save start state, not intermediate)
      shapeBeforeInteraction.value = { ...shape };
      return;
    }
  }
  
  // Clicked on empty space
  store.clearSelection();
}

function handleSelectMouseMove(coords, e) {
  const { x, y } = coords;
  const dx = x - dragStart.value.x;
  const dy = y - dragStart.value.y;
  
  if (isRotating.value && selectedShape.value && shapeStart.value) {
    const bbox = getBoundingBox(shapeStart.value);
    const centerX = bbox.x + bbox.width / 2;
    const centerY = bbox.y + bbox.height / 2;
    const rotation = calculateRotation(centerX, centerY, x, y);
    // Don't add to history during rotation - will save on mouseUp
    store.updateShape(selectedShape.value.id, { rotation }, false);
  } else if (isResizing.value && selectedShape.value && shapeStart.value) {
    handleShapeResize(dx, dy, e.shiftKey);
  } else if (isDragging.value && selectedShape.value && shapeStart.value) {
    const updates = {
      x: shapeStart.value.x + dx,
      y: shapeStart.value.y + dy
    };
    
    // For lines and arrows, also update x2, y2
    if (selectedShape.value.type === SHAPE_TYPES.LINE || 
        selectedShape.value.type === SHAPE_TYPES.ARROW) {
      updates.x2 = shapeStart.value.x2 + dx;
      updates.y2 = shapeStart.value.y2 + dy;
    }
    
    // Don't add to history during drag - will save on mouseUp
    store.updateShape(selectedShape.value.id, updates, false);
  } else if (!isDragging.value && !isResizing.value && !isRotating.value && selectedShape.value) {
    // Update cursor based on what's under the mouse
    const rotationHandle = getRotationHandle(x, y, selectedShape.value);
    if (rotationHandle) {
      activeHandle.value = 'rotate';
      return;
    }
    
    const handle = getResizeHandle(x, y, selectedShape.value);
    activeHandle.value = handle;
  }
}

function handleShapeResize(dx, dy, shiftKey) {
  if (!selectedShape.value || !shapeStart.value) return;
  
  const shape = selectedShape.value;
  
  if (shape.type === SHAPE_TYPES.CIRCLE) {
    // For circles, resize the radius
    const newDims = calculateNewDimensions(activeHandle.value, shapeStart.value, dx, dy, true);
    const newRadius = Math.max(10, Math.min(newDims.width, newDims.height) / 2);
    
    let newX = shape.x;
    let newY = shape.y;
    
    // Adjust center based on handle
    if (activeHandle.value.includes('w')) newX = shapeStart.value.x - shapeStart.value.radius + newRadius + dx;
    if (activeHandle.value.includes('n')) newY = shapeStart.value.y - shapeStart.value.radius + newRadius + dy;
    
    // Don't add to history during resize - will save on mouseUp
    store.updateShape(shape.id, { radius: newRadius }, false);
  } else if (shape.type === SHAPE_TYPES.LINE || shape.type === SHAPE_TYPES.ARROW) {
    // For lines, resize by moving endpoints
    let updates = {};
    if (activeHandle.value === 'nw' || activeHandle.value === 'w' || activeHandle.value === 'sw') {
      updates.x = shapeStart.value.x + dx;
      if (activeHandle.value !== 'w') updates.y = shapeStart.value.y + dy;
    }
    if (activeHandle.value === 'ne' || activeHandle.value === 'e' || activeHandle.value === 'se') {
      updates.x2 = shapeStart.value.x2 + dx;
      if (activeHandle.value !== 'e') updates.y2 = shapeStart.value.y2 + dy;
    }
    if (activeHandle.value === 'n') updates.y = shapeStart.value.y + dy;
    if (activeHandle.value === 's') updates.y2 = shapeStart.value.y2 + dy;
    
    // Don't add to history during resize - will save on mouseUp
    store.updateShape(shape.id, updates, false);
  } else {
    // Rectangle and Text
    const newDims = calculateNewDimensions(activeHandle.value, shapeStart.value, dx, dy, shiftKey);
    // Don't add to history during resize - will save on mouseUp
    store.updateShape(shape.id, {
      x: newDims.x,
      y: newDims.y,
      width: newDims.width,
      height: newDims.height
    }, false);
  }
}

// Draw tool handlers
function handleDrawMouseDown(coords) {
  isDrawing.value = true;
  dragStart.value = coords;
  
  // Create temp shape
  tempShape.value = createTempShape(coords);
}

function handleDrawMouseMove(coords) {
  if (!tempShape.value) return;
  
  updateTempShape(coords);
}

function handleDrawMouseUp() {
  if (!tempShape.value) return;
  
  // Finalize the shape
  const finalShape = { ...tempShape.value };
  
  // Check minimum size
  const hasValidSize = checkValidSize(finalShape);
  
  if (hasValidSize) {
    store.addShape(finalShape.type, finalShape.x, finalShape.y, finalShape);
  }
  
  tempShape.value = null;
  isDrawing.value = false;
  
  // Switch to select tool after creating a shape
  if (hasValidSize) {
    store.setTool(TOOL_TYPES.SELECT);
  }
}

function createTempShape(coords) {
  const { x, y } = coords;
  const styles = store.currentStyles;
  
  switch (currentTool.value) {
    case TOOL_TYPES.RECTANGLE:
      return {
        type: SHAPE_TYPES.RECTANGLE,
        x, y, width: 0, height: 0,
        ...styles
      };
    case TOOL_TYPES.CIRCLE:
      return {
        type: SHAPE_TYPES.CIRCLE,
        x, y, radius: 0,
        ...styles
      };
    case TOOL_TYPES.LINE:
      return {
        type: SHAPE_TYPES.LINE,
        x, y, x2: x, y2: y,
        ...styles,
        fillColor: 'transparent'
      };
    case TOOL_TYPES.ARROW:
      return {
        type: SHAPE_TYPES.ARROW,
        x, y, x2: x, y2: y,
        ...styles,
        fillColor: styles.strokeColor
      };
    case TOOL_TYPES.TEXT:
      return {
        type: SHAPE_TYPES.TEXT,
        x, y, width: 200, height: 40,
        textContent: 'Text',
        ...styles,
        fillColor: 'transparent'
      };
    default:
      return null;
  }
}

function updateTempShape(coords) {
  const { x, y } = coords;
  const dx = x - dragStart.value.x;
  const dy = y - dragStart.value.y;
  
  switch (tempShape.value.type) {
    case SHAPE_TYPES.RECTANGLE:
      tempShape.value.width = Math.abs(dx);
      tempShape.value.height = Math.abs(dy);
      tempShape.value.x = dx < 0 ? x : dragStart.value.x;
      tempShape.value.y = dy < 0 ? y : dragStart.value.y;
      break;
    case SHAPE_TYPES.CIRCLE:
      tempShape.value.radius = Math.sqrt(dx * dx + dy * dy);
      break;
    case SHAPE_TYPES.LINE:
    case SHAPE_TYPES.ARROW:
      tempShape.value.x2 = x;
      tempShape.value.y2 = y;
      break;
    case SHAPE_TYPES.TEXT:
      tempShape.value.width = Math.max(100, Math.abs(dx));
      tempShape.value.height = Math.max(30, Math.abs(dy));
      break;
  }
}

function checkValidSize(shape) {
  switch (shape.type) {
    case SHAPE_TYPES.RECTANGLE:
    case SHAPE_TYPES.TEXT:
      return shape.width > 10 && shape.height > 10;
    case SHAPE_TYPES.CIRCLE:
      return shape.radius > 5;
    case SHAPE_TYPES.LINE:
    case SHAPE_TYPES.ARROW:
      const length = Math.sqrt(
        Math.pow(shape.x2 - shape.x, 2) + 
        Math.pow(shape.y2 - shape.y, 2)
      );
      return length > 10;
    default:
      return true;
  }
}

// Double click for text editing
function handleDoubleClick(e) {
  if (currentTool.value !== TOOL_TYPES.SELECT) return;
  
  const coords = getCanvasCoords(e);
  
  // Check if clicked on a text shape
  for (let i = shapes.value.length - 1; i >= 0; i--) {
    const shape = shapes.value[i];
    if (shape.type === SHAPE_TYPES.TEXT && isPointInShape(coords.x, coords.y, shape)) {
      startTextEditing(shape);
      return;
    }
  }
}

function startTextEditing(shape) {
  isEditingText.value = true;
  editingShapeId.value = shape.id;
  editingTextContent.value = shape.textContent || '';
  
  nextTick(() => {
    if (textInputRef.value) {
      textInputRef.value.focus();
      textInputRef.value.select();
    }
  });
}

function finishTextEditing() {
  if (editingShapeId.value && editingTextContent.value.trim()) {
    store.updateShape(editingShapeId.value, { textContent: editingTextContent.value });
  }
  isEditingText.value = false;
  editingShapeId.value = null;
  editingTextContent.value = '';
}

function cancelTextEditing() {
  isEditingText.value = false;
  editingShapeId.value = null;
  editingTextContent.value = '';
}

// Wheel handler for zoom
function handleWheel(e) {
  e.preventDefault();
  
  const delta = e.deltaY > 0 ? 0.9 : 1.1;
  const newScale = Math.max(0.1, Math.min(5, scale.value * delta));
  
  // Zoom towards mouse position
  const rect = canvasRef.value.getBoundingClientRect();
  const mouseX = e.clientX - rect.left;
  const mouseY = e.clientY - rect.top;
  
  const scaleChange = newScale / scale.value;
  const newPanX = mouseX - (mouseX - panOffset.value.x) * scaleChange;
  const newPanY = mouseY - (mouseY - panOffset.value.y) * scaleChange;
  
  store.setPan(newPanX, newPanY);
  store.setZoom(newScale);
}
</script>

<style scoped>
.canvas-container {
  flex: 1;
  position: relative;
  overflow: hidden;
  background: #1a1a2e;
}

canvas {
  display: block;
}

.text-input-overlay {
  position: absolute;
  background: transparent;
  border: 2px solid #3498db;
  outline: none;
  resize: none;
  overflow: hidden;
  padding: 4px;
  z-index: 100;
}

.remote-cursor {
  position: absolute;
  pointer-events: none;
  z-index: 1000;
  transform: translate(-2px, -2px);
  transition: left 0.05s linear, top 0.05s linear;
}

.remote-cursor svg {
  width: 20px;
  height: 20px;
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.3));
}

.cursor-name {
  position: absolute;
  left: 18px;
  top: 14px;
  color: white;
  font-size: 11px;
  font-weight: 500;
  padding: 3px 8px;
  border-radius: 4px;
  white-space: nowrap;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);
}
</style>
