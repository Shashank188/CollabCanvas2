-- CollabCanvas Database Schema

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Canvases table
CREATE TABLE IF NOT EXISTS canvases (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL DEFAULT 'Untitled Canvas',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Shapes table - stores current state of all shapes
CREATE TABLE IF NOT EXISTS shapes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    canvas_id UUID NOT NULL REFERENCES canvases(id) ON DELETE CASCADE,
    type VARCHAR(50) NOT NULL, -- circle, rectangle, line, arrow, text
    x DOUBLE PRECISION NOT NULL DEFAULT 0,
    y DOUBLE PRECISION NOT NULL DEFAULT 0,
    width DOUBLE PRECISION,
    height DOUBLE PRECISION,
    radius DOUBLE PRECISION,
    rotation DOUBLE PRECISION DEFAULT 0,
    -- Line/Arrow specific
    x2 DOUBLE PRECISION,
    y2 DOUBLE PRECISION,
    -- Text specific
    text_content TEXT,
    font_size INTEGER DEFAULT 16,
    font_family VARCHAR(100) DEFAULT 'Arial',
    -- Style properties
    fill_color VARCHAR(50) DEFAULT '#3498db',
    stroke_color VARCHAR(50) DEFAULT '#2c3e50',
    stroke_width DOUBLE PRECISION DEFAULT 2,
    opacity DOUBLE PRECISION DEFAULT 1,
    -- Metadata
    z_index INTEGER DEFAULT 0,
    is_deleted BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    created_by UUID,
    updated_by UUID
);

-- Events table - stores all events for replay and sync
CREATE TABLE IF NOT EXISTS events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    canvas_id UUID NOT NULL REFERENCES canvases(id) ON DELETE CASCADE,
    shape_id UUID,
    event_type VARCHAR(50) NOT NULL, -- create, update, delete, batch_sync
    event_data JSONB NOT NULL,
    user_id UUID,
    client_timestamp TIMESTAMP WITH TIME ZONE,
    server_timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    version BIGINT NOT NULL DEFAULT 1,
    is_synced BOOLEAN DEFAULT TRUE
);

-- Users/Sessions table
CREATE TABLE IF NOT EXISTS active_sessions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    canvas_id UUID REFERENCES canvases(id) ON DELETE CASCADE,
    user_name VARCHAR(255),
    user_color VARCHAR(50),
    connected_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    last_seen TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_shapes_canvas_id ON shapes(canvas_id);
CREATE INDEX IF NOT EXISTS idx_shapes_not_deleted ON shapes(canvas_id) WHERE is_deleted = FALSE;
CREATE INDEX IF NOT EXISTS idx_events_canvas_id ON events(canvas_id);
CREATE INDEX IF NOT EXISTS idx_events_timestamp ON events(server_timestamp);
CREATE INDEX IF NOT EXISTS idx_events_version ON events(canvas_id, version);

-- Function to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Triggers for updated_at
DROP TRIGGER IF EXISTS update_canvases_updated_at ON canvases;
CREATE TRIGGER update_canvases_updated_at
    BEFORE UPDATE ON canvases
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_shapes_updated_at ON shapes;
CREATE TRIGGER update_shapes_updated_at
    BEFORE UPDATE ON shapes
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- Insert a default canvas
INSERT INTO canvases (id, name) 
VALUES ('00000000-0000-0000-0000-000000000001', 'Default Canvas')
ON CONFLICT (id) DO NOTHING;
