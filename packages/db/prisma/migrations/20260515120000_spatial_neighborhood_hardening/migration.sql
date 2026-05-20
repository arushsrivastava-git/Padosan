CREATE EXTENSION IF NOT EXISTS postgis;

CREATE OR REPLACE FUNCTION muhalla_sync_neighborhood_geometry()
RETURNS trigger AS $$
BEGIN
  NEW.center_point = CASE
    WHEN NEW.center_lat IS NOT NULL AND NEW.center_lng IS NOT NULL
      THEN ST_SetSRID(
        ST_MakePoint(NEW.center_lng::double precision, NEW.center_lat::double precision),
        4326
      )::geometry(Point,4326)
    ELSE NULL
  END;

  NEW.boundary = ST_Multi(
    ST_SetSRID(ST_GeomFromGeoJSON(NEW.boundary_geojson::text), 4326)
  )::geometry(MultiPolygon,4326);

  IF NOT ST_IsValid(NEW.boundary) THEN
    RAISE EXCEPTION 'Neighborhood boundary GeoJSON is not a valid geometry.';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER neighborhoods_sync_geometry_before_write
BEFORE INSERT OR UPDATE OF boundary_geojson, center_lat, center_lng
ON neighborhoods
FOR EACH ROW
EXECUTE FUNCTION muhalla_sync_neighborhood_geometry();

UPDATE neighborhoods
SET boundary_geojson = boundary_geojson;

CREATE INDEX neighborhoods_boundary_gist_idx
ON neighborhoods USING GIST (boundary);

CREATE INDEX neighborhoods_center_point_gist_idx
ON neighborhoods USING GIST (center_point);
