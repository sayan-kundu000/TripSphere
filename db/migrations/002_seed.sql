-- TripSphere Seed Data Migration 002
-- Synthetic users, destinations, properties, room types, rate plans, and date-based inventory.

INSERT INTO users (id, email, password_hash, full_name, role, phone) VALUES
  ('usr_traveler_1', 'maya.lin@tripsphere.demo', '$2b$10$demoHashTravelerOnlyForSeedVerification0000000000000', 'Maya Lin', 'traveler', '+1-555-0101'),
  ('usr_traveler_2', 'liam.chen@tripsphere.demo', '$2b$10$demoHashTravelerOnlyForSeedVerification0000000000000', 'Liam Chen', 'traveler', '+1-555-0102'),
  ('usr_manager_1', 'elena.rossi@tripsphere.demo', '$2b$10$demoHashManagerOnlyForSeedVerification0000000000000', 'Elena Rossi', 'property_manager', '+1-555-0201'),
  ('usr_support_1', 'marcus.vance@tripsphere.demo', '$2b$10$demoHashSupportOnlyForSeedVerification0000000000000', 'Marcus Vance', 'support_agent', '+1-555-0301'),
  ('usr_admin_1', 'aria.patel@tripsphere.demo', '$2b$10$demoHashAdminOnlyForSeedVerification000000000000000', 'Aria Patel', 'admin', '+1-555-0401')
ON CONFLICT (id) DO NOTHING;

INSERT INTO properties (id, slug, name, city, country, timezone, address, latitude, longitude, star_rating, review_score, review_count, amenities, description, image_url, owner_id, status) VALUES
  ('prop_tokyo_1', 'shinjuku-skyline-hotel', 'Shinjuku Skyline Hotel', 'Tokyo', 'Japan', 'Asia/Tokyo', '3-14-9 Nishi-Shinjuku, Shinjuku-ku', 35.6895, 139.6917, 5, 4.9, 412, '["High-Speed WiFi","Onsen Spa","Sky Lounge","Airport Shuttle","24h Concierge"]', 'Panoramic high-rise sanctuary overlooking Mount Fuji and the Shinjuku skyline with express rail access.', '/images/tokyo-hotel.svg', 'usr_manager_1', 'active'),
  ('prop_paris_1', 'maison-seine-boutique', 'Maison Seine Boutique', 'Paris', 'France', 'Europe/Paris', '28 Quai de Conti, 6th Arrondissement', 48.8566, 2.3522, 4, 4.8, 289, '["High-Speed WiFi","River View","Artisan Bakery","Courtyard","EV Charging"]', 'Intimate Left Bank townhouse steps from the Louvre with river-facing suites and artisan morning pastries.', '/images/paris-hotel.svg', 'usr_manager_1', 'active'),
  ('prop_nyc_1', 'hudson-harbor-suites', 'Hudson Harbor Suites', 'New York', 'United States', 'America/New_York', '410 West St, West Village', 40.7336, -74.0098, 5, 4.7, 534, '["High-Speed WiFi","Rooftop Pool","Fitness Studio","Workspace Pods","Pet Friendly"]', 'Modern riverfront residences in the West Village crafted for both city explorers and remote executives.', '/images/nyc-hotel.svg', 'usr_manager_1', 'active'),
  ('prop_bali_1', 'ubud-canopy-villas', 'Ubud Canopy Villas', 'Bali', 'Indonesia', 'Asia/Makassar', 'Jalan Raya Sayan 88, Ubud', -8.5069, 115.2625, 5, 4.9, 367, '["Infinity Pool","Yoga Pavilion","Organic Dining","Private Plunge","Spa Rituals"]', 'Private hillside villas suspended above the Ayung River gorge surrounded by emerald rice terraces.', '/images/bali-hotel.svg', 'usr_manager_1', 'active'),
  ('prop_zurich_1', 'alpine-lake-grand', 'Alpine Lake Grand', 'Zurich', 'Switzerland', 'Europe/Zurich', 'Seestrasse 102, Enge', 47.3667, 8.5333, 5, 4.8, 198, '["Thermal Bath","Lakefront Pier","Alpine Terrace","Ski Storage","Electric Bikes"]', 'Classic Swiss lakeside elegance pairing thermal wellness pools with direct Alpine train connectivity.', '/images/zurich-hotel.svg', 'usr_manager_1', 'active'),
  ('prop_lisbon_1', 'alfama-sun-residences', 'Alfama Sun Residences', 'Lisbon', 'Portugal', 'Europe/Lisbon', 'Rua dos Remedios 64, Alfama', 38.7117, -9.1303, 4, 4.6, 245, '["Terrace Cafe","High-Speed WiFi","Fado Courtyard","Airport Transfer","Kitchenette"]', 'Sun-drenched tiled apartments tucked into historic Alfama alleys with sweeping Tagus River vistas.', '/images/lisbon-hotel.svg', 'usr_manager_1', 'active')
ON CONFLICT (id) DO NOTHING;
