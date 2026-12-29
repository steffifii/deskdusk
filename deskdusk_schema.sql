-- =====================================================================
-- DeskDusk — PostgreSQL 15+ schema
-- Money: BIGINT cents. Time: TIMESTAMPTZ / TSTZRANGE. IDs: UUID.
-- One backend API serves both the Android APK and the web app.
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;   -- gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS btree_gist; -- exclusion constraints for bookings

-- ---------------------------------------------------------------------
-- 1. USERS, ORGANISATIONS, MEMBERSHIPS
-- ---------------------------------------------------------------------
CREATE TYPE org_type AS ENUM ('company', 'tuition_centre');

-- ROLES: decide which dashboard (home page) a user lands on.
-- Kept as a table (not hard-coded) so you can add roles later.
CREATE TABLE roles (
  id              SMALLINT PRIMARY KEY,
  code            TEXT NOT NULL UNIQUE,      -- used in code: 'manager', 'teacher' ...
  name            TEXT NOT NULL,             -- shown in the UI
  org_type        org_type,                  -- which kind of org this role belongs to
  dashboard_route TEXT NOT NULL              -- page to open after login
);

INSERT INTO roles (id, code, name, org_type, dashboard_route) VALUES
  (1, 'employee',     'Employee',     'company',        '/employee/home'),
  (2, 'manager',      'Manager',      'company',        '/manager/home'),
  (3, 'teacher',      'Teacher',      'tuition_centre', '/teacher/home'),
  (4, 'student',      'Student',      'tuition_centre', '/student/home'),
  (5, 'centre_admin', 'Centre admin', 'tuition_centre', '/centre/home');
-- Platform staff (your company) use users.is_platform_admin -> '/admin/home'

CREATE TABLE users (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name         TEXT NOT NULL,
  email             TEXT NOT NULL,
  phone             TEXT,
  password_hash     TEXT,                      -- null if SSO-only
  is_platform_admin BOOLEAN NOT NULL DEFAULT FALSE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ux_users_email ON users (lower(email));

-- Companies AND tuition centres live here (org_type tells them apart)
CREATE TABLE organisations (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          TEXT NOT NULL,
  org_type      org_type NOT NULL,
  uen           TEXT,                          -- SG business reg no.
  billing_email TEXT,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- WHO is WHAT, WHERE. One row = one user + one role + one org.
--   Ali, employee at Acme              -> 1 row
--   Mei, manager at Acme AND Beta Co   -> 2 rows
--   Raj, teacher at Bright Tuition AND Star Academy -> 2 rows
--   Zoe, student at Bright Tuition     -> 1 row
CREATE TABLE org_memberships (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id                   UUID NOT NULL REFERENCES organisations(id),
  user_id                  UUID NOT NULL REFERENCES users(id),
  role_id                  SMALLINT NOT NULL REFERENCES roles(id),
  reports_to_membership_id UUID,                -- employee -> manager, in the same company
  is_active                BOOLEAN NOT NULL DEFAULT TRUE,
  joined_at                TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, user_id, role_id),
  UNIQUE (id, org_id),                          -- target of the foreign key below
  -- a manager in another company would see this person's balance and spending
  CONSTRAINT membership_manager_same_org
    FOREIGN KEY (reports_to_membership_id, org_id) REFERENCES org_memberships (id, org_id),
  CONSTRAINT membership_not_own_manager CHECK (reports_to_membership_id <> id)
);
CREATE INDEX ix_memberships_user ON org_memberships (user_id);

-- Remembers which role/company the user last used, so the app
-- opens straight into that dashboard next time.
ALTER TABLE users
  ADD COLUMN last_active_membership_id UUID REFERENCES org_memberships(id);

-- APK + browser sessions / push notifications
CREATE TABLE user_devices (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES users(id),
  platform     TEXT NOT NULL CHECK (platform IN ('android', 'web')),
  push_token   TEXT,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- 2. WALLETS + LEDGER
-- A wallet is owned by exactly one user OR one organisation.
-- balance_cents is a cached total; wallet_transactions is the truth.
-- ---------------------------------------------------------------------
CREATE TABLE wallets (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID REFERENCES users(id),
  org_id        UUID REFERENCES organisations(id),
  currency      CHAR(3) NOT NULL DEFAULT 'SGD',
  balance_cents BIGINT  NOT NULL DEFAULT 0 CHECK (balance_cents >= 0),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(user_id, org_id) = 1)
);
CREATE UNIQUE INDEX ux_wallet_user ON wallets (user_id) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX ux_wallet_org  ON wallets (org_id)  WHERE org_id  IS NOT NULL;

CREATE TYPE wallet_txn_type AS ENUM (
  'topup', 'pantry_purchase', 'room_booking', 'refund',
  'revenue_share', 'transfer_in', 'transfer_out', 'adjustment'
);

-- Append-only. Never UPDATE or DELETE rows here.
CREATE TABLE wallet_transactions (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seq                 BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE, -- running number: the true order of the ledger
  wallet_id           UUID NOT NULL REFERENCES wallets(id),
  txn_type            wallet_txn_type NOT NULL,
  amount_cents        BIGINT NOT NULL CHECK (amount_cents <> 0), -- + credit / - debit
  balance_after_cents BIGINT NOT NULL CHECK (balance_after_cents >= 0),
  reference_type      TEXT,   -- 'wallet_topup' | 'pantry_order' | 'booking' | 'revenue_share'
  reference_id        UUID,
  created_by_user_id  UUID REFERENCES users(id),
  description         TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- money in is positive, money out is negative (an adjustment can be either)
  CONSTRAINT wallet_txn_sign CHECK (
    CASE
      WHEN txn_type IN ('topup', 'refund', 'transfer_in') THEN amount_cents > 0
      WHEN txn_type IN ('room_booking', 'pantry_purchase', 'revenue_share', 'transfer_out') THEN amount_cents < 0
      ELSE TRUE
    END),
  -- these must say what they are for
  CONSTRAINT wallet_txn_has_reference CHECK (
    txn_type NOT IN ('topup', 'room_booking', 'pantry_purchase', 'refund', 'revenue_share')
    OR (reference_type IS NOT NULL AND reference_id IS NOT NULL))
);
CREATE INDEX ix_wtx_wallet_time ON wallet_transactions (wallet_id, created_at DESC);
-- A top-up is credited once, a booking is paid once and refunded once, and so on
CREATE UNIQUE INDEX ux_wallet_txn_once ON wallet_transactions (txn_type, reference_id)
  WHERE txn_type IN ('topup', 'room_booking', 'pantry_purchase', 'refund', 'revenue_share');

-- ---------------------------------------------------------------------
-- 3. STRIPE TOP-UPS
-- paid_by_user_id can differ from the wallet owner, so an employee
-- can top up their manager's wallet (or a manager an employee's).
-- ---------------------------------------------------------------------
CREATE TABLE stripe_customers (
  user_id            UUID PRIMARY KEY REFERENCES users(id),
  stripe_customer_id TEXT NOT NULL UNIQUE
);

CREATE TYPE topup_status AS ENUM ('pending', 'succeeded', 'failed', 'refunded');

CREATE TABLE wallet_topups (
  id                         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id                  UUID NOT NULL REFERENCES wallets(id),  -- who receives
  paid_by_user_id            UUID NOT NULL REFERENCES users(id),    -- who pays
  amount_cents               BIGINT NOT NULL CHECK (amount_cents > 0),
  currency                   CHAR(3) NOT NULL DEFAULT 'SGD',
  stripe_payment_intent_id   TEXT UNIQUE,
  stripe_checkout_session_id TEXT UNIQUE,
  status                     topup_status NOT NULL DEFAULT 'pending',
  wallet_transaction_id      UUID REFERENCES wallet_transactions(id), -- set on success
  created_at                 TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at               TIMESTAMPTZ,
  CONSTRAINT topup_success_has_ledger_row
    CHECK (status NOT IN ('succeeded', 'refunded') OR wallet_transaction_id IS NOT NULL)
);

-- Idempotency: credit the wallet only from the webhook, once per event
CREATE TABLE stripe_webhook_events (
  stripe_event_id TEXT PRIMARY KEY,
  event_type      TEXT NOT NULL,
  payload         JSONB NOT NULL,
  received_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at    TIMESTAMPTZ
);

-- ---------------------------------------------------------------------
-- 4. ROOMS, SEATS, PRICING  (single site: address/timezone live in app config)
-- ---------------------------------------------------------------------
CREATE TYPE seating_mode AS ENUM ('free', 'assigned', 'both');

CREATE TABLE rooms (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name         TEXT NOT NULL UNIQUE,
  capacity     INT  NOT NULL CHECK (capacity > 0),
  seating_mode seating_mode NOT NULL DEFAULT 'both',
  is_active    BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE seats (
  id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id   UUID NOT NULL REFERENCES rooms(id),
  label     TEXT NOT NULL,                  -- e.g. 'A3'
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (room_id, label)
);

-- Day rates for companies, night rates for tuition, etc.
CREATE TABLE room_rates (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id        UUID NOT NULL REFERENCES rooms(id),
  audience       org_type NOT NULL,
  day_of_week    SMALLINT CHECK (day_of_week BETWEEN 0 AND 6), -- null = every day
  start_time     TIME NOT NULL,
  end_time       TIME NOT NULL,
  price_basis    TEXT NOT NULL CHECK (price_basis IN ('room_per_hour', 'seat_per_hour')),
  price_cents    BIGINT NOT NULL CHECK (price_cents >= 0),
  effective_from DATE NOT NULL,
  effective_to   DATE,
  CHECK (end_time > start_time)
);

-- ---------------------------------------------------------------------
-- 5. BOOKINGS (companies by day, teachers by night)
-- scope = whole_room            -> entire room
-- scope = seats, no seat rows   -> free sitting (seat_count only)
-- scope = seats, with seat rows -> chosen seats
-- ---------------------------------------------------------------------
CREATE TYPE booking_scope  AS ENUM ('whole_room', 'seats');
CREATE TYPE booking_status AS ENUM ('pending_payment', 'confirmed', 'cancelled', 'completed', 'no_show');

CREATE TABLE bookings (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id               UUID NOT NULL REFERENCES rooms(id),
  booked_by_user_id     UUID NOT NULL REFERENCES users(id),
  org_id                UUID NOT NULL REFERENCES organisations(id), -- company or centre
  scope                 booking_scope NOT NULL,
  seat_count            INT CHECK (seat_count > 0),
  period                TSTZRANGE NOT NULL,
  status                booking_status NOT NULL DEFAULT 'pending_payment',
  price_cents           BIGINT NOT NULL CHECK (price_cents >= 0),
  paid_from_wallet_id   UUID REFERENCES wallets(id),
  wallet_transaction_id UUID REFERENCES wallet_transactions(id),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  cancelled_at          TIMESTAMPTZ,
  client_request_id     UUID,      -- sent by the app, so a retry after a lost reply can't book or pay twice
  UNIQUE (booked_by_user_id, client_request_id),
  CHECK (scope = 'whole_room' OR seat_count IS NOT NULL),
  -- an empty or endless period would slip past the overlap rules
  CONSTRAINT booking_period_valid CHECK (
    NOT isempty(period)
    AND lower(period) IS NOT NULL AND upper(period) IS NOT NULL
    AND isfinite(lower(period)) AND isfinite(upper(period))
    AND lower_inc(period) AND NOT upper_inc(period)),
  -- no two whole-room bookings can overlap
  CONSTRAINT booking_whole_room_overlap EXCLUDE USING gist (room_id WITH =, period WITH &&)
    WHERE (scope = 'whole_room' AND status IN ('pending_payment', 'confirmed')),
  -- a whole-room booking and a seat booking can't overlap either
  CONSTRAINT booking_mixed_scope_overlap EXCLUDE USING gist (room_id WITH =, scope WITH <>, period WITH &&)
    WHERE (status IN ('pending_payment', 'confirmed'))
);
CREATE INDEX ix_bookings_room_period ON bookings USING gist (room_id, period);
CREATE INDEX ix_bookings_user ON bookings (booked_by_user_id);

-- Chosen seats. period is copied from the booking so the DB
-- can block double-booking of the same seat.
CREATE TABLE booking_seats (
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  seat_id    UUID NOT NULL REFERENCES seats(id),
  period     TSTZRANGE NOT NULL,
  is_active  BOOLEAN NOT NULL DEFAULT TRUE,     -- false when booking cancelled
  PRIMARY KEY (booking_id, seat_id),
  CONSTRAINT booking_seat_overlap EXCLUDE USING gist (seat_id WITH =, period WITH &&) WHERE (is_active)
);
-- One remaining rule is enforced in the booking transaction
-- (SELECT ... FROM rooms WHERE id = $1 FOR UPDATE first):
--   * free-sitting seat_count + chosen seats <= rooms.capacity

-- Cancellations: the user requests, an admin approves or rejects.
-- On approval a 'refund' wallet_transaction is created.
CREATE TABLE refund_requests (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id            UUID NOT NULL REFERENCES bookings(id),
  requested_by_user_id  UUID NOT NULL REFERENCES users(id),
  reason                TEXT,
  requested_cents       BIGINT NOT NULL CHECK (requested_cents >= 0),
  approved_cents        BIGINT CHECK (approved_cents >= 0),  -- admin can refund part
  status                TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  decided_by_user_id    UUID REFERENCES users(id),
  decided_at            TIMESTAMPTZ,
  wallet_transaction_id UUID REFERENCES wallet_transactions(id),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT refund_not_over_requested CHECK (approved_cents <= requested_cents)
);
-- One open or approved request per booking; after a rejection the user may ask again
CREATE UNIQUE INDEX ux_refund_request_open ON refund_requests (booking_id)
  WHERE status IN ('pending', 'approved');

-- ---------------------------------------------------------------------
-- 6. PANTRY
-- ---------------------------------------------------------------------
CREATE TABLE pantry_items (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL,
  sku        TEXT,
  price_cents BIGINT NOT NULL CHECK (price_cents >= 0),
  stock_qty   INT NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
  is_active   BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE pantry_orders (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               UUID NOT NULL REFERENCES users(id),
  paid_from_wallet_id   UUID NOT NULL REFERENCES wallets(id),
  total_cents           BIGINT NOT NULL CHECK (total_cents >= 0),
  status                TEXT NOT NULL DEFAULT 'paid' CHECK (status IN ('paid', 'refunded', 'cancelled')),
  wallet_transaction_id UUID REFERENCES wallet_transactions(id),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  client_request_id     UUID,      -- as on bookings: a retry can't pay twice
  UNIQUE (user_id, client_request_id)
);

CREATE TABLE pantry_order_items (
  order_id         UUID NOT NULL REFERENCES pantry_orders(id) ON DELETE CASCADE,
  item_id          UUID NOT NULL REFERENCES pantry_items(id),
  qty              INT NOT NULL CHECK (qty > 0),
  unit_price_cents BIGINT NOT NULL,   -- price snapshot at purchase time
  PRIMARY KEY (order_id, item_id)
);

-- ---------------------------------------------------------------------
-- 7. TUITION: STUDENTS, CLASSES, SESSIONS
-- ---------------------------------------------------------------------
CREATE TABLE students (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id         UUID NOT NULL REFERENCES organisations(id), -- tuition centre
  full_name      TEXT NOT NULL,
  guardian_name  TEXT,
  guardian_phone TEXT,
  guardian_email TEXT,
  user_id        UUID REFERENCES users(id),  -- set when the student logs in (role = student)
  is_active      BOOLEAN NOT NULL DEFAULT TRUE, -- false when they leave the centre
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- One student record per login at each centre
CREATE UNIQUE INDEX ux_student_login ON students (org_id, user_id) WHERE user_id IS NOT NULL;

-- A teacher can teach at several tuition centres (one org_memberships
-- row per centre). Each class belongs to ONE centre, so bookings, income
-- and revenue share are always tracked per centre.
-- The server refuses to change the teacher or centre once a class has sessions or
-- income: past income would move to the new teacher and their %.
CREATE TABLE classes (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id          UUID NOT NULL REFERENCES organisations(id),  -- teacher must be a member of this centre
  teacher_user_id UUID NOT NULL REFERENCES users(id),
  name            TEXT NOT NULL,
  subject         TEXT,
  class_format    TEXT NOT NULL CHECK (class_format IN ('one_to_one', 'group')),
  fee_model       TEXT NOT NULL CHECK (fee_model IN ('per_session', 'monthly', 'per_term')),
  fee_cents       BIGINT NOT NULL CHECK (fee_cents >= 0),  -- per student
  is_active       BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE class_enrolments (
  class_id    UUID NOT NULL REFERENCES classes(id),
  student_id  UUID NOT NULL REFERENCES students(id),
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'withdrawn')),
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (class_id, student_id)
);

-- Each session sits on one room booking
CREATE TABLE class_sessions (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id   UUID NOT NULL REFERENCES classes(id),
  booking_id UUID NOT NULL UNIQUE REFERENCES bookings(id),
  status     TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'held', 'cancelled'))
);

CREATE TABLE session_attendance (
  session_id UUID NOT NULL REFERENCES class_sessions(id),
  student_id UUID NOT NULL REFERENCES students(id),
  present    BOOLEAN NOT NULL,
  PRIMARY KEY (session_id, student_id)
);

-- ---------------------------------------------------------------------
-- 8. CLASS INCOME + REVENUE SHARE
-- ---------------------------------------------------------------------
-- Fees students pay. Students pay teachers OUTSIDE the app; teachers
-- report income here, and the revenue share is calculated from it.
-- The server refuses income dated in a month that is already settled for that class.
-- A wrong entry is voided, never edited or deleted. Voided rows don't count.
CREATE TABLE class_income (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id     UUID NOT NULL REFERENCES classes(id),
  session_id   UUID REFERENCES class_sessions(id),
  student_id   UUID REFERENCES students(id),
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  source       TEXT NOT NULL DEFAULT 'reported' CHECK (source IN ('reported', 'in_app')), -- in_app reserved for later
  reported_by_user_id UUID REFERENCES users(id),
  received_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  voided_at    TIMESTAMPTZ,
  voided_by_user_id UUID REFERENCES users(id),
  CONSTRAINT income_void_complete CHECK ((voided_at IS NULL) = (voided_by_user_id IS NULL))
);
CREATE INDEX ix_class_income_class_time ON class_income (class_id, received_at);

-- Most specific rule wins: class > teacher > centre
CREATE TABLE revenue_share_agreements (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id          UUID NOT NULL REFERENCES organisations(id),
  teacher_user_id UUID REFERENCES users(id),
  class_id        UUID REFERENCES classes(id),
  share_bps       INT NOT NULL CHECK (share_bps BETWEEN 0 AND 10000), -- 2000 = 20%
  effective_from  DATE NOT NULL,
  effective_to    DATE,
  CONSTRAINT share_rule_dates CHECK (effective_to >= effective_from),
  CONSTRAINT share_rule_one_target CHECK (num_nonnulls(teacher_user_id, class_id) <= 1),
  -- never two rules for the same centre, teacher or class on the same day
  CONSTRAINT share_rule_overlap EXCLUDE USING gist (
    org_id WITH =,
    COALESCE(teacher_user_id, '00000000-0000-0000-0000-000000000000') WITH =,
    COALESCE(class_id, '00000000-0000-0000-0000-000000000000') WITH =,
    daterange(effective_from, effective_to, '[]') WITH &&)
);

-- One settlement line per class per period; % is snapshotted
CREATE TABLE revenue_share_settlements (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id              UUID NOT NULL REFERENCES classes(id),
  agreement_id          UUID NOT NULL REFERENCES revenue_share_agreements(id),
  period_start          DATE NOT NULL,
  period_end            DATE NOT NULL,
  gross_income_cents    BIGINT NOT NULL,
  share_bps             INT NOT NULL,
  share_amount_cents    BIGINT NOT NULL,
  status                TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'invoiced', 'paid')),
  wallet_transaction_id UUID REFERENCES wallet_transactions(id), -- if deducted from wallet
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (class_id, period_start)
);

-- ---------------------------------------------------------------------
-- 9. AUDIT HISTORY
-- Who changed what, and when: prices, stock, roles, revenue share %,
-- settlements, reset links. Never store passwords or link tokens here.
-- ---------------------------------------------------------------------
CREATE TABLE audit_log (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor_user_id UUID REFERENCES users(id),     -- null = the owner's command-line tool
  action        TEXT NOT NULL,                 -- e.g. 'room_rate.updated'
  entity_type   TEXT NOT NULL,                 -- e.g. 'room_rate'
  entity_id     UUID,
  old_values    JSONB,
  new_values    JSONB
);
CREATE INDEX ix_audit_entity ON audit_log (entity_type, entity_id, occurred_at DESC);

-- ---------------------------------------------------------------------
-- 10. APPEND-ONLY TABLES
-- The database itself refuses to change or delete ledger and audit rows.
-- Mistakes are corrected with a new row (txn_type = 'adjustment').
-- ---------------------------------------------------------------------
CREATE FUNCTION refuse_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only: % is not allowed', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'restrict_violation';
END;
$$;

CREATE TRIGGER wallet_transactions_append_only
  BEFORE UPDATE OR DELETE OR TRUNCATE ON wallet_transactions
  FOR EACH STATEMENT EXECUTE FUNCTION refuse_change();

CREATE TRIGGER audit_log_append_only
  BEFORE UPDATE OR DELETE OR TRUNCATE ON audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION refuse_change();
