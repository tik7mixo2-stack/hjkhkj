import { useEffect, useRef } from 'react';
import type { InspectPayload } from '../game/types';

interface InspectCanvasProps {
  payload: InspectPayload;
}

export function InspectCanvas({ payload }: InspectCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const g = c.getContext('2d');
    if (!g) return;

    g.fillStyle = '#0d120d';
    g.fillRect(0, 0, c.width, c.height);

    if (
      (payload.type === 'photoNormal' || payload.type === 'photoCursed') &&
      payload.imageSource
    ) {
      g.drawImage(payload.imageSource, 15, 15, 250, 190);
    } else if (payload.type === 'drawing' && payload.imageSource) {
      g.drawImage(payload.imageSource, 40, 10, 200, 200);
    } else if (payload.type === 'note') {
      g.fillStyle = '#e0d6b8';
      g.fillRect(35, 20, 210, 180);
      g.fillStyle = '#222';
      g.font = 'bold 15px "Cairo", sans-serif';
      g.textAlign = 'center';
      g.direction = 'rtl';
      g.fillText('أبقِ ضوء الممر', 140, 68);
      g.fillText('مضاءً بعد الساعة', 140, 96);
      g.fillText('11:00 مساءً.', 140, 124);
      g.fillStyle = '#8f1b1b';
      g.fillText('لا تجب على الطرق.', 140, 162);
      g.textAlign = 'start';
    } else if (payload.type === 'dollBox') {
      g.fillStyle = '#6b5232';
      g.fillRect(55, 30, 170, 160);
      g.fillStyle = '#d4cab8';
      g.beginPath();
      g.arc(140, 88, 30, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#111';
      g.beginPath();
      g.arc(128, 82, 4, 0, Math.PI * 2);
      g.arc(152, 82, 4, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#8f1b1b';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(124, 102);
      g.lineTo(156, 102);
      g.stroke();
    } else {
      const labelMap: Record<string, string> = {
        remote: 'جهاز التحكم',
        magazine: 'مجلة قديمة',
        photoNormal: 'صورة عائلية',
        photoCursed: 'صورة ملعونة',
        drawing: 'رسمة ليلي',
      };
      g.fillStyle = '#273026';
      g.fillRect(55, 45, 170, 130);
      g.strokeStyle = '#4e5d4a';
      g.lineWidth = 1;
      g.strokeRect(55, 45, 170, 130);
      g.fillStyle = '#dad6c5';
      g.font = '600 16px "Cairo", sans-serif';
      g.textAlign = 'center';
      g.fillText(labelMap[payload.type] ?? payload.type, 140, 116);
      g.textAlign = 'start';
    }
  }, [payload]);

  return (
    <canvas
      ref={canvasRef}
      width={280}
      height={220}
      className="mb-5 rounded border border-[#4d5642] bg-[#0c100c]"
    />
  );
}
