import { Zap } from 'lucide-react';

interface BatteryRingProps {
  label: string;
  sublabel?: string;
  percent: number | null;
  charging?: boolean;
  size?: number;
  estimate?: string;
}

export function BatteryRing({
  label,
  sublabel,
  percent,
  charging = false,
  size = 84,
  estimate,
}: BatteryRingProps) {
  const strokeWidth = 6;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = percent === null ? 0 : Math.max(0, Math.min(100, percent));
  const offset = circumference - (clamped / 100) * circumference;

  const isLow = percent !== null && percent <= 20;
  const strokeColor =
    percent === null
      ? 'rgba(255,255,255,0.14)'
      : charging
      ? '#3FA37A'
      : isLow
      ? '#E05A47'
      : '#E8923E';

  const statusText =
    percent === null
      ? 'তথ্য নেই'
      : charging
      ? 'চার্জ হচ্ছে'
      : isLow
      ? 'কম চার্জ'
      : 'স্বাভাবিক';

  return (
    <div className="flex flex-col items-center justify-between gap-3 rounded-2xl bg-[#171A1F] p-5 border border-[#262A33]">
      <div className="text-center">
        <p className="text-sm font-semibold text-[#F3F4F6] whitespace-nowrap">{label}</p>
        {sublabel ? (
          <p className="text-xs text-[#9EA3AD] mt-0.5 whitespace-nowrap">{sublabel}</p>
        ) : null}
      </div>

      <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="transition-[stroke-dashoffset,stroke] duration-500 ease-out"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono text-lg font-semibold text-[#F3F4F6] tabular-nums leading-none">
            {percent === null ? '—' : `${Math.round(percent)}%`}
          </span>
          {charging ? (
            <Zap className="w-3.5 h-3.5 text-[#3FA37A] mt-1" aria-label="চার্জ হচ্ছে" />
          ) : null}
        </div>
      </div>

      <div className="flex flex-col items-center gap-0.5 text-center">
        <span
          className={`text-xs font-medium ${
            percent === null
              ? 'text-[#6E7480]'
              : charging
              ? 'text-[#3FA37A]'
              : isLow
              ? 'text-[#E05A47]'
              : 'text-[#9EA3AD]'
          }`}
        >
          {statusText}
        </span>
        {estimate ? (
          <span className="text-[11px] text-[#6E7480] tabular-nums">{estimate}</span>
        ) : null}
      </div>
    </div>
  );
}
