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
              Términos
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
                <h2 className="text-base font-semibold text-white">1. Naturaleza del servicio (Plataforma SaaS)</h2>
                <p>
                  Titan Gym OS provee la plataforma tecnológica para la gestión de gimnasios, programas de entrenamiento,
                  registro de progreso y comunicaciones. Cada gimnasio o centro deportivo es un operador independiente
                  responsable de las cuotas, reembolsos, cancelaciones de membresía, horarios y atención presencial.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-white">2. Cuenta de usuario y seguridad</h2>
                <p>
                  El atleta es responsable de la veracidad de los datos registrados y de mantener la confidencialidad de
                  su contraseña. El gimnasio puede activar, suspender o dar de baja cuentas conforme a la vigencia de su
                  membresía.
                </p>
              </section>
            </div>
          ) : isPrivacy ? (
            <div className="space-y-5 text-sm leading-relaxed text-zinc-300">
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-white">1. Tratamiento de datos personales (LOPDP)</h2>
                <p>
                  Los datos personales y métricas deportivas ingresadas se utilizan exclusivamente para la gestión de
                  entrenamientos, seguimiento de progreso y comunicación entre el atleta y su gimnasio.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-white">2. Derechos del titular</h2>
                <p>
                  El usuario puede solicitar el acceso, rectificación, actualización o eliminación de sus datos
                  personales contactando directamente a la administración de su gimnasio.
                </p>
              </section>
            </div>
          ) : (
            <div className="space-y-5 text-sm leading-relaxed text-zinc-300">
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-white">1. Reconocimiento de riesgos físicos</h2>
                <p>
                  Declaro que la práctica de ejercicio físico y el uso de equipos e instalaciones de {brandName}{' '}
                  conllevan riesgos inherentes de lesión muscular, articular, cardiovascular o de otra índole.
                </p>
              </section>
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-white">2. Aptitud médica y responsabilidad personal</h2>
                <p>
                  Manifiesto encontrarme en condiciones físicas adecuadas para entrenar y asumo total responsabilidad
                  al ingresar y utilizar las instalaciones bajo mi propio riesgo.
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