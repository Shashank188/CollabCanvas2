import { v4 as uuidv4 } from 'uuid';

export const SHAPE_TYPES = {
  RECTANGLE: 'rectangle',
  CIRCLE: 'circle',
  LINE: 'line',
  ARROW: 'arrow',
  TEXT: 'text'
};

export const TOOL_TYPES = {
  SELECT: 'select',
  ...SHAPE_TYPES
};

export function createShape(type, startX, startY, options = {}) {
  const baseShape = {
    id: uuidv4(),
    type,
    x: startX,
    y: startY,
    rotation: 0,
    fillColor: options.fillColor || '#3498db',
    strokeColor: options.strokeColor || '#2c3e50',
    strokeWidth: options.strokeWidth || 2,
    opacity: options.opacity || 1,
    zIndex: options.zIndex || 0
  };

  switch (type) {
    case SHAPE_TYPES.RECTANGLE:
      return {
        ...baseShape,
        width: options.width || 100,
        height: options.height || 80
      };

    case SHAPE_TYPES.CIRCLE:
      return {
        ...baseShape,
        radius: options.radius || 50
      };

    case SHAPE_TYPES.LINE:
      return {
        ...baseShape,
        x2: options.x2 || startX + 100,
        y2: options.y2 || startY,
        fillColor: 'transparent'
      };

    case SHAPE_TYPES.ARROW:
      return {
        ...baseShape,
        x2: options.x2 || startX + 100,
        y2: options.y2 || startY,
        fillColor: options.strokeColor || '#2c3e50'
      };

    case SHAPE_TYPES.TEXT:
      return {
        ...baseShape,
        textContent: options.textContent || 'Text',
        fontSize: options.fontSize || 24,
        fontFamily: options.fontFamily || 'Arial',
        width: options.width || 200,
        height: options.height || 40,
        fillColor: 'transparent',
        strokeColor: options.strokeColor || '#ffffff'
      };

    default:
      return baseShape;
  }
}

export function getBoundingBox(shape) {
  switch (shape.type) {
    case SHAPE_TYPES.RECTANGLE:
      return {
        x: shape.x,
        y: shape.y,
        width: shape.width,
        height: shape.height
      };

    case SHAPE_TYPES.CIRCLE:
      return {
        x: shape.x - shape.radius,
        y: shape.y - shape.radius,
        width: shape.radius * 2,
        height: shape.radius * 2
      };

    case SHAPE_TYPES.LINE:
    case SHAPE_TYPES.ARROW:
      const minX = Math.min(shape.x, shape.x2);
      const minY = Math.min(shape.y, shape.y2);
      const maxX = Math.max(shape.x, shape.x2);
      const maxY = Math.max(shape.y, shape.y2);
      return {
        x: minX,
        y: minY,
        width: maxX - minX || 10,
        height: maxY - minY || 10
      };

    case SHAPE_TYPES.TEXT:
      return {
        x: shape.x,
        y: shape.y,
        width: shape.width || 200,
        height: shape.height || 40
      };

    default:
      return { x: shape.x, y: shape.y, width: 100, height: 100 };
  }
}

export function isPointInShape(x, y, shape, padding = 5) {
  const bbox = getBoundingBox(shape);
  
  // Apply rotation transform if needed
  if (shape.rotation) {
    const centerX = bbox.x + bbox.width / 2;
    const centerY = bbox.y + bbox.height / 2;
    const angle = -shape.rotation * Math.PI / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const dx = x - centerX;
    const dy = y - centerY;
    x = centerX + dx * cos - dy * sin;
    y = centerY + dx * sin + dy * cos;
  }

  switch (shape.type) {
    case SHAPE_TYPES.RECTANGLE:
    case SHAPE_TYPES.TEXT:
      return x >= bbox.x - padding &&
             x <= bbox.x + bbox.width + padding &&
             y >= bbox.y - padding &&
             y <= bbox.y + bbox.height + padding;

    case SHAPE_TYPES.CIRCLE:
      const dx = x - shape.x;
      const dy = y - shape.y;
      return dx * dx + dy * dy <= (shape.radius + padding) ** 2;

    case SHAPE_TYPES.LINE:
    case SHAPE_TYPES.ARROW:
      return isPointNearLine(x, y, shape.x, shape.y, shape.x2, shape.y2, padding + 5);

    default:
      return false;
  }
}

function isPointNearLine(px, py, x1, y1, x2, y2, threshold) {
  const lineLength = Math.sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2);
  if (lineLength === 0) return Math.sqrt((px - x1) ** 2 + (py - y1) ** 2) <= threshold;

  const t = Math.max(0, Math.min(1, ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / (lineLength ** 2)));
  const projX = x1 + t * (x2 - x1);
  const projY = y1 + t * (y2 - y1);
  
  return Math.sqrt((px - projX) ** 2 + (py - projY) ** 2) <= threshold;
}

export function getResizeHandle(x, y, shape, handleSize = 8) {
  const bbox = getBoundingBox(shape);
  const handles = getHandlePositions(bbox, handleSize);
  
  for (const [name, pos] of Object.entries(handles)) {
    if (x >= pos.x - handleSize && x <= pos.x + handleSize &&
        y >= pos.y - handleSize && y <= pos.y + handleSize) {
      return name;
    }
  }
  
  return null;
}

export function getHandlePositions(bbox, handleSize = 8) {
  const { x, y, width, height } = bbox;
  const half = handleSize / 2;
  
  return {
    'nw': { x: x - half, y: y - half },
    'n': { x: x + width / 2, y: y - half },
    'ne': { x: x + width + half, y: y - half },
    'e': { x: x + width + half, y: y + height / 2 },
    'se': { x: x + width + half, y: y + height + half },
    's': { x: x + width / 2, y: y + height + half },
    'sw': { x: x - half, y: y + height + half },
    'w': { x: x - half, y: y + height / 2 },
    'rotate': { x: x + width / 2, y: y - 30 }
  };
}

export function getRotationHandle(x, y, shape, handleSize = 10) {
  const bbox = getBoundingBox(shape);
  const rotateX = bbox.x + bbox.width / 2;
  const rotateY = bbox.y - 30;
  
  return x >= rotateX - handleSize && x <= rotateX + handleSize &&
         y >= rotateY - handleSize && y <= rotateY + handleSize;
}

export function calculateNewDimensions(handle, startBbox, dx, dy, shiftKey = false) {
  let { x, y, width, height } = startBbox;

  switch (handle) {
    case 'nw':
      x += dx;
      y += dy;
      width -= dx;
      height -= dy;
      break;
    case 'n':
      y += dy;
      height -= dy;
      break;
    case 'ne':
      y += dy;
      width += dx;
      height -= dy;
      break;
    case 'e':
      width += dx;
      break;
    case 'se':
      width += dx;
      height += dy;
      break;
    case 's':
      height += dy;
      break;
    case 'sw':
      x += dx;
      width -= dx;
      height += dy;
      break;
    case 'w':
      x += dx;
      width -= dx;
      break;
  }

  // Maintain aspect ratio if shift is held
  if (shiftKey && ['nw', 'ne', 'se', 'sw'].includes(handle)) {
    const aspectRatio = startBbox.width / startBbox.height;
    if (Math.abs(dx) > Math.abs(dy)) {
      height = width / aspectRatio;
    } else {
      width = height * aspectRatio;
    }
  }

  // Ensure minimum size
  width = Math.max(10, width);
  height = Math.max(10, height);

  return { x, y, width, height };
}

export function calculateRotation(cx, cy, x, y) {
  return Math.atan2(y - cy, x - cx) * 180 / Math.PI + 90;
}

export function drawShape(ctx, shape, isSelected = false, selectionColor = '#3498db') {
  ctx.save();

  const bbox = getBoundingBox(shape);
  
  // Apply rotation
  if (shape.rotation) {
    const centerX = bbox.x + bbox.width / 2;
    const centerY = bbox.y + bbox.height / 2;
    ctx.translate(centerX, centerY);
    ctx.rotate(shape.rotation * Math.PI / 180);
    ctx.translate(-centerX, -centerY);
  }

  ctx.globalAlpha = shape.opacity;
  ctx.strokeStyle = shape.strokeColor;
  ctx.fillStyle = shape.fillColor;
  ctx.lineWidth = shape.strokeWidth;

  switch (shape.type) {
    case SHAPE_TYPES.RECTANGLE:
      if (shape.fillColor && shape.fillColor !== 'transparent') {
        ctx.fillRect(shape.x, shape.y, shape.width, shape.height);
      }
      if (shape.strokeWidth > 0) {
        ctx.strokeRect(shape.x, shape.y, shape.width, shape.height);
      }
      break;

    case SHAPE_TYPES.CIRCLE:
      ctx.beginPath();
      ctx.arc(shape.x, shape.y, shape.radius, 0, Math.PI * 2);
      if (shape.fillColor && shape.fillColor !== 'transparent') {
        ctx.fill();
      }
      if (shape.strokeWidth > 0) {
        ctx.stroke();
      }
      break;

    case SHAPE_TYPES.LINE:
      ctx.beginPath();
      ctx.moveTo(shape.x, shape.y);
      ctx.lineTo(shape.x2, shape.y2);
      ctx.stroke();
      break;

    case SHAPE_TYPES.ARROW:
      drawArrow(ctx, shape.x, shape.y, shape.x2, shape.y2, shape.strokeWidth);
      break;

    case SHAPE_TYPES.TEXT:
      ctx.font = `${shape.fontSize}px ${shape.fontFamily}`;
      ctx.fillStyle = shape.strokeColor; // Text color
      ctx.textBaseline = 'top';
      ctx.fillText(shape.textContent || 'Text', shape.x, shape.y);
      break;
  }

  ctx.restore();

  // Draw selection handles
  if (isSelected) {
    drawSelectionHandles(ctx, shape, selectionColor);
  }
}

function drawArrow(ctx, x1, y1, x2, y2, lineWidth) {
  const headLength = 15 + lineWidth * 2;
  const angle = Math.atan2(y2 - y1, x2 - x1);

  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  // Arrow head
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(
    x2 - headLength * Math.cos(angle - Math.PI / 6),
    y2 - headLength * Math.sin(angle - Math.PI / 6)
  );
  ctx.lineTo(
    x2 - headLength * Math.cos(angle + Math.PI / 6),
    y2 - headLength * Math.sin(angle + Math.PI / 6)
  );
  ctx.closePath();
  ctx.fill();
}

function drawSelectionHandles(ctx, shape, color) {
  const bbox = getBoundingBox(shape);
  const handleSize = 8;
  const handles = getHandlePositions(bbox, handleSize);

  ctx.save();

  // Apply rotation
  if (shape.rotation) {
    const centerX = bbox.x + bbox.width / 2;
    const centerY = bbox.y + bbox.height / 2;
    ctx.translate(centerX, centerY);
    ctx.rotate(shape.rotation * Math.PI / 180);
    ctx.translate(-centerX, -centerY);
  }

  // Selection border
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.setLineDash([5, 5]);
  ctx.strokeRect(bbox.x - 2, bbox.y - 2, bbox.width + 4, bbox.height + 4);
  ctx.setLineDash([]);

  // Draw handles
  ctx.fillStyle = 'white';
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;

  for (const [name, pos] of Object.entries(handles)) {
    if (name === 'rotate') {
      // Rotation handle
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, handleSize / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      
      // Line to rotation handle
      ctx.beginPath();
      ctx.moveTo(bbox.x + bbox.width / 2, bbox.y);
      ctx.lineTo(pos.x, pos.y);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.stroke();
    } else {
      // Resize handles
      ctx.fillRect(pos.x - handleSize / 2, pos.y - handleSize / 2, handleSize, handleSize);
      ctx.strokeRect(pos.x - handleSize / 2, pos.y - handleSize / 2, handleSize, handleSize);
    }
  }

  ctx.restore();
}

export function getCursorForHandle(handle) {
  const cursors = {
    'nw': 'nwse-resize',
    'n': 'ns-resize',
    'ne': 'nesw-resize',
    'e': 'ew-resize',
    'se': 'nwse-resize',
    's': 'ns-resize',
    'sw': 'nesw-resize',
    'w': 'ew-resize',
    'rotate': 'grab'
  };
  return cursors[handle] || 'move';
}
