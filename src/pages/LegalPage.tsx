import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Shield, FileText } from 'lucide-react';

interface LegalPageProps {
  mode: 'terms' | 'privacy';
}

export const LegalPage: React.FC<LegalPageProps> = ({ mode }) => {
  const isTerms = mode === 'terms';

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 px-4 py-10">
      <div className="max-w-3xl mx-auto">
        <div className="mb-6 flex items-center justify-between gap-4">
          <Link
            to="/register"
            className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Volver al registro</span>
          </Link>
          <div className="flex items-center gap-3 text-xs">
            <Link
              to="/terminos"
              className={`px-3 py-1.5 rounded-lg border transition-colors ${
                isTerms
                  ? 'border-amber-500/60 bg-amber-500/10 text-amber-300'
                  : 'border-zinc-800 text-zinc-400 hover:text-white'
              }`}
            >
              Términos y Condiciones
            </Link>
            <Link
              to="/privacidad"
              className={`px-3 py-1.5 rounded-lg border transition-colors ${
                !isTerms
                  ? 'border-amber-500/60 bg-amber-500/10 text-amber-300'
                  : 'border-zinc-800 text-zinc-400 hover:text-white'
              }`}
            >
              Política de Privacidad
            </Link>
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6 sm:p-8 space-y-6">
          <div className="flex items-center gap-3 border-b border-zinc-800 pb-4">
            {isTerms ? (
              <FileText className="w-6 h-6 text-amber-400 shrink-0" />
            ) : (
              <Shield className="w-6 h-6 text-amber-400 shrink-0" />
            )}
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-white">
                {isTerms ? 'Términos y Condiciones de Uso' : 'Política de Privacidad y Protección de Datos'}
              </h1>
              <p className="text-xs text-zinc-400 mt-0.5">
                Versión 1.0 · Documento informativo base · Titan Gym OS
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

              <section className="space-y-2">
                <h2 className="text-base font-semibold text-white">3. Descargo de responsabilidad médica y física</h2>
                <p>
                  La información, rutinas y cargas mostradas en la aplicación tienen fines exclusivamente deportivos e
                  informativos; <strong>no constituyen asesoría ni diagnóstico médico</strong>. Al crear su cuenta, el
                  usuario declara encontrarse apto físicamente para realizar ejercicio o contar con autorización médica
                  previa, y asume la responsabilidad de entrenar bajo técnica segura y supervisión profesional cuando
                  corresponda.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-semibold text-white">4. Comunicaciones y notificaciones</h2>
                <p>
                  Al aceptar estos términos, el usuario autoriza el envío de notificaciones operativas (recordatorios de
                  membresía, asignación de rutinas, avisos de cuenta y mensajes del gimnasio) mediante la aplicación,
                  notificaciones push del navegador/dispositivo, correo electrónico o WhatsApp cuando haya proporcionado
                  su número.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-semibold text-white">5. Cambios a los términos</h2>
                <p>
                  Estos términos podrán actualizarse para reflejar mejoras del servicio o requisitos legales. Cuando
                  exista una nueva versión relevante, se informará a los usuarios dentro de la plataforma.
                </p>
              </section>
            </div>
          ) : (
            <div className="space-y-5 text-sm leading-relaxed text-zinc-300">
              <section className="space-y-2">
                <h2 className="text-base font-semibold text-white">1. Datos que recopilamos</h2>
                <p>
                  Para operar el servicio podemos recopilar datos de identificación y contacto (nombre, correo
                  electrónico, teléfono/WhatsApp), información operativa de membresía, registros de entrenamiento,
                  medidas corporales cargadas voluntariamente y tokens técnicos para notificaciones push.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-semibold text-white">2. Finalidad del tratamiento</h2>
                <p>
                  Los datos se utilizan exclusivamente para autenticar el acceso del atleta, asignar programas de
                  entrenamiento, registrar progreso y asistencia, gestionar membresías y enviar recordatorios o
                  notificaciones relacionadas con el gimnasio. No vendemos ni cedemos datos personales a terceros con
                  fines publicitarios.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-semibold text-white">3. Seguridad y aislamiento multi-gimnasio</h2>
                <p>
                  Las contraseñas se almacenan cifradas mediante hash seguro y los datos se mantienen aislados por cada
                  gimnasio (tenant). Solo el personal autorizado del gimnasio correspondiente y el propio usuario tienen
                  acceso a la información de su cuenta.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-semibold text-white">4. Derechos del titular (LOPDP)</h2>
                <p>
                  De acuerdo con los principios de protección de datos personales aplicables en Ecuador, el usuario puede
                  solicitar el acceso, actualización, rectificación o eliminación de sus datos personales contactando a
                  la administración de su gimnasio.
                </p>
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};