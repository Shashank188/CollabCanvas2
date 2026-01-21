import { WebSocketServer } from 'ws';
import { v4 as uuidv4 } from 'uuid';
import canvasService from '../services/canvasService.js';

class CollabWebSocketServer {
  constructor() {
    this.wss = null;
    this.clients = new Map(); // Map of clientId -> { ws, canvasId, userId, sessionId }
    this.canvasRooms = new Map(); // Map of canvasId -> Set of clientIds
  }

  initialize(server) {
    this.wss = new WebSocketServer({ server });

    this.wss.on('connection', (ws) => {
      const clientId = uuidv4();
      console.log(`Client connected: ${clientId}`);

      this.clients.set(clientId, { ws, canvasId: null, userId: null, sessionId: null });

      ws.on('message', async (data) => {
        try {
          const message = JSON.parse(data.toString());
          await this.handleMessage(clientId, message);
        } catch (error) {
          console.error('Error handling message:', error);
          this.sendToClient(clientId, {
            type: 'error',
            message: error.message
          });
        }
      });

      ws.on('close', async () => {
        console.log(`Client disconnected: ${clientId}`);
        await this.handleDisconnect(clientId);
      });

      ws.on('error', (error) => {
        console.error(`WebSocket error for client ${clientId}:`, error);
      });

      // Send connection acknowledgment
      this.sendToClient(clientId, {
        type: 'connected',
        clientId
      });
    });

    console.log('WebSocket server initialized');
  }

  async handleMessage(clientId, message) {
    const { type, payload } = message;
    const client = this.clients.get(clientId);

    switch (type) {
      case 'join_canvas':
        await this.handleJoinCanvas(clientId, payload);
        break;

      case 'leave_canvas':
        await this.handleLeaveCanvas(clientId);
        break;

      case 'shape_create':
        await this.handleShapeCreate(clientId, payload);
        break;

      case 'shape_update':
        await this.handleShapeUpdate(clientId, payload);
        break;

      case 'shape_delete':
        await this.handleShapeDelete(clientId, payload);
        break;

      case 'batch_sync':
        await this.handleBatchSync(clientId, payload);
        break;

      case 'cursor_move':
        this.handleCursorMove(clientId, payload);
        break;

      case 'selection_change':
        this.handleSelectionChange(clientId, payload);
        break;

      case 'get_state':
        await this.handleGetState(clientId, payload);
        break;

      case 'ping':
        this.sendToClient(clientId, { type: 'pong', timestamp: Date.now() });
        break;

      default:
        console.warn(`Unknown message type: ${type}`);
    }
  }

  async handleJoinCanvas(clientId, payload) {
    const { canvasId, userName, userColor } = payload;
    const client = this.clients.get(clientId);

    console.log(`[WS] Client ${clientId} attempting to join canvas ${canvasId}`);

    // Leave any existing canvas
    if (client.canvasId) {
      await this.handleLeaveCanvas(clientId);
    }

    // Create or get canvas - use the provided canvasId
    let canvas = await canvasService.getCanvas(canvasId);
    if (!canvas) {
      console.log(`[WS] Canvas ${canvasId} not found, creating new one`);
      canvas = await canvasService.createCanvasWithId(canvasId, 'New Canvas');
    }

    // Create session
    const session = await canvasService.createSession(canvasId, userName, userColor);
    const userId = session.id;

    // Update client info
    client.canvasId = canvasId;
    client.userId = userId;
    client.sessionId = session.id;
    client.userName = userName;
    client.userColor = userColor;

    // Add to canvas room
    if (!this.canvasRooms.has(canvasId)) {
      this.canvasRooms.set(canvasId, new Set());
    }
    this.canvasRooms.get(canvasId).add(clientId);

    console.log(`[WS] Canvas room ${canvasId} now has ${this.canvasRooms.get(canvasId).size} clients`);

    // Get current canvas state
    const shapes = await canvasService.getShapes(canvasId);
    const latestVersion = await canvasService.getLatestVersion(canvasId);
    const activeSessions = await canvasService.getActiveSessions(canvasId);

    console.log(`[WS] Sending canvas state with ${shapes.length} shapes to client ${clientId}`);

    // Send initial state to joining client
    this.sendToClient(clientId, {
      type: 'canvas_state',
      payload: {
        canvas,
        shapes: shapes.map(this.transformShapeForClient),
        version: latestVersion,
        activeUsers: activeSessions.map(s => ({
          id: s.id,
          name: s.user_name,
          color: s.user_color
        }))
      }
    });

    // Broadcast user joined to other clients
    this.broadcastToCanvas(canvasId, {
      type: 'user_joined',
      payload: {
        userId,
        userName,
        userColor
      }
    }, clientId);

    console.log(`[WS] Client ${clientId} joined canvas ${canvasId} as ${userName}`);
  }

  async handleLeaveCanvas(clientId) {
    const client = this.clients.get(clientId);
    if (!client || !client.canvasId) return;

    const { canvasId, sessionId, userId, userName } = client;

    // Remove from canvas room
    const room = this.canvasRooms.get(canvasId);
    if (room) {
      room.delete(clientId);
      if (room.size === 0) {
        this.canvasRooms.delete(canvasId);
      }
    }

    // Remove session
    if (sessionId) {
      await canvasService.removeSession(sessionId);
    }

    // Broadcast user left
    this.broadcastToCanvas(canvasId, {
      type: 'user_left',
      payload: { userId, userName }
    });

    // Clear client canvas info
    client.canvasId = null;
    client.userId = null;
    client.sessionId = null;
  }

  async handleShapeCreate(clientId, payload) {
    const client = this.clients.get(clientId);
    if (!client || !client.canvasId) {
      console.log(`[WS] shape_create ignored - client ${clientId} not in a canvas`);
      return;
    }

    const { canvasId, userId } = client;
    const { shape, clientTimestamp } = payload;

    console.log(`[WS] Shape create from client ${clientId}: ${shape.id} (${shape.type})`);

    // Create shape in database
    const createdShape = await canvasService.createShape(canvasId, shape, userId);

    // Create event
    const event = await canvasService.createEvent(
      canvasId,
      'create',
      { shapeId: createdShape.id, shape },
      userId,
      clientTimestamp
    );

    const room = this.canvasRooms.get(canvasId);
    console.log(`[WS] Broadcasting shape_created to ${room ? room.size : 0} clients in canvas ${canvasId}`);

    // Broadcast to all clients in the canvas (including sender for confirmation)
    this.broadcastToCanvas(canvasId, {
      type: 'shape_created',
      payload: {
        shape: this.transformShapeForClient(createdShape),
        version: event.version,
        userId
      }
    });
  }

  async handleShapeUpdate(clientId, payload) {
    const client = this.clients.get(clientId);
    if (!client || !client.canvasId) {
      console.log(`[WS] shape_update ignored - client ${clientId} not in a canvas`);
      return;
    }

    const { canvasId, userId } = client;
    const { shapeId, updates, clientTimestamp } = payload;

    console.log(`[WS] Shape update from client ${clientId}: ${shapeId}`);

    // Update shape in database
    const updatedShape = await canvasService.updateShape(shapeId, updates, userId);
    if (!updatedShape) {
      console.log(`[WS] Shape ${shapeId} not found for update`);
      return;
    }

    // Create event
    const event = await canvasService.createEvent(
      canvasId,
      'update',
      { shapeId, updates },
      userId,
      clientTimestamp
    );

    const room = this.canvasRooms.get(canvasId);
    console.log(`[WS] Broadcasting shape_updated to ${room ? room.size : 0} clients in canvas ${canvasId}`);

    // Broadcast to all clients in the canvas
    this.broadcastToCanvas(canvasId, {
      type: 'shape_updated',
      payload: {
        shape: this.transformShapeForClient(updatedShape),
        version: event.version,
        userId
      }
    });
  }

  async handleShapeDelete(clientId, payload) {
    const client = this.clients.get(clientId);
    if (!client || !client.canvasId) {
      console.log(`[WS] shape_delete ignored - client ${clientId} not in a canvas`);
      return;
    }

    const { canvasId, userId } = client;
    const { shapeId, clientTimestamp } = payload;

    console.log(`[WS] Shape delete from client ${clientId}: ${shapeId}`);

    // Soft delete shape
    await canvasService.deleteShape(shapeId, userId);

    // Create event
    const event = await canvasService.createEvent(
      canvasId,
      'delete',
      { shapeId },
      userId,
      clientTimestamp
    );

    const room = this.canvasRooms.get(canvasId);
    console.log(`[WS] Broadcasting shape_deleted to ${room ? room.size : 0} clients in canvas ${canvasId}`);

    // Broadcast to all clients
    this.broadcastToCanvas(canvasId, {
      type: 'shape_deleted',
      payload: {
        shapeId,
        version: event.version,
        userId
      }
    });
  }

  async handleBatchSync(clientId, payload) {
    const client = this.clients.get(clientId);
    if (!client || !client.canvasId) return;

    const { canvasId, userId } = client;
    const { events, lastKnownVersion } = payload;

    try {
      // Get events that happened while offline
      const missedEvents = await canvasService.getEventsSinceVersion(canvasId, lastKnownVersion);

      // Apply batch sync
      const results = await canvasService.batchSync(canvasId, events, userId);
      const latestVersion = await canvasService.getLatestVersion(canvasId);

      // Transform results for client (convert snake_case to camelCase)
      const transformedResults = results.map(r => ({
        type: r.type,
        data: r.data ? this.transformShapeForClient(r.data) : null,
        version: r.version
      }));

      // Send sync confirmation to the client
      this.sendToClient(clientId, {
        type: 'batch_sync_complete',
        payload: {
          results: transformedResults,
          missedEvents: missedEvents.map(e => ({
            ...e,
            eventData: typeof e.event_data === 'string' ? JSON.parse(e.event_data) : e.event_data
          })),
          version: latestVersion
        }
      });
      
      console.log(`[WS] Sent batch_sync_complete to ${clientId} with ${transformedResults.length} results`);

      // Broadcast changes to other clients
      for (const result of results) {
        let messageType;
        switch (result.type) {
          case 'create':
            messageType = 'shape_created';
            break;
          case 'update':
            messageType = 'shape_updated';
            break;
          case 'delete':
            messageType = 'shape_deleted';
            break;
        }

        this.broadcastToCanvas(canvasId, {
          type: messageType,
          payload: {
            shape: result.data ? this.transformShapeForClient(result.data) : null,
            shapeId: result.data?.id,
            version: result.version,
            userId
          }
        }, clientId);
      }
    } catch (error) {
      console.error('Batch sync error:', error);
      this.sendToClient(clientId, {
        type: 'batch_sync_error',
        payload: { error: error.message }
      });
    }
  }

  handleCursorMove(clientId, payload) {
    const client = this.clients.get(clientId);
    if (!client || !client.canvasId) return;

    // Broadcast cursor position to other clients (don't persist this)
    this.broadcastToCanvas(client.canvasId, {
      type: 'cursor_moved',
      payload: {
        userId: client.userId,
        userName: client.userName,
        userColor: client.userColor,
        x: payload.x,
        y: payload.y,
        selectedShapeId: payload.selectedShapeId || null
      }
    }, clientId);
  }

  handleSelectionChange(clientId, payload) {
    const client = this.clients.get(clientId);
    if (!client || !client.canvasId) return;

    // Broadcast selection change to other clients
    this.broadcastToCanvas(client.canvasId, {
      type: 'selection_changed',
      payload: {
        userId: client.userId,
        userName: client.userName,
        userColor: client.userColor,
        shapeId: payload.shapeId
      }
    }, clientId);
  }

  async handleGetState(clientId, payload) {
    const client = this.clients.get(clientId);
    if (!client || !client.canvasId) return;

    const { sinceVersion } = payload;
    const { canvasId } = client;

    if (sinceVersion !== undefined) {
      // Get events since version
      const events = await canvasService.getEventsSinceVersion(canvasId, sinceVersion);
      const latestVersion = await canvasService.getLatestVersion(canvasId);

      this.sendToClient(clientId, {
        type: 'state_update',
        payload: {
          events: events.map(e => ({
            ...e,
            eventData: typeof e.event_data === 'string' ? JSON.parse(e.event_data) : e.event_data
          })),
          version: latestVersion
        }
      });
    } else {
      // Get full state
      const shapes = await canvasService.getShapes(canvasId);
      const latestVersion = await canvasService.getLatestVersion(canvasId);

      this.sendToClient(clientId, {
        type: 'canvas_state',
        payload: {
          shapes: shapes.map(this.transformShapeForClient),
          version: latestVersion
        }
      });
    }
  }

  async handleDisconnect(clientId) {
    await this.handleLeaveCanvas(clientId);
    this.clients.delete(clientId);
  }

  sendToClient(clientId, message) {
    const client = this.clients.get(clientId);
    if (client && client.ws.readyState === 1) { // WebSocket.OPEN
      client.ws.send(JSON.stringify(message));
    }
  }

  broadcastToCanvas(canvasId, message, excludeClientId = null) {
    const room = this.canvasRooms.get(canvasId);
    if (!room) {
      console.log(`[WS] No room found for canvas ${canvasId}`);
      return;
    }

    const messageString = JSON.stringify(message);
    let sentCount = 0;
    
    for (const clientId of room) {
      if (clientId !== excludeClientId) {
        const client = this.clients.get(clientId);
        if (client && client.ws.readyState === 1) {
          client.ws.send(messageString);
          sentCount++;
        } else {
          console.log(`[WS] Client ${clientId} not ready (state: ${client?.ws?.readyState})`);
        }
      }
    }
    
    console.log(`[WS] Broadcast ${message.type} to ${sentCount}/${room.size} clients (excluded: ${excludeClientId ? 'yes' : 'no'})`);
  }

  transformShapeForClient(shape) {
    return {
      id: shape.id,
      type: shape.type,
      x: shape.x,
      y: shape.y,
      width: shape.width,
      height: shape.height,
      radius: shape.radius,
      rotation: shape.rotation,
      x2: shape.x2,
      y2: shape.y2,
      textContent: shape.text_content,
      fontSize: shape.font_size,
      fontFamily: shape.font_family,
      fillColor: shape.fill_color,
      strokeColor: shape.stroke_color,
      strokeWidth: shape.stroke_width,
      opacity: shape.opacity,
      zIndex: shape.z_index,
      createdAt: shape.created_at,
      updatedAt: shape.updated_at
    };
  }
}

export default new CollabWebSocketServer();
