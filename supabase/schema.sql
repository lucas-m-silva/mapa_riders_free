-- ============================================================================
-- MAPA RIDERS FREE v2.0 - SCHEMA SUPABASE (PostgreSQL + Auth + RLS)
-- ============================================================================

-- 1. Perfis de Usuários / Integrantes do Grupo
CREATE TABLE IF NOT EXISTS profiles (
  id UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  nickname VARCHAR(60),
  phone VARCHAR(30),
  avatar_url TEXT,
  cover_url TEXT,
  bike_brand VARCHAR(60),
  bike_model VARCHAR(100),
  bike_cc INT,
  role VARCHAR(20) DEFAULT 'member' CHECK (role IN ('admin', 'leader', 'member')),
  approval_status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending', 'approved', 'blocked')),
  device_id TEXT,
  notify_group_trips BOOLEAN DEFAULT true,
  notify_member_trips BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE trips ADD COLUMN IF NOT EXISTS return_date DATE;
ALTER TABLE trips ADD COLUMN IF NOT EXISTS meeting_time VARCHAR(10);
ALTER TABLE trips ADD COLUMN IF NOT EXISTS meeting_point VARCHAR(180);
ALTER TABLE trips ADD COLUMN IF NOT EXISTS trip_style VARCHAR(30) DEFAULT 'bate_e_volta';
ALTER TABLE trips ADD COLUMN IF NOT EXISTS waypoints JSONB DEFAULT '[]'::jsonb;

-- Garante colunas novas caso a tabela já exista
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS phone VARCHAR(30);
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS cover_url TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS bike_brand VARCHAR(60);
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS bike_cc INT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS bike_year INT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS notify_group_trips BOOLEAN DEFAULT true;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS notify_member_trips BOOLEAN DEFAULT true;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS approval_status VARCHAR(20) NOT NULL DEFAULT 'approved';
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS device_id TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS rider_type VARCHAR(20) NOT NULL DEFAULT 'piloto';
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS fuel_prefs JSONB;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS maintenance_data JSONB;

ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_rider_type_check;
ALTER TABLE profiles ADD CONSTRAINT profiles_rider_type_check CHECK (rider_type IN ('piloto', 'mochilinha'));

ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_approval_status_check;
ALTER TABLE profiles ADD CONSTRAINT profiles_approval_status_check CHECK (approval_status IN ('pending', 'approved', 'blocked'));

-- Tabela de dispositivos bloqueados pela liderança
CREATE TABLE IF NOT EXISTS blocked_devices (
  device_id TEXT PRIMARY KEY,
  reason TEXT,
  blocked_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  blocked_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE blocked_devices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Qualquer um verifica bloqueio de dispositivo" ON blocked_devices;
CREATE POLICY "Qualquer um verifica bloqueio de dispositivo"
  ON blocked_devices FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Líderes gerenciam dispositivos bloqueados" ON blocked_devices;
CREATE POLICY "Líderes gerenciam dispositivos bloqueados"
  ON blocked_devices FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role IN ('admin', 'leader')))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role IN ('admin', 'leader')));

-- Atualiza constraint de role para aceitar múltiplos líderes ('leader') além de 'admin' e 'member'
ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE profiles ADD CONSTRAINT profiles_role_check CHECK (role IN ('admin', 'leader', 'member'));

-- Cria perfil automaticamente ao cadastrar usuário (Email, Google ou Facebook)
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, nickname, phone, bike_brand, bike_model, bike_cc, bike_year, avatar_url, approval_status, device_id, rider_type)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
    COALESCE(
      NEW.raw_user_meta_data->>'preferred_username',
      split_part(COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)), ' ', 1)
    ),
    COALESCE(NEW.raw_user_meta_data->>'phone', NEW.phone),
    NEW.raw_user_meta_data->>'bike_brand',
    NEW.raw_user_meta_data->>'bike_model',
    NULLIF(NEW.raw_user_meta_data->>'bike_cc', '')::INT,
    NULLIF(NEW.raw_user_meta_data->>'bike_year', '')::INT,
    COALESCE(NEW.raw_user_meta_data->>'avatar_url', NEW.raw_user_meta_data->>'picture'),
    'pending',
    NEW.raw_user_meta_data->>'device_id',
    CASE
      WHEN NEW.raw_user_meta_data->>'rider_type' = 'mochilinha' THEN 'mochilinha'
      ELSE 'piloto'
    END
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION handle_new_user();

-- 2. Pontos Turísticos / Locais no Mapa
CREATE TABLE IF NOT EXISTS places (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  name VARCHAR(150) NOT NULL,
  city VARCHAR(100) NOT NULL,
  state_uf CHAR(2) NOT NULL DEFAULT 'PI',
  category VARCHAR(50) NOT NULL CHECK (
    category IN (
      'Viagem Realizada', 'Hotel', 'Cachoeira', 'Barragem', 'Praia',
      'Parque', 'Delta', 'Museu', 'Bem Tombado', 'Serra da Capivara',
      'Balneário', 'Outros'
    )
  ),
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  trail_distance VARCHAR(50),
  trail_level VARCHAR(40),
  water_season VARCHAR(80),
  entry_type VARCHAR(40),
  entry_fee VARCHAR(40),
  road_description TEXT,
  google_maps_url TEXT,
  social_url TEXT,
  is_public BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE trips ADD COLUMN IF NOT EXISTS return_date DATE;
ALTER TABLE trips ADD COLUMN IF NOT EXISTS meeting_time VARCHAR(10);
ALTER TABLE trips ADD COLUMN IF NOT EXISTS meeting_point VARCHAR(180);
ALTER TABLE trips ADD COLUMN IF NOT EXISTS trip_style VARCHAR(30) DEFAULT 'bate_e_volta';
ALTER TABLE trips ADD COLUMN IF NOT EXISTS waypoints JSONB DEFAULT '[]'::jsonb;

-- 3. Viagens (Realizadas, Próximas Marcadas e Intenções de Viagem)
CREATE TABLE IF NOT EXISTS trips (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  created_by UUID REFERENCES profiles(id) ON DELETE CASCADE NOT NULL,
  place_id UUID REFERENCES places(id) ON DELETE SET NULL,
  title VARCHAR(160) NOT NULL,
  destination_name VARCHAR(150) NOT NULL,
  city VARCHAR(100),
  state_uf CHAR(2) DEFAULT 'PI',
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  waypoints JSONB DEFAULT '[]'::jsonb,
  trip_date DATE NOT NULL,
  return_date DATE,
  meeting_time VARCHAR(10),
  meeting_point VARCHAR(180),
  trip_style VARCHAR(30) DEFAULT 'bate_e_volta' CHECK (trip_style IN ('bate_e_volta', 'camping', 'expedicao', 'passeio')),
  distance_km DECIMAL(10, 2) NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL CHECK (status IN ('completed', 'planned', 'intention')),
  scope VARCHAR(20) NOT NULL DEFAULT 'solo' CHECK (scope IN ('group', 'solo')),
  is_public BOOLEAN NOT NULL DEFAULT true,
  description TEXT,
  road_description TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE trips ADD COLUMN IF NOT EXISTS return_date DATE;
ALTER TABLE trips ADD COLUMN IF NOT EXISTS meeting_time VARCHAR(10);
ALTER TABLE trips ADD COLUMN IF NOT EXISTS meeting_point VARCHAR(180);
ALTER TABLE trips ADD COLUMN IF NOT EXISTS meeting_latitude DOUBLE PRECISION;
ALTER TABLE trips ADD COLUMN IF NOT EXISTS meeting_longitude DOUBLE PRECISION;
ALTER TABLE trips ADD COLUMN IF NOT EXISTS trip_style VARCHAR(30) DEFAULT 'bate_e_volta';
ALTER TABLE trips ADD COLUMN IF NOT EXISTS waypoints JSONB DEFAULT '[]'::jsonb;
ALTER TABLE trips ADD COLUMN IF NOT EXISTS confirmation_start_date DATE;
ALTER TABLE trips ADD COLUMN IF NOT EXISTS confirmation_end_date DATE;
ALTER TABLE trips ADD COLUMN IF NOT EXISTS cost_amount DECIMAL(10, 2);
ALTER TABLE trips ADD COLUMN IF NOT EXISTS cost_description TEXT;
ALTER TABLE trips ADD COLUMN IF NOT EXISTS payment_deadline DATE;

-- 4. Participantes da Viagem (permite contabilizar KM por integrante em viagens do grupo)
CREATE TABLE IF NOT EXISTS trip_participants (
  trip_id UUID REFERENCES trips(id) ON DELETE CASCADE,
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  distance_km_override DECIMAL(10, 2),
  approval_status VARCHAR(20) NOT NULL DEFAULT 'approved' CHECK (approval_status IN ('pending', 'approved')),
  has_paid BOOLEAN NOT NULL DEFAULT false,
  confirmed_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (trip_id, user_id)
);

ALTER TABLE trip_participants ADD COLUMN IF NOT EXISTS approval_status VARCHAR(20) NOT NULL DEFAULT 'approved';
ALTER TABLE trip_participants ADD COLUMN IF NOT EXISTS has_paid BOOLEAN NOT NULL DEFAULT false;

-- 5. Mídias armazenadas no Cloudflare R2
CREATE TABLE IF NOT EXISTS trip_media (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  trip_id UUID REFERENCES trips(id) ON DELETE CASCADE,
  place_id UUID REFERENCES places(id) ON DELETE CASCADE,
  uploaded_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  r2_key TEXT NOT NULL,
  public_url TEXT NOT NULL,
  caption VARCHAR(255),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE trips ADD COLUMN IF NOT EXISTS return_date DATE;
ALTER TABLE trips ADD COLUMN IF NOT EXISTS meeting_time VARCHAR(10);
ALTER TABLE trips ADD COLUMN IF NOT EXISTS meeting_point VARCHAR(180);
ALTER TABLE trips ADD COLUMN IF NOT EXISTS trip_style VARCHAR(30) DEFAULT 'bate_e_volta';
ALTER TABLE trips ADD COLUMN IF NOT EXISTS waypoints JSONB DEFAULT '[]'::jsonb;

-- ============================================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================================
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE places ENABLE ROW LEVEL SECURITY;
ALTER TABLE trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE trip_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE trip_media ENABLE ROW LEVEL SECURITY;

-- Trigger de blindagem: impede que um membro comum se promova a líder ou se autoaprove
CREATE OR REPLACE FUNCTION prevent_profile_privilege_escalation()
RETURNS TRIGGER AS $$
DECLARE
  caller_is_leader BOOLEAN;
BEGIN
  IF current_setting('role', true) = 'service_role' OR auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role IN ('admin', 'leader')
  ) INTO caller_is_leader;

  IF NOT caller_is_leader THEN
    NEW.role := OLD.role;
    NEW.approval_status := OLD.approval_status;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS protect_profile_privileges ON profiles;
CREATE TRIGGER protect_profile_privileges
BEFORE UPDATE ON profiles
FOR EACH ROW EXECUTE FUNCTION prevent_profile_privilege_escalation();

-- Profiles: todos autenticados veem integrantes do grupo; cada um edita o seu e líderes gerenciam membros
DROP POLICY IF EXISTS "Perfis visíveis para autenticados" ON profiles;
CREATE POLICY "Perfis visíveis para autenticados"
  ON profiles FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Usuário atualiza próprio perfil" ON profiles;
CREATE POLICY "Usuário atualiza próprio perfil"
  ON profiles FOR UPDATE TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);
DROP POLICY IF EXISTS "Líderes atualizam membros" ON profiles;
CREATE POLICY "Líderes atualizam membros"
  ON profiles FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role IN ('admin', 'leader')));
DROP POLICY IF EXISTS "Líderes removem membros" ON profiles;
CREATE POLICY "Líderes removem membros"
  ON profiles FOR DELETE TO authenticated
  USING (
    id <> auth.uid()
    AND EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role IN ('admin', 'leader'))
  );

-- Places: locais públicos visíveis a todos autenticados; privados apenas ao criador
DROP POLICY IF EXISTS "Locais públicos ou próprios visíveis" ON places;
CREATE POLICY "Locais públicos ou próprios visíveis"
  ON places FOR SELECT TO authenticated
  USING (is_public = true OR created_by = auth.uid());
DROP POLICY IF EXISTS "Autenticados criam locais" ON places;
CREATE POLICY "Autenticados criam locais"
  ON places FOR INSERT TO authenticated WITH CHECK (auth.uid() = created_by);
DROP POLICY IF EXISTS "Criador edita próprio local" ON places;
CREATE POLICY "Criador edita próprio local"
  ON places FOR UPDATE TO authenticated USING (auth.uid() = created_by);

-- Trips / Intenções: públicas visíveis ao grupo; privadas apenas ao criador
DROP POLICY IF EXISTS "Viagens públicas ou próprias visíveis" ON trips;
CREATE POLICY "Viagens públicas ou próprias visíveis"
  ON trips FOR SELECT TO authenticated
  USING (is_public = true OR created_by = auth.uid());
DROP POLICY IF EXISTS "Usuário cria próprias viagens/intenções" ON trips;
CREATE POLICY "Usuário cria próprias viagens/intenções"
  ON trips FOR INSERT TO authenticated WITH CHECK (auth.uid() = created_by);
DROP POLICY IF EXISTS "Usuário edita próprias viagens/intenções" ON trips;
CREATE POLICY "Usuário edita próprias viagens/intenções"
  ON trips FOR UPDATE TO authenticated
  USING (
    auth.uid() = created_by
    OR (scope = 'group' AND EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role IN ('admin', 'leader')))
  );
DROP POLICY IF EXISTS "Usuário remove próprias viagens/intenções" ON trips;
CREATE POLICY "Usuário remove próprias viagens/intenções"
  ON trips FOR DELETE TO authenticated
  USING (
    (status <> 'completed' AND auth.uid() = created_by)
    OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role IN ('admin', 'leader'))
  );

-- Participantes
DROP POLICY IF EXISTS "Participantes visíveis em viagens visíveis" ON trip_participants;
CREATE POLICY "Participantes visíveis em viagens visíveis"
  ON trip_participants FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM trips t
      WHERE t.id = trip_id AND (t.is_public = true OR t.created_by = auth.uid())
    )
  );
DROP POLICY IF EXISTS "Usuário confirma própria participação" ON trip_participants;
CREATE POLICY "Usuário confirma própria participação"
  ON trip_participants FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND (
      approval_status = 'pending'
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role IN ('admin', 'leader'))
      OR EXISTS (SELECT 1 FROM trips t WHERE t.id = trip_id AND t.status <> 'completed')
    )
  );
DROP POLICY IF EXISTS "Líderes aprovam participação" ON trip_participants;
CREATE POLICY "Líderes aprovam participação"
  ON trip_participants FOR UPDATE TO authenticated
  USING (
    EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role IN ('admin', 'leader'))
    OR EXISTS (SELECT 1 FROM trips t WHERE t.id = trip_id AND t.created_by = auth.uid() AND t.status <> 'completed')
  );
DROP POLICY IF EXISTS "Usuário ou líder remove participação" ON trip_participants;
CREATE POLICY "Usuário ou líder remove participação"
  ON trip_participants FOR DELETE TO authenticated
  USING (
    auth.uid() = user_id
    OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role IN ('admin', 'leader'))
  );

-- Mídias R2
DROP POLICY IF EXISTS "Mídias visíveis para autenticados" ON trip_media;
CREATE POLICY "Mídias visíveis para autenticados"
  ON trip_media FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Usuário insere próprias mídias" ON trip_media;
CREATE POLICY "Usuário insere próprias mídias"
  ON trip_media FOR INSERT TO authenticated WITH CHECK (auth.uid() = uploaded_by);
DROP POLICY IF EXISTS "Usuário remove próprias mídias" ON trip_media;
CREATE POLICY "Usuário remove próprias mídias"
  ON trip_media FOR DELETE TO authenticated USING (auth.uid() = uploaded_by);

-- ============================================================================
-- VIEWS DE ESTATÍSTICAS PARA O DASHBOARD
-- ============================================================================
CREATE OR REPLACE VIEW rider_km_stats AS
SELECT
  p.id AS user_id,
  p.full_name,
  p.nickname,
  p.bike_model,
  COALESCE(SUM(
    CASE
      WHEN t.status = 'completed' AND tp.approval_status = 'approved'
        THEN COALESCE(tp.distance_km_override, t.distance_km)
      ELSE 0
    END
  ), 0) AS total_km_completed,
  COUNT(DISTINCT CASE WHEN t.status = 'completed' AND tp.approval_status = 'approved' THEN t.id END) AS completed_trips_count,
  COUNT(DISTINCT CASE WHEN t.status IN ('planned', 'intention') AND (t.is_public = true OR t.created_by = auth.uid()) THEN t.id END) AS upcoming_trips_count
FROM profiles p
LEFT JOIN trip_participants tp ON tp.user_id = p.id
LEFT JOIN trips t ON t.id = tp.trip_id
GROUP BY p.id, p.full_name, p.nickname, p.bike_model;

-- Controle de Versão / Atualização Obrigatória do APK
CREATE TABLE IF NOT EXISTS app_config (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  min_version VARCHAR(20) NOT NULL DEFAULT '1.0.0',
  latest_version VARCHAR(20) NOT NULL DEFAULT '1.0.0',
  download_url TEXT NOT NULL DEFAULT '',
  update_message TEXT DEFAULT 'Uma nova versão do Riders Free está disponível. Atualize o aplicativo para continuar usando.',
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE app_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Qualquer um lê configuração de versão" ON app_config;
CREATE POLICY "Qualquer um lê configuração de versão"
  ON app_config FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Líderes atualizam configuração de versão" ON app_config;
CREATE POLICY "Líderes atualizam configuração de versão"
  ON app_config FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role IN ('admin', 'leader')));

INSERT INTO app_config (id, min_version, latest_version, download_url)
VALUES (1, '1.0.0', '1.0.0', '')
ON CONFLICT (id) DO UPDATE
  SET min_version = EXCLUDED.min_version,
      latest_version = EXCLUDED.latest_version
  WHERE app_config.download_url = '';

-- Habilita Realtime nas tabelas trips e trip_participants para notificações em tempo real
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'trips'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE trips;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'trip_participants'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE trip_participants;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'profiles'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE profiles;
  END IF;
END $$;

-- Métricas de uso do aplicativo (exclusivas para o admin Lucas)
CREATE TABLE IF NOT EXISTS app_usage_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  started_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  duration_seconds INT NOT NULL DEFAULT 0,
  platform VARCHAR(20) NOT NULL DEFAULT 'android',
  app_version VARCHAR(20) NOT NULL DEFAULT '1.0.0'
);

ALTER TABLE app_usage_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Usuários registram próprias sessões" ON app_usage_sessions;
CREATE POLICY "Usuários registram próprias sessões"
  ON app_usage_sessions FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Usuários atualizam próprias sessões" ON app_usage_sessions;
CREATE POLICY "Usuários atualizam próprias sessões"
  ON app_usage_sessions FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Líderes visualizam métricas de uso" ON app_usage_sessions;
CREATE POLICY "Líderes visualizam métricas de uso"
  ON app_usage_sessions FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid() AND p.role IN ('admin', 'leader')
    )
  );

NOTIFY pgrst, 'reload schema';
