import { useEffect, useRef } from 'react';
import { audioEngine } from '../lib/audioEngine';

interface SpectrumCanvasProps {
  isPlaying: boolean;
  height?: number;
  className?: string;
}

export function SpectrumCanvas({ isPlaying, height = 72, className = '' }: SpectrumCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const buffer = new Uint8Array(new ArrayBuffer(128));
    let rafId = 0;

    const render = () => {
      const dpr = window.devicePixelRatio || 1;
      const width = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(h * dpr);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, h);

      const hasData = audioEngine.getFrequencyData(buffer);
      const barCount = 42;
      const gap = 3;
      const barWidth = Math.max(2, (width - gap * (barCount - 1)) / barCount);

      for (let i = 0; i < barCount; i++) {
        const binIndex = Math.floor((i / barCount) * 72);
        const raw = hasData ? buffer[binIndex] / 255 : 0;
        const barHeight = Math.max(3, raw * (h - 6));
        const x = i * (barWidth + gap);
        const y = h - barHeight;

        const alpha = isPlaying && raw > 0.02 ? 0.25 + raw * 0.55 : 0.12;
        ctx.fillStyle = `rgba(232, 146, 62, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barHeight, 2);
        ctx.fill();
      }

      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying]);

  return (
    <canvas
      ref={canvasRef}
      style={{ height }}
      className={`w-full block ${className}`}
      aria-hidden="true"
    />
  );
}
