import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { 
  QrCode, 
  Printer, 
  Download, 
  X, 
  Sliders, 
  CheckSquare, 
  Square, 
  Search, 
  FileText, 
  Sparkles, 
  Layers, 
  Eye, 
  Scissors, 
  ShieldCheck,
  Palette,
  Maximize2,
  Minimize2,
  RefreshCw,
  Building,
  Check
} from 'lucide-react';
import QRCode from 'qrcode';
import { jsPDF } from 'jspdf';
import { Warga, AppSettings } from '../types';
import { triggerFileDownloadOrShare, notifyDownloadError } from '../utils/fileDownloader';

interface CetakQrBarcodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  wargaList: Warga[];
  settings: AppSettings;
}

type SizePreset = 'small' | 'medium' | 'large' | 'extralarge' | 'custom';
type ThemeColor = 'sky' | 'emerald' | 'slate' | 'bw';

export const CetakQrBarcodeModal: React.FC<CetakQrBarcodeModalProps> = ({
  isOpen,
  onClose,
  wargaList = [],
  settings,
}) => {
  const A4_PRINTABLE_WIDTH_MM = 190; // 210mm - 10mm left - 10mm right
  const A4_PAGE_HEIGHT_MM = 297;
  const A4_MARGIN_MM = 10;

  // Size and layout controls (physical mm so preview, print & PDF stay consistent)
  const [sizePreset, setSizePreset] = useState<SizePreset>('medium');
  const [cardWidthMm, setCardWidthMm] = useState<number>(60); // Configurable card width (35 - 190 mm)
  const [qrSizeMm, setQrSizeMm] = useState<number>(38); // Configurable barcode width inside card (mm)
  const [cardTheme, setCardTheme] = useState<ThemeColor>('sky');
  
  // Content toggles
  const [showKop, setShowKop] = useState<boolean>(true);
  const [showNamaWarga, setShowNamaWarga] = useState<boolean>(true);
  const [showAlamat, setShowAlamat] = useState<boolean>(true);
  const [showCutLines, setShowCutLines] = useState<boolean>(true);
  const [showInstruction, setShowInstruction] = useState<boolean>(true);
  const [customSubtitle, setCustomSubtitle] = useState<string>('KARTU JIMPITAN DIGITAL');

  // Search and selection
  const [search, setSearch] = useState<string>('');
  const [selectedWargaIds, setSelectedWargaIds] = useState<string[]>([]);
  const [qrDataMap, setQrDataMap] = useState<Record<string, string>>({});
  const [isGeneratingPdf, setIsGeneratingPdf] = useState<boolean>(false);

  // Derived spacing & max safe QR width based on card width
  const cardGapMm = showCutLines ? 4 : 3;
  const cardPadXMm = cardWidthMm < 48 ? 2 : 3;
  const maxQrSizeMm = Math.max(16, Math.floor(cardWidthMm - cardPadXMm * 2 - 2));
  const effectiveQrSizeMm = Math.min(qrSizeMm, maxQrSizeMm);
  const cardsPerRowA4 = Math.max(
    1,
    Math.floor((A4_PRINTABLE_WIDTH_MM + cardGapMm) / (cardWidthMm + cardGapMm))
  );
  const qrPixelPreview = Math.round(effectiveQrSizeMm * 3.2);
  const cardPixelWidthPreview = Math.round(cardWidthMm * 3.2);

  // Initialize selected residents to all
  useEffect(() => {
    if (wargaList.length > 0) {
      setSelectedWargaIds(wargaList.map((w) => w.id));
    }
  }, [wargaList]);

  // Adjust width & barcode size safely
  const updateCardWidth = (nextWidth: number) => {
    const clamped = Math.max(35, Math.min(A4_PRINTABLE_WIDTH_MM, Math.round(nextWidth)));
    setCardWidthMm(clamped);
    const nextMaxQr = Math.max(16, Math.floor(clamped - (clamped < 48 ? 4 : 6) - 2));
    setQrSizeMm((prev) => (prev > nextMaxQr ? nextMaxQr : prev));
    setSizePreset('custom');
  };

  const applyColumnWidth = (cols: number) => {
    const gap = showCutLines ? 4 : 3;
    const widthForCols = Math.floor((A4_PRINTABLE_WIDTH_MM - (cols - 1) * gap) / cols);
    const clampedWidth = cols === 1 ? 140 : Math.max(35, Math.min(A4_PRINTABLE_WIDTH_MM, widthForCols));
    setCardWidthMm(clampedWidth);
    const nextQr = Math.min(
      Math.max(16, Math.floor(clampedWidth - (clampedWidth < 48 ? 4 : 6) - 4)),
      cols === 1 ? 82 : cols === 2 ? 56 : cols === 3 ? 38 : 28
    );
    setQrSizeMm(nextQr);
    setSizePreset('custom');
  };

  // Adjust sliders when preset changes
  const applyPreset = (preset: SizePreset) => {
    setSizePreset(preset);
    if (preset === 'small') {
      setCardWidthMm(44);
      setQrSizeMm(28);
    } else if (preset === 'medium') {
      setCardWidthMm(60);
      setQrSizeMm(38);
    } else if (preset === 'large') {
      setCardWidthMm(92);
      setQrSizeMm(54);
    } else if (preset === 'extralarge') {
      setCardWidthMm(140);
      setQrSizeMm(78);
    }
  };

  // Estimate tight card height in mm so preview & PDF show zero excess bottom space
  const ptToMm = (pt: number) => pt * 0.3528;
  const estimateTypographyScale = (widthMm: number) =>
    Math.max(0.68, Math.min(1.55, widthMm / 62));

  const computeCardMetrics = (
    widthMm: number,
    qrMm: number,
    hasName: boolean,
    hasAddress: boolean
  ) => {
    const scale = estimateTypographyScale(widthMm);
    const padX = widthMm < 48 ? 2 : 3;
    const padTop = widthMm < 48 ? 2.2 : 2.8;
    const padBottom = widthMm < 48 ? 2.2 : 2.6;
    const innerQrMm = Math.min(qrMm, Math.max(16, widthMm - padX * 2 - 2));

    const kopTitlePt = Number((7.2 * scale).toFixed(1));
    const kopSubPt = Number((5.2 * scale).toFixed(1));
    const houseNoPt = Number((11 * scale).toFixed(1));
    const namePt = Number((6.8 * scale).toFixed(1));
    const addrPt = Number((5.4 * scale).toFixed(1));
    const footPt = Number((4.5 * scale).toFixed(1));

    let heightMm = padTop;
    if (showKop) {
      heightMm += ptToMm(kopTitlePt) * 1.15 + ptToMm(kopSubPt) * 1.15 + 1.8;
    }
    heightMm += innerQrMm + 1.5; // QR image + tight gap before NO.
    heightMm += ptToMm(houseNoPt) * 1.05;
    if (hasName) {
      heightMm += ptToMm(namePt) * 1.2 + 0.4;
    }
    if (hasAddress) {
      heightMm += ptToMm(addrPt) * 1.2 + 0.4;
    }
    if (showInstruction) {
      heightMm += ptToMm(footPt) * 1.25 + 1.4;
    }
    heightMm += padBottom;

    return {
      padX,
      padTop,
      padBottom,
      innerQrMm,
      kopTitlePt,
      kopSubPt,
      houseNoPt,
      namePt,
      addrPt,
      footPt,
      heightMm: Number(heightMm.toFixed(1)),
    };
  };

  const sampleMetrics = useMemo(
    () =>
      computeCardMetrics(
        cardWidthMm,
        effectiveQrSizeMm,
        showNamaWarga,
        showAlamat
      ),
    [cardWidthMm, effectiveQrSizeMm, showKop, showNamaWarga, showAlamat, showInstruction]
  );

  // Generate QR Code data URLs on mount or when wargaList changes
  useEffect(() => {
    let isMounted = true;
    const generateAllQrs = async () => {
      const mapping: Record<string, string> = {};
      for (const w of wargaList) {
        try {
          const payload = w.qrCodeData || `JIMPITAN_${settings.namaRt.replace(/\s+/g, '')}_${w.nomorRumah}`;
          const url = await QRCode.toDataURL(payload, {
            width: 480,
            margin: 1,
            color: {
              dark: '#000000',
              light: '#FFFFFF',
            },
            errorCorrectionLevel: 'M',
          });
          mapping[w.id] = url;
        } catch (e) {
          console.error('Error generating QR for', w.nomorRumah, e);
        }
      }
      if (isMounted) {
        setQrDataMap(mapping);
      }
    };

    if (isOpen) {
      generateAllQrs();
    }

    return () => {
      isMounted = false;
    };
  }, [isOpen, wargaList, settings.namaRt]);

  // Filtered residents based on search
  const filteredWarga = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return wargaList;
    return wargaList.filter(
      (w) =>
        w.nama.toLowerCase().includes(q) ||
        w.nomorRumah.toLowerCase().includes(q) ||
        (w.alamat && w.alamat.toLowerCase().includes(q)) ||
        (w.blok && w.blok.toLowerCase().includes(q))
    );
  }, [wargaList, search]);

  const targetWargaList = useMemo(() => {
    return wargaList.filter((w) => selectedWargaIds.includes(w.id));
  }, [wargaList, selectedWargaIds]);

  const handleSelectAll = () => {
    setSelectedWargaIds(wargaList.map((w) => w.id));
  };

  const handleDeselectAll = () => {
    setSelectedWargaIds([]);
  };

  const toggleSelectWarga = (id: string) => {
    setSelectedWargaIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  // Handle direct Browser Print
  const handlePrint = () => {
    window.print();
  };

  // Handle high-resolution PDF download using jsPDF
  const handleDownloadPdf = async () => {
    if (targetWargaList.length === 0) {
      notifyDownloadError('Pilih setidaknya 1 warga terlebih dahulu untuk dicetak.');
      return;
    }

    setIsGeneratingPdf(true);
    try {
      // Create A4 document (210 x 297 mm)
      const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      const pageWidth = 210;
      const pageHeight = A4_PAGE_HEIGHT_MM;
      const margin = A4_MARGIN_MM;
      const gap = cardGapMm;
      const availableWidth = pageWidth - margin * 2;
      const cardWidth = Math.max(35, Math.min(availableWidth, cardWidthMm));
      const cols = Math.max(1, Math.floor((availableWidth + gap) / (cardWidth + gap)));
      const totalRowWidth = cols * cardWidth + (cols - 1) * gap;
      const startX = margin + Math.max(0, (availableWidth - totalRowWidth) / 2);

      // Chunk residents into rows so every card hugs its exact content height with zero bottom blank space
      let cursorY = margin;
      for (let rowStart = 0; rowStart < targetWargaList.length; rowStart += cols) {
        const rowItems = targetWargaList.slice(rowStart, rowStart + cols);
        const rowMetrics = rowItems.map((warga) =>
          computeCardMetrics(
            cardWidth,
            effectiveQrSizeMm,
            showNamaWarga && Boolean(warga.nama),
            showAlamat && Boolean(warga.alamat || warga.blok)
          )
        );
        const maxRowHeight = Math.max(...rowMetrics.map((m) => m.heightMm));

        if (cursorY + maxRowHeight > pageHeight - margin && cursorY > margin) {
          doc.addPage();
          cursorY = margin;
        }

        rowItems.forEach((warga, colIndex) => {
          const qrUrl = qrDataMap[warga.id];
          const m = rowMetrics[colIndex];
          const cardHeight = m.heightMm;
          const x = startX + colIndex * (cardWidth + gap);
          const y = cursorY;

          // 1. Draw Card Background & Border (tightly fitted to content)
          doc.setFillColor(255, 255, 255);
          if (cardTheme === 'sky') {
            doc.setDrawColor(2, 132, 199); // Sky 600
          } else if (cardTheme === 'emerald') {
            doc.setDrawColor(5, 150, 105); // Emerald 600
          } else if (cardTheme === 'slate') {
            doc.setDrawColor(51, 65, 85); // Slate 700
          } else {
            doc.setDrawColor(0, 0, 0); // B&W
          }
          doc.setLineWidth(0.5);
          doc.roundedRect(x, y, cardWidth, cardHeight, 2, 2, 'FD');

          // Optional cut lines (outer dashed guide)
          if (showCutLines) {
            doc.setDrawColor(203, 213, 225); // slate-300
            doc.setLineDashPattern([1.4, 1.4], 0);
            doc.rect(x - 1, y - 1, cardWidth + 2, cardHeight + 2, 'S');
            doc.setLineDashPattern([], 0); // reset dash
          }

          // 2. Card Header (Kop)
          let currentY = y + m.padTop;
          if (showKop) {
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(m.kopTitlePt);
            if (cardTheme === 'sky') doc.setTextColor(2, 132, 199);
            else if (cardTheme === 'emerald') doc.setTextColor(5, 150, 105);
            else doc.setTextColor(30, 41, 59);

            const titleBaseline = currentY + ptToMm(m.kopTitlePt) * 0.78;
            doc.text(
              `JIMPITAN ${settings.namaRt.toUpperCase()} / ${settings.namaRw.toUpperCase()}`,
              x + cardWidth / 2,
              titleBaseline,
              { align: 'center', maxWidth: cardWidth - m.padX * 2 }
            );
            currentY += ptToMm(m.kopTitlePt) * 1.15;

            doc.setFont('helvetica', 'normal');
            doc.setFontSize(m.kopSubPt);
            doc.setTextColor(100, 116, 139);
            const subBaseline = currentY + ptToMm(m.kopSubPt) * 0.78;
            doc.text(customSubtitle || 'DESA PLIKEN, KEMBARAN', x + cardWidth / 2, subBaseline, {
              align: 'center',
              maxWidth: cardWidth - m.padX * 2,
            });
            currentY += ptToMm(m.kopSubPt) * 1.15 + 0.6;

            // Header separator
            doc.setDrawColor(226, 232, 240);
            doc.setLineWidth(0.2);
            doc.line(x + m.padX, currentY, x + cardWidth - m.padX, currentY);
            currentY += 1.2;
          }

          // 3. QR Code Image (uses user's exact configured width)
          const qrX = x + (cardWidth - m.innerQrMm) / 2;
          if (qrUrl) {
            doc.addImage(qrUrl, 'PNG', qrX, currentY, m.innerQrMm, m.innerQrMm);
          }
          currentY += m.innerQrMm + 1.4;

          // 4. House Number (Big & Bold, tight beneath barcode)
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(m.houseNoPt);
          doc.setTextColor(15, 23, 42);
          const houseBaseline = currentY + ptToMm(m.houseNoPt) * 0.76;
          doc.text(`NO. ${warga.nomorRumah}`, x + cardWidth / 2, houseBaseline, {
            align: 'center',
            maxWidth: cardWidth - m.padX * 2,
          });
          currentY += ptToMm(m.houseNoPt) * 1.05;

          // 5. Resident Name
          if (showNamaWarga && warga.nama) {
            currentY += 0.4;
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(m.namePt);
            doc.setTextColor(51, 65, 85);
            const trimmedName = doc.splitTextToSize(warga.nama, cardWidth - m.padX * 2)[0] || warga.nama;
            const nameBaseline = currentY + ptToMm(m.namePt) * 0.78;
            doc.text(trimmedName, x + cardWidth / 2, nameBaseline, { align: 'center' });
            currentY += ptToMm(m.namePt) * 1.2;
          }

          // 6. Address / Block
          if (showAlamat && (warga.alamat || warga.blok)) {
            currentY += 0.4;
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(m.addrPt);
            doc.setTextColor(100, 116, 139);
            const addr = warga.alamat || warga.blok || '';
            const trimmedAddr = doc.splitTextToSize(addr, cardWidth - m.padX * 2)[0] || addr;
            const addrBaseline = currentY + ptToMm(m.addrPt) * 0.78;
            doc.text(trimmedAddr, x + cardWidth / 2, addrBaseline, { align: 'center' });
            currentY += ptToMm(m.addrPt) * 1.2;
          }

          // 7. Instructions / Footer note (tight below last line, no large gap)
          if (showInstruction) {
            currentY += 0.6;
            doc.setDrawColor(241, 245, 249);
            doc.setLineWidth(0.2);
            doc.line(x + m.padX, currentY, x + cardWidth - m.padX, currentY);
            currentY += 0.8;
            doc.setFont('helvetica', 'italic');
            doc.setFontSize(m.footPt);
            doc.setTextColor(148, 163, 184);
            const footBaseline = currentY + ptToMm(m.footPt) * 0.78;
            doc.text('Tempelkan di kotak jimpitan depan rumah', x + cardWidth / 2, footBaseline, {
              align: 'center',
              maxWidth: cardWidth - m.padX * 2,
            });
          }
        });

        cursorY += maxRowHeight + gap;
      }

      // Download triggered reliably via Blob & Web Share on mobile
      const pdfBlob = doc.output('blob');
      await triggerFileDownloadOrShare(
        pdfBlob,
        `Lembar_QR_Barcode_${settings?.namaRt || 'RT08'}_A4.pdf`
      );
    } catch (err) {
      notifyDownloadError('Terjadi kesalahan saat menyusun file PDF QR Barcode.', err);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  if (!isOpen) return null;

  const themeBorderClasses: Record<ThemeColor, string> = {
    sky: 'border-sky-500 bg-sky-50/20 text-sky-900',
    emerald: 'border-emerald-500 bg-emerald-50/20 text-emerald-900',
    slate: 'border-slate-700 bg-slate-50 text-slate-900',
    bw: 'border-black bg-white text-black',
  };

  const themeBadgeClasses: Record<ThemeColor, string> = {
    sky: 'text-sky-700 border-sky-200 bg-sky-50',
    emerald: 'text-emerald-700 border-emerald-200 bg-emerald-50',
    slate: 'text-slate-800 border-slate-300 bg-slate-100',
    bw: 'text-black border-black/30 bg-stone-100',
  };

  const modalContent = (
    <div
      id="cetak-qr-print-modal"
      className="fixed inset-0 bg-black/75 backdrop-blur-xs z-50 flex items-center justify-center p-2 sm:p-4 overflow-y-auto print:p-0 print:bg-white print:static print:overflow-visible"
    >
      <div className="bg-white rounded-3xl border border-stone-200 shadow-2xl max-w-5xl w-full my-4 overflow-hidden flex flex-col max-h-[94vh] animate-in fade-in zoom-in-95 print:max-h-none print:shadow-none print:border-none print:m-0 print:rounded-none">
        
        {/* HEADER BAR (Non-printable) */}
        <div className="p-4 sm:p-5 border-b border-stone-200 flex items-center justify-between bg-stone-50/90 print:hidden flex-shrink-0">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-sky-600 text-white flex items-center justify-center shadow-md shadow-sky-500/20">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="text-base sm:text-lg font-black text-stone-900 tracking-tight">
                  Cetak Lembar QR Barcode Warga
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 border border-sky-300 text-[10px] font-black">
                  Mode Admin
                </span>
              </div>
              <p className="text-xs text-stone-500">
                Siap cetak di kertas A4 & bisa atur ukuran barcode sesuai kebutuhan kotak jimpitan
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={onClose}
              className="p-2 rounded-2xl text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* MAIN BODY: 2 COLUMNS (CONTROLS ON LEFT, PREVIEW ON RIGHT) */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 bg-stone-100/60 print:block print:p-0 print:bg-white">
          
          {/* LEFT COLUMN: CUSTOMIZATION CONTROLS (Hidden when printing) */}
          <div className="lg:col-span-4 space-y-4 print:hidden">
            
            {/* 1. PRESET & PENGATURAN LEBAR BARCODE */}
            <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-2xs space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-stone-800 flex items-center space-x-1.5">
                  <Sliders className="w-4 h-4 text-sky-600" />
                  <span>Lebar Kartu &amp; Barcode</span>
                </span>
                <span className="text-[10px] font-bold text-sky-700 bg-sky-50 px-2 py-0.5 rounded-md border border-sky-200 tabular-nums">
                  {cardsPerRowA4} / baris A4
                </span>
              </div>

              {/* Live Compact Size Indicator */}
              <div className="px-3 py-2 rounded-xl bg-sky-50/70 border border-sky-200/80 flex items-center justify-between text-[11px]">
                <span className="font-semibold text-stone-600">Ukuran cetak kartu:</span>
                <strong className="font-black text-sky-900 tabular-nums">
                  {(cardWidthMm / 10).toFixed(1)} × {(sampleMetrics.heightMm / 10).toFixed(1)} cm
                </strong>
              </div>

              {/* Preset Buttons */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => applyPreset('small')}
                  className={`p-2 rounded-xl text-left border transition-all cursor-pointer ${
                    sizePreset === 'small'
                      ? 'bg-sky-50 border-sky-500 text-sky-950 font-black ring-2 ring-sky-500/20'
                      : 'bg-stone-50 border-stone-200 text-stone-700 font-bold hover:bg-stone-100'
                  }`}
                >
                  <div className="text-xs">Kecil (Stiker)</div>
                  <div className="text-[9px] text-stone-500">Lebar 4,4 cm • 4 Kolom</div>
                </button>

                <button
                  type="button"
                  onClick={() => applyPreset('medium')}
                  className={`p-2 rounded-xl text-left border transition-all cursor-pointer ${
                    sizePreset === 'medium'
                      ? 'bg-sky-50 border-sky-500 text-sky-950 font-black ring-2 ring-sky-500/20'
                      : 'bg-stone-50 border-stone-200 text-stone-700 font-bold hover:bg-stone-100'
                  }`}
                >
                  <div className="text-xs">Sedang (Standar)</div>
                  <div className="text-[9px] text-stone-500">Lebar 6,0 cm • 3 Kolom</div>
                </button>

                <button
                  type="button"
                  onClick={() => applyPreset('large')}
                  className={`p-2 rounded-xl text-left border transition-all cursor-pointer ${
                    sizePreset === 'large'
                      ? 'bg-sky-50 border-sky-500 text-sky-950 font-black ring-2 ring-sky-500/20'
                      : 'bg-stone-50 border-stone-200 text-stone-700 font-bold hover:bg-stone-100'
                  }`}
                >
                  <div className="text-xs">Besar (Jelas)</div>
                  <div className="text-[9px] text-stone-500">Lebar 9,2 cm • 2 Kolom</div>
                </button>

                <button
                  type="button"
                  onClick={() => applyPreset('extralarge')}
                  className={`p-2 rounded-xl text-left border transition-all cursor-pointer ${
                    sizePreset === 'extralarge'
                      ? 'bg-sky-50 border-sky-500 text-sky-950 font-black ring-2 ring-sky-500/20'
                      : 'bg-stone-50 border-stone-200 text-stone-700 font-bold hover:bg-stone-100'
                  }`}
                >
                  <div className="text-xs">Ekstra Besar</div>
                  <div className="text-[9px] text-stone-500">Lebar 14,0 cm • 1 Kolom</div>
                </button>
              </div>

              {/* Slider + Input for Card Width (mm) */}
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-xs gap-2">
                  <label htmlFor="input-lebar-kartu-qr" className="font-bold text-stone-700">
                    Lebar Kartu Barcode:
                  </label>
                  <div className="flex items-center space-x-1">
                    <input
                      id="input-lebar-kartu-qr"
                      type="number"
                      min={35}
                      max={A4_PRINTABLE_WIDTH_MM}
                      value={cardWidthMm}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (!Number.isNaN(val)) {
                          updateCardWidth(val);
                        }
                      }}
                      className="w-16 px-2 py-0.5 rounded-lg bg-stone-50 border border-stone-300 text-right text-xs font-extrabold text-sky-700 tabular-nums focus:outline-none focus:ring-1 focus:ring-sky-500"
                    />
                    <span className="text-[11px] font-bold text-stone-500">mm</span>
                  </div>
                </div>
                <input
                  type="range"
                  min={35}
                  max={A4_PRINTABLE_WIDTH_MM}
                  step={1}
                  value={cardWidthMm}
                  onChange={(e) => updateCardWidth(Number(e.target.value))}
                  className="w-full accent-sky-600 cursor-pointer"
                />
                <div className="flex justify-between text-[9.5px] text-stone-400 font-semibold tabular-nums">
                  <span>3,5 cm</span>
                  <span>11 cm</span>
                  <span>19 cm</span>
                </div>
              </div>

              {/* Slider for Fine-Tuning QR Barcode Size (mm) */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-stone-700">Lebar Gambar QR:</span>
                  <span className="font-extrabold text-sky-600 tabular-nums">
                    {effectiveQrSizeMm} mm ({(effectiveQrSizeMm / 10).toFixed(1)} cm)
                  </span>
                </div>
                <input
                  type="range"
                  min={16}
                  max={maxQrSizeMm}
                  step={1}
                  value={effectiveQrSizeMm}
                  onChange={(e) => {
                    setQrSizeMm(Number(e.target.value));
                    setSizePreset('custom');
                  }}
                  className="w-full accent-sky-600 cursor-pointer"
                />
              </div>

              {/* Quick columns selector (sets matching width automatically) */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-stone-700">Atur Cepat per Baris:</span>
                  <span className="font-extrabold text-sky-600 tabular-nums">{cardsPerRowA4} Kolom</span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {[1, 2, 3, 4].map((col) => (
                    <button
                      key={col}
                      type="button"
                      onClick={() => applyColumnWidth(col)}
                      className={`py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                        cardsPerRowA4 === col
                          ? 'bg-sky-600 text-white border-sky-600'
                          : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                      }`}
                    >
                      {col} Kolom
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* 2. TEMA WARNA BORDER KARTU */}
            <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-2xs space-y-2.5">
              <span className="text-xs font-black uppercase tracking-wider text-stone-800 flex items-center space-x-1.5">
                <Palette className="w-4 h-4 text-sky-600" />
                <span>Warna Garis Border Kartu</span>
              </span>

              <div className="grid grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() => setCardTheme('sky')}
                  className={`p-2 rounded-xl text-center border transition-all cursor-pointer ${
                    cardTheme === 'sky' ? 'border-sky-500 bg-sky-50 ring-2 ring-sky-400/30 font-extrabold text-sky-950' : 'border-stone-200 text-stone-700'
                  }`}
                >
                  <div className="w-4 h-4 rounded-full bg-sky-500 mx-auto mb-1" />
                  <span className="text-[10px] block">Biru RT</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCardTheme('emerald')}
                  className={`p-2 rounded-xl text-center border transition-all cursor-pointer ${
                    cardTheme === 'emerald' ? 'border-emerald-500 bg-emerald-50 ring-2 ring-emerald-400/30 font-extrabold text-emerald-950' : 'border-stone-200 text-stone-700'
                  }`}
                >
                  <div className="w-4 h-4 rounded-full bg-emerald-500 mx-auto mb-1" />
                  <span className="text-[10px] block">Hijau</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCardTheme('slate')}
                  className={`p-2 rounded-xl text-center border transition-all cursor-pointer ${
                    cardTheme === 'slate' ? 'border-slate-700 bg-slate-50 ring-2 ring-slate-400/30 font-extrabold text-slate-950' : 'border-stone-200 text-stone-700'
                  }`}
                >
                  <div className="w-4 h-4 rounded-full bg-slate-700 mx-auto mb-1" />
                  <span className="text-[10px] block">Gelap</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCardTheme('bw')}
                  className={`p-2 rounded-xl text-center border transition-all cursor-pointer ${
                    cardTheme === 'bw' ? 'border-black bg-stone-100 ring-2 ring-black/20 font-extrabold text-black' : 'border-stone-200 text-stone-700'
                  }`}
                >
                  <div className="w-4 h-4 rounded-full bg-black mx-auto mb-1" />
                  <span className="text-[10px] block">Hitam Putih</span>
                </button>
              </div>
            </div>

            {/* 3. ELEMEN INFORMASI KARTU */}
            <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-2xs space-y-2.5">
              <span className="text-xs font-black uppercase tracking-wider text-stone-800 flex items-center space-x-1.5">
                <Layers className="w-4 h-4 text-sky-600" />
                <span>Opsi Tampilan Informasi</span>
              </span>

              <div className="space-y-1.5">
                <label className="flex items-center justify-between p-2 rounded-xl hover:bg-stone-50 cursor-pointer border border-transparent hover:border-stone-200">
                  <span className="text-xs font-bold text-stone-700">Tampilkan Kop RT & Judul</span>
                  <input
                    type="checkbox"
                    checked={showKop}
                    onChange={(e) => setShowKop(e.target.checked)}
                    className="w-4 h-4 accent-sky-600 cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between p-2 rounded-xl hover:bg-stone-50 cursor-pointer border border-transparent hover:border-stone-200">
                  <span className="text-xs font-bold text-stone-700">Tampilkan Nama Kepala Keluarga</span>
                  <input
                    type="checkbox"
                    checked={showNamaWarga}
                    onChange={(e) => setShowNamaWarga(e.target.checked)}
                    className="w-4 h-4 accent-sky-600 cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between p-2 rounded-xl hover:bg-stone-50 cursor-pointer border border-transparent hover:border-stone-200">
                  <span className="text-xs font-bold text-stone-700">Tampilkan Alamat / Blok Rumah</span>
                  <input
                    type="checkbox"
                    checked={showAlamat}
                    onChange={(e) => setShowAlamat(e.target.checked)}
                    className="w-4 h-4 accent-sky-600 cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between p-2 rounded-xl hover:bg-stone-50 cursor-pointer border border-transparent hover:border-stone-200">
                  <span className="text-xs font-bold text-stone-700 flex items-center space-x-1.5">
                    <Scissors className="w-3.5 h-3.5 text-stone-500" />
                    <span>Garis Panduan Gunting / Potong</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={showCutLines}
                    onChange={(e) => setShowCutLines(e.target.checked)}
                    className="w-4 h-4 accent-sky-600 cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between p-2 rounded-xl hover:bg-stone-50 cursor-pointer border border-transparent hover:border-stone-200">
                  <span className="text-xs font-bold text-stone-700">Petunjuk Penempelan Kotak</span>
                  <input
                    type="checkbox"
                    checked={showInstruction}
                    onChange={(e) => setShowInstruction(e.target.checked)}
                    className="w-4 h-4 accent-sky-600 cursor-pointer"
                  />
                </label>
              </div>
            </div>

            {/* 4. PILIH WARGA TERTENTU (FILTER CHECKBOX) */}
            <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black uppercase tracking-wider text-stone-800">
                  Pilih Rumah ({targetWargaList.length} dari {wargaList.length})
                </span>
                <div className="flex items-center space-x-2 text-[11px]">
                  <button
                    type="button"
                    onClick={handleSelectAll}
                    className="text-sky-600 hover:text-sky-800 font-extrabold cursor-pointer"
                  >
                    Semua
                  </button>
                  <span className="text-stone-300">|</span>
                  <button
                    type="button"
                    onClick={handleDeselectAll}
                    className="text-stone-500 hover:text-stone-700 font-bold cursor-pointer"
                  >
                    Batal
                  </button>
                </div>
              </div>

              {/* Search bar */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nomor rumah / nama..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-stone-50 border border-stone-200 text-xs text-stone-800 focus:outline-none focus:ring-1 focus:ring-sky-500"
                />
              </div>

              {/* Checkbox list */}
              <div className="max-h-40 overflow-y-auto space-y-1 pr-1 border border-stone-100 rounded-xl p-1.5 bg-stone-50/50">
                {filteredWarga.map((w) => {
                  const isChecked = selectedWargaIds.includes(w.id);
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => toggleSelectWarga(w.id)}
                      className={`w-full flex items-center justify-between p-1.5 rounded-lg text-left text-xs transition-colors cursor-pointer ${
                        isChecked ? 'bg-sky-100/60 text-sky-950 font-bold' : 'hover:bg-stone-100 text-stone-600'
                      }`}
                    >
                      <span className="truncate">
                        No. {w.nomorRumah} - {w.nama}
                      </span>
                      {isChecked ? (
                        <CheckSquare className="w-4 h-4 text-sky-600 shrink-0 ml-1" />
                      ) : (
                        <Square className="w-4 h-4 text-stone-300 shrink-0 ml-1" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

          </div>

          {/* RIGHT COLUMN: LIVE PRINTABLE A4 PREVIEW */}
          <div className="lg:col-span-8 space-y-3">
            <div className="flex items-center justify-between print:hidden">
              <span className="text-xs font-black uppercase tracking-wider text-stone-600 flex items-center space-x-1.5">
                <Eye className="w-4 h-4 text-sky-600" />
                <span>Pratinjau Lembar Siap Cetak (A4)</span>
              </span>
              <span className="text-[11px] text-stone-500">
                Total {targetWargaList.length} kartu siap cetak
              </span>
            </div>

            {/* A4 CANVAS WRAPPER */}
            <div className="bg-white p-4 sm:p-5 rounded-3xl border border-stone-200 shadow-sm print:p-0 print:border-none print:shadow-none min-h-[260px] print:min-h-0">
              
              {targetWargaList.length === 0 ? (
                <div className="py-16 text-center space-y-2 text-stone-400">
                  <QrCode className="w-12 h-12 mx-auto text-stone-300" />
                  <p className="font-bold text-sm">Tidak ada warga yang dipilih.</p>
                  <p className="text-xs">Silakan pilih warga pada menu di sebelah kiri.</p>
                </div>
              ) : (
                <div className="flex flex-wrap justify-center items-start gap-2.5 print:gap-[3mm]">
                  {targetWargaList.map((w) => (
                    <div
                      key={w.id}
                      style={{
                        width: `min(100%, ${cardWidthMm}mm)`,
                      }}
                      data-card-width-mm={cardWidthMm}
                      className={`qr-print-card relative bg-white rounded-xl border-2 text-center p-2 print:p-[2.2mm] shadow-2xs transition-all flex flex-col items-center gap-1 break-inside-avoid ${
                        themeBorderClasses[cardTheme]
                      } ${showCutLines ? 'border-dashed' : 'border-solid'}`}
                    >
                      {/* Optional Cut Line Indicator */}
                      {showCutLines && (
                        <div className="absolute -top-2 right-1.5 bg-white px-1 text-[7.5px] text-stone-400 flex items-center space-x-0.5 print:hidden">
                          <Scissors className="w-2.5 h-2.5" />
                          <span>Potong</span>
                        </div>
                      )}

                      {/* Header Kop */}
                      {showKop && (
                        <div className="w-full border-b border-stone-200 pb-1">
                          <span
                            className={`text-[8.5px] font-black uppercase tracking-wider block leading-tight ${
                              cardTheme === 'sky'
                                ? 'text-sky-800'
                                : cardTheme === 'emerald'
                                ? 'text-emerald-800'
                                : 'text-stone-900'
                            }`}
                          >
                            JIMPITAN {settings.namaRt} / {settings.namaRw}
                          </span>
                          <span className="text-[7px] font-bold text-stone-400 uppercase block leading-none mt-0.5">
                            {customSubtitle || 'DESA PLIKEN, KEMBARAN'}
                          </span>
                        </div>
                      )}

                      {/* QR Barcode Image (tight, no vertical stretch) */}
                      <div className="w-full flex items-center justify-center">
                        <div
                          className="bg-white p-1 rounded-lg border border-stone-200 flex items-center justify-center max-w-full"
                          style={{
                            width: `min(100%, ${effectiveQrSizeMm + 2}mm)`,
                          }}
                        >
                          {qrDataMap[w.id] ? (
                            <img
                              src={qrDataMap[w.id]}
                              alt={`QR No. ${w.nomorRumah}`}
                              className="w-full aspect-square object-contain block"
                              style={{ maxWidth: `${effectiveQrSizeMm}mm` }}
                            />
                          ) : (
                            <div
                              className="w-full aspect-square bg-stone-100 animate-pulse rounded"
                              style={{ maxWidth: `${effectiveQrSizeMm}mm` }}
                            />
                          )}
                        </div>
                      </div>

                      {/* Resident Info (tightly hugging barcode, zero bottom blank gap) */}
                      <div className="w-full space-y-0.5 leading-tight">
                        <div
                          className={`font-black text-stone-900 tracking-tight leading-none ${
                            cardWidthMm >= 90 ? 'text-xl' : cardWidthMm >= 55 ? 'text-base' : 'text-sm'
                          }`}
                        >
                          NO. {w.nomorRumah}
                        </div>
                        {showNamaWarga && (
                          <p
                            className={`font-bold text-stone-800 truncate leading-tight ${
                              cardWidthMm >= 90 ? 'text-xs' : 'text-[10.5px]'
                            }`}
                          >
                            {w.nama}
                          </p>
                        )}
                        {showAlamat && (w.alamat || w.blok) && (
                          <p className="text-[9px] text-stone-500 truncate leading-tight">
                            {w.alamat || w.blok}
                          </p>
                        )}
                      </div>

                      {/* Footer Note */}
                      {showInstruction && (
                        <div className="w-full text-[7px] text-stone-400 pt-1 border-t border-stone-100 italic leading-tight">
                          Tempelkan di kotak jimpitan depan rumah
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

            </div>
          </div>

        </div>

        {/* FOOTER ACTION BAR (Non-printable) */}
        <div className="p-4 bg-stone-50 border-t border-stone-200 flex items-center justify-between print:hidden flex-shrink-0">
          <p className="text-xs text-stone-500 hidden sm:block">
            Format Dokumen: <strong>Kertas A4 Potrait</strong> • {targetWargaList.length} Kartu Terpilih
          </p>

          <div className="flex items-center space-x-2 w-full sm:w-auto justify-end">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white border border-stone-300 text-stone-700 text-xs font-bold hover:bg-stone-100 transition-colors cursor-pointer"
            >
              Tutup
            </button>
            <button
              onClick={handleDownloadPdf}
              disabled={isGeneratingPdf || targetWargaList.length === 0}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold flex items-center space-x-1.5 shadow-xs transition-colors cursor-pointer disabled:opacity-50"
              title="Unduh File PDF Format A4 Siap Cetak"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isGeneratingPdf ? 'Menyusun PDF...' : 'Unduh PDF Siap Cetak'}</span>
            </button>
            <button
              onClick={handlePrint}
              disabled={targetWargaList.length === 0}
              className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-extrabold flex items-center space-x-1.5 shadow-xs transition-colors cursor-pointer disabled:opacity-50"
              title="Cetak Langsung ke Printer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak Sekarang (Print)</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalContent, document.body);
  }

  return modalContent;
};
