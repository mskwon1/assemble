ALTER TABLE events ADD COLUMN previous_event_id uuid REFERENCES events(id) ON DELETE SET NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX events_next_active_unique ON events (previous_event_id)
  WHERE previous_event_id IS NOT NULL AND phase <> 'cancelled';
