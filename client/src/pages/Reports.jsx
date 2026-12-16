import React, { useEffect, useState } from 'react';
import { supabase, errMsg } from '../supabase.js';
import { fmtArea, go, exportExcel, exportSheets, toSheet, ExportButton, todayStamp, nationalIdMap } from '../components.jsx';

const num = (n) => Number(n || 0).toLocaleString('ar-EG', { maximumFractionDigits: 4 });

export default function Reports({ staff }) {
  const [r, setR] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    supabase.rpc('report_summary').then(({ data, error }) => { setError(errMsg(error)); setR(data); });
  }, []);

  if (error) return <div className="error">{error}</div>;
  if (!r) return <p className="muted">جارِ تجهيز التقارير…</p>;

  // months × types matrix for the last 12 months
  const months = [...new Set(r.tx_by_month.map(x => x.month))];
  const types = [...new Set(r.tx_by_month.map(x => x.type))];
  const cell = (m, t) => r.tx_by_month.find(x => x.month === m && x.type === t)?.n || 0;
  const monthTotal = (m) => r.tx_by_month.filter(x => x.month === m).reduce((s, x) => s + Number(x.n), 0);
  const maxMonth = Math.max(1, ...months.map(monthTotal));

  async function exportAll() {
    const sheet = (rows, columns, name) => toSheet(rows, columns, name);
    await exportSheets(`تقارير-السجل-${todayStamp()}.xlsx`, [
      sheet(r.by_branch, [
        { header: 'الفرع', value: x => x.name, width: 18 },
        { header: 'قطع سارية', value: x => Number(x.active_count), type: Number },
        { header: 'مساحة سارية (فدان)', value: x => Number(x.active_area), type: Number, width: 20 },
        { header: 'مقسّمة', value: x => Number(x.split_count), type: Number },
        { header: 'مؤرشفة', value: x => Number(x.archived_count), type: Number },
      ], 'الفروع'),
      sheet(r.tx_by_month, [
        { header: 'الشهر', value: x => x.month },
        { header: 'نوع التصرف', value: x => x.type },
        { header: 'العدد', value: x => Number(x.n), type: Number },
      ], 'التصرفات الشهرية'),
      sheet(r.top_holders, [
        { header: 'الاسم', value: x => x.full_name, width: 28 },
        { header: 'عدد القطع', value: x => Number(x.parcels), type: Number },
        { header: 'إجمالي الحيازة (فدان)', value: x => Number(x.area), type: Number, width: 20 },
      ], 'أكبر الحائزين'),
      sheet(r.without_holders, [
        { header: 'الفرع', value: x => x.branch_name },
        { header: 'رقم القطعة', value: x => Number(x.parcel_number), type: Number },
        { header: 'المساحة (فدان)', value: x => Number(x.parcel_area), type: Number },
      ], 'قطع بلا حائز'),
    ]);
  }

  async function exportHoldings() {
    const { data, error } = await supabase.from('current_holdings').select('*').eq('status', 'active')
      .order('branch_id').order('parcel_number');
    if (error) throw error;
    const ids = staff ? await nationalIdMap(data.map(x => x.owner_id)) : {};
    await exportExcel(`الحيازات-الحالية-${todayStamp()}.xlsx`, 'الحيازات الحالية', data, [
      { header: 'الفرع', value: x => x.branch_name, width: 14 },
      { header: 'رقم القطعة', value: x => Number(x.parcel_number), type: Number, width: 12 },
      { header: 'مساحة القطعة', value: x => Number(x.parcel_area), type: Number, width: 14 },
      { header: 'الحائز', value: x => x.full_name || '', width: 28 },
      ...(staff ? [{ header: 'الرقم القومي', value: x => ids[x.owner_id] || '', width: 18 }] : []),
      { header: 'الصفة', value: x => x.role || '', width: 12 },
      { header: 'الحصة (فدان)', value: x => x.share_feddan == null ? null : Number(x.share_feddan), type: Number, width: 14 },
      { header: 'آخر تصرف', value: x => x.last_tx_type || '', width: 14 },
      { header: 'تاريخ آخر تصرف', value: x => x.last_tx_date || '', width: 14 },
    ]);
  }

  const t = r.totals;
  return (
    <section>
      <div className="page-head">
        <h2>التقارير</h2>
        <div className="row">
          <ExportButton onExport={exportHoldings} label="سجل الحيازات الحالية" />
          <ExportButton onExport={exportAll} label="كل التقارير" />
        </div>
      </div>

      <div className="cards">
        <div className="card"><div className="label">القطع السارية</div><div className="value big">{num(t.parcels_active)}</div></div>
        <div className="card"><div className="label">إجمالي المساحة السارية</div><div className="value big">{fmtArea(t.area_active)}</div></div>
        <div className="card"><div className="label">الملاك المسجّلون</div><div className="value big">{num(t.owners)}</div></div>
        <div className="card"><div className="label">التصرفات المسجّلة</div><div className="value big">{num(t.transactions)}</div></div>
      </div>

      <h3>حسب الفرع</h3>
      <table>
        <thead><tr><th>الفرع</th><th>قطع سارية</th><th>المساحة السارية</th><th>مقسّمة</th><th>مؤرشفة</th></tr></thead>
        <tbody>{r.by_branch.map(b => (
          <tr key={b.branch_id} className="clickable" onClick={() => go('parcels')}>
            <td>{b.name}</td><td>{num(b.active_count)}</td><td>{fmtArea(b.active_area)}</td><td>{num(b.split_count)}</td><td>{num(b.archived_count)}</td>
          </tr>))}
        </tbody>
      </table>

      <h3>التصرفات خلال آخر 12 شهراً</h3>
      {months.length === 0 ? <p className="muted">لا توجد تصرفات خلال هذه الفترة.</p> : (
        <table>
          <thead><tr><th>الشهر</th>{types.map(ty => <th key={ty}>{ty}</th>)}<th>الإجمالي</th><th style={{ width: '30%' }}></th></tr></thead>
          <tbody>{months.map(m => (
            <tr key={m}>
              <td dir="ltr" className="right">{m}</td>
              {types.map(ty => <td key={ty}>{num(cell(m, ty))}</td>)}
              <td><b>{num(monthTotal(m))}</b></td>
              <td><div className="bar"><span style={{ width: `${(monthTotal(m) / maxMonth) * 100}%` }} /></div></td>
            </tr>))}
          </tbody>
        </table>
      )}

      <h3>أكبر الحائزين حالياً</h3>
      {r.top_holders.length === 0 ? <p className="muted">لا توجد حيازات مسجّلة.</p> : (
        <table>
          <thead><tr><th>م</th><th>الاسم</th><th>عدد القطع</th><th>إجمالي الحيازة</th></tr></thead>
          <tbody>{r.top_holders.map((h, i) => (
            <tr key={h.owner_id} className="clickable" onClick={() => go('owners/' + h.owner_id)}>
              <td>{i + 1}</td><td>{h.full_name}</td><td>{num(h.parcels)}</td><td>{fmtArea(h.area)}</td>
            </tr>))}
          </tbody>
        </table>
      )}

      <h3>قطع سارية بلا حائز مسجّل <span className="muted small">({r.without_holders.length})</span></h3>
      {r.without_holders.length === 0 ? <p className="muted">كل القطع السارية لها حائزون. ✓</p> : (
        <table>
          <thead><tr><th>الفرع</th><th>رقم القطعة</th><th>المساحة</th></tr></thead>
          <tbody>{r.without_holders.map(p => (
            <tr key={p.parcel_id} className="clickable" onClick={() => go('parcels/' + p.parcel_id)}>
              <td>{p.branch_name}</td><td>{p.parcel_number}</td><td>{fmtArea(p.parcel_area)}</td>
            </tr>))}
          </tbody>
        </table>
      )}

      <p className="muted small">«سجل الحيازات الحالية» يصدّر كل القطع السارية مع حائزيها وحصصهم في ملف Excel واحد.</p>
    </section>
  );
}
