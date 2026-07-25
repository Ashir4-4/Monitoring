import React, { useState, useEffect, useRef } from 'react';
import * as XLSX from 'xlsx';
import { motion, AnimatePresence } from 'motion/react';
import { InventoryItem } from '../types';
import { 
  FileSpreadsheet, 
  Upload, 
  CheckCircle2, 
  Trash2, 
  Search, 
  Database, 
  Plus, 
  Layers, 
  RefreshCw,
  Table,
  HelpCircle,
  Eye,
  AlertCircle
} from 'lucide-react';

interface InventoryManagerProps {
  onInventoryUpdate: () => void;
  onLogAdd: (log: string) => void;
}

export default function InventoryManager({ onInventoryUpdate, onLogAdd }: InventoryManagerProps) {
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadStats, setUploadStats] = useState<{ added: number; total: number } | null>(null);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Load inventory on mount — server is the source of truth so it survives
  // refreshes, different browsers, and Railway redeploys. localStorage is only
  // used as an offline fallback/cache if the server request fails.
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/inventory');
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.inventory) && data.inventory.length > 0) {
            setInventory(data.inventory);
            localStorage.setItem('rig_inventory_db', JSON.stringify(data.inventory));
            return;
          }
        }
      } catch (e) {
        // Server unreachable — fall through to local cache below
      }

      const savedInv = localStorage.getItem('rig_inventory_db');
      if (savedInv) {
        try {
          const parsed = JSON.parse(savedInv);
          setInventory(parsed);
          // Push the locally-cached copy up to the server so it becomes the
          // shared, persistent source of truth going forward.
          if (Array.isArray(parsed) && parsed.length > 0) {
            fetch('/api/inventory', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ inventory: parsed })
            }).catch(() => {});
          }
        } catch (e) {
          setInventory([]);
        }
      }
    })();
  }, []);

  // Save and notify helpers
  const saveInventory = (newInv: InventoryItem[]) => {
    setInventory(newInv);
    localStorage.setItem('rig_inventory_db', JSON.stringify(newInv));
    fetch('/api/inventory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ inventory: newInv })
    }).catch((e) => {
      console.warn('Failed to sync inventory to server:', e);
    });
    onInventoryUpdate();
  };

  // Helper to load drilling/rig parts demo database
  const handleLoadDemoInventory = () => {
    const demoItems: InventoryItem[] = [
      { code: 'DS-5IP-XH', name: 'لوله حفاری ۵ اینچ رده S-135 مجهز به محافظ رزوه', unit: 'شاخه', techSpec: '5" Drill Pipe, Grade S-135, Range 2' },
      { code: 'PDC-85-M33', name: 'مته حفاری PDC سایز 8.5 اینچ مدل Matrix Body 5-Blades', unit: 'عدد', techSpec: '8-1/2" PDC Drill Bit, 5 Blades, 13mm Cutters' },
      { code: 'CSG-958-K55', name: 'لوله جداری (Casing) 9-5/8 اینچ وزن 40 پوند گری K55 رزوه Buttress', unit: 'شاخه', techSpec: '9-5/8" Casing, 40 lb/ft, K55, BTC' },
      { code: 'VLV-GT-5K', name: 'شیر دروازه‌ای فشار قوی 2-1/16 اینچ فشار کارکرد 5000 PSI', unit: 'عدد', techSpec: 'Gate Valve, 2-1/16" 5000 PSI, Flanged, EE Trim' },
      { code: 'BEN-SG-WY', name: 'مواد شیمیایی گل حفاری بنتونیت سوپرژل وایومینگ اصلی', unit: 'کیسه', techSpec: 'Wyoming Bentonite Supergel, API 13A Section 9' },
      { code: 'DP-HW-5', name: 'لوله حفاری سنگین (Heavy Weight Drill Pipe) سایز 5 اینچ', unit: 'شاخه', techSpec: '5" HWDP, Integral, NC50 Connection' },
      { code: 'O-RING-KIT', name: 'کیت اورینگ سیلیکونی ضد اسید دکل حفاری (O-Ring Service Kit)', unit: 'دستگاه', techSpec: 'High Temp Silicone O-Ring Kit, Shore 80A' },
      { code: 'MUD-PUMP-LNR', name: 'لاینر پمپ گل حفاری سایز 6-1/2 اینچ کروم بالا', unit: 'عدد', techSpec: '6-1/2" Mud Pump Liner, High Chrome Sleeve' },
      { code: 'XT-TOOL-65', name: 'آچار چرخشی گشتاور بالا درون‌چاهی سایز 6.5 اینچ', unit: 'عدد', techSpec: '6-1/2" High Torque Jar, API Specs' },
      { code: 'POL-CAUSTIC', name: 'کاستیک سودا (سود سوزآور) خلوص ۹۹ درصد گرید صنعتی', unit: 'بشکه', techSpec: 'Caustic Soda (Sodium Hydroxide) 99%, Mud Additive' }
    ];

    saveInventory(demoItems);
    onLogAdd('INVENTORY: Loaded 10 advanced engineering catalog items for testing.');
    alert('بانک اطلاعات فرضی قطعات دکل (۱۰ آیتم کاتالوگ مهندسی کالا) با موفقیت در حافظه بارگذاری شد. اکنون می‌توانید در فرم درخواست کالا، با تایپ پارت‌نامبر یا کدهای نمونه فوق (مثلا PDC-85-M33) اطلاعات را بازیابی کنید!');
  };

  // Smart matching logic for excel headers
  const matchColumns = (headers: string[]) => {
    let codeKey = '';
    let nameKey = '';
    let unitKey = '';
    let techSpecKey = '';
    let quantityKey = '';

    const lowerHeaders = headers.map(h => String(h).toLowerCase().trim());

    for (let i = 0; i < headers.length; i++) {
      const h = headers[i];
      const hL = lowerHeaders[i];

      // Match Code
      if (!codeKey && (
        hL.includes('کد') || 
        hL.includes('کد کالا') || 
        hL.includes('پارت') || 
        hL.includes('part') || 
        hL.includes('code') || 
        hL.includes('p/n') || 
        hL.includes('pn') || 
        hL.includes('شماره فنی') || 
        hL.includes('شناسه') || 
        hL.includes('item_no') || 
        hL.includes('sku')
      )) {
        if (!hL.includes('گروه') && !hL.includes('دسته') && !hL.includes('حساب')) {
          codeKey = h;
        }
      }

      // Match Name / Description
      if (!nameKey && (
        hL.includes('شرح') || 
        hL.includes('نام') || 
        hL.includes('عنوان') || 
        hL.includes('desc') || 
        hL.includes('name') || 
        hL.includes('title') || 
        hL.includes('توصیف') || 
        hL.includes('کالا') || 
        hL.includes('تجهیز') || 
        hL.includes('اقلام')
      )) {
        if (!hL.includes('کد')) {
          nameKey = h;
        }
      }

      // Match Unit
      if (!unitKey && (
        hL.includes('واحد') || 
        hL.includes('سنجش') || 
        hL.includes('شمارش') || 
        hL.includes('unit') || 
        hL.includes('متریک') || 
        hL.includes('مقیاس')
      )) {
        unitKey = h;
      }

      // Match Technical Specs / Part details
      if (!techSpecKey && (
        hL.includes('مشخصات') || 
        hL.includes('سایز') || 
        hL.includes('ابعاد') || 
        hL.includes('فنی') || 
        hL.includes('spec') || 
        hL.includes('size') || 
        hL.includes('tech') || 
        hL.includes('مدل') || 
        hL.includes('ویژگی')
      )) {
        techSpecKey = h;
      }

      // Match current stock quantity on hand
      if (!quantityKey && (
        hL.includes('موجودی') ||
        hL.includes('مانده') ||
        hL.includes('تعداد موجود') ||
        hL.includes('stock') ||
        hL.includes('qty') ||
        hL.includes('quantity') ||
        hL.includes('on hand') ||
        hL.includes('inventory')
      )) {
        quantityKey = h;
      }
    }

    // Fallbacks if some properties are still empty
    if (!codeKey && headers.length > 0) codeKey = headers[0];
    if (!nameKey) {
      if (headers.length > 1 && headers[1] !== codeKey) nameKey = headers[1];
      else if (headers.length > 0) nameKey = headers[0];
    }
    if (!unitKey) {
      const possibleUnit = headers.find(h => h !== codeKey && h !== nameKey);
      unitKey = possibleUnit || 'واحد';
    }

    return { codeKey, nameKey, unitKey, techSpecKey, quantityKey };
  };

  // Handle Excel/CSV file upload
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>, appendMode: boolean) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsUploading(true);
    setUploadStats(null);
    onLogAdd(`INVENTORY: Uploading ${files.length} Excel inventory documents...`);

    let processedItems: InventoryItem[] = [];
    let fileCount = files.length;
    let completedCount = 0;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const reader = new FileReader();

      reader.onload = (evt) => {
        try {
          const data = evt.target?.result;
          if (!data) return;

          const workbook = XLSX.read(data, { type: 'array' });
          const firstSheetName = workbook.SheetNames[0];
          const worksheet = workbook.Sheets[firstSheetName];
          const jsonData = XLSX.utils.sheet_to_json(worksheet, { defval: '' }) as any[];

          if (jsonData.length === 0) {
            onLogAdd(`WARN: Excel file ${file.name} appeared to be empty.`);
            checkCompletion();
            return;
          }

          // Smart map headers based on keys in the first row
          const headers = Object.keys(jsonData[0]);
          const mapping = matchColumns(headers);

          onLogAdd(`MAPPING: File [${file.name}] mapped: Code->"${mapping.codeKey}", Name->"${mapping.nameKey}", Unit->"${mapping.unitKey}"${mapping.quantityKey ? `, Quantity->"${mapping.quantityKey}"` : ''}`);

          const fileItems: InventoryItem[] = jsonData.map((row, idx) => {
            const rawCode = String(row[mapping.codeKey] || '').trim();
            // Fallback unique code if blank
            const code = rawCode || `PN-AUTO-${Math.floor(1000 + Math.random() * 9000)}-${idx}`;
            
            const rawName = String(row[mapping.nameKey] || '').trim();
            const name = rawName || 'کالای بدون شرح مهندسی';

            const rawUnit = String(row[mapping.unitKey] || 'عدد').trim();
            // Clean common units
            let unit = rawUnit;
            if (unit.includes('عدد') || unit.toLowerCase() === 'pcs' || unit.toLowerCase() === 'pc') unit = 'عدد';
            else if (unit.includes('شاخه') || unit.toLowerCase() === 'joint' || unit.toLowerCase() === 'jnt') unit = 'شاخه';
            else if (unit.includes('کیسه') || unit.toLowerCase() === 'bag') unit = 'کیسه';
            else if (unit.includes('بشکه') || unit.toLowerCase() === 'drum') unit = 'بشکه';

            const techSpec = mapping.techSpecKey ? String(row[mapping.techSpecKey] || '').trim() : undefined;

            let quantity: number | undefined = undefined;
            if (mapping.quantityKey) {
              const rawQty = row[mapping.quantityKey];
              const parsedQty = typeof rawQty === 'number' ? rawQty : parseFloat(String(rawQty).replace(/[^\d.-]/g, ''));
              if (!isNaN(parsedQty)) quantity = parsedQty;
            }

            return { code, name, unit, techSpec, quantity };
          });

          processedItems = [...processedItems, ...fileItems];
        } catch (err: any) {
          onLogAdd(`ERROR: Failed parsing ${file.name}. Details: ${err.message || err}`);
        }

        checkCompletion();
      };

      reader.readAsArrayBuffer(file);

      function checkCompletion() {
        completedCount++;
        if (completedCount === fileCount) {
          finishUpload();
        }
      }
    }

    const finishUpload = () => {
      if (processedItems.length === 0) {
        alert('هیچ دیتای معتبری از اسناد اکسل استخراج نشد.');
        setIsUploading(false);
        return;
      }

      // Filter duplicates by item code, keeping the newest loaded
      const uniqueNewItemsMap = new Map<string, InventoryItem>();
      processedItems.forEach(item => {
        uniqueNewItemsMap.set(item.code, item);
      });

      const uniqueNewItems = Array.from(uniqueNewItemsMap.values());
      let finalInventory: InventoryItem[] = [];

      if (appendMode) {
        // Merge with existing
        const existingMap = new Map<string, InventoryItem>();
        inventory.forEach(item => existingMap.set(item.code, item));
        
        // Overwrite or append new
        uniqueNewItems.forEach(item => {
          existingMap.set(item.code, item);
        });
        
        finalInventory = Array.from(existingMap.values());
        setUploadStats({ added: uniqueNewItems.length, total: finalInventory.length });
        onLogAdd(`SUCCESS: Merged ${uniqueNewItems.length} new records. New Database Total: ${finalInventory.length}`);
      } else {
        // Overwrite database
        finalInventory = uniqueNewItems;
        setUploadStats({ added: uniqueNewItems.length, total: uniqueNewItems.length });
        onLogAdd(`SUCCESS: Imported ${uniqueNewItems.length} records. Old records replaced.`);
      }

      saveInventory(finalInventory);
      setIsUploading(false);

      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    };
  };

  const handleClearInventory = () => {
    if (window.confirm('آیا مایلید تمام بانک اطلاعاتی کالاها و قطعات لود شده را پاک کنید؟ با این کار دیگر سیستم در فرم ثبت درخواست، اطلاعات را خودکار پر نمی‌کند.')) {
      saveInventory([]);
      setUploadStats(null);
      onLogAdd('INVENTORY: Cleared the rig items inventory reference database.');
    }
  };

  // Filter inventory list based on query for the preview modal
  const filteredInventory = inventory.filter(item => 
    item.code.toLowerCase().includes(searchQuery.toLowerCase()) ||
    item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (item.techSpec && item.techSpec.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  return (
    <div className="bg-[#141521]/80 backdrop-blur-md border border-white/10 p-6 rounded-2xl relative overflow-hidden shadow-2xl" id="inventory-manager-panel">
      {/* Top ambient color lines */}
      <div className="absolute top-0 left-0 w-full h-[2px] bg-gradient-to-r from-transparent via-neon-blue to-transparent opacity-50" />

      {/* Header section */}
      <div className="flex items-center justify-between mb-4 border-b border-white/10 pb-3">
        <div className="flex items-center gap-2">
          <Database className="w-4.5 h-4.5 text-neon-blue" />
          <h2 className="text-base font-bold text-white">بانک اطلاعات قطعات دکل (اکسل)</h2>
        </div>
        <span className="text-[10px] bg-neon-blue/15 text-neon-blue border border-neon-blue/30 px-2 py-0.5 rounded font-mono font-bold">
          {inventory.length.toLocaleString('fa-IR')} کالا
        </span>
      </div>

      <p className="text-[11px] text-gray-400 mb-4 leading-relaxed font-medium">
        فایل اکسل موجودی انبار دکل‌ها را لود کنید تا در هنگام صدور برگ تدارک متریال، صرفاً با زدن <strong className="text-white">کد کالا (یا پارت‌نامبر)</strong>، بقیه جزییات فنی نظیر شرح مهندسی، واحد سنجش و رده کالا به طور اتوماتیک بازیابی شوند!
      </p>

      {/* Core Actions / Upload drag zone */}
      <div className="space-y-4">
        
        {/* Upload buttons box */}
        <div className="grid grid-cols-2 gap-2">
          {/* Overwrite Input */}
          <button
            type="button"
            onClick={() => {
              if (fileInputRef.current) {
                fileInputRef.current.setAttribute('data-mode', 'replace');
                fileInputRef.current.click();
              }
            }}
            disabled={isUploading}
            className="bg-neon-blue/10 hover:bg-neon-blue/20 text-neon-blue border border-neon-blue/30 hover:border-neon-blue/60 p-2.5 rounded-xl font-bold text-[11px] flex flex-col items-center justify-center gap-1.5 transition-all h-20 disabled:opacity-40"
            title="فایل‌های انتخابی جایگزین بانک اطلاعات قبلی خواهند شد"
          >
            {isUploading ? (
              <RefreshCw className="w-5 h-5 animate-spin" />
            ) : (
              <Upload className="w-5 h-5" />
            )}
            <span>بارگذاری و جایگزینی فایل جدید</span>
          </button>

          {/* Append Input */}
          <button
            type="button"
            onClick={() => {
              if (fileInputRef.current) {
                fileInputRef.current.setAttribute('data-mode', 'append');
                fileInputRef.current.click();
              }
            }}
            disabled={isUploading || inventory.length === 0}
            className="bg-[#141521] border border-white/5 hover:border-white/15 text-gray-300 hover:text-white p-2.5 rounded-xl font-bold text-[11px] flex flex-col items-center justify-center gap-1.5 transition-all h-20 disabled:opacity-30 disabled:pointer-events-none"
            title="اقلام فایل جدید به لیست فعلی اضافه (ادغام) می‌شوند"
          >
            <Plus className="w-5 h-5 text-neon-green" />
            <span>افزودن و ادغام فایل اکسل کالا</span>
          </button>
        </div>

        {/* Hidden File Input */}
        <input
          type="file"
          ref={fileInputRef}
          onChange={(e) => {
            const mode = fileInputRef.current?.getAttribute('data-mode') || 'replace';
            handleFileUpload(e, mode === 'append');
          }}
          accept=".xlsx, .xls, .csv"
          multiple
          className="hidden"
        />

        {/* Info alerts/Statistics on success */}
        <AnimatePresence>
          {uploadStats && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="flex items-start gap-2 text-[10px] text-neon-green bg-neon-green/10 border border-neon-green/20 p-2.5 rounded-xl leading-relaxed"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold">عملیات موفقیت‌آمیز بود!</span>
                <p>تعداد {uploadStats.added.toLocaleString('fa-IR')} ردیف کالا پردازش گردید. اکنون در مجموع {uploadStats.total.toLocaleString('fa-IR')} قلم کالا در حافظه موجود است.</p>
              </div>
            </motion.div>
          )}

          {inventory.length === 0 && !isUploading && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="bg-yellow-500/5 border border-yellow-500/10 rounded-xl p-3 text-[10px] text-yellow-400/90 flex gap-2 leading-relaxed"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold">بانک اطلاعات خالی است!</span>
                <p>درحال حاضر هیچ کالایی لود نشده است. جهت بررسی سریع عملکرد، روی دکمه زیر کلیک کنید تا کاتالوگ دمو لود شود.</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Quick Demo Data trigger and view */}
        <div className="flex gap-2 justify-between items-center border-t border-white/5 pt-3 mt-1 text-[11px]">
          {inventory.length === 0 ? (
            <button
              type="button"
              onClick={handleLoadDemoInventory}
              className="text-neon-blue hover:text-white font-black hover:underline flex items-center gap-1 bg-neon-blue/10 px-3 py-1.5 rounded-lg border border-neon-blue/20 transition-all cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5 animate-pulse" />
              <span>بارگذاری رایگان بانک کاتالوگ فرضی کالا</span>
            </button>
          ) : (
            <>
              {/* Preview and Search triggers */}
              <button
                type="button"
                onClick={() => setShowPreviewModal(true)}
                className="text-gray-400 hover:text-white font-bold flex items-center gap-1 py-1 px-2.5 rounded-lg bg-white/5 border border-white/5 transition-all"
              >
                <Eye className="w-3.5 h-3.5 text-neon-blue" />
                <span>مشاهده و جستجوی کالاها ({inventory.length})</span>
              </button>

              <button
                type="button"
                onClick={handleClearInventory}
                className="text-gray-500 hover:text-neon-pink font-bold flex items-center gap-1 py-1 px-2.5 rounded-lg hover:bg-neon-pink/10 transition-all"
                title="پاکسازی دیتابیس کالا"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>پاکسازی بانک کالا</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Full Screen / Dialog preview database of loaded items */}
      <AnimatePresence>
        {showPreviewModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto" id="inventory-preview-modal-backdrop">
            {/* Dark blur background */}
            <div className="absolute inset-0 bg-black/80 backdrop-blur-md" onClick={() => setShowPreviewModal(false)} />

            {/* Modal Body */}
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-[#11121d] border border-white/10 rounded-2xl w-full max-w-3xl overflow-hidden shadow-2xl relative z-10 flex flex-col h-[80vh]"
              id="inventory-preview-modal"
            >
              {/* Header */}
              <div className="px-6 py-4 bg-[#161726] border-b border-white/5 flex justify-between items-center">
                <div className="flex items-center gap-2">
                  <Table className="w-5 h-5 text-neon-blue" />
                  <h3 className="text-base font-black text-white">بانک اطلاعات کالاها و قطعات ذخیره شده در حافظه</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPreviewModal(false)}
                  className="p-1 rounded-lg hover:bg-white/5 text-gray-400 hover:text-white transition-all text-xs font-black"
                >
                  بستن
                </button>
              </div>

              {/* Toolbar search bar */}
              <div className="p-4 bg-[#141521]/40 border-b border-white/5 flex gap-4">
                <div className="relative flex-1">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="جستجو در بین قطعات انبار شده (بر اساس شرح کالا، کد یا پارت نامبر)..."
                    className="w-full bg-gray-950/70 border border-white/10 rounded-xl pr-10 pl-3 py-2 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-neon-blue"
                  />
                  <Search className="w-4 h-4 text-gray-500 absolute right-3.5 top-1/2 -translate-y-1/2" />
                </div>
                <div className="text-xs text-gray-400 flex items-center shrink-0">
                  یافت شده: <strong className="text-white font-mono font-bold mx-1">{filteredInventory.length}</strong> از {inventory.length}
                </div>
              </div>

              {/* Items scroll list */}
              <div className="flex-1 overflow-y-auto p-4 space-y-2">
                {filteredInventory.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-gray-500 gap-2">
                    <Search className="w-10 h-10 text-gray-650" />
                    <p className="text-xs font-bold">هیچ کالایی با عبارت جستجو شده مطابقت ندارد.</p>
                  </div>
                ) : (
                  filteredInventory.map((item, idx) => (
                    <div 
                      key={`${item.code}-${idx}`} 
                      className="bg-gray-950/40 border border-white/5 p-3 rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-2.5 hover:border-white/15 transition-all"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-black text-white">{item.name}</span>
                        </div>
                        {item.techSpec && (
                          <p className="text-[10px] text-gray-500 font-medium font-sans">مشخصات فنی: {item.techSpec}</p>
                        )}
                      </div>

                      <div className="flex items-center justify-between md:justify-end gap-4 border-t md:border-t-0 border-white/5 pt-2 md:pt-0">
                        <div className="flex flex-col gap-0.5">
                          <span className="text-[9px] text-gray-500 font-bold">کد کالا (پارت نامبر):</span>
                          <code className="text-[11px] font-bold text-neon-purple font-mono tracking-wide">{item.code}</code>
                        </div>

                        <div className="flex flex-col gap-0.5 text-left md:text-right">
                          <span className="text-[9px] text-gray-500 font-bold">واحد شمارش:</span>
                          <span className="text-[11px] font-black text-gray-300">{item.unit}</span>
                        </div>

                        {typeof item.quantity === 'number' && (
                          <div className="flex flex-col gap-0.5 text-left md:text-right">
                            <span className="text-[9px] text-gray-500 font-bold">موجودی فعلی:</span>
                            <span className={`text-[11px] font-black ${item.quantity <= 0 ? 'text-neon-pink' : 'text-neon-green'}`}>
                              {item.quantity}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
