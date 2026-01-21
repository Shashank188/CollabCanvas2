import express from 'express';
import canvasService from '../services/canvasService.js';

const router = express.Router();

// Get canvas info
router.get('/:canvasId', async (req, res) => {
  try {
    const { canvasId } = req.params;
    const canvas = await canvasService.getCanvas(canvasId);
    
    if (!canvas) {
      return res.status(404).json({ error: 'Canvas not found' });
    }
    
    res.json(canvas);
  } catch (error) {
    console.error('Error fetching canvas:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Create new canvas
router.post('/', async (req, res) => {
  try {
    const { name } = req.body;
    const canvas = await canvasService.createCanvas(name);
    res.status(201).json(canvas);
  } catch (error) {
    console.error('Error creating canvas:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get all shapes for a canvas
router.get('/:canvasId/shapes', async (req, res) => {
  try {
    const { canvasId } = req.params;
    const shapes = await canvasService.getShapes(canvasId);
    res.json(shapes.map(shape => transformShapeForClient(shape)));
  } catch (error) {
    console.error('Error fetching shapes:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get events since version (for sync)
router.get('/:canvasId/events', async (req, res) => {
  try {
    const { canvasId } = req.params;
    const { sinceVersion = 0 } = req.query;
    
    const events = await canvasService.getEventsSinceVersion(canvasId, parseInt(sinceVersion));
    const latestVersion = await canvasService.getLatestVersion(canvasId);
    
    res.json({
      events: events.map(e => ({
        ...e,
        eventData: typeof e.event_data === 'string' ? JSON.parse(e.event_data) : e.event_data
      })),
      version: latestVersion
    });
  } catch (error) {
    console.error('Error fetching events:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get current version
router.get('/:canvasId/version', async (req, res) => {
  try {
    const { canvasId } = req.params;
    const version = await canvasService.getLatestVersion(canvasId);
    res.json({ version });
  } catch (error) {
    console.error('Error fetching version:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

function transformShapeForClient(shape) {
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

export default router;
