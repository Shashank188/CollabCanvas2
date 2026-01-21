import { query, getClient } from '../db/index.js';
import { v4 as uuidv4 } from 'uuid';

class CanvasService {
  // Canvas operations
  async getCanvas(canvasId) {
    const result = await query(
      'SELECT * FROM canvases WHERE id = $1',
      [canvasId]
    );
    return result.rows[0];
  }

  async createCanvas(name = 'Untitled Canvas') {
    const result = await query(
      'INSERT INTO canvases (name) VALUES ($1) RETURNING *',
      [name]
    );
    return result.rows[0];
  }

  async createCanvasWithId(id, name = 'Untitled Canvas') {
    const result = await query(
      'INSERT INTO canvases (id, name) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name RETURNING *',
      [id, name]
    );
    return result.rows[0];
  }

  // Shape operations
  async getShapes(canvasId) {
    const result = await query(
      `SELECT * FROM shapes 
       WHERE canvas_id = $1 AND is_deleted = FALSE 
       ORDER BY z_index ASC, created_at ASC`,
      [canvasId]
    );
    return result.rows;
  }

  async getShape(shapeId) {
    const result = await query(
      'SELECT * FROM shapes WHERE id = $1',
      [shapeId]
    );
    return result.rows[0];
  }

  async createShape(canvasId, shapeData, userId) {
    const {
      id = uuidv4(),
      type,
      x = 0,
      y = 0,
      width,
      height,
      radius,
      rotation = 0,
      x2,
      y2,
      textContent,
      fontSize = 16,
      fontFamily = 'Arial',
      fillColor = '#3498db',
      strokeColor = '#2c3e50',
      strokeWidth = 2,
      opacity = 1,
      zIndex = 0
    } = shapeData;

    const result = await query(
      `INSERT INTO shapes (
        id, canvas_id, type, x, y, width, height, radius, rotation,
        x2, y2, text_content, font_size, font_family,
        fill_color, stroke_color, stroke_width, opacity, z_index, created_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
      RETURNING *`,
      [
        id, canvasId, type, x, y, width, height, radius, rotation,
        x2, y2, textContent, fontSize, fontFamily,
        fillColor, strokeColor, strokeWidth, opacity, zIndex, userId
      ]
    );
    return result.rows[0];
  }

  async updateShape(shapeId, updates, userId) {
    const allowedFields = [
      'x', 'y', 'width', 'height', 'radius', 'rotation',
      'x2', 'y2', 'text_content', 'font_size', 'font_family',
      'fill_color', 'stroke_color', 'stroke_width', 'opacity', 'z_index'
    ];

    // Map camelCase to snake_case
    const fieldMap = {
      textContent: 'text_content',
      fontSize: 'font_size',
      fontFamily: 'font_family',
      fillColor: 'fill_color',
      strokeColor: 'stroke_color',
      strokeWidth: 'stroke_width',
      zIndex: 'z_index'
    };

    const setClauses = [];
    const values = [];
    let paramIndex = 1;

    for (const [key, value] of Object.entries(updates)) {
      const dbField = fieldMap[key] || key;
      if (allowedFields.includes(dbField) && value !== undefined) {
        setClauses.push(`${dbField} = $${paramIndex}`);
        values.push(value);
        paramIndex++;
      }
    }

    if (setClauses.length === 0) {
      return this.getShape(shapeId);
    }

    setClauses.push(`updated_by = $${paramIndex}`);
    values.push(userId);
    paramIndex++;

    values.push(shapeId);

    const result = await query(
      `UPDATE shapes SET ${setClauses.join(', ')} 
       WHERE id = $${paramIndex} AND is_deleted = FALSE
       RETURNING *`,
      values
    );
    return result.rows[0];
  }

  async deleteShape(shapeId, userId) {
    const result = await query(
      `UPDATE shapes SET is_deleted = TRUE, updated_by = $1 
       WHERE id = $2 RETURNING *`,
      [userId, shapeId]
    );
    return result.rows[0];
  }

  // Event operations
  async createEvent(canvasId, eventType, eventData, userId, clientTimestamp) {
    // Get the next version number
    const versionResult = await query(
      'SELECT COALESCE(MAX(version), 0) + 1 as next_version FROM events WHERE canvas_id = $1',
      [canvasId]
    );
    const version = versionResult.rows[0].next_version;

    const result = await query(
      `INSERT INTO events (canvas_id, shape_id, event_type, event_data, user_id, client_timestamp, version)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        canvasId,
        eventData.shapeId || null,
        eventType,
        JSON.stringify(eventData),
        userId,
        clientTimestamp,
        version
      ]
    );
    return result.rows[0];
  }

  async getEventsSinceVersion(canvasId, sinceVersion) {
    const result = await query(
      `SELECT * FROM events 
       WHERE canvas_id = $1 AND version > $2 
       ORDER BY version ASC`,
      [canvasId, sinceVersion]
    );
    return result.rows;
  }

  async getLatestVersion(canvasId) {
    const result = await query(
      'SELECT COALESCE(MAX(version), 0) as version FROM events WHERE canvas_id = $1',
      [canvasId]
    );
    return result.rows[0].version;
  }

  // Batch sync for offline changes
  async batchSync(canvasId, events, userId) {
    const client = await getClient();
    const results = [];

    try {
      await client.query('BEGIN');

      for (const event of events) {
        const { type, data, clientTimestamp } = event;

        let result;
        switch (type) {
          case 'create':
            result = await this.createShapeWithClient(client, canvasId, data, userId);
            break;
          case 'update':
            result = await this.updateShapeWithClient(client, data.id, data.updates, userId);
            break;
          case 'delete':
            result = await this.deleteShapeWithClient(client, data.id, userId);
            break;
        }

        // Record the event
        const versionResult = await client.query(
          'SELECT COALESCE(MAX(version), 0) + 1 as next_version FROM events WHERE canvas_id = $1',
          [canvasId]
        );
        const version = versionResult.rows[0].next_version;

        await client.query(
          `INSERT INTO events (canvas_id, shape_id, event_type, event_data, user_id, client_timestamp, version)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [canvasId, data.id, type, JSON.stringify(data), userId, clientTimestamp, version]
        );

        results.push({ type, data: result, version });
      }

      await client.query('COMMIT');
      return results;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async createShapeWithClient(client, canvasId, shapeData, userId) {
    const {
      id = uuidv4(),
      type,
      x = 0,
      y = 0,
      width,
      height,
      radius,
      rotation = 0,
      x2,
      y2,
      textContent,
      fontSize = 16,
      fontFamily = 'Arial',
      fillColor = '#3498db',
      strokeColor = '#2c3e50',
      strokeWidth = 2,
      opacity = 1,
      zIndex = 0
    } = shapeData;

    const result = await client.query(
      `INSERT INTO shapes (
        id, canvas_id, type, x, y, width, height, radius, rotation,
        x2, y2, text_content, font_size, font_family,
        fill_color, stroke_color, stroke_width, opacity, z_index, created_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
      ON CONFLICT (id) DO UPDATE SET
        x = EXCLUDED.x, y = EXCLUDED.y, width = EXCLUDED.width, height = EXCLUDED.height,
        radius = EXCLUDED.radius, rotation = EXCLUDED.rotation, x2 = EXCLUDED.x2, y2 = EXCLUDED.y2,
        text_content = EXCLUDED.text_content, updated_by = EXCLUDED.created_by
      RETURNING *`,
      [
        id, canvasId, type, x, y, width, height, radius, rotation,
        x2, y2, textContent, fontSize, fontFamily,
        fillColor, strokeColor, strokeWidth, opacity, zIndex, userId
      ]
    );
    return result.rows[0];
  }

  async updateShapeWithClient(client, shapeId, updates, userId) {
    const fieldMap = {
      textContent: 'text_content',
      fontSize: 'font_size',
      fontFamily: 'font_family',
      fillColor: 'fill_color',
      strokeColor: 'stroke_color',
      strokeWidth: 'stroke_width',
      zIndex: 'z_index'
    };

    const allowedFields = [
      'x', 'y', 'width', 'height', 'radius', 'rotation',
      'x2', 'y2', 'text_content', 'font_size', 'font_family',
      'fill_color', 'stroke_color', 'stroke_width', 'opacity', 'z_index'
    ];

    const setClauses = [];
    const values = [];
    let paramIndex = 1;

    for (const [key, value] of Object.entries(updates)) {
      const dbField = fieldMap[key] || key;
      if (allowedFields.includes(dbField) && value !== undefined) {
        setClauses.push(`${dbField} = $${paramIndex}`);
        values.push(value);
        paramIndex++;
      }
    }

    if (setClauses.length === 0) {
      const result = await client.query('SELECT * FROM shapes WHERE id = $1', [shapeId]);
      return result.rows[0];
    }

    setClauses.push(`updated_by = $${paramIndex}`);
    values.push(userId);
    paramIndex++;

    values.push(shapeId);

    const result = await client.query(
      `UPDATE shapes SET ${setClauses.join(', ')} 
       WHERE id = $${paramIndex} AND is_deleted = FALSE
       RETURNING *`,
      values
    );
    return result.rows[0];
  }

  async deleteShapeWithClient(client, shapeId, userId) {
    const result = await client.query(
      `UPDATE shapes SET is_deleted = TRUE, updated_by = $1 
       WHERE id = $2 RETURNING *`,
      [userId, shapeId]
    );
    return result.rows[0];
  }

  // Session management
  async createSession(canvasId, userName, userColor) {
    const result = await query(
      `INSERT INTO active_sessions (canvas_id, user_name, user_color)
       VALUES ($1, $2, $3) RETURNING *`,
      [canvasId, userName, userColor]
    );
    return result.rows[0];
  }

  async updateSessionActivity(sessionId) {
    await query(
      'UPDATE active_sessions SET last_seen = CURRENT_TIMESTAMP WHERE id = $1',
      [sessionId]
    );
  }

  async removeSession(sessionId) {
    await query('DELETE FROM active_sessions WHERE id = $1', [sessionId]);
  }

  async getActiveSessions(canvasId) {
    const result = await query(
      `SELECT * FROM active_sessions 
       WHERE canvas_id = $1 AND last_seen > NOW() - INTERVAL '5 minutes'`,
      [canvasId]
    );
    return result.rows;
  }
}

export default new CanvasService();
