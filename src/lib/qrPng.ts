import QRCode from 'qrcode';

export async function qrPngDataUrl(url: string): Promise<string> {
  return QRCode.toDataURL(url, { type: 'image/png', width: 512, margin: 1, errorCorrectionLevel: 'M' });
}

export async function downloadQrPng(url: string, filename: string): Promise<void> {
  const dataUrl = await qrPngDataUrl(url);
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename.endsWith('.png') ? filename : `${filename}.png`;
  link.click();
}
