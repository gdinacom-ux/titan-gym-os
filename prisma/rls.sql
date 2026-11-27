-- ============================================================================
-- TITAN GYM OS — PostgreSQL / Supabase Row Level Security (RLS) Policies
-- ============================================================================
-- Propósito:
--   Activar aislamiento estricto multi-tenant a nivel de base de datos en las
--   tablas principales de TITAN GYM OS (incluyendo User, Tenant, Program
--   [WorkoutPlan], WorkoutLog [AthleteWorkout], AuditLog y entidades asociadas).
--
-- Modelo de ejecución con Express + Prisma:
--   1. Primera línea de defensa: cada consulta de Prisma en server.ts incluye
--      filtros explícitos por `tenantId` derivados del JWT verificado.
--   2. Segunda línea de defensa (RLS): cuando se ejecuta en Supabase/PostgreSQL:
--      - El rol de aplicación del backend (`postgres` / `service_role`) opera con
--        privilegios controlados y puede fijar contexto por transacción con:
--          SET LOCAL app.current_tenant_id = '<tenant_id>';
--          SET LOCAL app.current_role = '<role>';
--      - Cualquier acceso directo externo (ej. roles `anon` o `authenticated` de
--        Supabase PostgREST) queda bloqueado salvo que coincida exactamente con
--        el `tenantId` del contexto de sesión verificado.
--
-- Ejecución recomendada en Supabase SQL Editor o vía psql (usando DIRECT_URL):
--   psql "$DIRECT_URL" -f prisma/rls.sql
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Funciones auxiliares de contexto de sesión multi-tenant
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.titan_current_tenant_id()
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('app.current_tenant_id', true), '');
$$;

CREATE OR REPLACE FUNCTION public.titan_current_role()
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(NULLIF(current_setting('app.current_role', true), ''), '');
$$;

CREATE OR REPLACE FUNCTION public.titan_is_backend_privileged()
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT
    current_user IN ('postgres', 'service_role', 'supabase_admin')
    OR public.titan_current_role() = 'super_admin'
    OR NULLIF(current_setting('app.bypass_rls', true), '') = 'on';
$$;

-- ----------------------------------------------------------------------------
-- 2. Habilitar RLS en las tablas principales
--    Nota: En schema.prisma:
--      - "Program" corresponde al plan de entrenamiento (WorkoutPlan)
--      - "WorkoutLog" corresponde a las sesiones del atleta (AthleteWorkout)
-- ----------------------------------------------------------------------------
ALTER TABLE public."Tenant" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Program" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."WorkoutLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."AuditLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Exercise" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Measurement" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."MembershipPlan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Conversation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Message" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."PasswordResetToken" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."RevokedRefreshToken" ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 3. Políticas por tabla (idempotentes)
-- ----------------------------------------------------------------------------

-- TENANT
DROP POLICY IF EXISTS titan_tenant_isolation ON public."Tenant";
CREATE POLICY titan_tenant_isolation ON public."Tenant"
  FOR ALL
  USING (
    public.titan_is_backend_privileged()
    OR id = public.titan_current_tenant_id()
  )
  WITH CHECK (
    public.titan_is_backend_privileged()
    OR id = public.titan_current_tenant_id()
  );

-- USER
DROP POLICY IF EXISTS titan_user_isolation ON public."User";
CREATE POLICY titan_user_isolation ON public."User"
  FOR ALL
  USING (
    public.titan_is_backend_privileged()
    OR "tenantId" = public.titan_current_tenant_id()
  )
  WITH CHECK (
    public.titan_is_backend_privileged()
    OR "tenantId" = public.titan_current_tenant_id()
  );

-- PROGRAM (WorkoutPlan)
DROP POLICY IF EXISTS titan_program_isolation ON public."Program";
CREATE POLICY titan_program_isolation ON public."Program"
  FOR ALL
  USING (
    public.titan_is_backend_privileged()
    OR "tenantId" = public.titan_current_tenant_id()
  )
  WITH CHECK (
    public.titan_is_backend_privileged()
    OR "tenantId" = public.titan_current_tenant_id()
  );

-- WORKOUT LOG (AthleteWorkout)
DROP POLICY IF EXISTS titan_workout_log_isolation ON public."WorkoutLog";
CREATE POLICY titan_workout_log_isolation ON public."WorkoutLog"
  FOR ALL
  USING (
    public.titan_is_backend_privileged()
    OR "tenantId" = public.titan_current_tenant_id()
  )
  WITH CHECK (
    public.titan_is_backend_privileged()
    OR "tenantId" = public.titan_current_tenant_id()
  );

-- AUDIT LOG
DROP POLICY IF EXISTS titan_audit_log_isolation ON public."AuditLog";
CREATE POLICY titan_audit_log_isolation ON public."AuditLog"
  FOR ALL
  USING (
    public.titan_is_backend_privileged()
    OR "tenantId" = public.titan_current_tenant_id()
  )
  WITH CHECK (
    public.titan_is_backend_privileged()
    OR "tenantId" = public.titan_current_tenant_id()
  );

-- EXERCISE (permite lectura de catálogo global + ejercicios del propio tenant)
DROP POLICY IF EXISTS titan_exercise_select ON public."Exercise";
CREATE POLICY titan_exercise_select ON public."Exercise"
  FOR SELECT
  USING (
    public.titan_is_backend_privileged()
    OR "isGlobal" = true
    OR "tenantId" = public.titan_current_tenant_id()
  );

DROP POLICY IF EXISTS titan_exercise_write ON public."Exercise";
CREATE POLICY titan_exercise_write ON public."Exercise"
  FOR ALL
  USING (
    public.titan_is_backend_privileged()
    OR "tenantId" = public.titan_current_tenant_id()
  )
  WITH CHECK (
    public.titan_is_backend_privileged()
    OR "tenantId" = public.titan_current_tenant_id()
  );

-- MEASUREMENT
DROP POLICY IF EXISTS titan_measurement_isolation ON public."Measurement";
CREATE POLICY titan_measurement_isolation ON public."Measurement"
  FOR ALL
  USING (
    public.titan_is_backend_privileged()
    OR "tenantId" = public.titan_current_tenant_id()
  )
  WITH CHECK (
    public.titan_is_backend_privileged()
    OR "tenantId" = public.titan_current_tenant_id()
  );

-- MEMBERSHIP PLAN
DROP POLICY IF EXISTS titan_membership_plan_isolation ON public."MembershipPlan";
CREATE POLICY titan_membership_plan_isolation ON public."MembershipPlan"
  FOR ALL
  USING (
    public.titan_is_backend_privileged()
    OR "tenantId" = public.titan_current_tenant_id()
  )
  WITH CHECK (
    public.titan_is_backend_privileged()
    OR "tenantId" = public.titan_current_tenant_id()
  );

-- CONVERSATION
DROP POLICY IF EXISTS titan_conversation_isolation ON public."Conversation";
CREATE POLICY titan_conversation_isolation ON public."Conversation"
  FOR ALL
  USING (
    public.titan_is_backend_privileged()
    OR "tenantId" = public.titan_current_tenant_id()
  )
  WITH CHECK (
    public.titan_is_backend_privileged()
    OR "tenantId" = public.titan_current_tenant_id()
  );

-- MESSAGE
DROP POLICY IF EXISTS titan_message_isolation ON public."Message";
CREATE POLICY titan_message_isolation ON public."Message"
  FOR ALL
  USING (
    public.titan_is_backend_privileged()
    OR "tenantId" = public.titan_current_tenant_id()
  )
  WITH CHECK (
    public.titan_is_backend_privileged()
    OR "tenantId" = public.titan_current_tenant_id()
  );

-- AUTH TOKENS (acceso exclusivo del backend privilegiado)
DROP POLICY IF EXISTS titan_password_reset_backend_only ON public."PasswordResetToken";
CREATE POLICY titan_password_reset_backend_only ON public."PasswordResetToken"
  FOR ALL
  USING (public.titan_is_backend_privileged())
  WITH CHECK (public.titan_is_backend_privileged());

DROP POLICY IF EXISTS titan_revoked_token_backend_only ON public."RevokedRefreshToken";
CREATE POLICY titan_revoked_token_backend_only ON public."RevokedRefreshToken"
  FOR ALL
  USING (public.titan_is_backend_privileged())
  WITH CHECK (public.titan_is_backend_privileged());

COMMIT;
