import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download } from 'lucide-react';
import { formatWeddingDate } from '../types/wedwish';

interface WeddingQRCodeProps {
  joinUrl: string;
  weddingId: string;
  partner1Name: string;
  partner2Name: string;
  weddingDate: string;
}

export function WeddingQRCode({
  joinUrl,
  weddingId,
  partner1Name,
  partner2Name,
  weddingDate,
}: WeddingQRCodeProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrError, setQrError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let active = true;
    setQrError(null);

    QRCode.toDataURL(joinUrl, {
      width: 640,
      margin: 2,
      errorCorrectionLevel: 'H',
      color: {
        dark: '#221E1C',
        light: '#FFFDFA',
      },
    })
      .then((url) => {
        if (active) {
          setQrDataUrl(url);
        }
      })
      .catch((err) => {
        if (active) {
          setQrError(err instanceof Error ? err.message : 'Unable to generate QR code.');
        }
      });

    return () => {
      active = false;
    };
  }, [joinUrl]);

  const handleDownloadPng = async () => {
    if (!qrDataUrl) return;
    setDownloading(true);
    try {
      // Compose a print-ready luxury ivory wedding QR card PNG for invitations & welcome boards.
      const canvas = document.createElement('canvas');
      canvas.width = 900;
      canvas.height = 1140;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Canvas is not available.');
      }

      // Warm ivory card background
      ctx.fillStyle = '#FAF7F2';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Muted gold hairline outer frame
      ctx.strokeStyle = '#C7A97B';
      ctx.lineWidth = 3;
      ctx.strokeRect(36, 36, canvas.width - 72, canvas.height - 72);

      // Subtle inner frame
      ctx.strokeStyle = '#E6D9C8';
      ctx.lineWidth = 1;
      ctx.strokeRect(48, 48, canvas.width - 96, canvas.height - 96);

      // Brand header
      ctx.fillStyle = '#9A784C';
      ctx.font = '500 22px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('WEDWISH DIGITAL INVITATION', canvas.width / 2, 118);

      // Couple names
      ctx.fillStyle = '#221E1C';
      ctx.font = '600 54px "Cormorant Garamond", Georgia, serif';
      ctx.fillText(`${partner1Name} & ${partner2Name}`, canvas.width / 2, 190);

      // Wedding date
      ctx.fillStyle = '#6B5E57';
      ctx.font = '400 24px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(formatWeddingDate(weddingDate), canvas.width / 2, 238);

      // QR code container
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Failed to render QR code image.'));
        img.src = qrDataUrl;
      });

      const qrSize = 540;
      const qrX = (canvas.width - qrSize) / 2;
      const qrY = 290;

      ctx.fillStyle = '#FFFDFA';
      ctx.fillRect(qrX - 24, qrY - 24, qrSize + 48, qrSize + 48);
      ctx.strokeStyle = '#E5DACB';
      ctx.lineWidth = 2;
      ctx.strokeRect(qrX - 24, qrY - 24, qrSize + 48, qrSize + 48);
      ctx.drawImage(img, qrX, qrY, qrSize, qrSize);

      // Footer instructions
      ctx.fillStyle = '#221E1C';
      ctx.font = '500 24px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Scan with your phone camera to join our celebration', canvas.width / 2, 932);

      ctx.fillStyle = '#8C7A6B';
      ctx.font = '500 22px "JetBrains Mono", monospace';
      ctx.fillText(`Wedding ID: ${weddingId}`, canvas.width / 2, 984);

      ctx.fillStyle = '#9A784C';
      ctx.font = '600 28px "Cormorant Garamond", Georgia, serif';
      ctx.fillText('WedWish', canvas.width / 2, 1054);

      const pngUrl = canvas.toDataURL('image/png');
      const anchor = document.createElement('a');
      anchor.href = pngUrl;
      anchor.download = `WedWish-${weddingId}-QR.png`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
    } catch {
      // Fallback: download raw QR PNG directly.
      const anchor = document.createElement('a');
      anchor.href = qrDataUrl;
      anchor.download = `WedWish-${weddingId}-QR.png`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="flex flex-col items-center">
      <div className="w-full max-w-[260px] aspect-square bg-[#FFFDFA] border border-[#E5DACB] rounded-2xl p-4 flex items-center justify-center">
        {qrError ? (
          <p className="text-xs text-[#9E3B3B] text-center px-3">{qrError}</p>
        ) : qrDataUrl ? (
          <img
            src={qrDataUrl}
            alt={`Wedding QR code for ${partner1Name} and ${partner2Name}`}
            className="w-full h-full object-contain rounded-lg"
          />
        ) : (
          <div className="w-full h-full rounded-lg bg-[#F4EFE7] animate-pulse" />
        )}
      </div>

      <p className="mt-3 text-xs text-[#6B5E57] text-center">
        Scannable with any iPhone or Android camera
      </p>

      <button
        type="button"
        onClick={handleDownloadPng}
        disabled={!qrDataUrl || downloading}
        className="mt-4 w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{downloading ? 'Preparing PNG…' : 'Download QR Code (PNG)'}</span>
      </button>
    </div>
  );
}
