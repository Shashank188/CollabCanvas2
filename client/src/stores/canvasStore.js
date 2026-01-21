import { defineStore } from 'pinia';
import { ref, computed, watch } from 'vue';
import { v4 as uuidv4 } from 'uuid';
import { 
  saveShape, 
  saveShapes, 
  getShapesByCanvas, 
  deleteShape as deleteShapeFromDb,
  addPendingChange,
  getPendingChanges,
  clearPendingChanges,
  saveCanvasMeta,
  getCanvasMeta,
  exportPendingChangesForSync,
  clearShapes
} from '../utils/indexedDb';
import { TOOL_TYPES, createShape } from '../utils/shapes';

export const useCanvasStore = defineStore('canvas', () => {
  // State
  const canvasId = ref(getCanvasIdFromUrl() || uuidv4());
  const canvasName = ref('');
  const shapes = ref([]);
  const selectedShapeId = ref(null);
  const currentTool = ref(TOOL_TYPES.SELECT);
  const isOnline = ref(navigator.onLine);
  const isConnected = ref(false);
  const isJoining = ref(false);
  const activeUsers = ref([]);
  const pendingChanges = ref([]);
  const currentVersion = ref(0);
  const userId = ref(null);
  const userName = ref('User ' + Math.floor(Math.random() * 1000));
  const userColor = ref(getRandomColor());
  
  // Remote users' cursors and selections
  // Map of oderId -> { oderId, userName, userColor, x, y, selectedShapeId, lastUpdate }
  const remoteCursors = ref(new Map());
  
  // Undo/Redo history
  const undoStack = ref([]); // Stack of actions that can be undone
  const redoStack = ref([]); // Stack of actions that can be redone
  const maxHistorySize = 50; // Maximum number of actions to keep in history
  
  // Zoom state (shared between store and canvas)
  const zoomLevel = ref(1);
  const panOffset = ref({ x: 0, y: 0 });
  
  // WebSocket connection
  let ws = null;
  let reconnectTimeout = null;
  let pingInterval = null;
  let cursorThrottleTimeout = null;

  // Style defaults
  const currentStyles = ref({
    fillColor: '#3498db',
    strokeColor: '#2c3e50',
    strokeWidth: 2,
    opacity: 1,
    fontSize: 24,
    fontFamily: 'Arial'
  });

  // Computed
  const selectedShape = computed(() => 
    shapes.value.find(s => s.id === selectedShapeId.value)
  );

  const sortedShapes = computed(() => 
    [...shapes.value].sort((a, b) => (a.zIndex || 0) - (b.zIndex || 0))
  );

  // Get canvas ID from URL hash
  function getCanvasIdFromUrl() {
    const hash = window.location.hash;
    if (hash && hash.startsWith('#canvas=')) {
      return hash.substring(8);
    }
    return null;
  }

  // Update URL with canvas ID
  function updateUrlWithCanvasId(id) {
    window.history.replaceState(null, '', `#canvas=${id}`);
  }

  // Initialize
  async function initialize() {
    // Setup online/offline listeners
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('hashchange', handleHashChange);
    
    // Update URL with current canvas ID
    updateUrlWithCanvasId(canvasId.value);
    
    // Load cached shapes from IndexedDB
    await loadCachedData();
    
    // Load pending changes
    await loadPendingChanges();
    
    // Connect to WebSocket
    if (isOnline.value) {
      connectWebSocket();
    }
  }

  function handleHashChange() {
    const newCanvasId = getCanvasIdFromUrl();
    if (newCanvasId && newCanvasId !== canvasId.value) {
      joinCanvas(newCanvasId);
    }
  }

  // Join a specific canvas
  async function joinCanvas(newCanvasId) {
    if (isJoining.value) return;
    isJoining.value = true;

    try {
      // Leave current canvas
      if (isConnected.value && ws) {
        sendMessage('leave_canvas', {});
      }

      // Clear current state
      shapes.value = [];
      selectedShapeId.value = null;
      activeUsers.value = [];
      currentVersion.value = 0;

      // Update canvas ID
      canvasId.value = newCanvasId;
      updateUrlWithCanvasId(newCanvasId);

      // Load cached data for new canvas
      await loadCachedData();
      await loadPendingChanges();

      // Join new canvas via WebSocket
      if (isConnected.value && ws) {
        sendMessage('join_canvas', {
          canvasId: canvasId.value,
          userName: userName.value,
          userColor: userColor.value
        });
      }
    } finally {
      isJoining.value = false;
    }
  }

  // Create a new canvas
  async function createNewCanvas(name = 'New Canvas') {
    const newCanvasId = uuidv4();
    canvasName.value = name;
    await joinCanvas(newCanvasId);
    return newCanvasId;
  }

  function cleanup() {
    window.removeEventListener('online', handleOnline);
    window.removeEventListener('offline', handleOffline);
    window.removeEventListener('hashchange', handleHashChange);
    
    if (ws) {
      ws.close();
    }
    if (reconnectTimeout) {
      clearTimeout(reconnectTimeout);
    }
    if (pingInterval) {
      clearInterval(pingInterval);
    }
  }

  // WebSocket connection
  function connectWebSocket() {
    if (ws && ws.readyState === WebSocket.OPEN) return;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.hostname}:3001`;
    
    try {
      ws = new WebSocket(wsUrl);

      ws.onopen = () => {
        console.log('WebSocket connected');
        isConnected.value = true;
        
        // Join canvas
        sendMessage('join_canvas', {
          canvasId: canvasId.value,
          userName: userName.value,
          userColor: userColor.value
        });
        
        // Start ping interval
        pingInterval = setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            sendMessage('ping');
          }
        }, 30000);
      };

      ws.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data);
          handleServerMessage(message);
        } catch (error) {
          console.error('Error parsing message:', error);
        }
      };

      ws.onclose = () => {
        console.log('WebSocket disconnected');
        isConnected.value = false;
        
        if (pingInterval) {
          clearInterval(pingInterval);
        }
        
        // Attempt to reconnect if online
        if (isOnline.value) {
          reconnectTimeout = setTimeout(connectWebSocket, 3000);
        }
      };

      ws.onerror = (error) => {
        console.error('WebSocket error:', error);
      };
    } catch (error) {
      console.error('Failed to create WebSocket:', error);
    }
  }

  function sendMessage(type, payload = {}) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type, payload }));
    }
  }

  async function handleServerMessage(message) {
    const { type, payload } = message;
    console.log('[WS] Received:', type, payload);

    switch (type) {
      case 'connected':
        userId.value = payload.clientId;
        break;

      case 'canvas_state':
        // Full state received
        console.log('[WS] Canvas state received with', payload.shapes?.length || 0, 'shapes');
        canvasName.value = payload.canvas?.name || 'Canvas';
        
        // Add canvasId to all shapes for IndexedDB indexing
        const shapesWithCanvasId = (payload.shapes || []).map(s => ({
          ...s,
          canvasId: canvasId.value
        }));
        
        shapes.value = shapesWithCanvasId;
        currentVersion.value = payload.version || 0;
        activeUsers.value = payload.activeUsers || [];
        
        // Save to IndexedDB
        await clearShapes(canvasId.value);
        await saveShapes(shapesWithCanvasId);
        await saveCanvasMeta(canvasId.value, { version: currentVersion.value });
        
        // Sync any pending changes
        await syncPendingChanges();
        break;

      case 'shape_created':
        console.log('[WS] Shape created:', payload.shape?.id, 'by user:', payload.userId);
        {
          const existingShape = shapes.value.find(s => s.id === payload.shape.id);
          if (!existingShape) {
            const shapeWithCanvasId = { ...payload.shape, canvasId: canvasId.value };
            shapes.value = [...shapes.value, shapeWithCanvasId];
            await saveShape(shapeWithCanvasId);
            console.log('[WS] Added new shape to local state');
          } else {
            // Update the existing shape with server data
            const index = shapes.value.findIndex(s => s.id === payload.shape.id);
            shapes.value[index] = { ...payload.shape, canvasId: canvasId.value };
            console.log('[WS] Shape already exists, updated with server data');
          }
        }
        currentVersion.value = payload.version;
        break;

      case 'shape_updated':
        console.log('[WS] Shape updated:', payload.shape?.id, 'by user:', payload.userId);
        {
          const updateIndex = shapes.value.findIndex(s => s.id === payload.shape.id);
          if (updateIndex !== -1) {
            const updatedShape = { ...payload.shape, canvasId: canvasId.value };
            // Use array replacement for Vue reactivity
            const newShapes = [...shapes.value];
            newShapes[updateIndex] = updatedShape;
            shapes.value = newShapes;
            await saveShape(updatedShape);
            console.log('[WS] Updated shape in local state');
          } else {
            // Shape doesn't exist locally, add it
            const shapeWithCanvasId = { ...payload.shape, canvasId: canvasId.value };
            shapes.value = [...shapes.value, shapeWithCanvasId];
            await saveShape(shapeWithCanvasId);
            console.log('[WS] Shape not found locally, added it');
          }
        }
        currentVersion.value = payload.version;
        break;

      case 'shape_deleted':
        console.log('[WS] Shape deleted:', payload.shapeId, 'by user:', payload.userId);
        shapes.value = shapes.value.filter(s => s.id !== payload.shapeId);
        await deleteShapeFromDb(payload.shapeId);
        if (selectedShapeId.value === payload.shapeId) {
          selectedShapeId.value = null;
        }
        currentVersion.value = payload.version;
        break;

      case 'user_joined':
        console.log('[WS] User joined:', payload.userName);
        if (!activeUsers.value.find(u => u.id === payload.userId)) {
          activeUsers.value = [...activeUsers.value, {
            id: payload.userId,
            name: payload.userName,
            color: payload.userColor
          }];
        }
        break;

      case 'user_left':
        console.log('[WS] User left:', payload.userName);
        activeUsers.value = activeUsers.value.filter(u => u.id !== payload.userId);
        // Remove their cursor
        remoteCursors.value.delete(payload.userId);
        remoteCursors.value = new Map(remoteCursors.value);
        break;

      case 'cursor_moved':
        // Update remote user's cursor position
        {
          const cursor = {
            oderId: payload.userId,
            userName: payload.userName,
            userColor: payload.userColor,
            x: payload.x,
            y: payload.y,
            selectedShapeId: payload.selectedShapeId || null,
            lastUpdate: Date.now()
          };
          remoteCursors.value.set(payload.userId, cursor);
          // Trigger reactivity
          remoteCursors.value = new Map(remoteCursors.value);
        }
        break;

      case 'selection_changed':
        // Update remote user's selection
        {
          const existingCursor = remoteCursors.value.get(payload.userId);
          if (existingCursor) {
            existingCursor.selectedShapeId = payload.shapeId;
            remoteCursors.value.set(payload.userId, existingCursor);
            remoteCursors.value = new Map(remoteCursors.value);
          } else {
            // Create new cursor entry with just selection
            remoteCursors.value.set(payload.userId, {
              oderId: payload.userId,
              userName: payload.userName,
              userColor: payload.userColor,
              x: 0,
              y: 0,
              selectedShapeId: payload.shapeId,
              lastUpdate: Date.now()
            });
            remoteCursors.value = new Map(remoteCursors.value);
          }
        }
        break;

      case 'batch_sync_complete':
        console.log('[WS] Batch sync complete with', payload.results?.length || 0, 'results');
        
        // Apply the synced changes to local state (these are the offline changes we made)
        if (payload.results && payload.results.length > 0) {
          await applySyncResults(payload.results);
        }
        
        // Apply missed events (changes made by others while we were offline)
        if (payload.missedEvents && payload.missedEvents.length > 0) {
          await applyMissedEvents(payload.missedEvents);
        }
        
        // Clear pending changes after successful sync
        await clearPendingChanges(canvasId.value);
        pendingChanges.value = [];
        currentVersion.value = payload.version;
        break;

      case 'batch_sync_error':
        console.error('Batch sync error:', payload.error);
        break;

      case 'pong':
        // Keep-alive response
        break;

      case 'error':
        console.error('[WS] Server error:', payload.message);
        break;

      default:
        console.log('[WS] Unknown message type:', type);
    }
  }

  async function applyMissedEvents(events) {
    console.log('[Sync] Applying', events.length, 'missed events');
    let newShapes = [...shapes.value];
    
    for (const event of events) {
      const { event_type, event_data } = event;
      const data = typeof event_data === 'string' ? JSON.parse(event_data) : event_data;

      switch (event_type) {
        case 'create':
          if (!newShapes.find(s => s.id === data.shapeId)) {
            const shapeWithCanvasId = { ...data.shape, canvasId: canvasId.value };
            newShapes.push(shapeWithCanvasId);
            console.log('[Sync] Added missed shape:', data.shapeId);
          }
          break;
        case 'update':
          const idx = newShapes.findIndex(s => s.id === data.shapeId);
          if (idx !== -1) {
            newShapes[idx] = { ...newShapes[idx], ...data.updates };
            console.log('[Sync] Updated missed shape:', data.shapeId);
          }
          break;
        case 'delete':
          newShapes = newShapes.filter(s => s.id !== data.shapeId);
          console.log('[Sync] Deleted missed shape:', data.shapeId);
          break;
      }
    }
    
    shapes.value = newShapes;
    
    // Save updated shapes
    await saveShapes(newShapes);
  }

  // Apply sync results (our own offline changes that were synced)
  async function applySyncResults(results) {
    console.log('[Sync] Applying', results.length, 'sync results to local state');
    let newShapes = [...shapes.value];
    
    for (const result of results) {
      const { type, data } = result;
      
      if (!data) continue;
      
      switch (type) {
        case 'create':
          // Add the shape if it doesn't exist
          if (!newShapes.find(s => s.id === data.id)) {
            const shapeWithCanvasId = { ...data, canvasId: canvasId.value };
            newShapes.push(shapeWithCanvasId);
            await saveShape(shapeWithCanvasId);
            console.log('[Sync] Restored synced shape:', data.id);
          } else {
            // Update existing shape with server data
            const idx = newShapes.findIndex(s => s.id === data.id);
            if (idx !== -1) {
              newShapes[idx] = { ...data, canvasId: canvasId.value };
              await saveShape(newShapes[idx]);
              console.log('[Sync] Updated existing shape with server data:', data.id);
            }
          }
          break;
          
        case 'update':
          const idx = newShapes.findIndex(s => s.id === data.id);
          if (idx !== -1) {
            const updatedShape = { ...data, canvasId: canvasId.value };
            newShapes[idx] = updatedShape;
            await saveShape(updatedShape);
            console.log('[Sync] Updated synced shape:', data.id);
          } else {
            // Shape doesn't exist, add it
            const shapeWithCanvasId = { ...data, canvasId: canvasId.value };
            newShapes.push(shapeWithCanvasId);
            await saveShape(shapeWithCanvasId);
            console.log('[Sync] Added missing shape from update:', data.id);
          }
          break;
          
        case 'delete':
          const deleteId = data.id || data;
          newShapes = newShapes.filter(s => s.id !== deleteId);
          await deleteShapeFromDb(deleteId);
          console.log('[Sync] Confirmed deletion:', deleteId);
          break;
      }
    }
    
    shapes.value = newShapes;
  }

  // Online/Offline handlers
  async function handleOnline() {
    console.log('App is online');
    isOnline.value = true;
    connectWebSocket();
  }

  function handleOffline() {
    console.log('App is offline');
    isOnline.value = false;
    isConnected.value = false;
    
    if (ws) {
      ws.close();
    }
  }

  // Load cached data from IndexedDB
  async function loadCachedData() {
    try {
      const cachedShapes = await getShapesByCanvas(canvasId.value);
      if (cachedShapes.length > 0) {
        shapes.value = cachedShapes;
      }
      
      const meta = await getCanvasMeta(canvasId.value);
      if (meta) {
        currentVersion.value = meta.version || 0;
      }
    } catch (error) {
      console.error('Error loading cached data:', error);
    }
  }

  async function loadPendingChanges() {
    try {
      const changes = await getPendingChanges(canvasId.value);
      pendingChanges.value = changes;
    } catch (error) {
      console.error('Error loading pending changes:', error);
    }
  }

  async function syncPendingChanges() {
    if (pendingChanges.value.length === 0) return;
    if (!isConnected.value) return;

    try {
      const events = await exportPendingChangesForSync(canvasId.value);
      sendMessage('batch_sync', {
        events,
        lastKnownVersion: currentVersion.value
      });
    } catch (error) {
      console.error('Error syncing pending changes:', error);
    }
  }

  // History management
  function pushToUndoStack(action) {
    undoStack.value = [...undoStack.value, action].slice(-maxHistorySize);
    // Clear redo stack when a new action is performed
    redoStack.value = [];
  }

  // Public function to add to history (used by CanvasView for drag end)
  function addToHistory(action) {
    pushToUndoStack(action);
  }

  const canUndo = computed(() => undoStack.value.length > 0);
  const canRedo = computed(() => redoStack.value.length > 0);

  async function undo() {
    if (undoStack.value.length === 0) return;
    
    const action = undoStack.value[undoStack.value.length - 1];
    undoStack.value = undoStack.value.slice(0, -1);
    
    // Perform the reverse action
    switch (action.type) {
      case 'create':
        // Undo create = delete the shape
        await removeShapeInternal(action.shapeId, false);
        redoStack.value = [...redoStack.value, action];
        break;
        
      case 'delete':
        // Undo delete = recreate the shape
        await addShapeInternal(action.shape, false);
        redoStack.value = [...redoStack.value, action];
        break;
        
      case 'update':
        // Undo update = restore previous state
        await updateShapeInternal(action.shapeId, action.previousState, false);
        // Push the same action to redo - redo will apply newState
        redoStack.value = [...redoStack.value, action];
        break;
    }
  }

  async function redo() {
    if (redoStack.value.length === 0) return;
    
    const action = redoStack.value[redoStack.value.length - 1];
    redoStack.value = redoStack.value.slice(0, -1);
    
    // Perform the action again
    switch (action.type) {
      case 'create':
        // Redo create = add the shape back
        await addShapeInternal(action.shape, false);
        undoStack.value = [...undoStack.value, action];
        break;
        
      case 'delete':
        // Redo delete = delete the shape again
        await removeShapeInternal(action.shapeId, false);
        undoStack.value = [...undoStack.value, action];
        break;
        
      case 'update':
        // Redo update = apply the new state (restore to position after the original action)
        await updateShapeInternal(action.shapeId, action.newState, false);
        // Push the same action back to undo
        undoStack.value = [...undoStack.value, action];
        break;
    }
  }

  // Internal shape operations (used by undo/redo, doesn't add to history)
  async function addShapeInternal(shape, syncToServer = true) {
    const shapeWithCanvasId = { ...shape, canvasId: canvasId.value };
    shapes.value = [...shapes.value, shapeWithCanvasId];
    await saveShape(shapeWithCanvasId);
    
    if (syncToServer && isConnected.value) {
      sendMessage('shape_create', {
        shape,
        clientTimestamp: new Date().toISOString()
      });
    } else if (syncToServer && !isConnected.value) {
      await addPendingChange({
        canvasId: canvasId.value,
        type: 'create',
        data: shape
      });
      pendingChanges.value = [...pendingChanges.value, { type: 'create', data: shape }];
    }
  }

  async function updateShapeInternal(shapeId, updates, syncToServer = true) {
    const index = shapes.value.findIndex(s => s.id === shapeId);
    if (index === -1) return;
    
    const updatedShape = { ...shapes.value[index], ...updates };
    const newShapes = [...shapes.value];
    newShapes[index] = updatedShape;
    shapes.value = newShapes;
    await saveShape(updatedShape);
    
    if (syncToServer && isConnected.value) {
      sendMessage('shape_update', {
        shapeId,
        updates,
        clientTimestamp: new Date().toISOString()
      });
    } else if (syncToServer && !isConnected.value) {
      await addPendingChange({
        canvasId: canvasId.value,
        type: 'update',
        data: { id: shapeId, updates }
      });
      pendingChanges.value = [...pendingChanges.value, { type: 'update', data: { id: shapeId, updates } }];
    }
  }

  async function removeShapeInternal(shapeId, syncToServer = true) {
    const shape = shapes.value.find(s => s.id === shapeId);
    shapes.value = shapes.value.filter(s => s.id !== shapeId);
    await deleteShapeFromDb(shapeId);
    
    if (selectedShapeId.value === shapeId) {
      selectedShapeId.value = null;
    }
    
    if (syncToServer && isConnected.value) {
      sendMessage('shape_delete', {
        shapeId,
        clientTimestamp: new Date().toISOString()
      });
    } else if (syncToServer && !isConnected.value) {
      await addPendingChange({
        canvasId: canvasId.value,
        type: 'delete',
        data: { id: shapeId }
      });
      pendingChanges.value = [...pendingChanges.value, { type: 'delete', data: { id: shapeId } }];
    }
    
    return shape;
  }

  // Shape operations (public API - adds to history)
  async function addShape(type, x, y, options = {}) {
    const baseShape = createShape(type, x, y, {
      ...currentStyles.value,
      ...options
    });
    
    // Add canvasId for IndexedDB indexing
    const shape = { ...baseShape, canvasId: canvasId.value };
    
    // Add to undo history
    pushToUndoStack({
      type: 'create',
      shapeId: shape.id,
      shape: baseShape
    });
    
    // Add to local state (use array spread for reactivity)
    shapes.value = [...shapes.value, shape];
    
    // Save to IndexedDB
    await saveShape(shape);
    
    if (isConnected.value) {
      // Send to server (without canvasId, server has it from session)
      sendMessage('shape_create', {
        shape: baseShape,
        clientTimestamp: new Date().toISOString()
      });
      console.log('[WS] Sent shape_create:', baseShape.id);
    } else {
      // Add to pending changes
      await addPendingChange({
        canvasId: canvasId.value,
        type: 'create',
        data: baseShape
      });
      pendingChanges.value = [...pendingChanges.value, { type: 'create', data: baseShape }];
    }
    
    return shape;
  }

  async function updateShape(shapeId, updates, addToHistory = true) {
    const index = shapes.value.findIndex(s => s.id === shapeId);
    if (index === -1) return;
    
    const previousState = { ...shapes.value[index] };
    
    // Update local state (use array spread for reactivity)
    const updatedShape = { ...shapes.value[index], ...updates };
    const newShapes = [...shapes.value];
    newShapes[index] = updatedShape;
    shapes.value = newShapes;
    
    // Add to undo history (only for significant changes, not continuous dragging)
    if (addToHistory) {
      pushToUndoStack({
        type: 'update',
        shapeId,
        previousState,
        newState: updates
      });
    }
    
    // Save to IndexedDB
    await saveShape(updatedShape);
    
    if (isConnected.value) {
      // Send to server
      sendMessage('shape_update', {
        shapeId,
        updates,
        clientTimestamp: new Date().toISOString()
      });
    } else {
      // Add to pending changes
      await addPendingChange({
        canvasId: canvasId.value,
        type: 'update',
        data: { id: shapeId, updates }
      });
      pendingChanges.value = [...pendingChanges.value, { type: 'update', data: { id: shapeId, updates } }];
    }
  }

  async function removeShape(shapeId) {
    // Get the shape before removing (for undo)
    const shape = shapes.value.find(s => s.id === shapeId);
    if (!shape) return;
    
    // Add to undo history
    pushToUndoStack({
      type: 'delete',
      shapeId,
      shape: { ...shape }
    });
    
    // Remove from local state
    shapes.value = shapes.value.filter(s => s.id !== shapeId);
    
    // Remove from IndexedDB
    await deleteShapeFromDb(shapeId);
    
    if (selectedShapeId.value === shapeId) {
      selectedShapeId.value = null;
    }
    
    if (isConnected.value) {
      // Send to server
      sendMessage('shape_delete', {
        shapeId,
        clientTimestamp: new Date().toISOString()
      });
      console.log('[WS] Sent shape_delete:', shapeId);
    } else {
      // Add to pending changes
      await addPendingChange({
        canvasId: canvasId.value,
        type: 'delete',
        data: { id: shapeId }
      });
      pendingChanges.value = [...pendingChanges.value, { type: 'delete', data: { id: shapeId } }];
    }
  }

  // Zoom functions
  function setZoom(newZoom) {
    zoomLevel.value = Math.max(0.1, Math.min(5, newZoom));
  }

  function zoomIn() {
    setZoom(zoomLevel.value * 1.2);
  }

  function zoomOut() {
    setZoom(zoomLevel.value / 1.2);
  }

  function resetView() {
    zoomLevel.value = 1;
    panOffset.value = { x: 0, y: 0 };
  }

  function setPan(x, y) {
    panOffset.value = { x, y };
  }

  function selectShape(shapeId) {
    const previousSelection = selectedShapeId.value;
    selectedShapeId.value = shapeId;
    
    // Broadcast selection change if it changed
    if (previousSelection !== shapeId) {
      sendSelectionChange(shapeId);
    }
  }

  function clearSelection() {
    if (selectedShapeId.value !== null) {
      selectedShapeId.value = null;
      sendSelectionChange(null);
    }
  }

  function setTool(tool) {
    currentTool.value = tool;
    if (tool !== TOOL_TYPES.SELECT) {
      clearSelection();
    }
  }

  function setStyle(styleName, value) {
    currentStyles.value[styleName] = value;
    
    // If a shape is selected, update its style
    if (selectedShapeId.value) {
      updateShape(selectedShapeId.value, { [styleName]: value });
    }
  }

  // Send cursor position with throttling (max 30fps)
  function sendCursorPosition(x, y) {
    if (!isConnected.value) return;
    
    // Throttle cursor updates to reduce network traffic
    if (cursorThrottleTimeout) return;
    
    cursorThrottleTimeout = setTimeout(() => {
      cursorThrottleTimeout = null;
    }, 33); // ~30fps
    
    sendMessage('cursor_move', { 
      x, 
      y, 
      selectedShapeId: selectedShapeId.value 
    });
  }

  // Send selection change to other users
  function sendSelectionChange(shapeId) {
    if (isConnected.value) {
      sendMessage('selection_change', { shapeId });
    }
  }

  // Get shapes selected by remote users (for highlighting)
  function getRemoteSelections() {
    const selections = {};
    for (const [oderId, cursor] of remoteCursors.value) {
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
  }

  // Utility
  function getRandomColor() {
    const colors = [
      '#e74c3c', '#3498db', '#2ecc71', '#f39c12', 
      '#9b59b6', '#1abc9c', '#e67e22', '#34495e'
    ];
    return colors[Math.floor(Math.random() * colors.length)];
  }

  return {
    // State
    canvasId,
    canvasName,
    shapes,
    sortedShapes,
    selectedShapeId,
    selectedShape,
    currentTool,
    currentStyles,
    isOnline,
    isConnected,
    isJoining,
    activeUsers,
    pendingChanges,
    currentVersion,
    userId,
    userName,
    userColor,
    remoteCursors,
    zoomLevel,
    panOffset,
    canUndo,
    canRedo,

    // Actions
    initialize,
    cleanup,
    joinCanvas,
    createNewCanvas,
    addShape,
    updateShape,
    removeShape,
    selectShape,
    clearSelection,
    setTool,
    setStyle,
    sendCursorPosition,
    sendSelectionChange,
    getRemoteSelections,
    
    // Undo/Redo
    undo,
    redo,
    addToHistory,
    
    // Zoom/Pan
    zoomIn,
    zoomOut,
    setZoom,
    resetView,
    setPan
  };
});
