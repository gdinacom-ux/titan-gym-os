import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Shield, FileText, AlertTriangle } from 'lucide-react';
import { useTitanStore } from '../store/useTitanStore';

interface LegalPageProps {
  mode: 'terms' | 'privacy' | 'waiver';
}

export const LegalPage: React.FC<LegalPageProps> = ({ mode }) => {
  const tenant = useTitanStore((s) => s.tenant);
  const cfg = tenant?.config;
  const brandName = tenant?.brandName || 'Titan Gym OS';

  const isTerms = mode === 'terms';
  const isPrivacy = mode === 'privacy';
  const isWaiver = mode === 'waiver';

  const title = isTerms
    ? cfg?.termsTitle || 'T\u00e9rminos y Condiciones de Uso'
    : isPrivacy
      ? cfg?.privacyTitle || 'Pol\u00edtica de Privacidad y Protecci\u00f3n de Datos'
      : cfg?.waiverTitle || 'Acta de Exoneraci\u00f3n de Responsabilidad y Riesgo F\u00edsico';

  const version = isWaiver ? cfg?.waiverVersion || '1.0' : cfg?.legalVersion || '1.0';
  const customContent = (
    isTerms ? cfg?.termsContent : isPrivacy ? cfg?.privacyContent : cfg?.waiverContent
  )?.trim();

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 px-4 py-10">
      <div className="max-w-3xl mx-auto">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <Link
            to="/register"
            className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Volver al registro</span>
          </Link>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Link
              to="/terminos"
              className={`px-3 py-1.5 rounded-lg border transition-colors ${
                isTerms
                  ? 'border-amber-500/60 bg-amber-500/10 text-amber-300'
                  : 'border-zinc-800 text-zinc-400 hover:text-white'
              }`}
            >
              T\u00e9rminos
            </Link>
            <Link
              to="/privacidad"
              className={`px-3 py-1.5 rounded-lg border transition-colors ${
                isPrivacy
                  ? 'border-amber-500/60 bg-amber-500/10 text-amber-300'
                  : 'border-zinc-800 text-zinc-400 hover:text-white'
              }`}
            >
              Privacidad
            </Link>
            <Link
              to="/exoneracion"
              className={`px-3 py-1.5 rounded-lg border transition-colors ${
                isWaiver
                  ? 'border-amber-500/60 bg-amber-500/10 text-amber-300'
                  : 'border-zinc-800 text-zinc-400 hover:text-white'
              }`}
            >
              Exoneraci\u00f3n de Riesgos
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
                Versi\u00f3n {version} \u00b7 {brandName}
              </p>
            </div>
          </div>

          {isTerms ? (
            <div className="space-y-5 text-sm leading-relaxed text-zinc-300">
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-white">1. Naturaleza del servicio (SaaS)</h2>
                <p>
                  Titan Gym OS provee la plataforma tecnol\u00f3gica para la gesti\u00f3n de gimnasios, boxes o centros de
                  acondicionamiento funcional, programas, asistencia y avisos. Cada sede opera de forma independiente en
                  cuotas, congelamientos, reembolsos, horarios y atenci\u00f3n presencial.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-white">2. Cuenta, acceso y membres\u00edas</h2>
                <p>
                  El atleta es responsable de la veracidad de sus datos y de la custodia de su contrase\u00f1a. La
                  activaci\u00f3n, pausa o suspensi\u00f3n de la cuenta depende de la vigencia del plan y de las
                  pol\u00edticas internas del centro.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-white">3. Normas de uso y convivencia</h2>
                <p>
                  Se exige respeto al personal y a los dem\u00e1s usuarios, uso correcto de m\u00e1quinas, pesas,
                  barras y estructuras, y prohibici\u00f3n de accesos no autorizados o actividades comerciales sin
                  autorizaci\u00f3n previa.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-white">4. Cambios y soporte</h2>
                <p>
                  Los ajustes de horarios, entrenadores o condiciones se notifican por los canales oficiales. Las
                  solicitudes de facturaci\u00f3n o asistencia presencial se atienden ante la administraci\u00f3n.
                </p>
              </section>
            </div>
          ) : isPrivacy ? (
            <div className="space-y-5 text-sm leading-relaxed text-zinc-300">
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-white">1. Responsable y encargado (LOPDP)</h2>
                <p>
                  {brandName} act\u00faa como responsable del tratamiento de los datos de sus atletas; la plataforma
                  tecnol\u00f3gica opera como encargado bajo las instrucciones configuradas por la sede.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-white">2. Categor\u00edas y finalidad</h2>
                <p>
                  Se tratan datos de identificaci\u00f3n, contacto, asistencia, membres\u00edas y m\u00e9tricas
                  deportivas para gestionar rutinas, seguimiento de progreso, soporte y avisos operativos (incluidas
                  notificaciones si el usuario las habilita).
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-white">3. Base legal, conservaci\u00f3n y seguridad</h2>
                <p>
                  El tratamiento se sustenta en la relaci\u00f3n de servicio, el consentimiento cuando aplique y
                  obligaciones legales. Se aplican controles de acceso y cifrado en tr\u00e1nsito, conservando los datos
                  mientras la cuenta est\u00e9 activa o por los plazos exigidos por ley.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-white">4. Derechos del titular (ARCO+)</h2>
                <p>
                  El atleta puede solicitar acceso, rectificaci\u00f3n, actualizaci\u00f3n, eliminaci\u00f3n,
                  oposici\u00f3n o portabilidad de sus datos contactando directamente a la administraci\u00f3n de{' '}
                  {brandName}.
                </p>
              </section>
            </div>
          ) : (
            <div className="space-y-5 text-sm leading-relaxed text-zinc-300">
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-white">1. Reconocimiento de riesgos f\u00edsicos</h2>
                <p>
                  Declaro conocer que el entrenamiento de fuerza, acondicionamiento metab\u00f3lico, halterofilia,
                  gimnasia deportiva y uso de instalaciones conlleva riesgos inherentes de lesi\u00f3n muscular,
                  articular, cardiovascular o de otra \u00edndole.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-white">2. Aptitud m\u00e9dica y responsabilidad</h2>
                <p>
                  Manifiesto encontrarme en condiciones f\u00edsicas adecuadas para entrenar (o haber consultado
                  previamente con un profesional de salud) y asumo responsabilidad por el uso seguro de equipos y cargas.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-white">3. Emergencias y constancia</h2>
                <p>
                  Autorizo primeros auxilios o traslado de emergencia si fuera necesario y acepto que la constancia de
                  esta versi\u00f3n quede registrada junto con la fecha de aceptaci\u00f3n (o representante legal en
                  menores de edad).
                </p>
              </section>
            </div>
          )}

          {customContent && (
            <div className="pt-5 border-t border-zinc-800 space-y-2">
              <h2 className="text-base font-semibold text-amber-300">
                Anexo y cl\u00e1usulas adicionales de {brandName}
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
