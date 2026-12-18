BEGIN;

-- Expand service_connectors to support video generation providers alongside workspace connectors.
ALTER TABLE public.service_connectors
  DROP CONSTRAINT IF EXISTS service_connectors_connector_id_check;

ALTER TABLE public.service_connectors
  ADD CONSTRAINT service_connectors_connector_id_check
  CHECK (char_length(connector_id) BETWEEN 2 AND 48 AND connector_id ~ '^[a-z0-9_]+$');

COMMIT;
