import { createClient } from '@supabase/supabase-js';

// The publishable key is safe to ship in the browser: access is controlled by
// Row Level Security policies in the database (see supabase/migrations).
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || 'https://iwjgdnrelqsisqknzcvi.supabase.co';
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_A4u5AGodNt7R52Bfix10Ag_YiN6i6wB';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

export const TX_TYPES = ['تسجيل أولي', 'بيع', 'ميراث', 'هبة', 'تقسيم', 'أخرى'];
export const PARTY_ROLES = ['مالك', 'بائع', 'مشتري', 'وارث', 'موهوب له', 'واهب'];
// Roles that mean "holds the land after this transaction"
export const HOLDER_ROLES = ['مالك', 'مشتري', 'وارث', 'موهوب له'];
export const PARCEL_STATUS = { active: 'سارية', split: 'مقسّمة', archived: 'مؤرشفة' };

export function errMsg(error) {
  if (!error) return '';
  const m = error.message || String(error);
  if (m.includes('Invalid login credentials')) return 'البريد الإلكتروني أو كلمة المرور غير صحيحة';
  if (m.includes('Email not confirmed')) return 'لم يتم تأكيد البريد الإلكتروني بعد. افتح رسالة التأكيد في بريدك.';
  if (m.includes('row-level security')) return 'ليس لديك صلاحية لهذا الإجراء';
  if (m.includes('duplicate key') && m.includes('national_id')) return 'الرقم القومي مسجّل بالفعل لمالك آخر';
  if (m.includes('User already registered')) return 'هذا البريد مسجّل بالفعل';
  if (m.includes('Password should be')) return 'كلمة المرور يجب أن تكون 6 أحرف على الأقل';
  return m;
}
