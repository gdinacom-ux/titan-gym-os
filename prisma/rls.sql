-- ============================================================================
-- TITAN GYM OS — PostgreSQL / Supabase Row Level Security (RLS) Policies
-- ============================================================================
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
-- 2. Habilitar RLS en todas las tablas multi-tenant y operativas
-- ----------------------------------------------------------------------------
ALTER TABLE public."Tenant" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Program" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."WorkoutLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."AuditLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Exercise" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Measurement" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."MembershipPlan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Subscription" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Payment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."CheckIn" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Conversation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Message" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."RevokedRefreshToken" ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 3. Políticas por tabla (idempotentes)
-- ----------------------------------------------------------------------------

-- TENANT
DROP POLICY IF EXISTS titan_tenant_isolation ON public."Tenant";
CREATE POLICY titan_tenant_isolation ON public."Tenant"
  FOR ALL
  USING (public.titan_is_backend_privileged() OR id = public.titan_current_tenant_id())
  WITH CHECK (public.titan_is_backend_privileged() OR id = public.titan_current_tenant_id());

-- USER
DROP POLICY IF EXISTS titan_user_isolation ON public."User";
CREATE POLICY titan_user_isolation ON public."User"
  FOR ALL
  USING (public.titan_is_backend_privileged() OR "tenantId" = public.titan_current_tenant_id())
  WITH CHECK (public.titan_is_backend_privileged() OR "tenantId" = public.titan_current_tenant_id());

-- PROGRAM
DROP POLICY IF EXISTS titan_program_isolation ON public."Program";
CREATE POLICY titan_program_isolation ON public."Program"
  FOR ALL
  USING (public.titan_is_backend_privileged() OR "tenantId" = public.titan_current_tenant_id())
  WITH CHECK (public.titan_is_backend_privileged() OR "tenantId" = public.titan_current_tenant_id());

-- WORKOUT LOG
DROP POLICY IF EXISTS titan_workout_log_isolation ON public."WorkoutLog";
CREATE POLICY titan_workout_log_isolation ON public."WorkoutLog"
  FOR ALL
  USING (public.titan_is_backend_privileged() OR "tenantId" = public.titan_current_tenant_id())
  WITH CHECK (public.titan_is_backend_privileged() OR "tenantId" = public.titan_current_tenant_id());

-- AUDIT LOG
DROP POLICY IF EXISTS titan_audit_log_isolation ON public."AuditLog";
CREATE POLICY titan_audit_log_isolation ON public."AuditLog"
  FOR ALL
  USING (public.titan_is_backend_privileged() OR "tenantId" = public.titan_current_tenant_id())
  WITH CHECK (public.titan_is_backend_privileged() OR "tenantId" = public.titan_current_tenant_id());

-- EXERCISE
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
  USING (public.titan_is_backend_privileged() OR "tenantId" = public.titan_current_tenant_id())
  WITH CHECK (public.titan_is_backend_privileged() OR "tenantId" = public.titan_current_tenant_id());

-- MEASUREMENT
DROP POLICY IF EXISTS titan_measurement_isolation ON public."Measurement";
CREATE POLICY titan_measurement_isolation ON public."Measurement"
  FOR ALL
  USING (public.titan_is_backend_privileged() OR "tenantId" = public.titan_current_tenant_id())
  WITH CHECK (public.titan_is_backend_privileged() OR "tenantId" = public.titan_current_tenant_id());

-- MEMBERSHIP PLAN
DROP POLICY IF EXISTS titan_membership_plan_isolation ON public."MembershipPlan";
CREATE POLICY titan_membership_plan_isolation ON public."MembershipPlan"
  FOR ALL
  USING (public.titan_is_backend_privileged() OR "tenantId" = public.titan_current_tenant_id())
  WITH CHECK (public.titan_is_backend_privileged() OR "tenantId" = public.titan_current_tenant_id());

-- SUBSCRIPTION
DROP POLICY IF EXISTS titan_subscription_isolation ON public."Subscription";
CREATE POLICY titan_subscription_isolation ON public."Subscription"
  FOR ALL
  USING (public.titan_is_backend_privileged() OR "tenantId" = public.titan_current_tenant_id())
  WITH CHECK (public.titan_is_backend_privileged() OR "tenantId" = public.titan_current_tenant_id());

-- PAYMENT
DROP POLICY IF EXISTS titan_payment_isolation ON public."Payment";
CREATE POLICY titan_payment_isolation ON public."Payment"
  FOR ALL
  USING (public.titan_is_backend_privileged() OR "tenantId" = public.titan_current_tenant_id())
  WITH CHECK (public.titan_is_backend_privileged() OR "tenantId" = public.titan_current_tenant_id());

-- CHECK-IN
DROP POLICY IF EXISTS titan_checkin_isolation ON public."CheckIn";
CREATE POLICY titan_checkin_isolation ON public."CheckIn"
  FOR ALL
  USING (public.titan_is_backend_privileged() OR "tenantId" = public.titan_current_tenant_id())
  WITH CHECK (public.titan_is_backend_privileged() OR "tenantId" = public.titan_current_tenant_id());

-- CONVERSATION
DROP POLICY IF EXISTS titan_conversation_isolation ON public."Conversation";
CREATE POLICY titan_conversation_isolation ON public."Conversation"
  FOR ALL
  USING (public.titan_is_backend_privileged() OR "tenantId" = public.titan_current_tenant_id())
  WITH CHECK (public.titan_is_backend_privileged() OR "tenantId" = public.titan_current_tenant_id());

-- MESSAGE
DROP POLICY IF EXISTS titan_message_isolation ON public."Message";
CREATE POLICY titan_message_isolation ON public."Message"
  FOR ALL
  USING (public.titan_is_backend_privileged() OR "tenantId" = public.titan_current_tenant_id())
  WITH CHECK (public.titan_is_backend_privileged() OR "tenantId" = public.titan_current_tenant_id());

-- REVOKED REFRESH TOKENS (acceso exclusivo del backend privilegiado)
DROP POLICY IF EXISTS titan_revoked_token_backend_only ON public."RevokedRefreshToken";
CREATE POLICY titan_revoked_token_backend_only ON public."RevokedRefreshToken"
  FOR ALL
  USING (public.titan_is_backend_privileged())
  WITH CHECK (public.titan_is_backend_privileged());

COMMIT;
