# TITAN GYM OS

Plataforma SaaS multi-tenant white-label y PWA offline-first para gimnasios de alto rendimiento.

## Arquitectura y Seguridad
- **Aislamiento Multi-Tenant**: Todas las entidades incluyen `tenantId` derivado exclusivamente del JWT verificado en el servidor (`requireAuth`).
- **Autenticación y Rate Limiting**: Hashing con `scrypt` + verificación `timingSafeEqual`, JWT corto (`15 min`) + Refresh Token en cookie `httpOnly` (`7 días`) con revocación en logout, tokens de un solo uso para recuperación de contraseña y bloqueo automático tras 5 intentos fallidos de inicio de sesión.
- **Privacidad y RBAC**:
  - **Super Admin**: Métricas agregadas de plataforma y gestión de planes (`free` / `pro` / `elite`). Sin acceso a entrenamientos o chats privados.
  - **Gym Admin**: KPIs, alertas de inactividad (>7d) y pagos vencidos, personalización white-label en vivo (CSS variables), auditoría e impersonación auditada ("Ver como atleta").
  - **Trainer / Coach**: Gestión exclusiva de sus atletas asignados, programación semanal con clonación de semanas, notas privadas y chat 1-a-1.
  - **Atleta (PWA Mobile-First)**: Rutina del día, temporizador de descanso con vibración, modo offline con cola de sincronización automática, gráficos de progreso, ranking de adherencia opt-in y exportación GDPR.
  - **Staff / Recepción**: Registro de atletas y gestión de pagos sin acceso a programación ni notas privadas.
- **Regla estricta de comunicación**: Chat en tiempo real vía Socket.IO únicamente Entrenador ↔ Atleta; el chat entre atletas está bloqueado a nivel de API y WebSocket.

## Credenciales Demo Semilla (3 Gimnasios · 5 Trainers · 10 Atletas)
- **Gym Admin (`The Bullet Fit`)**: `admin@thebulletfit.com` / `Admin123!`
- **Trainer (`The Bullet Fit`)**: `coach@thebulletfit.com` / `Coach123!`
- **Atleta (`The Bullet Fit`)**: `atleta@thebulletfit.com` / `Atleta123!`
- **Recepción (`The Bullet Fit`)**: `recepcion@thebulletfit.com` / `Staff123!`
- **Super Admin (`Plataforma`)**: `superadmin@titangym.io` / `TitanSuper123!`

## Comandos
- `npm run dev`: Inicia servidor Express + Socket.IO + Vite en el puerto `3000`.
- `npm run build`: Compila el bundle frontend y el Service Worker PWA (`vite-plugin-pwa`).
- `npm run lint`: Verifica tipado TypeScript (`tsc --noEmit`).
