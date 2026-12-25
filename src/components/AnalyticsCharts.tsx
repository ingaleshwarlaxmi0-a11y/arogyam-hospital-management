import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DashboardPayload } from '../types';

export function VisitTrendChart({ data }: { data: DashboardPayload['charts']['visitTrend'] }) {
  return (
    <div className="rounded-xl border border-[#DCE7E5] bg-white p-5">
      <div className="mb-4 flex items-baseline justify-between">
        <div>
          <h3 className="text-sm font-semibold text-[#0D1F3C]">Visits & Appointments · 7d</h3>
        </div>
      </div>
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
            <defs>
              <linearGradient id="tealGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#0B7A75" stopOpacity={0.22} />
                <stop offset="95%" stopColor="#0B7A75" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="mintGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#22B59B" stopOpacity={0.2} />
                <stop offset="95%" stopColor="#22B59B" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#EFF6F5" />
            <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#516278' }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fontSize: 11, fill: '#516278' }} axisLine={false} tickLine={false} />
            <Tooltip
              contentStyle={{
                backgroundColor: '#FFFFFF',
                border: '1px solid #DCE7E5',
                borderRadius: '8px',
                fontSize: '12px',
              }}
            />
            <Area type="monotone" dataKey="patients" name="Patients" stroke="#0D1F3C" strokeWidth={2} fill="url(#mintGrad)" />
            <Area type="monotone" dataKey="appointments" name="Appointments" stroke="#0B7A75" strokeWidth={2} fill="url(#tealGrad)" />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function DepartmentBarChart({ data }: { data: DashboardPayload['charts']['departmentAppointments'] }) {
  return (
    <div className="rounded-xl border border-[#DCE7E5] bg-white p-5">
      <div className="mb-4">
        <h3 className="text-sm font-semibold text-[#0D1F3C]">Department Load</h3>
      </div>
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#EFF6F5" vertical={false} />
            <XAxis dataKey="department" tick={{ fontSize: 11, fill: '#516278' }} axisLine={false} tickLine={false} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#516278' }} axisLine={false} tickLine={false} />
            <Tooltip
              contentStyle={{
                backgroundColor: '#FFFFFF',
                border: '1px solid #DCE7E5',
                borderRadius: '8px',
                fontSize: '12px',
              }}
            />
            <Bar dataKey="appointments" name="Appointments" fill="#0B7A75" radius={[6, 6, 0, 0]} maxBarSize={42} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function InventoryExpiryChart({ data }: { data: DashboardPayload['charts']['inventoryBreakdown'] }) {
  const nonZero = data.filter((d) => d.value > 0);
  return (
    <div className="rounded-xl border border-[#DCE7E5] bg-white p-5">
      <div className="mb-4">
        <h3 className="text-sm font-semibold text-[#0D1F3C]">Expiry Split</h3>
      </div>
      <div className="grid items-center gap-4 sm:grid-cols-2">
        <div className="h-52 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={nonZero.length > 0 ? nonZero : [{ name: 'Empty', value: 1, color: '#DCE7E5' }]}
                dataKey="value"
                nameKey="name"
                innerRadius={52}
                outerRadius={80}
                paddingAngle={2}
              >
                {(nonZero.length > 0 ? nonZero : [{ name: 'Empty', value: 1, color: '#DCE7E5' }]).map((entry, idx) => (
                  <Cell key={idx} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #DCE7E5',
                  borderRadius: '8px',
                  fontSize: '12px',
                }}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div className="space-y-2.5">
          {data.map((row) => (
            <div key={row.name} className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-2 text-[#516278]">
                <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: row.color }} />
                {row.name}
              </span>
              <span className="font-mono-num font-semibold text-[#0D1F3C]">{row.value}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function DispensingTrendChart({ data }: { data: DashboardPayload['charts']['visitTrend'] }) {
  return (
    <div className="rounded-xl border border-[#DCE7E5] bg-white p-5">
      <div className="mb-4">
        <h3 className="text-sm font-semibold text-[#0D1F3C]">Dispensed Units · 7d</h3>
      </div>
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#EFF6F5" vertical={false} />
            <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#516278' }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fontSize: 11, fill: '#516278' }} axisLine={false} tickLine={false} />
            <Tooltip
              contentStyle={{
                backgroundColor: '#FFFFFF',
                border: '1px solid #DCE7E5',
                borderRadius: '8px',
                fontSize: '12px',
              }}
            />
            <Bar dataKey="dispensed" name="Units Dispensed" fill="#22B59B" radius={[6, 6, 0, 0]} maxBarSize={38} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
