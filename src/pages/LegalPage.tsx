import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Shield, FileText, AlertTriangle } from 'lucide-react';
import { useTitanStore } from '../store/useTitanStore';

interface LegalPageProps {
  mode: 'terms' | 'privacy' | 'waiver';
}

export const LegalPage: React.FC<LegalPageProps> = ({ mode }) => {
  const tenant = useTitanStore((s) => s.tenant);
  const [fetchedTenant, setFetchedTenant] = useState<typeof tenant>(null);
  const activeTenant = tenant || fetchedTenant;
  const cfg = activeTenant?.config;
  const brandName = activeTenant?.brandName || 'Titan Gym OS';
  const resolvedSlug = (
    activeTenant?.slug ||
    new URLSearchParams(window.location.search).get('tenant') ||
    localStorage.getItem('titan_last_tenant_slug') ||
    ''
  ).trim().toLowerCase();
  const legalQuery = resolvedSlug ? `?tenant=${encodeURIComponent(resolvedSlug)}` : '';

  useEffect(() => {
    if (tenant?.config) return;
    const params = new URLSearchParams(window.location.search);
    const slugFromQuery = (params.get('tenant') || params.get('slug') || '').trim().toLowerCase();
    const slugFromStorage = (
      localStorage.getItem('titan_last_tenant_slug') ||
      localStorage.getItem('tenantSlug') ||
      ''
    )
      .trim()
      .toLowerCase();
    const slug = slugFromQuery || slugFromStorage;

    let cancelled = false;
    (async () => {
      try {
        if (slug) {
          const res = await fetch(`/api/public/tenant/${encodeURIComponent(slug)}`);
          if (res.ok) {
            const data = await res.json();
            const resolved = data?.tenant || data?.data || null;
            if (!cancelled && resolved) {
              setFetchedTenant(resolved);
              return;
            }
          }
        }
        const listRes = await fetch('/api/public/tenants');
        if (listRes.ok) {
          const listData = await listRes.json();
          const list = Array.isArray(listData?.tenants) ? listData.tenants : [];
          const match = slug ? list.find((t: { slug?: string }) => t.slug === slug) : list[0];
          if (!cancelled && match) setFetchedTenant(match);
        }
      } catch {
        // Silencioso: conserva el fallback por defecto
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [tenant?.config]);

  const isTerms = mode === 'terms';
  const isPrivacy = mode === 'privacy';
  const isWaiver = mode === 'waiver';

  const title = isTerms
    ? cfg?.termsTitle || 'Términos y Condiciones de Uso'
    : isPrivacy
      ? cfg?.privacyTitle || 'Política de Privacidad y Protección de Datos'
      : cfg?.waiverTitle || 'Acta de Exoneración de Responsabilidad y Riesgo Físico';

  const version = isWaiver ? cfg?.waiverVersion || '1.0' : cfg?.legalVersion || '1.0';
  const customContent = (
    isTerms ? cfg?.termsContent : isPrivacy ? cfg?.privacyContent : cfg?.waiverContent
  )?.trim();

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 px-4 py-10">
      <div className="max-w-3xl mx-auto">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <Link
            to={resolvedSlug ? `/register/${encodeURIComponent(resolvedSlug)}` : '/register'}
            className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Volver al registro</span>
          </Link>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Link
              to={`/terminos${legalQuery}`}
              className={`px-3 py-1.5 rounded-lg border transition-colors ${
                isTerms
                  ? 'border-amber-500/60 bg-amber-500/10 text-amber-300'
                  : 'border-zinc-800 text-zinc-400 hover:text-white'
              }`}
            >
              Términos
            </Link>
            <Link
              to={`/privacidad${legalQuery}`}
              className={`px-3 py-1.5 rounded-lg border transition-colors ${
                isPrivacy
                  ? 'border-amber-500/60 bg-amber-500/10 text-amber-300'
                  : 'border-zinc-800 text-zinc-400 hover:text-white'
              }`}
            >
              Privacidad
            </Link>
            <Link
              to={`/exoneracion${legalQuery}`}
              className={`px-3 py-1.5 rounded-lg border transition-colors ${
                isWaiver
                  ? 'border-amber-500/60 bg-amber-500/10 text-amber-300'
                  : 'border-zinc-800 text-zinc-400 hover:text-white'
              }`}
            >
              Exoneración de Riesgos
            </Link>
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6 sm:p-8 space-y-6">
          <div className="flex items-center gap-3 border-b border-zinc-800 pb-4">
            {isTerms ? (
              <FileText className="w-6 h-6 text-amber-400 shrink-0" />
            ) : isPrivacy ? (
              <Shield className="w-6 h-6 text-amber-400 shrink-0" />
            ) : (
              <AlertTriangle className="w-6 h-6 text-amber-400 shrink-0" />
            )}
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-white">{title}</h1>
              <p className="text-xs text-zinc-400 mt-0.5">
                Versión {version} · {brandName}
              </p>
            </div>
          </div>

          {isTerms ? (
            <div className="space-y-5 text-sm leading-relaxed text-zinc-300">
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-white">1. Naturaleza del servicio (SaaS)</h2>
                <p>
                  Titan Gym OS provee la plataforma tecnológica para la gestión de gimnasios, boxes o centros de
                  acondicionamiento funcional, programas, asistencia y avisos. Cada sede opera de forma independiente en
                  cuotas, congelamientos, reembolsos, horarios y atención presencial.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-white">2. Cuenta, acceso y membresías</h2>
                <p>
                  El atleta es responsable de la veracidad de sus datos y de la custodia de su contraseña. La
                  activación, pausa o suspensión de la cuenta depende de la vigencia del plan y de las
                  políticas internas del centro.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-white">3. Normas de uso y convivencia</h2>
                <p>
                  Se exige respeto al personal y a los demás usuarios, uso correcto de máquinas, pesas,
                  barras y estructuras, y prohibición de accesos no autorizados o actividades comerciales sin
                  autorización previa.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-white">4. Cambios y soporte</h2>
                <p>
                  Los ajustes de horarios, entrenadores o condiciones se notifican por los canales oficiales. Las
                  solicitudes de facturación o asistencia presencial se atienden ante la administración.
                </p>
              </section>
            </div>
          ) : isPrivacy ? (
            <div className="space-y-5 text-sm leading-relaxed text-zinc-300">
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-white">1. Responsable y encargado (LOPDP)</h2>
                <p>
                  {brandName} actúa como responsable del tratamiento de los datos de sus atletas; la plataforma
                  tecnológica opera como encargado bajo las instrucciones configuradas por la sede.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-white">2. Categorías y finalidad</h2>
                <p>
                  Se tratan datos de identificación, contacto, asistencia, membresías y métricas
                  deportivas para gestionar rutinas, seguimiento de progreso, soporte y avisos operativos (incluidas
                  notificaciones si el usuario las habilita).
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-white">3. Base legal, conservación y seguridad</h2>
                <p>
                  El tratamiento se sustenta en la relación de servicio, el consentimiento cuando aplique y
                  obligaciones legales. Se aplican controles de acceso y cifrado en tránsito, conservando los datos
                  mientras la cuenta esté activa o por los plazos exigidos por ley.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-white">4. Derechos del titular (ARCO+)</h2>
                <p>
                  El atleta puede solicitar acceso, rectificación, actualización, eliminación,
                  oposición o portabilidad de sus datos contactando directamente a la administración de{' '}
                  {brandName}.
                </p>
              </section>
            </div>
          ) : (
            <div className="space-y-5 text-sm leading-relaxed text-zinc-300">
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-white">1. Reconocimiento de riesgos físicos</h2>
                <p>
                  Declaro conocer que el entrenamiento de fuerza, acondicionamiento metabólico, halterofilia,
                  gimnasia deportiva y uso de instalaciones conlleva riesgos inherentes de lesión muscular,
                  articular, cardiovascular o de otra índole.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-white">2. Aptitud médica y responsabilidad</h2>
                <p>
                  Manifiesto encontrarme en condiciones físicas adecuadas para entrenar (o haber consultado
                  previamente con un profesional de salud) y asumo responsabilidad por el uso seguro de equipos y cargas.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-white">3. Emergencias y constancia</h2>
                <p>
                  Autorizo primeros auxilios o traslado de emergencia si fuera necesario y acepto que la constancia de
                  esta versión quede registrada junto con la fecha de aceptación (o representante legal en
                  menores de edad).
                </p>
              </section>
            </div>
          )}

          {customContent && (
            <div className="pt-5 border-t border-zinc-800 space-y-2">
              <h2 className="text-base font-semibold text-amber-300">
                Anexo y cláusulas adicionales de {brandName}
              </h2>
              <div className="text-sm leading-relaxed text-zinc-200 whitespace-pre-wrap">
                {customContent}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
