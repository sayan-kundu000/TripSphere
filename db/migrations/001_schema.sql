-- TripSphere PostgreSQL Schema Migration 001
-- Models properties, room types, date-based inventory, rate plans, holds, reservations,
-- guests, payments, refunds, itinerary items, notifications, webhooks, audit logs, and jobs.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('traveler', 'property_manager', 'support_agent', 'admin')),
  phone TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT UNIQUE NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS properties (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  country TEXT NOT NULL,
  timezone TEXT NOT NULL,
  address TEXT NOT NULL,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  star_rating INTEGER NOT NULL CHECK (star_rating BETWEEN 1 AND 5),
  review_score NUMERIC(3,1) NOT NULL DEFAULT 4.5,
  review_count INTEGER NOT NULL DEFAULT 0,
  amenities JSONB NOT NULL DEFAULT '[]'::jsonb,
  description TEXT NOT NULL,
  image_url TEXT NOT NULL,
  owner_id TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'maintenance', 'archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS room_types (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  max_guests INTEGER NOT NULL CHECK (max_guests > 0),
  bed_config TEXT NOT NULL,
  size_sqm INTEGER NOT NULL CHECK (size_sqm > 0),
  total_units INTEGER NOT NULL CHECK (total_units >= 0),
  base_price_cents INTEGER NOT NULL CHECK (base_price_cents > 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  amenities JSONB NOT NULL DEFAULT '[]'::jsonb,
  image_url TEXT NOT NULL,
  UNIQUE (property_id, code)
);

CREATE TABLE IF NOT EXISTS rate_plans (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  room_type_id TEXT NOT NULL REFERENCES room_types(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  meal_plan TEXT NOT NULL CHECK (meal_plan IN ('room_only', 'breakfast_included', 'half_board', 'all_inclusive')),
  refundable BOOLEAN NOT NULL DEFAULT TRUE,
  free_cancel_hours INTEGER NOT NULL DEFAULT 48,
  penalty_percent INTEGER NOT NULL DEFAULT 25 CHECK (penalty_percent BETWEEN 0 AND 100),
  seasonal_multiplier_bps INTEGER NOT NULL DEFAULT 10000,
  weekend_multiplier_bps INTEGER NOT NULL DEFAULT 11500,
  long_stay_discount_bps INTEGER NOT NULL DEFAULT 1000,
  tax_rate_bps INTEGER NOT NULL DEFAULT 1200
);

CREATE TABLE IF NOT EXISTS room_inventory (
  id TEXT PRIMARY KEY,
  room_type_id TEXT NOT NULL REFERENCES room_types(id) ON DELETE CASCADE,
  stay_date DATE NOT NULL,
  total_units INTEGER NOT NULL CHECK (total_units >= 0),
  reserved_units INTEGER NOT NULL DEFAULT 0 CHECK (reserved_units >= 0),
  held_units INTEGER NOT NULL DEFAULT 0 CHECK (held_units >= 0),
  blocked_units INTEGER NOT NULL DEFAULT 0 CHECK (blocked_units >= 0),
  version INTEGER NOT NULL DEFAULT 1,
  UNIQUE (room_type_id, stay_date),
  CHECK (reserved_units + held_units + blocked_units <= total_units)
);

CREATE INDEX IF NOT EXISTS idx_room_inventory_lookup ON room_inventory (room_type_id, stay_date);

CREATE TABLE IF NOT EXISTS inventory_holds (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES properties(id),
  room_type_id TEXT NOT NULL REFERENCES room_types(id),
  rate_plan_id TEXT NOT NULL REFERENCES rate_plans(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  check_in DATE NOT NULL,
  check_out DATE NOT NULL,
  rooms_count INTEGER NOT NULL CHECK (rooms_count > 0),
  guests_count INTEGER NOT NULL CHECK (guests_count > 0),
  status TEXT NOT NULL CHECK (status IN ('active', 'converted', 'expired', 'released')),
  expires_at TIMESTAMPTZ NOT NULL,
  idempotency_key TEXT UNIQUE NOT NULL,
  quoted_total_cents INTEGER NOT NULL CHECK (quoted_total_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (check_out > check_in)
);

CREATE INDEX IF NOT EXISTS idx_holds_expiry ON inventory_holds (status, expires_at);

CREATE TABLE IF NOT EXISTS reservations (
  id TEXT PRIMARY KEY,
  booking_reference TEXT UNIQUE NOT NULL,
  hold_id TEXT REFERENCES inventory_holds(id),
  property_id TEXT NOT NULL REFERENCES properties(id),
  room_type_id TEXT NOT NULL REFERENCES room_types(id),
  rate_plan_id TEXT NOT NULL REFERENCES rate_plans(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  check_in DATE NOT NULL,
  check_out DATE NOT NULL,
  rooms_count INTEGER NOT NULL CHECK (rooms_count > 0),
  guests_count INTEGER NOT NULL CHECK (guests_count > 0),
  status TEXT NOT NULL CHECK (status IN ('pending_payment', 'confirmed', 'cancelled', 'refunded', 'failed')),
  subtotal_cents INTEGER NOT NULL CHECK (subtotal_cents >= 0),
  discount_cents INTEGER NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  tax_cents INTEGER NOT NULL DEFAULT 0 CHECK (tax_cents >= 0),
  total_cents INTEGER NOT NULL CHECK (total_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  cancellation_fee_cents INTEGER NOT NULL DEFAULT 0,
  refunded_cents INTEGER NOT NULL DEFAULT 0,
  idempotency_key TEXT UNIQUE NOT NULL,
  confirmed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (check_out > check_in)
);

CREATE INDEX IF NOT EXISTS idx_reservations_user ON reservations (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reservations_property ON reservations (property_id, check_in, check_out);

CREATE TABLE IF NOT EXISTS guests (
  id TEXT PRIMARY KEY,
  reservation_id TEXT NOT NULL REFERENCES reservations(id) ON DELETE CASCADE,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  special_requests TEXT
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  reservation_id TEXT NOT NULL REFERENCES reservations(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'tripsphere_sandbox_pay',
  provider_payment_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL CHECK (status IN ('initiated', 'authorized', 'captured', 'failed', 'refunded')),
  idempotency_key TEXT UNIQUE NOT NULL,
  failure_reason TEXT,
  webhook_verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS refunds (
  id TEXT PRIMARY KEY,
  reservation_id TEXT NOT NULL REFERENCES reservations(id) ON DELETE CASCADE,
  payment_id TEXT NOT NULL REFERENCES payments(id),
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  fee_cents INTEGER NOT NULL DEFAULT 0 CHECK (fee_cents >= 0),
  reason TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'processed', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS itinerary_items (
  id TEXT PRIMARY KEY,
  reservation_id TEXT NOT NULL REFERENCES reservations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  item_type TEXT NOT NULL CHECK (item_type IN ('check_in', 'transfer', 'dining', 'activity', 'check_out')),
  scheduled_date DATE NOT NULL,
  scheduled_time TEXT NOT NULL,
  location TEXT NOT NULL,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'completed', 'cancelled'))
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  reservation_id TEXT REFERENCES reservations(id) ON DELETE SET NULL,
  channel TEXT NOT NULL CHECK (channel IN ('email', 'in_app', 'webhook')),
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('queued', 'sent', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS webhook_events (
  id TEXT PRIMARY KEY,
  event_id TEXT UNIQUE NOT NULL,
  provider TEXT NOT NULL,
  event_type TEXT NOT NULL,
  signature_valid BOOLEAN NOT NULL,
  payload_json JSONB NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('processed', 'duplicate_ignored', 'rejected')),
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  request_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS job_queue (
  id TEXT PRIMARY KEY,
  job_type TEXT NOT NULL,
  idempotency_key TEXT UNIQUE NOT NULL,
  payload_json JSONB NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued', 'processing', 'completed', 'dead_letter')),
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
