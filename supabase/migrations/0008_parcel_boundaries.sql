-- Parcel boundaries (حدود القطعة): for each side بحري / قبلي / شرقي / غربي,
-- the length in meters and what borders it (a road, a canal, another owner's land...).
-- Stored as one JSON object on the parcel:
--   {"north": {"length": 120.5, "border": "طريق عام"}, "south": {...}, "east": {...}, "west": {...}}
alter table public.parcels add column if not exists boundaries jsonb;

alter table public.parcels drop constraint if exists parcels_boundaries_shape;
alter table public.parcels add constraint parcels_boundaries_shape check (
  boundaries is null or (
    jsonb_typeof(boundaries) = 'object'
    and boundaries - array['north', 'south', 'east', 'west'] = '{}'::jsonb   -- no other keys
  )
);

comment on column public.parcels.boundaries is
  'حدود القطعة: {north|south|east|west: {length: meters, border: text}} — بحري/قبلي/شرقي/غربي';
