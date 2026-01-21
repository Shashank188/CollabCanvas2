# CollabCanvas - Real-time Collaborative Canvas

A real-time collaborative canvas web application with offline-first architecture. Multiple users can simultaneously create, select, drag, resize, rotate, and edit shapes on a shared canvas.

## Features

### Shapes
- **Rectangle** - Create and resize rectangles
- **Circle** - Create circles with adjustable radius
- **Straight Line** - Draw straight lines
- **Arrow** - Draw arrows with arrowheads
- **Text Node** - Add text with customizable fonts and sizes

### Interactions
- **Create** - Click and drag to create shapes
- **Select** - Click on shapes to select them
- **Drag** - Move shapes by dragging
- **Resize** - Use corner/edge handles to resize
- **Rotate** - Use rotation handle to rotate shapes
- **Edit** - Double-click text shapes to edit
- **Delete** - Delete selected shapes

### Multi-Canvas Support
- Create multiple canvases with unique IDs
- Join existing canvases by ID or URL
- Share canvas URL with others for collaboration
- Each canvas maintains its own state and history

### Real-time Collaboration
- WebSocket-based real-time synchronization
- See other users editing the canvas
- All changes are immediately broadcast to all connected users
- User presence indicators

### Offline-First Architecture
- Works fully offline using IndexedDB for local storage
- Changes made offline are queued automatically
- Automatic batch sync when connection is restored
- Conflict resolution for concurrent edits

## Tech Stack

### Frontend
- Vue 3 (Composition API)
- Pinia for state management
- HTML5 Canvas for rendering
- IndexedDB (via idb library) for offline storage
- Native WebSocket API

### Backend
- Node.js with Express
- WebSocket (ws library)
- PostgreSQL for event storage

## Project Structure

```
CollabCanvas2/
├── client/                 # Vue 3 SPA
│   ├── src/
│   │   ├── components/
│   │   │   ├── CanvasView.vue    # Main canvas component
│   │   │   ├── Toolbar.vue       # Tool selection
│   │   │   └── PropertiesPanel.vue # Shape properties
│   │   ├── stores/
│   │   │   └── canvasStore.js    # Pinia store
│   │   ├── utils/
│   │   │   ├── shapes.js         # Shape utilities
│   │   │   └── indexedDb.js      # IndexedDB operations
│   │   ├── App.vue
│   │   └── main.js
│   ├── index.html
│   ├── vite.config.js
│   └── package.json
│
├── server/                 # Node.js backend
│   ├── src/
│   │   ├── db/
│   │   │   ├── index.js          # PostgreSQL connection
│   │   │   ├── init.js           # Database initialization
│   │   │   └── schema.sql        # Database schema
│   │   ├── routes/
│   │   │   └── canvas.js         # REST API routes
│   │   ├── services/
│   │   │   └── canvasService.js  # Business logic
│   │   ├── websocket/
│   │   │   └── index.js          # WebSocket server
│   │   └── index.js              # Entry point
│   ├── .env
│   └── package.json
│
└── README.md
```

## Setup Instructions

### Prerequisites
- Node.js 18+
- PostgreSQL 14+

### Database Setup

1. Create a PostgreSQL database:
```bash
createdb collabcanvas
```

2. Update the connection string in `server/.env`:
```
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/collabcanvas
```

3. Initialize the database schema:
```bash
cd server
npm install
npm run db:init
```

### Running the Server

```bash
cd server
npm install
npm run dev
```

The server will start on `http://localhost:3001`

### Running the Client

```bash
cd client
npm install
npm run dev
```

The client will start on `http://localhost:5173`

## API Documentation

### REST Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/canvas/:id` | Get canvas info |
| POST | `/api/canvas` | Create new canvas |
| GET | `/api/canvas/:id/shapes` | Get all shapes |
| GET | `/api/canvas/:id/events` | Get events (for sync) |
| GET | `/api/canvas/:id/version` | Get current version |

### WebSocket Messages

#### Client → Server

| Type | Description |
|------|-------------|
| `join_canvas` | Join a canvas room |
| `leave_canvas` | Leave the canvas |
| `shape_create` | Create a new shape |
| `shape_update` | Update a shape |
| `shape_delete` | Delete a shape |
| `batch_sync` | Sync offline changes |
| `cursor_move` | Update cursor position |
| `ping` | Keep-alive ping |

#### Server → Client

| Type | Description |
|------|-------------|
| `connected` | Connection established |
| `canvas_state` | Full canvas state |
| `shape_created` | Shape was created |
| `shape_updated` | Shape was updated |
| `shape_deleted` | Shape was deleted |
| `user_joined` | User joined canvas |
| `user_left` | User left canvas |
| `cursor_moved` | User cursor moved |
| `batch_sync_complete` | Batch sync finished |
| `pong` | Keep-alive response |

## Database Schema

### Tables

- **canvases** - Canvas metadata
- **shapes** - Current state of all shapes
- **events** - Complete event log for sync
- **active_sessions** - Currently connected users

## Offline Sync Strategy

1. **Local First**: All changes are applied locally immediately
2. **Queue Changes**: When offline, changes are stored in IndexedDB
3. **Reconnection**: On reconnect, client sends batch of pending changes
4. **Conflict Resolution**: Server applies changes in order, clients receive updates
5. **Version Tracking**: Each event has a version number for ordering

## Usage

### Basic Drawing
1. Open the application in your browser
2. Select a tool from the left toolbar (Select, Rectangle, Circle, Line, Arrow, Text)
3. Click and drag on the canvas to create shapes
4. Use the Select tool to select, move, resize, and rotate shapes
5. Double-click text shapes to edit their content
6. Use the properties panel on the right to fine-tune shape properties
7. Changes sync automatically across all users

### Joining a Canvas
1. Click on the canvas name/ID in the header to open the canvas options modal
2. Paste a canvas URL or enter a canvas ID to join an existing canvas
3. Or create a new canvas with a custom name
4. Share the canvas URL with others - they can join by opening the link

### Sharing
1. Click the copy button next to the canvas name to copy the share URL
2. Anyone with the URL can join and collaborate on the same canvas
3. The URL format is: `http://yoursite/#canvas=<canvas-id>`

## Keyboard Shortcuts

- **Ctrl/Cmd + Z** - Undo
- **Ctrl/Cmd + Shift + Z** or **Ctrl+Y** - Redo
- **Ctrl/Cmd + +** - Zoom in
- **Ctrl/Cmd + -** - Zoom out
- **Ctrl/Cmd + 0** - Reset view (zoom and pan)
- **Delete/Backspace** - Delete selected shape
- **Escape** - Deselect / Cancel text editing
- **Alt + Click + Drag** - Pan the canvas
- **Mouse Wheel** - Zoom in/out
- **Shift + Resize** - Maintain aspect ratio

## Bottom Toolbar

The bottom toolbar provides quick access to:
- **Undo/Redo** - Step through your edit history
- **Zoom controls** - Zoom in, zoom out, and view current zoom level
- **Reset View** - Reset zoom to 100% and center the canvas
- **Shape count** - Shows the number of shapes on the canvas

## License

MIT