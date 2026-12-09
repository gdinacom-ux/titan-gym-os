import { getDay, getDaysInMonth, isLeapYear } from 'date-fns';
import { CalendarDayCell, GeneratedMonthGrid, RegionalCountryCode } from '../types/calendar';

export const SPANISH_WEEKDAYS = [
  'LUNES',
  'MARTES',
  'MIÉRCOLES',
  'JUEVES',
  'VIERNES',
  'SÁBADO',
  'DOMINGO',
] as const;

export const SPANISH_MONTHS = [
  'ENERO',
  'FEBRERO',
  'MARZO',
  'ABRIL',
  'MAYO',
  'JUNIO',
  'JULIO',
  'AGOSTO',
  'SEPTIEMBRE',
  'OCTUBRE',
  'NOVIEMBRE',
  'DICIEMBRE',
] as const;

export const SUPPORTED_YEARS = Array.from({ length: 14 }, (_, i) => 2027 + i); // 2027..2040

export const COUNTRY_OPTIONS: Array<{ code: RegionalCountryCode; label: string }> = [
  { code: 'NONE', label: 'Sin feriados nacionales (solo domingos)' },
  { code: 'AR', label: 'Argentina' },
  { code: 'BO', label: 'Bolivia' },
  { code: 'BR', label: 'Brasil' },
  { code: 'CL', label: 'Chile' },
  { code: 'CO', label: 'Colombia' },
  { code: 'CR', label: 'Costa Rica' },
  { code: 'CU', label: 'Cuba' },
  { code: 'EC', label: 'Ecuador (Ley de Feriados)' },
  { code: 'SV', label: 'El Salvador' },
  { code: 'GT', label: 'Guatemala' },
  { code: 'HT', label: 'Haití' },
  { code: 'HN', label: 'Honduras' },
  { code: 'MX', label: 'México' },
  { code: 'NI', label: 'Nicaragua' },
  { code: 'PA', label: 'Panamá' },
  { code: 'PY', label: 'Paraguay' },
  { code: 'PE', label: 'Perú' },
  { code: 'DO', label: 'República Dominicana' },
  { code: 'UY', label: 'Uruguay' },
  { code: 'VE', label: 'Venezuela' },
  { code: 'ES', label: 'España' },
  { code: 'US', label: 'Estados Unidos' },
];

/**
 * Anonymous Gregorian algorithm (Meeus/Jones/Butcher) for Easter Sunday.
 */
function getEasterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31) - 1; // 0-indexed
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month, day);
}

function addDaysLocal(date: Date, delta: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + delta);
}

function formatKey(monthZeroIdx: number, day: number): string {
  return `${String(monthZeroIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function getNthWeekdayOfMonth(year: number, monthZeroIdx: number, targetJsDay: number, nth: number): number {
  let count = 0;
  const total = getDaysInMonth(new Date(year, monthZeroIdx, 1));
  for (let d = 1; d <= total; d++) {
    if (new Date(year, monthZeroIdx, d).getDay() === targetJsDay) {
      count++;
      if (count === nth) return d;
    }
  }
  return 1;
}

function getLastWeekdayOfMonth(year: number, monthZeroIdx: number, targetJsDay: number): number {
  const total = getDaysInMonth(new Date(year, monthZeroIdx, 1));
  for (let d = total; d >= 1; d--) {
    if (new Date(year, monthZeroIdx, d).getDay() === targetJsDay) {
      return d;
    }
  }
  return total;
}

/**
 * Colombia "Ley Emiliani": moves certain holidays to the following Monday.
 */
function nextMondayFrom(date: Date): Date {
  const dow = date.getDay(); // 0=Sun..6=Sat
  if (dow === 1) return date;
  const delta = dow === 0 ? 1 : 8 - dow;
  return addDaysLocal(date, delta);
}

/**
 * Ecuador Holiday Law (LOSEP Disposición General Cuarta & Código del Trabajo Art. 65):
 * - Tuesday -> preceding Monday (-1)
 * - Wednesday -> Friday of same week (+2)
 * - Thursday -> Friday of same week (+1)
 * - Saturday -> preceding Friday (-1)
 * - Sunday -> following Monday (+1)
 * - Monday / Friday -> stays on same day
 */
function applyEcuadorStandardTransfer(date: Date): { observed: Date; transferred: boolean } {
  const dow = date.getDay(); // 0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat
  if (dow === 2) return { observed: addDaysLocal(date, -1), transferred: true };
  if (dow === 3) return { observed: addDaysLocal(date, 2), transferred: true };
  if (dow === 4) return { observed: addDaysLocal(date, 1), transferred: true };
  if (dow === 6) return { observed: addDaysLocal(date, -1), transferred: true };
  if (dow === 0) return { observed: addDaysLocal(date, 1), transferred: true };
  return { observed: date, transferred: false };
}

/**
 * Ecuador Jan 1 & Dec 25 exception (Art. 65 CT / LOSEP):
 * Excluded from mid-week (Tue/Wed/Thu) transfers,
 * while Saturday -> preceding Friday and Sunday -> following Monday apply.
 */
function applyEcuadorWeekendOnlyTransfer(date: Date): { observed: Date; transferred: boolean } {
  const dow = date.getDay();
  if (dow === 6) return { observed: addDaysLocal(date, -1), transferred: true };
  if (dow === 0) return { observed: addDaysLocal(date, 1), transferred: true };
  return { observed: date, transferred: false };
}

function populateEcuadorHolidays(year: number, set: (m: number, d: number, name: string) => void) {
  const easter = getEasterSunday(year);
  const carnivalMon = addDaysLocal(easter, -48);
  const carnivalTue = addDaysLocal(easter, -47);
  const goodFriday = addDaysLocal(easter, -2);

  // 1. Año Nuevo (1 de enero) - solo traslado si cae sábado o domingo
  const jan1 = new Date(year, 0, 1);
  const jan1Obs = applyEcuadorWeekendOnlyTransfer(jan1);
  if (jan1Obs.observed.getFullYear() === year) {
    set(
      jan1Obs.observed.getMonth(),
      jan1Obs.observed.getDate(),
      jan1Obs.transferred ? 'Año Nuevo (Traslado)' : 'Año Nuevo',
    );
  }
  // Si el 1 de enero del año siguiente cae sábado, su traslado oficial cae viernes 31 de diciembre de este año
  const nextJan1 = new Date(year + 1, 0, 1);
  if (nextJan1.getDay() === 6) {
    set(11, 31, `Año Nuevo ${year + 1} (Traslado)`);
  }

  // 2. Carnaval (Lunes y Martes - inamovibles)
  set(carnivalMon.getMonth(), carnivalMon.getDate(), 'Carnaval');
  set(carnivalTue.getMonth(), carnivalTue.getDate(), 'Carnaval');

  // 3. Viernes Santo (inamovible)
  set(goodFriday.getMonth(), goodFriday.getDate(), 'Viernes Santo');

  // 4. Feriados sujetos a traslado obligatorio Art. 65 / LOSEP
  const movableHolidays: Array<{ date: Date; label: string }> = [
    { date: new Date(year, 4, 1), label: 'Día del Trabajo' },
    { date: new Date(year, 4, 24), label: 'Batalla de Pichincha' },
    { date: new Date(year, 7, 10), label: '1er Grito Independencia' },
    { date: new Date(year, 9, 9), label: 'Indep. de Guayaquil' },
  ];

  for (const h of movableHolidays) {
    const { observed, transferred } = applyEcuadorStandardTransfer(h.date);
    set(
      observed.getMonth(),
      observed.getDate(),
      transferred ? `${h.label} (Traslado)` : h.label,
    );
  }

  // 5. Feriados continuos: 2 de noviembre (Día de los Difuntos) y 3 de noviembre (Independencia de Cuenca)
  const nov2 = new Date(year, 10, 2);
  const nov3 = new Date(year, 10, 3);
  const dow2 = nov2.getDay(); // 0=Sun..6=Sat

  let obsNov2: Date = nov2;
  let obsNov3: Date = nov3;
  let tr2 = false;
  let tr3 = false;

  if (dow2 === 1) {
    // Lunes y martes: no se trasladan
  } else if (dow2 === 2) {
    // Martes y miércoles: el miércoles pasa al lunes inmediato anterior (1 nov)
    obsNov3 = addDaysLocal(nov2, -1);
    tr3 = true;
  } else if (dow2 === 3) {
    // Miércoles y jueves: el miércoles pasa al viernes inmediato siguiente (4 nov)
    obsNov2 = addDaysLocal(nov3, 1);
    tr2 = true;
  } else if (dow2 === 4) {
    // Jueves y viernes: no se trasladan
  } else if (dow2 === 5) {
    // Viernes y sábado: el sábado pasa al jueves inmediato anterior (1 nov)
    obsNov3 = addDaysLocal(nov2, -1);
    tr3 = true;
  } else if (dow2 === 6) {
    // Sábado y domingo: sábado pasa a viernes anterior (1 nov), domingo a lunes posterior (4 nov)
    obsNov2 = addDaysLocal(nov2, -1);
    obsNov3 = addDaysLocal(nov3, 1);
    tr2 = true;
    tr3 = true;
  } else if (dow2 === 0) {
    // Domingo y lunes: lunes se mantiene (3 nov) y domingo pasa a martes posterior (4 nov)
    obsNov2 = addDaysLocal(nov3, 1);
    tr2 = true;
  }

  set(obsNov2.getMonth(), obsNov2.getDate(), tr2 ? 'Día de Difuntos (Traslado)' : 'Día de los Difuntos');
  set(obsNov3.getMonth(), obsNov3.getDate(), tr3 ? 'Indep. Cuenca (Traslado)' : 'Indep. de Cuenca');

  // 6. Navidad (25 de diciembre) - solo traslado si cae sábado o domingo
  const dec25 = new Date(year, 11, 25);
  const dec25Obs = applyEcuadorWeekendOnlyTransfer(dec25);
  set(
    dec25Obs.observed.getMonth(),
    dec25Obs.observed.getDate(),
    dec25Obs.transferred ? 'Navidad (Traslado)' : 'Navidad',
  );
}

export function getHolidaysForYear(year: number, country: RegionalCountryCode): Map<string, string> {
  const map = new Map<string, string>();
  if (country === 'NONE') return map;

  const easter = getEasterSunday(year);
  const carnivalMon = addDaysLocal(easter, -48);
  const carnivalTue = addDaysLocal(easter, -47);
  const holyThursday = addDaysLocal(easter, -3);
  const goodFriday = addDaysLocal(easter, -2);
  const holySaturday = addDaysLocal(easter, -1);
  const corpusChristi = addDaysLocal(easter, 60);

  const set = (m: number, d: number, name: string) => {
    map.set(formatKey(m, d), name);
  };
  const setDate = (dt: Date, name: string) => {
    map.set(formatKey(dt.getMonth(), dt.getDate()), name);
  };

  if (country === 'EC') {
    populateEcuadorHolidays(year, set);
  } else if (country === 'AR') {
    set(0, 1, 'Año Nuevo');
    setDate(carnivalMon, 'Carnaval');
    setDate(carnivalTue, 'Carnaval');
    set(2, 24, 'Día de la Memoria');
    set(3, 2, 'Malvinas');
    setDate(goodFriday, 'Viernes Santo');
    set(4, 1, 'Día del Trabajo');
    set(4, 25, 'Revolución de Mayo');
    set(5, 20, 'Gral. Belgrano');
    set(6, 9, 'Independencia');
    set(11, 8, 'Inmaculada');
    set(11, 25, 'Navidad');
  } else if (country === 'BO') {
    set(0, 1, 'Año Nuevo');
    set(0, 22, 'Estado Plurinacional');
    setDate(carnivalMon, 'Carnaval');
    setDate(carnivalTue, 'Carnaval');
    setDate(goodFriday, 'Viernes Santo');
    set(4, 1, 'Día del Trabajo');
    setDate(corpusChristi, 'Corpus Christi');
    set(5, 21, 'Año Nuevo Aymara');
    set(7, 6, 'Independencia');
    set(10, 2, 'Todos los Difuntos');
    set(11, 25, 'Navidad');
  } else if (country === 'BR') {
    set(0, 1, 'Año Nuevo');
    setDate(carnivalMon, 'Carnaval');
    setDate(carnivalTue, 'Carnaval');
    setDate(goodFriday, 'Viernes Santo');
    set(3, 21, 'Tiradentes');
    set(4, 1, 'Día del Trabajo');
    setDate(corpusChristi, 'Corpus Christi');
    set(8, 7, 'Independencia');
    set(9, 12, 'Ntra. Sra. Aparecida');
    set(10, 2, 'Finados');
    set(10, 15, 'Proclamación Rep.');
    set(10, 20, 'Conciencia Negra');
    set(11, 25, 'Navidad');
  } else if (country === 'CL') {
    set(0, 1, 'Año Nuevo');
    setDate(goodFriday, 'Viernes Santo');
    setDate(holySaturday, 'Sábado Santo');
    set(4, 1, 'Día del Trabajo');
    set(4, 21, 'Glorias Navales');
    set(5, 20, 'Pueblos Indígenas');
    set(5, 29, 'San Pedro y San Pablo');
    set(6, 16, 'Virgen del Carmen');
    set(7, 15, 'Asunción');
    set(8, 18, 'Fiestas Patrias');
    set(8, 19, 'Glorias del Ejército');
    set(9, 12, 'Encuentro Dos Mundos');
    set(9, 31, 'Iglesias Evangélicas');
    set(10, 1, 'Todos los Santos');
    set(11, 8, 'Inmaculada');
    set(11, 25, 'Navidad');
  } else if (country === 'CO') {
    set(0, 1, 'Año Nuevo');
    setDate(nextMondayFrom(new Date(year, 0, 6)), 'Reyes Magos');
    setDate(nextMondayFrom(new Date(year, 2, 19)), 'San José');
    setDate(holyThursday, 'Jueves Santo');
    setDate(goodFriday, 'Viernes Santo');
    set(4, 1, 'Día del Trabajo');
    setDate(addDaysLocal(easter, 43), 'Ascensión');
    setDate(addDaysLocal(easter, 64), 'Corpus Christi');
    setDate(addDaysLocal(easter, 71), 'Sagrado Corazón');
    setDate(nextMondayFrom(new Date(year, 5, 29)), 'San Pedro y San Pablo');
    set(6, 20, 'Independencia');
    set(7, 7, 'Batalla de Boyacá');
    setDate(nextMondayFrom(new Date(year, 7, 15)), 'Asunción');
    setDate(nextMondayFrom(new Date(year, 9, 12)), 'Día de la Raza');
    setDate(nextMondayFrom(new Date(year, 10, 1)), 'Todos los Santos');
    setDate(nextMondayFrom(new Date(year, 10, 11)), 'Indep. Cartagena');
    set(11, 8, 'Inmaculada');
    set(11, 25, 'Navidad');
  } else if (country === 'CR') {
    set(0, 1, 'Año Nuevo');
    set(3, 11, 'Juan Santamaría');
    setDate(holyThursday, 'Jueves Santo');
    setDate(goodFriday, 'Viernes Santo');
    set(4, 1, 'Día del Trabajo');
    set(6, 25, 'Anexión Nicoya');
    set(7, 2, 'Virgen de los Ángeles');
    set(7, 15, 'Día de la Madre');
    set(8, 15, 'Independencia');
    set(11, 1, 'Abolición Ejército');
    set(11, 25, 'Navidad');
  } else if (country === 'CU') {
    set(0, 1, 'Triunfo Revolución');
    set(0, 2, 'Día de la Victoria');
    setDate(goodFriday, 'Viernes Santo');
    set(4, 1, 'Día del Trabajo');
    set(6, 25, 'Asalto Moncada');
    set(6, 26, 'Rebeldía Nacional');
    set(6, 27, 'Rebeldía Nacional');
    set(9, 10, 'Independencia');
    set(11, 25, 'Navidad');
    set(11, 31, 'Fin de Año');
  } else if (country === 'SV') {
    set(0, 1, 'Año Nuevo');
    setDate(holyThursday, 'Jueves Santo');
    setDate(goodFriday, 'Viernes Santo');
    setDate(holySaturday, 'Sábado Santo');
    set(4, 1, 'Día del Trabajo');
    set(4, 10, 'Día de la Madre');
    set(5, 17, 'Día del Padre');
    set(7, 6, 'Divino Salvador');
    set(8, 15, 'Independencia');
    set(10, 2, 'Día de los Difuntos');
    set(11, 25, 'Navidad');
  } else if (country === 'GT') {
    set(0, 1, 'Año Nuevo');
    setDate(holyThursday, 'Jueves Santo');
    setDate(goodFriday, 'Viernes Santo');
    setDate(holySaturday, 'Sábado Santo');
    set(4, 1, 'Día del Trabajo');
    set(5, 30, 'Día del Ejército');
    set(7, 15, 'Asunción');
    set(8, 15, 'Independencia');
    set(9, 20, 'Revolución');
    set(10, 1, 'Todos los Santos');
    set(11, 25, 'Navidad');
  } else if (country === 'HT') {
    set(0, 1, 'Independencia');
    set(0, 2, 'Día de los Héroes');
    setDate(carnivalTue, 'Carnaval');
    setDate(goodFriday, 'Viernes Santo');
    set(4, 1, 'Día del Trabajo');
    set(4, 18, 'Día de la Bandera');
    set(7, 15, 'Asunción');
    set(9, 17, 'Día de Dessalines');
    set(10, 1, 'Todos los Santos');
    set(10, 18, 'Batalla de Vertières');
    set(11, 25, 'Navidad');
  } else if (country === 'HN') {
    set(0, 1, 'Año Nuevo');
    setDate(holyThursday, 'Jueves Santo');
    setDate(goodFriday, 'Viernes Santo');
    setDate(holySaturday, 'Sábado Santo');
    set(3, 14, 'Día de las Américas');
    set(4, 1, 'Día del Trabajo');
    set(8, 15, 'Independencia');
    const morazanWed = getNthWeekdayOfMonth(year, 9, 3, 1);
    set(9, morazanWed, 'Semana Morazánica');
    set(9, morazanWed + 1, 'Semana Morazánica');
    set(9, morazanWed + 2, 'Semana Morazánica');
    set(11, 25, 'Navidad');
  } else if (country === 'MX') {
    set(0, 1, 'Año Nuevo');
    set(1, getNthWeekdayOfMonth(year, 1, 1, 1), 'Constitución');
    set(2, getNthWeekdayOfMonth(year, 2, 1, 3), 'Benito Juárez');
    set(4, 1, 'Día del Trabajo');
    set(8, 16, 'Independencia');
    if ((year - 2024) % 6 === 0) {
      set(9, 1, 'Transmisión Poder');
    }
    set(10, getNthWeekdayOfMonth(year, 10, 1, 3), 'Revolución');
    set(11, 25, 'Navidad');
  } else if (country === 'NI') {
    set(0, 1, 'Año Nuevo');
    setDate(holyThursday, 'Jueves Santo');
    setDate(goodFriday, 'Viernes Santo');
    set(4, 1, 'Día del Trabajo');
    set(6, 19, 'Día de la Revolución');
    set(8, 14, 'Batalla San Jacinto');
    set(8, 15, 'Independencia');
    set(11, 8, 'Inmaculada');
    set(11, 25, 'Navidad');
  } else if (country === 'PA') {
    set(0, 1, 'Año Nuevo');
    set(0, 9, 'Día de los Mártires');
    setDate(carnivalTue, 'Carnaval');
    setDate(goodFriday, 'Viernes Santo');
    set(4, 1, 'Día del Trabajo');
    set(10, 3, 'Separación Colombia');
    set(10, 4, 'Símbolos Patrios');
    set(10, 5, 'Consolidación Colón');
    set(10, 10, '1er Grito Los Santos');
    set(10, 28, 'Indep. de España');
    set(11, 8, 'Día de la Madre');
    set(11, 25, 'Navidad');
  } else if (country === 'PY') {
    set(0, 1, 'Año Nuevo');
    set(2, 1, 'Día de los Héroes');
    setDate(holyThursday, 'Jueves Santo');
    setDate(goodFriday, 'Viernes Santo');
    set(4, 1, 'Día del Trabajo');
    set(4, 14, 'Independencia');
    set(4, 15, 'Independencia');
    set(5, 12, 'Paz del Chaco');
    set(7, 15, 'Fundación Asunción');
    set(8, 29, 'Batalla Boquerón');
    set(11, 8, 'Virgen Caacupé');
    set(11, 25, 'Navidad');
  } else if (country === 'PE') {
    set(0, 1, 'Año Nuevo');
    setDate(holyThursday, 'Jueves Santo');
    setDate(goodFriday, 'Viernes Santo');
    set(4, 1, 'Día del Trabajo');
    set(5, 7, 'Batalla de Arica');
    set(5, 29, 'San Pedro y San Pablo');
    set(6, 23, 'Fuerza Aérea');
    set(6, 28, 'Fiestas Patrias');
    set(6, 29, 'Fiestas Patrias');
    set(7, 6, 'Batalla de Junín');
    set(7, 30, 'Santa Rosa de Lima');
    set(9, 8, 'Combate de Angamos');
    set(10, 1, 'Todos los Santos');
    set(11, 8, 'Inmaculada');
    set(11, 9, 'Batalla de Ayacucho');
    set(11, 25, 'Navidad');
  } else if (country === 'DO') {
    set(0, 1, 'Año Nuevo');
    set(0, 6, 'Reyes Magos');
    set(0, 21, 'La Altagracia');
    set(0, 26, 'Natalicio de Duarte');
    set(1, 27, 'Independencia');
    setDate(goodFriday, 'Viernes Santo');
    set(4, 1, 'Día del Trabajo');
    setDate(corpusChristi, 'Corpus Christi');
    set(7, 16, 'Restauración');
    set(8, 24, 'Las Mercedes');
    set(10, 6, 'Constitución');
    set(11, 25, 'Navidad');
  } else if (country === 'UY') {
    set(0, 1, 'Año Nuevo');
    set(0, 6, 'Día de los Niños');
    setDate(carnivalMon, 'Carnaval');
    setDate(carnivalTue, 'Carnaval');
    setDate(holyThursday, 'Semana de Turismo');
    setDate(goodFriday, 'Semana de Turismo');
    set(3, 19, '33 Orientales');
    set(4, 1, 'Día del Trabajo');
    set(4, 18, 'Batalla Las Piedras');
    set(5, 19, 'Natalicio Artigas');
    set(6, 18, 'Jura Constitución');
    set(7, 25, 'Independencia');
    set(9, 12, 'Diversidad Cultural');
    set(10, 2, 'Día de los Difuntos');
    set(11, 25, 'Día de la Familia');
  } else if (country === 'VE') {
    set(0, 1, 'Año Nuevo');
    setDate(carnivalMon, 'Carnaval');
    setDate(carnivalTue, 'Carnaval');
    setDate(holyThursday, 'Jueves Santo');
    setDate(goodFriday, 'Viernes Santo');
    set(3, 19, 'Declaración Indep.');
    set(4, 1, 'Día del Trabajador');
    set(5, 24, 'Batalla de Carabobo');
    set(6, 5, 'Independencia');
    set(6, 24, 'Natalicio Bolívar');
    set(9, 12, 'Resistencia Indígena');
    set(11, 24, 'Víspera Navidad');
    set(11, 25, 'Navidad');
    set(11, 31, 'Fin de Año');
  } else if (country === 'ES') {
    set(0, 1, 'Año Nuevo');
    set(0, 6, 'Reyes Magos');
    setDate(goodFriday, 'Viernes Santo');
    set(4, 1, 'Día del Trabajo');
    set(7, 15, 'Asunción');
    set(9, 12, 'Fiesta Nacional');
    set(10, 1, 'Todos los Santos');
    set(11, 6, 'Constitución');
    set(11, 8, 'Inmaculada');
    set(11, 25, 'Navidad');
  } else if (country === 'US') {
    set(0, 1, 'Año Nuevo');
    set(0, getNthWeekdayOfMonth(year, 0, 1, 3), 'MLK Jr. Day');
    set(1, getNthWeekdayOfMonth(year, 1, 1, 3), 'Presidents Day');
    set(4, getLastWeekdayOfMonth(year, 4, 1), 'Memorial Day');
    set(5, 19, 'Juneteenth');
    set(6, 4, 'Independence Day');
    set(8, getNthWeekdayOfMonth(year, 8, 1, 1), 'Labor Day');
    set(10, 11, 'Veterans Day');
    set(10, getNthWeekdayOfMonth(year, 10, 4, 4), 'Thanksgiving');
    set(11, 25, 'Navidad');
  }

  return map;
}

export function getCountryHolidaysList(
  year: number,
  country: RegionalCountryCode,
): Array<{ monthIndex: number; day: number; name: string }> {
  const map = getHolidaysForYear(year, country);
  return Array.from(map.entries())
    .map(([key, name]) => {
      const [mmStr, ddStr] = key.split('-');
      return {
        monthIndex: Number(mmStr) - 1,
        day: Number(ddStr),
        name,
      };
    })
    .sort((a, b) => a.monthIndex - b.monthIndex || a.day - b.day);
}

/**
 * Converts JS Date.getDay() (0=Sun..6=Sat) to Monday-first index (0=Lun..6=Dom).
 */
export function jsDayToMondayFirst(jsDay: number): number {
  return (jsDay + 6) % 7;
}

export function generateMonthGrid(
  year: number,
  monthIndex: number,
  country: RegionalCountryCode = 'NONE',
): GeneratedMonthGrid {
  const firstDate = new Date(year, monthIndex, 1);
  const daysInMonth = getDaysInMonth(firstDate);
  const firstWeekdayOffset = jsDayToMondayFirst(getDay(firstDate));
  const lastDate = new Date(year, monthIndex, daysInMonth);
  const lastWeekdayOffset = jsDayToMondayFirst(getDay(lastDate));

  const holidaysMap = getHolidaysForYear(year, country);
  const monthHolidays: Array<{ day: number; name: string }> = [];

  const totalRawCells = firstWeekdayOffset + daysInMonth;
  const totalGridCells = Math.ceil(totalRawCells / 7) * 7;
  const weeksCount = totalGridCells / 7;

  const cells: CalendarDayCell[] = [];

  for (let i = 0; i < totalGridCells; i++) {
    const dayNumber = i - firstWeekdayOffset + 1;
    const dayOfWeekIndex = i % 7;
    if (dayNumber < 1 || dayNumber > daysInMonth) {
      cells.push({
        day: null,
        isoDate: null,
        dayOfWeekIndex,
        isSunday: dayOfWeekIndex === 6,
        isHoliday: false,
        holidayName: null,
      });
    } else {
      const key = formatKey(monthIndex, dayNumber);
      const holidayName = holidaysMap.get(key) ?? null;
      if (holidayName) {
        monthHolidays.push({ day: dayNumber, name: holidayName });
      }
      const isoDate = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(dayNumber).padStart(2, '0')}`;
      cells.push({
        day: dayNumber,
        isoDate,
        dayOfWeekIndex,
        isSunday: dayOfWeekIndex === 6,
        isHoliday: Boolean(holidayName),
        holidayName,
      });
    }
  }

  return {
    year,
    monthIndex,
    monthName: SPANISH_MONTHS[monthIndex],
    daysInMonth,
    firstWeekdayOffset,
    lastWeekdayOffset,
    cells,
    weeksCount,
    holidays: monthHolidays,
  };
}

export function sanitizeBrandName(rawName: string): string {
  const trimmed = rawName.trim() || 'Marca';
  return trimmed
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'Marca';
}

export function buildExportFileName(
  brandName: string,
  year: number,
  kind: 'month-pdf' | 'consolidated-pdf' | 'cover-pdf' | 'month-png',
  monthIndex?: number,
): string {
  const safeBrand = sanitizeBrandName(brandName);
  if (kind === 'consolidated-pdf') {
    return `${safeBrand}_CALENDARIO_COMPLETO_${year}.pdf`;
  }
  if (kind === 'cover-pdf') {
    return `${safeBrand}_${year}_PORTADA.pdf`;
  }
  const monthName = SPANISH_MONTHS[monthIndex ?? 0];
  if (kind === 'month-png') {
    return `${safeBrand}_${year}_${monthName}.png`;
  }
  return `${safeBrand}_${year}_${monthName}.pdf`;
}

export interface GregorianValidationResult {
  passed: boolean;
  yearsTested: number;
  monthsValidated: number;
  leapYearsVerified: number[];
  failures: string[];
}

/**
 * Mandatory automated unit test suite across 2027-2040 (168 months total).
 */
export function runGregorianValidationSuite(): GregorianValidationResult {
  const failures: string[] = [];
  const leapYearsVerified: number[] = [];
  let monthsValidated = 0;

  for (const year of SUPPORTED_YEARS) {
    const leap = isLeapYear(new Date(year, 0, 1));
    if (leap) leapYearsVerified.push(year);

    for (let m = 0; m < 12; m++) {
      monthsValidated++;
      const grid = generateMonthGrid(year, m, 'NONE');
      const expectedDays = new Date(year, m + 1, 0).getDate();

      // 1. Exact days count (including Feb 29 on leap years)
      if (grid.daysInMonth !== expectedDays) {
        failures.push(`${year}-${m + 1}: expected ${expectedDays} days, got ${grid.daysInMonth}`);
      }

      // 2. First day weekday offset (Monday=0 .. Sunday=6)
      const refFirst = (new Date(year, m, 1).getDay() + 6) % 7;
      if (grid.firstWeekdayOffset !== refFirst) {
        failures.push(`${year}-${m + 1}: first weekday offset mismatch (${grid.firstWeekdayOffset} vs ${refFirst})`);
      }

      // 3. Last day weekday offset
      const refLast = (new Date(year, m, expectedDays).getDay() + 6) % 7;
      if (grid.lastWeekdayOffset !== refLast) {
        failures.push(`${year}-${m + 1}: last weekday offset mismatch (${grid.lastWeekdayOffset} vs ${refLast})`);
      }

      // 4. Sequential completeness: no duplicates, no skipped days
      const actualDays = grid.cells
        .filter((c) => c.day !== null)
        .map((c) => c.day as number);

      if (actualDays.length !== expectedDays) {
        failures.push(`${year}-${m + 1}: populated cells count ${actualDays.length} != ${expectedDays}`);
      }
      for (let d = 1; d <= expectedDays; d++) {
        if (actualDays[d - 1] !== d) {
          failures.push(`${year}-${m + 1}: day sequence broken at index ${d - 1} (got ${actualDays[d - 1]})`);
          break;
        }
      }

      // 5. Grid alignment multiple of 7 and Sunday column verification
      if (grid.cells.length % 7 !== 0) {
        failures.push(`${year}-${m + 1}: grid cells length ${grid.cells.length} not divisible by 7`);
      }
      const sundayMisaligned = grid.cells.some(
        (c, idx) => c.isSunday !== (idx % 7 === 6),
      );
      if (sundayMisaligned) {
        failures.push(`${year}-${m + 1}: Sunday column misalignment detected`);
      }
    }
  }

  return {
    passed: failures.length === 0 && monthsValidated === 168,
    yearsTested: SUPPORTED_YEARS.length,
    monthsValidated,
    leapYearsVerified,
    failures,
  };
}
