import React, { useRef, useState } from 'react';
import { Calculator, Delete, RotateCw, Ruler, X } from 'lucide-react';
import type { VirtualToolKind } from '../../data/diagnosticExams';

function evaluateSafeMathExpression(expr: string): string {
  const sanitized = expr
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/π/g, 'Math.PI')
    .replace(/√\(/g, 'Math.sqrt(')
    .replace(/sin\(/g, 'Math.sin((Math.PI/180)*')
    .replace(/cos\(/g, 'Math.cos((Math.PI/180)*')
    .replace(/tan\(/g, 'Math.tan((Math.PI/180)*')
    .replace(/\^/g, '**');

  if (!/^[0-9+\-*/().,\sMathPsqrtinco]+$/.test(sanitized)) {
    return 'Error';
  }
  try {
    // eslint-disable-next-line no-new-func
    const val = Function(`"use strict"; return (${sanitized});`)();
    if (typeof val !== 'number' || !Number.isFinite(val)) return 'Error';
    return String(Number(val.toPrecision(10)));
  } catch {
    return 'Error';
  }
}

export function VirtualCalculator({ onClose }: { onClose?: () => void }) {
  const [display, setDisplay] = useState('0');

  const append = (token: string) => {
    setDisplay((prev) => (prev === '0' || prev === 'Error' ? token : prev + token));
  };

  const handleEquals = () => {
    setDisplay((prev) => evaluateSafeMathExpression(prev));
  };

  const buttons = [
    ['sin(', 'cos(', 'tan(', '√('],
    ['(', ')', '^', 'π'],
    ['7', '8', '9', '÷'],
    ['4', '5', '6', '×'],
    ['1', '2', '3', '−'],
    ['0', '.', 'C', '+'],
  ];

  return (
    <div className="bg-[#13294B] text-white rounded-2xl border border-[#2C4E78] p-3.5 shadow-xl w-full max-w-[280px] select-none">
      <div className="flex items-center justify-between mb-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#7DD3FC]">
          <Calculator size={13} /> Scientific Calculator
        </span>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close calculator"
            className="p-1 rounded-md hover:bg-white/10 text-white/80 cursor-pointer"
          >
            <X size={14} />
          </button>
        )}
      </div>
      <div className="bg-[#0B192E] border border-[#28476E] rounded-xl px-3 py-2.5 text-right font-mono text-base font-bold text-white overflow-x-auto mb-2.5">
        {display}
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {buttons.flat().map((b) => (
          <button
            key={b}
            type="button"
            onClick={() => {
              if (b === 'C') setDisplay('0');
              else append(b);
            }}
            className={`py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
              ['÷', '×', '−', '+'].includes(b)
                ? 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white'
                : b === 'C'
                ? 'bg-rose-600/80 hover:bg-rose-600 text-white'
                : 'bg-white/10 hover:bg-white/20 text-white'
            }`}
          >
            {b}
          </button>
        ))}
        <button
          type="button"
          onClick={() =>
            setDisplay((prev) => (prev.length <= 1 || prev === 'Error' ? '0' : prev.slice(0, -1)))
          }
          className="col-span-2 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
        >
          <Delete size={13} /> Back
        </button>
        <button
          type="button"
          onClick={handleEquals}
          className="col-span-2 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-xs font-extrabold text-white cursor-pointer"
        >
          =
        </button>
      </div>
    </div>
  );
}

interface VirtualMeasureCanvasProps {
  kind: VirtualToolKind;
  targetValue: number;
  caption: string;
}

export function VirtualMeasureCanvas({
  kind,
  targetValue,
  caption,
}: VirtualMeasureCanvasProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number }>(
    kind === 'ruler' ? { x: 60, y: 125 } : { x: 210, y: 125 }
  );
  const [angle, setAngle] = useState<number>(kind === 'ruler' ? 9 : 0);
  const [dragging, setDragging] = useState(false);
  const dragOffset = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });

  // 1 cm = 32 px in SVG coordinates
  const PX_PER_CM = 32;
  const linePx = targetValue * PX_PER_CM;

  const getSvgCoords = (e: React.PointerEvent<SVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * 440,
      y: ((e.clientY - rect.top) / rect.height) * 230,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<SVGGElement>) => {
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const pt = getSvgCoords(e);
    dragOffset.current = { dx: pt.x - pos.x, dy: pt.y - pos.y };
    setDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragging) return;
    const pt = getSvgCoords(e);
    setPos({
      x: Math.max(20, Math.min(420, pt.x - dragOffset.current.dx)),
      y: Math.max(20, Math.min(210, pt.y - dragOffset.current.dy)),
    });
  };

  const handlePointerUp = () => setDragging(false);

  // For protractor question: target angle 240 deg reflex
  const ray1Angle = -140; // degrees
  const ray2Angle = ray1Angle + targetValue; // +240 = +100 deg -> reflex 240
  const rLen = 95;
  const cx = 210;
  const cy = 120;
  const r1x = cx + rLen * Math.cos((ray1Angle * Math.PI) / 180);
  const r1y = cy + rLen * Math.sin((ray1Angle * Math.PI) / 180);
  const r2x = cx + rLen * Math.cos((ray2Angle * Math.PI) / 180);
  const r2y = cy + rLen * Math.sin((ray2Angle * Math.PI) / 180);

  return (
    <div className="bg-[#F8FAFC] border border-[#C5D6E8] rounded-2xl p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#163252]">
          <Ruler size={13} /> {caption}
        </span>
        <div className="flex items-center gap-2 text-[11px] text-[#355070]">
          <RotateCw size={12} />
          <span>Rotate:</span>
          <input
            type="range"
            min={-180}
            max={180}
            value={angle}
            onChange={(e) => setAngle(Number(e.target.value))}
            className="w-24 accent-[#163252]"
            aria-label="Rotate virtual tool"
          />
          <span className="font-mono w-10 text-right">{angle}°</span>
        </div>
      </div>

      <svg
        ref={svgRef}
        viewBox="0 0 440 230"
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        className="w-full h-52 bg-white rounded-xl border border-[#DCE5F0] touch-none select-none"
      >
        {kind === 'ruler' ? (
          <>
            {/* Target line of exact 7.4 cm at 9 deg */}
            <g transform="translate(95, 72) rotate(9)">
              <line x1={0} y1={0} x2={linePx} y2={0} stroke="#0F172A" strokeWidth={2.5} />
              <circle cx={0} cy={0} r={2.5} fill="#0F172A" />
              <circle cx={linePx} cy={0} r={2.5} fill="#0F172A" />
            </g>

            {/* Draggable Virtual Ruler (0 to 10 cm) */}
            <g
              transform={`translate(${pos.x}, ${pos.y}) rotate(${angle})`}
              onPointerDown={handlePointerDown}
              className="cursor-grab active:cursor-grabbing"
            >
              <rect
                x={-10}
                y={0}
                width={10 * PX_PER_CM + 20}
                height={42}
                rx={4}
                fill="rgba(186, 230, 253, 0.45)"
                stroke="#0284C7"
                strokeWidth={1.2}
              />
              {Array.from({ length: 101 }).map((_, mm) => {
                const x = (mm / 10) * PX_PER_CM;
                const isCm = mm % 10 === 0;
                const isHalf = mm % 5 === 0 && !isCm;
                const tickH = isCm ? 15 : isHalf ? 10 : 6;
                return (
                  <g key={mm}>
                    <line x1={x} y1={0} x2={x} y2={tickH} stroke="#0F172A" strokeWidth={isCm ? 1.2 : 0.7} />
                    {isCm && (
                      <text x={x} y={28} fontSize={10} textAnchor="middle" fill="#0F172A" fontWeight="bold">
                        {mm / 10}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          </>
        ) : (
          <>
            {/* Target Reflex Angle */}
            <line x1={cx} y1={cy} x2={r1x} y2={r1y} stroke="#0F172A" strokeWidth={2.2} />
            <line x1={cx} y1={cy} x2={r2x} y2={r2y} stroke="#0F172A" strokeWidth={2.2} />
            {/* Arc showing reflex angle */}
            <path
              d={`M ${cx + 22 * Math.cos((ray1Angle * Math.PI) / 180)} ${
                cy + 22 * Math.sin((ray1Angle * Math.PI) / 180)
              } A 22 22 0 1 1 ${cx + 22 * Math.cos((ray2Angle * Math.PI) / 180)} ${
                cy + 22 * Math.sin((ray2Angle * Math.PI) / 180)
              }`}
              fill="none"
              stroke="#2563EB"
              strokeWidth={2}
            />

            {/* Draggable 360° Virtual Protractor */}
            <g
              transform={`translate(${pos.x}, ${pos.y}) rotate(${angle})`}
              onPointerDown={handlePointerDown}
              className="cursor-grab active:cursor-grabbing"
            >
              <circle
                cx={0}
                cy={0}
                r={76}
                fill="rgba(186, 230, 253, 0.35)"
                stroke="#0284C7"
                strokeWidth={1.3}
              />
              <circle cx={0} cy={0} r={3} fill="#0284C7" />
              <line x1={-76} y1={0} x2={76} y2={0} stroke="#0284C7" strokeWidth={0.7} strokeDasharray="3 3" />
              {Array.from({ length: 36 }).map((_, idx) => {
                const deg = idx * 10;
                const rad = (deg * Math.PI) / 180;
                const x1 = 68 * Math.cos(rad);
                const y1 = 68 * Math.sin(rad);
                const x2 = 76 * Math.cos(rad);
                const y2 = 76 * Math.sin(rad);
                const tx = 57 * Math.cos(rad);
                const ty = 57 * Math.sin(rad) + 3;
                return (
                  <g key={deg}>
                    <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#0F172A" strokeWidth={deg % 30 === 0 ? 1.3 : 0.7} />
                    {deg % 30 === 0 && (
                      <text x={tx} y={ty} fontSize={8} textAnchor="middle" fill="#0F172A" fontWeight="bold">
                        {deg}°
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          </>
        )}
      </svg>
    </div>
  );
}
