import React from 'react';
import { Check, Circle } from 'lucide-react';
import { PASSWORD_POLICY_RULES } from '../lib/passwordPolicy';

interface PasswordRequirementsProps {
  password: string;
}

export const PasswordRequirements: React.FC<PasswordRequirementsProps> = ({ password }) => {
  return (
    <div className="rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 space-y-1.5">
      <p className="text-[11px] font-medium text-zinc-400">Requisitos de contraseña segura:</p>
      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        {PASSWORD_POLICY_RULES.map((rule) => {
          const passed = rule.test(password);
          return (
            <li
              key={rule.id}
              className={`flex items-center gap-1.5 text-[11px] transition-colors ${
                passed ? 'text-emerald-400' : 'text-zinc-500'
              }`}
            >
              {passed ? (
                <Check className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
              ) : (
                <Circle className="w-3 h-3 shrink-0 text-zinc-600" />
              )}
              <span>{rule.label}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
};
