// Versioned, forward-only migrations. Never edit an applied migration; append a new one.
// Each migration runs once, inside a transaction, and is recorded in schema_migrations.
module.exports = [
  {
    id: "001_product_status_stock",
    sql: `
      ALTER TABLE products ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';
      -- NULL stock_qty means "stock not tracked" (always available while active).
      ALTER TABLE products ADD COLUMN IF NOT EXISTS stock_qty INTEGER;
      DO $$ BEGIN
        ALTER TABLE products ADD CONSTRAINT products_status_chk CHECK (status IN ('active','draft','archived'));
      EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      DO $$ BEGIN
        ALTER TABLE products ADD CONSTRAINT products_stock_chk CHECK (stock_qty IS NULL OR stock_qty >= 0);
      EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      CREATE INDEX IF NOT EXISTS idx_products_status ON products(status);
    `
  },
  {
    id: "002_delivery_areas",
    sql: `
      -- If no active rows exist, delivery is unrestricted (backwards compatible).
      CREATE TABLE IF NOT EXISTS delivery_areas (
        pincode TEXT PRIMARY KEY,
        area_name TEXT NOT NULL DEFAULT '',
        city TEXT NOT NULL DEFAULT '',
        delivery_fee INTEGER,
        min_order INTEGER,
        active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CHECK (pincode ~ '^[0-9]{6}$')
      );
    `
  },
  {
    id: "003_payments_and_history",
    sql: `
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'unpaid';
      UPDATE orders SET payment_status = 'cod' WHERE method = 'COD' AND payment_status = 'unpaid';

      CREATE TABLE IF NOT EXISTS payments (
        id SERIAL PRIMARY KEY,
        order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        provider TEXT NOT NULL,
        provider_ref TEXT NOT NULL,
        amount INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'created',
        provider_status TEXT NOT NULL DEFAULT 'pending',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (provider, provider_ref)
      );
      CREATE INDEX IF NOT EXISTS idx_payments_order ON payments(order_id);

      CREATE TABLE IF NOT EXISTS order_status_history (
        id SERIAL PRIMARY KEY,
        order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        status TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        actor TEXT NOT NULL DEFAULT 'system',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_osh_order ON order_status_history(order_id);
    `
  },
  {
    id: "004_product_seo_ai",
    sql: `
      ALTER TABLE products ADD COLUMN IF NOT EXISTS short_description TEXT NOT NULL DEFAULT '';
      ALTER TABLE products ADD COLUMN IF NOT EXISTS seo_title TEXT NOT NULL DEFAULT '';
      ALTER TABLE products ADD COLUMN IF NOT EXISTS meta_description TEXT NOT NULL DEFAULT '';
      ALTER TABLE products ADD COLUMN IF NOT EXISTS seo_keywords JSONB NOT NULL DEFAULT '[]'::jsonb;
      ALTER TABLE products ADD COLUMN IF NOT EXISTS image_alt TEXT NOT NULL DEFAULT '';
      ALTER TABLE products ADD COLUMN IF NOT EXISTS faqs JSONB NOT NULL DEFAULT '[]'::jsonb;
      ALTER TABLE products ADD COLUMN IF NOT EXISTS tags JSONB NOT NULL DEFAULT '[]'::jsonb;

      -- AI-generated presentation images are flagged so the storefront can label them.
      ALTER TABLE media_files ADD COLUMN IF NOT EXISTS ai_generated BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE media_files ADD COLUMN IF NOT EXISTS source_id TEXT;

      -- Audit trail: every AI draft and what an admin approved. Nothing is published from here directly.
      CREATE TABLE IF NOT EXISTS ai_generations (
        id SERIAL PRIMARY KEY,
        kind TEXT NOT NULL CHECK (kind IN ('content','image')),
        product_id TEXT,
        admin_email TEXT NOT NULL DEFAULT '',
        provider TEXT NOT NULL,
        model TEXT NOT NULL DEFAULT '',
        input JSONB NOT NULL DEFAULT '{}'::jsonb,
        output JSONB NOT NULL DEFAULT '{}'::jsonb,
        warnings JSONB NOT NULL DEFAULT '[]'::jsonb,
        status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved','discarded')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        approved_at TIMESTAMPTZ
      );
    `
  },
  {
    id: "005_customer_intelligence",
    sql: `
      -- Visitors exist only after the person made a consent choice in the storefront banner.
      CREATE TABLE IF NOT EXISTS visitors (
        visitor_id TEXT PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        consent_analytics BOOLEAN NOT NULL DEFAULT FALSE,
        consent_marketing BOOLEAN NOT NULL DEFAULT FALSE,
        consent_at TIMESTAMPTZ,
        first_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_visitors_user ON visitors(user_id);

      CREATE TABLE IF NOT EXISTS events (
        id BIGSERIAL PRIMARY KEY,
        visitor_id TEXT,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        name TEXT NOT NULL,
        product_id TEXT,
        category TEXT,
        props JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_events_name_time ON events(name, created_at);
      CREATE INDEX IF NOT EXISTS idx_events_visitor ON events(visitor_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_events_user ON events(user_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_events_product ON events(product_id, name);

      -- One live cart snapshot per visitor/customer. status: active -> abandoned -> recovered|converted.
      CREATE TABLE IF NOT EXISTS cart_snapshots (
        id BIGSERIAL PRIMARY KEY,
        visitor_id TEXT,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        items JSONB NOT NULL DEFAULT '[]'::jsonb,
        total INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','abandoned','recovered','converted')),
        recovery_token TEXT UNIQUE,
        abandoned_at TIMESTAMPTZ,
        recovery_expires_at TIMESTAMPTZ,
        recovery_clicked_at TIMESTAMPTZ,
        recovered_order_id TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_carts_status_updated ON cart_snapshots(status, updated_at);
      CREATE INDEX IF NOT EXISTS idx_carts_visitor ON cart_snapshots(visitor_id);
      CREATE INDEX IF NOT EXISTS idx_carts_user ON cart_snapshots(user_id);

      CREATE TABLE IF NOT EXISTS intel_settings (
        key TEXT PRIMARY KEY,
        value JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
      CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at);
    `
  },
  {
    id: "006_communications",
    sql: `
      -- Explicit, per-channel, per-purpose consent. Opt-out always wins over opt-in.
      CREATE TABLE IF NOT EXISTS contact_consents (
        id BIGSERIAL PRIMARY KEY,
        contact_key TEXT NOT NULL,
        channel TEXT NOT NULL CHECK (channel IN ('whatsapp','email','push')),
        purpose TEXT NOT NULL CHECK (purpose IN ('transactional','marketing')),
        status TEXT NOT NULL CHECK (status IN ('opted_in','opted_out')),
        source TEXT NOT NULL DEFAULT '',
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (contact_key, channel, purpose)
      );

      CREATE TABLE IF NOT EXISTS message_templates (
        key TEXT NOT NULL,
        channel TEXT NOT NULL CHECK (channel IN ('whatsapp','email','push')),
        category TEXT NOT NULL CHECK (category IN ('transactional','marketing')),
        subject TEXT NOT NULL DEFAULT '',
        body TEXT NOT NULL,
        wa_template_name TEXT NOT NULL DEFAULT '',
        wa_language TEXT NOT NULL DEFAULT 'en',
        wa_approved BOOLEAN NOT NULL DEFAULT FALSE,
        active BOOLEAN NOT NULL DEFAULT TRUE,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (key, channel)
      );

      CREATE TABLE IF NOT EXISTS automation_rules (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        trigger TEXT NOT NULL,
        channel TEXT NOT NULL CHECK (channel IN ('whatsapp','email','push')),
        template_key TEXT NOT NULL,
        delay_minutes INTEGER NOT NULL DEFAULT 0 CHECK (delay_minutes BETWEEN 0 AND 43200),
        segment_key TEXT,
        frequency_cap_days INTEGER NOT NULL DEFAULT 0 CHECK (frequency_cap_days BETWEEN 0 AND 90),
        enabled BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_rules_trigger ON automation_rules(trigger) WHERE enabled;

      CREATE TABLE IF NOT EXISTS campaigns (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        channel TEXT NOT NULL,
        template_key TEXT NOT NULL,
        segment_key TEXT NOT NULL,
        segment_category TEXT,
        recipients INTEGER NOT NULL DEFAULT 0,
        scheduled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        created_by TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      -- The queue AND the message log: one row per message.
      CREATE TABLE IF NOT EXISTS message_jobs (
        id BIGSERIAL PRIMARY KEY,
        rule_id INTEGER REFERENCES automation_rules(id) ON DELETE SET NULL,
        campaign_id INTEGER REFERENCES campaigns(id) ON DELETE SET NULL,
        channel TEXT NOT NULL,
        purpose TEXT NOT NULL CHECK (purpose IN ('transactional','marketing')),
        contact_key TEXT NOT NULL,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        to_address TEXT NOT NULL DEFAULT '',
        template_key TEXT NOT NULL,
        vars JSONB NOT NULL DEFAULT '{}'::jsonb,
        dedupe_key TEXT NOT NULL UNIQUE,
        status TEXT NOT NULL DEFAULT 'queued'
          CHECK (status IN ('queued','sending','sent','delivered','read','failed','skipped','cancelled')),
        reason TEXT NOT NULL DEFAULT '',
        scheduled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        claimed_at TIMESTAMPTZ,
        attempts INTEGER NOT NULL DEFAULT 0,
        last_error TEXT NOT NULL DEFAULT '',
        provider TEXT NOT NULL DEFAULT '',
        provider_message_id TEXT,
        track_token TEXT NOT NULL UNIQUE,
        entity_type TEXT NOT NULL DEFAULT '',
        entity_id TEXT NOT NULL DEFAULT '',
        sent_at TIMESTAMPTZ,
        delivered_at TIMESTAMPTZ,
        read_at TIMESTAMPTZ,
        clicked_at TIMESTAMPTZ,
        converted_order_id TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_jobs_due ON message_jobs(status, scheduled_at);
      CREATE INDEX IF NOT EXISTS idx_jobs_contact ON message_jobs(contact_key, channel, created_at);
      CREATE INDEX IF NOT EXISTS idx_jobs_provider_id ON message_jobs(provider_message_id);
      CREATE INDEX IF NOT EXISTS idx_jobs_rule ON message_jobs(rule_id, created_at);

      CREATE TABLE IF NOT EXISTS push_subscriptions (
        id BIGSERIAL PRIMARY KEY,
        endpoint TEXT NOT NULL UNIQUE,
        p256dh TEXT NOT NULL,
        auth TEXT NOT NULL,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        visitor_id TEXT,
        active BOOLEAN NOT NULL DEFAULT TRUE,
        last_error TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_push_user ON push_subscriptions(user_id) WHERE active;
      CREATE INDEX IF NOT EXISTS idx_push_visitor ON push_subscriptions(visitor_id) WHERE active;

      -- Starter templates. WhatsApp templates stay unapproved until a Meta-approved name is entered.
      INSERT INTO message_templates (key, channel, category, subject, body, wa_template_name, wa_approved) VALUES
        ('order_confirmation','whatsapp','transactional','', 'Hi {{customer_name}}, we have received your order {{order_id}} for Rs {{total}}. We will confirm delivery details shortly. Track: {{link}}','',FALSE),
        ('order_confirmation','email','transactional','Your order {{order_id}} is confirmed', 'Hi {{customer_name}},\n\nThanks for ordering. Order {{order_id}} totals Rs {{total}}.\nTrack it here: {{link}}','',FALSE),
        ('order_confirmation','push','transactional','Order received', 'Order {{order_id}} (Rs {{total}}) is placed.','',FALSE),
        ('payment_confirmation','whatsapp','transactional','', 'Hi {{customer_name}}, payment received for order {{order_id}} (Rs {{total}}). Thank you!','',FALSE),
        ('payment_confirmation','email','transactional','Payment received for {{order_id}}', 'Hi {{customer_name}},\n\nWe received your payment of Rs {{total}} for order {{order_id}}.','',FALSE),
        ('order_processing','whatsapp','transactional','', 'Hi {{customer_name}}, your order {{order_id}} is being packed on ice.','',FALSE),
        ('order_processing','email','transactional','Your order {{order_id}} is being packed', 'Hi {{customer_name}},\n\nYour order {{order_id}} is being packed.','',FALSE),
        ('order_dispatched','whatsapp','transactional','', 'Hi {{customer_name}}, your order {{order_id}} is out for delivery. Track: {{link}}','',FALSE),
        ('order_dispatched','email','transactional','Order {{order_id}} is out for delivery', 'Hi {{customer_name}},\n\nYour order {{order_id}} is out for delivery.\nTrack: {{link}}','',FALSE),
        ('order_dispatched','push','transactional','Out for delivery', 'Order {{order_id}} is on its way.','',FALSE),
        ('order_delivered','whatsapp','transactional','', 'Hi {{customer_name}}, order {{order_id}} has been delivered. Thank you for choosing us!','',FALSE),
        ('order_delivered','email','transactional','Order {{order_id}} delivered', 'Hi {{customer_name}},\n\nYour order {{order_id}} was delivered. Thank you!','',FALSE),
        ('cart_reminder','whatsapp','marketing','', 'Hi {{customer_name}}, you left {{item_count}} item(s) in your cart (Rs {{total}}). Finish your order: {{link}}','',FALSE),
        ('cart_reminder','email','marketing','You left seafood in your cart', 'Hi {{customer_name}},\n\nYou left {{item_count}} item(s) in your cart (Rs {{total}}).\nFinish your order: {{link}}','',FALSE),
        ('cart_reminder','push','marketing','Your cart is waiting', '{{item_count}} item(s) are still in your cart.','',FALSE),
        ('reorder_reminder','whatsapp','marketing','', 'Hi {{customer_name}}, you usually order {{product_name}} about every {{interval_days}} days. Order again: {{link}}','',FALSE),
        ('reorder_reminder','email','marketing','Time to reorder {{product_name}}?', 'Hi {{customer_name}},\n\nYou usually order {{product_name}} about every {{interval_days}} days.\nOrder again: {{link}}','',FALSE),
        ('reorder_reminder','push','marketing','Time to reorder?', 'You usually order {{product_name}} about every {{interval_days}} days.','',FALSE),
        ('offer','whatsapp','marketing','', '{{message}} {{link}}','',FALSE),
        ('offer','email','marketing','{{subject}}', '{{message}}\n\n{{link}}','',FALSE),
        ('offer','push','marketing','{{subject}}', '{{message}}','',FALSE)
      ON CONFLICT DO NOTHING;

      -- Default automation rules ship DISABLED; the owner switches on what they want.
      INSERT INTO automation_rules (name, trigger, channel, template_key, delay_minutes, frequency_cap_days, enabled)
      SELECT * FROM (VALUES
        ('Order confirmation (WhatsApp)','order_placed','whatsapp','order_confirmation',0,0,FALSE),
        ('Order confirmation (Email)','order_placed','email','order_confirmation',0,0,FALSE),
        ('Payment confirmation (WhatsApp)','payment_confirmed','whatsapp','payment_confirmation',0,0,FALSE),
        ('Order being packed (WhatsApp)','order_packed','whatsapp','order_processing',0,0,FALSE),
        ('Out for delivery (WhatsApp)','order_out_for_delivery','whatsapp','order_dispatched',0,0,FALSE),
        ('Delivered (WhatsApp)','order_delivered','whatsapp','order_delivered',0,0,FALSE),
        ('Abandoned cart reminder (WhatsApp)','cart_abandoned','whatsapp','cart_reminder',60,3,FALSE),
        ('Abandoned cart reminder (Email)','cart_abandoned','email','cart_reminder',120,3,FALSE),
        ('Repeat purchase reminder (WhatsApp)','reorder_due','whatsapp','reorder_reminder',0,14,FALSE)
      ) AS v(name, trigger, channel, template_key, delay_minutes, frequency_cap_days, enabled)
      WHERE NOT EXISTS (SELECT 1 FROM automation_rules);
    `
  },
  {
    id: "007_assistant",
    sql: `
      -- Operational log of assistant turns. Message text is NOT stored; only which tools ran and which products were shown.
      CREATE TABLE IF NOT EXISTS assistant_turns (
        id BIGSERIAL PRIMARY KEY,
        visitor_id TEXT,
        user_id INTEGER,
        mode TEXT NOT NULL,
        tools TEXT[] NOT NULL DEFAULT '{}',
        product_ids TEXT[] NOT NULL DEFAULT '{}',
        guard_fallback BOOLEAN NOT NULL DEFAULT FALSE,
        latency_ms INTEGER,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_assistant_turns_created ON assistant_turns (created_at);
    `
  },
  {
    id: "008_analytics",
    sql: `
      -- Owner-entered acquisition spend, used for CAC. CAC is shown only when spend exists for the range.
      CREATE TABLE IF NOT EXISTS marketing_spend (
        id SERIAL PRIMARY KEY,
        spend_date DATE NOT NULL,
        channel TEXT NOT NULL,
        amount_inr INTEGER NOT NULL CHECK (amount_inr >= 0 AND amount_inr <= 100000000),
        note TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_spend_date ON marketing_spend(spend_date);
      CREATE INDEX IF NOT EXISTS idx_orders_status_created ON orders(status, created_at);
      CREATE INDEX IF NOT EXISTS idx_jobs_sent ON message_jobs(sent_at);
      CREATE INDEX IF NOT EXISTS idx_carts_abandoned_at ON cart_snapshots(abandoned_at);
      CREATE INDEX IF NOT EXISTS idx_turns_created_mode ON assistant_turns(created_at, mode);
    `
  },
  {
    id: "009_offers_and_promos",
    sql: `
      ALTER TABLE products ADD COLUMN IF NOT EXISTS offer_percent INTEGER NOT NULL DEFAULT 0;
      DO $$ BEGIN
        ALTER TABLE products ADD CONSTRAINT products_offer_chk CHECK (offer_percent BETWEEN 0 AND 90);
      EXCEPTION WHEN duplicate_object THEN NULL; END $$;

      CREATE TABLE IF NOT EXISTS promo_offers (
        id SERIAL PRIMARY KEY,
        code TEXT UNIQUE NOT NULL,
        title TEXT NOT NULL DEFAULT '',
        discount_percent INTEGER NOT NULL CHECK (discount_percent BETWEEN 1 AND 90),
        scope TEXT NOT NULL DEFAULT 'threshold' CHECK (scope IN ('customer','threshold')),
        customer_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        customer_email TEXT NOT NULL DEFAULT '',
        customer_name TEXT NOT NULL DEFAULT '',
        min_products_qty INTEGER NOT NULL DEFAULT 0 CHECK (min_products_qty >= 0),
        min_purchase_amount INTEGER NOT NULL DEFAULT 0 CHECK (min_purchase_amount >= 0),
        active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_promo_offers_scope_active ON promo_offers (scope, active);
      CREATE INDEX IF NOT EXISTS idx_promo_offers_cust ON promo_offers (customer_id, LOWER(customer_email));

      INSERT INTO promo_offers (code, title, discount_percent, scope, min_products_qty, min_purchase_amount, active)
      VALUES ('FRESH10', 'Welcome 10% OFF', 10, 'threshold', 0, 0, TRUE)
      ON CONFLICT (code) DO NOTHING;
    `
  },
  {
    id: "010_product_videos",
    sql: `
      ALTER TABLE products ADD COLUMN IF NOT EXISTS videos JSONB NOT NULL DEFAULT '[]'::jsonb;
      UPDATE products
      SET videos = jsonb_build_array(video)
      WHERE COALESCE(video, '') <> ''
        AND (videos IS NULL OR jsonb_array_length(videos) = 0);
    `
  },
  {
    id: "011_new_user_offers",
    sql: `
      ALTER TABLE promo_offers DROP CONSTRAINT IF EXISTS promo_offers_scope_check;
      ALTER TABLE promo_offers ADD CONSTRAINT promo_offers_scope_check
        CHECK (scope IN ('customer', 'threshold', 'new_user'));
      ALTER TABLE promo_offers ADD COLUMN IF NOT EXISTS valid_until TIMESTAMPTZ NULL;
      ALTER TABLE promo_offers ADD COLUMN IF NOT EXISTS valid_days INTEGER NULL;
      CREATE INDEX IF NOT EXISTS idx_promo_offers_valid_until ON promo_offers (valid_until);
    `
  },
  {
    id: "012_whatsapp_8925189720",
    sql: `
      UPDATE brand_settings
      SET whatsapp_number = '918925189720',
          updated_at = NOW()
      WHERE regexp_replace(COALESCE(whatsapp_number, ''), '\\D', '', 'g') LIKE '%8608608292%'
         OR COALESCE(BTRIM(whatsapp_number), '') = '';

      UPDATE brand_settings
      SET phone = '+91 89251 89720',
          updated_at = NOW()
      WHERE regexp_replace(COALESCE(phone, ''), '\\D', '', 'g') LIKE '%8608608292%'
         OR COALESCE(BTRIM(phone), '') = '';
    `
  }
];
