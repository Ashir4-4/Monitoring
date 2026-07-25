import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { MaterialRequest, MaterialItem, RequestStatus, RequestPriority, InventoryItem } from '../types';
import { X, Plus, Trash2, Save, HelpCircle, Check, Sparkles, User, Database, ShieldAlert, UploadCloud, Loader2, FileImage } from 'lucide-react';

interface RequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (request: MaterialRequest) => void;
  editingRequest: MaterialRequest | null;
}

const WAREHOUSES = [
  'یارد اهواز - انبار مرکزی کالا',
  'یارد اهواز - انبار لوله‌ها و تجهیزات جداری',
  'یارد اهواز - کارگاه تخصصی ابزار درون‌چاهی',
  'یارد اهواز - انبار مواد شیمیایی و سیمان'
];

const UNITS = [
  'عدد',
  'شاخه',
  'کیسه',
  'بشکه',
  'کیلوگرم',
  'تن',
  'دستگاه'
];

function getJalaliDate(dateInput?: Date) {
  const d = dateInput || new Date();
  const gy = d.getFullYear();
  const gm = d.getMonth() + 1;
  const gd = d.getDate();

  const g_d_m = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 335];
  let jy = (gy <= 1600) ? 0 : gy - 1600;
  let jm = 0;
  let jd = 0;

  let gDayNo = 365 * jy + Math.floor((jy + 3) / 4) - Math.floor((jy + 99) / 100) + Math.floor((jy + 399) / 400);
  for (let i = 0; i < 12; ++i) {
    if (i + 1 === gm) {
      gDayNo += g_d_m[i] + gd;
      break;
    }
  }

  let jDayNo = gDayNo - 79;
  const j_np = Math.floor(jDayNo / 12053);
  jDayNo %= 12053;

  jy = 979 + 33 * j_np + 4 * Math.floor(jDayNo / 1461);
  jDayNo %= 1461;

  if (jDayNo >= 366) {
    jy += Math.floor((jDayNo - 1) / 365);
    jDayNo = (jDayNo - 1) % 365;
  }

  for (let i = 0; i < 11 && jDayNo >= [31, 31, 31, 31, 31, 31, 30, 30, 30, 30, 30, 29][i]; ++i) {
    jDayNo -= [31, 31, 31, 31, 31, 31, 30, 30, 30, 30, 30, 29][i];
    jm = i + 1;
  }
  jm += 1;
  jd = jDayNo + 1;

  const yy = String(jy % 100).padStart(2, '0');
  const mm = String(jm).padStart(2, '0');
  const dd = String(jd).padStart(2, '0');
  
  return {
    jy,
    jm,
    jd,
    yy,
    mm,
    dd,
    full: `${jy}/${mm}/${dd}`,
    short: `${yy}${mm}${dd}`
  };
}

export default function RequestModal({
  isOpen,
  onClose,
  onSave,
  editingRequest
}: RequestModalProps) {
  const [reqNo, setReqNo] = useState('');
  const [poNo, setPoNo] = useState('');
  const [date, setDate] = useState('');
  const [notes, setNotes] = useState('');
  const [operatorName, setOperatorName] = useState('');
  const [warehouse, setWarehouse] = useState(WAREHOUSES[0]);
  const [priority, setPriority] = useState<RequestPriority>('normal');
  const [items, setItems] = useState<MaterialItem[]>([]);
  const [status, setStatus] = useState<RequestStatus>('pending');
  const [autoCalculateStatus, setAutoCalculateStatus] = useState(true);
  
  // New logistics fields
  const [requestingUnit, setRequestingUnit] = useState('');
  const [seniorSupervisor, setSeniorSupervisor] = useState('');
  const [rigManager, setRigManager] = useState('');

  // Dynamic lists for dropdowns
  const [requestingUnitsList, setRequestingUnitsList] = useState<string[]>(() => {
    const saved = localStorage.getItem('custom_requesting_units');
    return saved ? JSON.parse(saved) : ['عملیات حفاری', 'خدمات فنی', 'ترابری حفاری', 'پشتیبانی و تدارکات'];
  });

  const [supervisorsList, setSupervisorsList] = useState<string[]>(() => {
    const saved = localStorage.getItem('custom_senior_supervisors');
    return saved ? JSON.parse(saved) : ['ناظر ارشد کارفرما', 'سرپرست مهندسی کالا', 'ناظر عملیات حفاری'];
  });

  const [rigManagersList, setRigManagersList] = useState<string[]>(() => {
    const saved = localStorage.getItem('custom_rig_managers');
    return saved ? JSON.parse(saved) : ['رئیس دستگاه حفاری ۷۳', 'رئیس دستگاه حفاری ۸۶', 'رئیس دستگاه حفاری ۴۰'];
  });

  // Toggles for management panels
  const [showManageRequestingUnits, setShowManageRequestingUnits] = useState(false);
  const [showManageSupervisors, setShowManageSupervisors] = useState(false);
  const [showManageRigManagers, setShowManageRigManagers] = useState(false);

  // New item inputs
  const [newRequestingUnit, setNewRequestingUnit] = useState('');
  const [newSupervisor, setNewSupervisor] = useState('');
  const [newRigManager, setNewRigManager] = useState('');

  // OCR Extraction State
  const [showAiExtractor, setShowAiExtractor] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractionError, setExtractionError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const handleImageExtract = async (file: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setExtractionError('لطفاً فقط فایل تصویری انتخاب کنید.');
      return;
    }

    setIsExtracting(true);
    setExtractionError(null);

    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = reader.result as string;
          const base64Data = result.split(',')[1];
          resolve(base64Data);
        };
        reader.onerror = (err) => reject(err);
        reader.readAsDataURL(file);
      });

      const response = await fetch('/api/extract-items', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          image: base64,
          mimeType: file.type,
        }),
      });

      const rawBody = await response.text();
      let data: any;
      try {
        data = rawBody ? JSON.parse(rawBody) : {};
      } catch {
        // Proxy timeouts etc. can return a plain-text body instead of JSON
        throw new Error('پاسخ سرور نامعتبر بود (احتمالاً به دلیل کندی پردازش). چند لحظه صبر کنید و دوباره تلاش کنید.');
      }

      if (!response.ok) {
        throw new Error(data.error || 'خطا در برقراری ارتباط با سرور پردازش اطلاعات.');
      }
      
      // Auto-set request number and date if extracted
      if (data) {
        if (data.reqNo) {
          const convertPersianToEnglish = (str: string): string => {
            return str.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
                      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));
          };
          const rawReqNo = String(data.reqNo).trim();
          const converted = convertPersianToEnglish(rawReqNo);
          
          // Look for any consecutive 5 digits in the string
          const fiveDigitsMatch = converted.match(/\d{5}/);
          if (fiveDigitsMatch) {
            setReqNo(fiveDigitsMatch[0]);
          } else {
            // Fallback: strip non-digits and try to take first 5
            const digits = converted.replace(/\D/g, '');
            if (digits.length >= 5) {
              setReqNo(digits.substring(0, 5));
            } else if (digits.length > 0) {
              setReqNo(digits);
            }
          }
        }
        if (data.date && data.date.trim()) {
          setDate(data.date.trim());
        }
        if (data.seniorSupervisor && data.seniorSupervisor.trim()) {
          const extractedSupervisor = data.seniorSupervisor.trim();
          setSeniorSupervisor(extractedSupervisor);
          if (!supervisorsList.includes(extractedSupervisor)) {
            const updatedSupervisors = [...supervisorsList, extractedSupervisor];
            setSupervisorsList(updatedSupervisors);
            localStorage.setItem('custom_senior_supervisors', JSON.stringify(updatedSupervisors));
          }
        }
        // Disabled auto-filling requestingUnit as per user request
      }

      if (data && Array.isArray(data.items)) {
        const extractedItems: MaterialItem[] = data.items.map((rawItem: any) => ({
          id: `item-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          name: rawItem.name || 'کالای بدون عنوان',
          partNumber: rawItem.partNumber || '',
          delivered: 0,
          requested: Math.max(1, Number(rawItem.requested) || 1),
          unit: rawItem.unit || 'عدد',
        }));

        if (extractedItems.length > 0) {
          const isSingleEmptyRow = 
            items.length === 1 && 
            !items[0].name.trim() && 
            !items[0].partNumber?.trim() && 
            items[0].delivered === 0;

          if (isSingleEmptyRow) {
            setItems(extractedItems);
          } else {
            setItems([...items, ...extractedItems]);
          }
          setShowAiExtractor(false);
        } else {
          setExtractionError('هیچ کالایی در تصویر شناسایی نشد. لطفاً از کیفیت و خوانا بودن تصویر اطمینان حاصل کنید.');
        }
      } else {
        throw new Error('ساختار داده پاسخ سرور نامعتبر است.');
      }
    } catch (err: any) {
      console.error(err);
      setExtractionError(err.message || 'خطا در پردازش تصویر.');
    } finally {
      setIsExtracting(false);
    }
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleImageExtract(e.dataTransfer.files[0]);
    }
  };

  const handleAddRequestingUnit = () => {
    if (!newRequestingUnit.trim()) return;
    if (requestingUnitsList.includes(newRequestingUnit.trim())) {
      alert('این واحد درخواست‌کننده در لیست وجود دارد.');
      return;
    }
    const updated = [...requestingUnitsList, newRequestingUnit.trim()];
    setRequestingUnitsList(updated);
    localStorage.setItem('custom_requesting_units', JSON.stringify(updated));
    setRequestingUnit(newRequestingUnit.trim()); // Auto-select newly added
    setNewRequestingUnit('');
  };

  const handleDeleteRequestingUnit = (name: string) => {
    const updated = requestingUnitsList.filter(item => item !== name);
    setRequestingUnitsList(updated);
    localStorage.setItem('custom_requesting_units', JSON.stringify(updated));
    if (requestingUnit === name) {
      setRequestingUnit(updated[0] || '');
    }
  };

  const handleAddSupervisor = () => {
    if (!newSupervisor.trim()) return;
    if (supervisorsList.includes(newSupervisor.trim())) {
      alert('این ناظر ارشد در لیست وجود دارد.');
      return;
    }
    const updated = [...supervisorsList, newSupervisor.trim()];
    setSupervisorsList(updated);
    localStorage.setItem('custom_senior_supervisors', JSON.stringify(updated));
    setSeniorSupervisor(newSupervisor.trim()); // Auto-select newly added
    setNewSupervisor('');
  };

  const handleDeleteSupervisor = (name: string) => {
    const updated = supervisorsList.filter(item => item !== name);
    setSupervisorsList(updated);
    localStorage.setItem('custom_senior_supervisors', JSON.stringify(updated));
    if (seniorSupervisor === name) {
      setSeniorSupervisor(updated[0] || '');
    }
  };

  const handleAddRigManager = () => {
    if (!newRigManager.trim()) return;
    if (rigManagersList.includes(newRigManager.trim())) {
      alert('این رئیس دستگاه در لیست وجود دارد.');
      return;
    }
    const updated = [...rigManagersList, newRigManager.trim()];
    setRigManagersList(updated);
    localStorage.setItem('custom_rig_managers', JSON.stringify(updated));
    setRigManager(newRigManager.trim()); // Auto-select newly added
    setNewRigManager('');
  };

  const handleDeleteRigManager = (name: string) => {
    const updated = rigManagersList.filter(item => item !== name);
    setRigManagersList(updated);
    localStorage.setItem('custom_rig_managers', JSON.stringify(updated));
    if (rigManager === name) {
      setRigManager(updated[0] || '');
    }
  };

  // Auto-complete Inventory States
  const [inventoryList, setInventoryList] = useState<InventoryItem[]>([]);
  const [activeSuggestionRowId, setActiveSuggestionRowId] = useState<string | null>(null);
  const [suggestionFilter, setSuggestionFilter] = useState('');

  // Load inventory from localStorage when modal opens
  useEffect(() => {
    if (isOpen) {
      const saved = localStorage.getItem('rig_inventory_db');
      if (saved) {
        try {
          setInventoryList(JSON.parse(saved));
        } catch (e) {
          setInventoryList([]);
        }
      }
    }
  }, [isOpen]);

  const handleSelectSuggestion = (itemId: string, selectedItem: InventoryItem) => {
    setItems(prevItems =>
      prevItems.map(item => {
        if (item.id === itemId) {
          return {
            ...item,
            partNumber: selectedItem.code,
            name: selectedItem.name,
            unit: selectedItem.unit || item.unit
          };
        }
        return item;
      })
    );
    setActiveSuggestionRowId(null);
    setSuggestionFilter('');
  };

  const filteredSuggestions = inventoryList.filter(invItem => {
    const term = suggestionFilter.toLowerCase().trim();
    if (!term) return false;
    return (
      invItem.code.toLowerCase().includes(term) ||
      invItem.name.toLowerCase().includes(term) ||
      (invItem.techSpec && invItem.techSpec.toLowerCase().includes(term))
    );
  }).slice(0, 5);


  // Load editing request data or set defaults
  useEffect(() => {
    if (isOpen) {
      const savedUnits = localStorage.getItem('custom_requesting_units');
      const loadedUnits = savedUnits ? JSON.parse(savedUnits) : ['عملیات حفاری', 'خدمات فنی', 'ترابری حفاری', 'پشتیبانی و تدارکات'];
      setRequestingUnitsList(loadedUnits);

      const savedSups = localStorage.getItem('custom_senior_supervisors');
      const loadedSups = savedSups ? JSON.parse(savedSups) : ['ناظر ارشد کارفرما', 'سرپرست مهندسی کالا', 'ناظر عملیات حفاری'];
      setSupervisorsList(loadedSups);

      const savedRigs = localStorage.getItem('custom_rig_managers');
      const loadedRigs = savedRigs ? JSON.parse(savedRigs) : ['رئیس دستگاه حفاری ۷۳', 'رئیس دستگاه حفاری ۸۶', 'رئیس دستگاه حفاری ۴۰'];
      setRigManagersList(loadedRigs);

      if (editingRequest) {
        setReqNo(editingRequest.reqNo);
        setPoNo(editingRequest.poNo);
        setDate(editingRequest.date);
        setNotes(editingRequest.notes || '');
        setOperatorName(editingRequest.operatorName || '');
        setWarehouse(editingRequest.warehouse || WAREHOUSES[0]);
        setPriority(editingRequest.priority || 'normal');
        setItems(editingRequest.items);
        setStatus(editingRequest.status);
        setAutoCalculateStatus(false); // keep status as it was, let user decide manually
        setRequestingUnit(editingRequest.requestingUnit || (loadedUnits[0] || ''));
        setSeniorSupervisor(editingRequest.seniorSupervisor || (loadedSups[0] || ''));
        setRigManager(editingRequest.rigManager || (loadedRigs[0] || ''));
      } else {
        // Set default values for a new request
        const shDate = getJalaliDate();
        
        setReqNo(String(Math.floor(10000 + Math.random() * 90000))); // Exactly 5-digit number
        setPoNo(''); // Initially empty, naturally doesn't have a purchase number yet
        setDate(shDate.full); // Today's Shamsi date
        setNotes('');
        setOperatorName('صادق محمدی'); // Default to Sadegh Mohammadi
        setWarehouse(WAREHOUSES[0]);
        setPriority('normal');
        setItems([
          { 
            id: `item-${Date.now()}-1`, 
            name: '', 
            partNumber: '', 
            delivered: 0, 
            requested: 5, 
            unit: 'عدد' 
          }
        ]);
        setStatus('pending');
        setAutoCalculateStatus(true);
        setRequestingUnit(loadedUnits[0] || 'عملیات حفاری');
        setSeniorSupervisor(loadedSups[0] || 'ناظر ارشد کارفرما');
        setRigManager(loadedRigs[0] || 'رئیس دستگاه حفاری');
      }
    }
  }, [editingRequest, isOpen]);

  // Recalculate status automatically if enabled
  useEffect(() => {
    if (!autoCalculateStatus || items.length === 0) return;

    let allCompleted = true;
    let allPending = true;

    items.forEach(item => {
      if (item.delivered < item.requested) {
        allCompleted = false;
      }
      if (item.delivered > 0) {
        allPending = false;
      }
    });

    if (allCompleted) {
      setStatus('completed');
    } else if (allPending) {
      setStatus('pending');
    } else {
      setStatus('partial');
    }
  }, [items, autoCalculateStatus]);

  if (!isOpen) return null;

  const handleAddItem = () => {
    const newItem: MaterialItem = {
      id: `item-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      name: '',
      partNumber: '',
      delivered: 0,
      requested: 1,
      unit: 'عدد'
    };
    setItems([...items, newItem]);
  };

  const handleRemoveItem = (id: string) => {
    if (items.length <= 1) {
      alert('حداقل وجود یک ردیف کالا در درخواست مانیتورینگ الزامی است.');
      return;
    }
    setItems(items.filter(item => item.id !== id));
  };

  const handleItemChange = (id: string, field: keyof MaterialItem, value: any) => {
    setItems(
      items.map(item => {
        if (item.id === id) {
          const updated = { ...item, [field]: value };
          
          // Number field sanitization
          if (field === 'requested') {
            updated.requested = Math.max(1, Number(value));
            if (updated.delivered > updated.requested) {
              updated.delivered = updated.requested;
            }
          }
          if (field === 'delivered') {
            updated.delivered = Math.max(0, Math.min(item.requested, Number(value)));
          }
          return updated;
        }
        return item;
      })
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    // Validation
    const reqNoRegex = /^\d{5}$/;
    if (!reqNoRegex.test(reqNo.trim())) {
      alert('شماره درخواست باید دقیقاً یک عدد ۵ رقمی باشد (مثلاً ۱۲۳۴۵).');
      return;
    }
    if (!date.trim()) {
      alert('لطفا تاریخ ثبتی درخواست را وارد کنید.');
      return;
    }
    if (!operatorName.trim()) {
      alert('لطفا نام مهندس مسئول/انباردار را وارد کنید.');
      return;
    }

    // Validate items
    const invalidItem = items.find(item => !item.name.trim());
    if (invalidItem) {
      alert('لطفا عنوان کالا را وارد کنید.');
      return;
    }

    const savedRequest: MaterialRequest = {
      id: editingRequest ? editingRequest.id : `req-${Date.now()}`,
      reqNo: reqNo.trim(),
      poNo: poNo.trim(),
      date: date.trim(),
      status,
      priority,
      warehouse,
      operatorName: operatorName.trim(),
      items,
      notes: notes.trim() || undefined,
      requestingUnit: requestingUnit.trim() || undefined,
      seniorSupervisor: seniorSupervisor.trim() || undefined,
      rigManager: rigManager.trim() || undefined,
      history: editingRequest ? editingRequest.history : [
        {
          id: `log-${Date.now()}`,
          timestamp: new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          action: 'ثبت اولین نسخه درخواست کالا',
          operator: operatorName.trim(),
          details: `درخواست با موفقیت در انبار ${warehouse} ایجاد شد.`
        }
      ]
    };

    onSave(savedRequest);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto" style={{ direction: 'rtl' }} id="request-modal-backdrop">
      {/* Dimmed glass background */}
      <div className="absolute inset-0 bg-black/70 backdrop-blur-md" onClick={onClose} />

      {/* Modal Container */}
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        className="bg-[#11121d] border border-white/10 rounded-2xl w-full max-w-4xl overflow-hidden shadow-2xl relative z-10 flex flex-col max-h-[92vh]"
        id="request-modal"
      >
        {/* Modal Header */}
        <div className="px-6 py-4 bg-[#161726] border-b border-white/5 flex justify-between items-center">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-neon-purple animate-pulse" />
            <h3 className="text-base font-black text-white">
              {editingRequest ? 'ویرایش درخواست و تدارک متریال حفاری' : 'ثبت و تعریف درخواست جدید کالا'}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-white/5 text-gray-400 hover:text-white transition-all"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Scrollable Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
          
          {/* Section 1: Core Logistics Info */}
          <div className="bg-[#141521]/60 border border-white/5 rounded-xl p-4 space-y-4">
            <h4 className="text-xs font-black text-neon-blue flex items-center gap-1.5 border-b border-white/5 pb-2">
              <Database className="w-4 h-4" />
              اطلاعات لجستیک و اسناد تدارکات
            </h4>
            
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-gray-400">شماره درخواست (REQ)</label>
                <input
                  type="text"
                  maxLength={5}
                  value={reqNo}
                  onChange={(e) => setReqNo(e.target.value.replace(/\D/g, ''))}
                  placeholder="عدد ۵ رقمی"
                  dir="ltr"
                  className="w-full bg-gray-950/70 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-neon-purple transition-all font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-gray-400">شماره سفارش خرید (PO)</label>
                <input
                  type="text"
                  value={poNo}
                  onChange={(e) => setPoNo(e.target.value)}
                  placeholder="e.g. OKDC050428"
                  dir="ltr"
                  className="w-full bg-gray-950/70 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-neon-purple transition-all font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-gray-400">تاریخ درخواست (شمسی)</label>
                <input
                  type="text"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  placeholder="e.g. 1405/04/10"
                  dir="ltr"
                  className="w-full bg-gray-950/70 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-neon-purple transition-all font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-gray-400">مهندس تدارکات / مسئول انبار</label>
                <div className="relative">
                  <select
                    value={operatorName}
                    onChange={(e) => setOperatorName(e.target.value)}
                    className="w-full bg-gray-950/70 border border-white/10 rounded-xl pr-8 pl-3 py-2 text-xs text-white focus:outline-none focus:border-neon-purple transition-all appearance-none"
                  >
                    <option value="صادق محمدی">صادق محمدی</option>
                    <option value="مهران رستگاری">مهران رستگاری</option>
                  </select>
                  <User className="w-3.5 h-3.5 text-gray-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-gray-400">انبار مبدأ (درخواست به یارد اهواز)</label>
                <select
                  value={warehouse}
                  onChange={(e) => setWarehouse(e.target.value)}
                  className="w-full bg-gray-950/70 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-neon-purple transition-all"
                >
                  {WAREHOUSES.map(wh => (
                    <option key={wh} value={wh} className="bg-gray-950">{wh}</option>
                  ))}
                </select>
              </div>

              {/* Priority Selection */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-gray-400">فوریت تامین (Priority)</label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { value: 'normal', text: 'عادی', color: 'border-white/5 hover:border-white/20 hover:text-white', active: 'bg-white/5 border-white/30 text-white' },
                    { value: 'high', text: 'فوری بالا', color: 'border-white/5 hover:border-neon-blue/30 hover:text-neon-blue', active: 'bg-neon-blue/15 border-neon-blue text-neon-blue' },
                    { value: 'critical', text: '🚨 بحرانی (Rig Down)', color: 'border-white/5 hover:border-neon-pink/30 hover:text-neon-pink', active: 'bg-neon-pink/15 border-neon-pink text-neon-pink shadow-neon-pink/10 shadow-sm' }
                  ].map((pOpt) => (
                    <button
                      type="button"
                      key={pOpt.value}
                      onClick={() => setPriority(pOpt.value as RequestPriority)}
                      className={`py-2 px-2.5 rounded-xl border text-xs font-bold transition-all text-center ${
                        priority === pOpt.value ? pOpt.active : `bg-gray-950/40 text-gray-400 ${pOpt.color}`
                      }`}
                    >
                      {pOpt.text}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Requesting Unit, Senior Supervisor, Rig Manager */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 border-t border-white/5 pt-3">
              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <label className="block text-xs font-semibold text-gray-400">واحد درخواست‌کننده</label>
                  <button
                    type="button"
                    onClick={() => setShowManageRequestingUnits(!showManageRequestingUnits)}
                    className="text-[10px] text-neon-blue hover:underline cursor-pointer font-bold"
                  >
                    {showManageRequestingUnits ? 'بستن مدیریت' : '⚙️ مدیریت لیست'}
                  </button>
                </div>
                
                <select
                  value={requestingUnit}
                  onChange={(e) => setRequestingUnit(e.target.value)}
                  className="w-full bg-gray-950/70 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-neon-purple transition-all"
                >
                  {requestingUnitsList.map(unit => (
                    <option key={unit} value={unit} className="bg-gray-950 text-white">
                      {unit}
                    </option>
                  ))}
                  {requestingUnit && !requestingUnitsList.includes(requestingUnit) && (
                    <option value={requestingUnit} className="bg-gray-950 text-white">
                      {requestingUnit} (وارد شده دستی)
                    </option>
                  )}
                </select>

                <AnimatePresence>
                  {showManageRequestingUnits && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="bg-gray-950/50 rounded-xl border border-white/5 p-2.5 mt-1.5 space-y-2 overflow-hidden"
                    >
                      <span className="block text-[9.5px] text-gray-500 font-bold">حذف واحد فعلی یا اضافه کردن جدید:</span>
                      
                      {/* List of current options to delete */}
                      <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto p-1 bg-black/20 rounded-lg">
                        {requestingUnitsList.length === 0 ? (
                          <span className="text-[10px] text-gray-500 italic p-1">لیست خالی است</span>
                        ) : (
                          requestingUnitsList.map(unit => (
                            <span 
                              key={unit} 
                              className="inline-flex items-center gap-1 text-[10px] bg-white/5 border border-white/10 rounded-full px-2 py-0.5 text-gray-300 font-medium"
                            >
                              <span>{unit}</span>
                              <button
                                type="button"
                                onClick={() => handleDeleteRequestingUnit(unit)}
                                className="text-neon-pink hover:text-white font-bold text-xs p-0.5 shrink-0 transition-colors"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))
                        )}
                      </div>

                      {/* Add input */}
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={newRequestingUnit}
                          onChange={(e) => setNewRequestingUnit(e.target.value)}
                          placeholder="نام واحد جدید..."
                          className="flex-1 bg-gray-900 border border-white/10 rounded-lg px-2.5 py-1 text-[11px] text-white placeholder-gray-600 focus:outline-none focus:border-neon-purple"
                        />
                        <button
                          type="button"
                          onClick={handleAddRequestingUnit}
                          className="bg-neon-blue hover:bg-neon-blue/80 text-white p-1.5 rounded-lg transition-all shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <label className="block text-xs font-semibold text-gray-400">ارشد مربوطه</label>
                  <button
                    type="button"
                    onClick={() => setShowManageSupervisors(!showManageSupervisors)}
                    className="text-[10px] text-neon-blue hover:underline cursor-pointer font-bold"
                  >
                    {showManageSupervisors ? 'بستن مدیریت' : '⚙️ مدیریت لیست'}
                  </button>
                </div>
                
                <select
                  value={seniorSupervisor}
                  onChange={(e) => setSeniorSupervisor(e.target.value)}
                  className="w-full bg-gray-950/70 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-neon-purple transition-all"
                >
                  {supervisorsList.map(sup => (
                    <option key={sup} value={sup} className="bg-gray-950 text-white">
                      {sup}
                    </option>
                  ))}
                  {seniorSupervisor && !supervisorsList.includes(seniorSupervisor) && (
                    <option value={seniorSupervisor} className="bg-gray-950 text-white">
                      {seniorSupervisor} (وارد شده دستی)
                    </option>
                  )}
                </select>

                <AnimatePresence>
                  {showManageSupervisors && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="bg-gray-950/50 rounded-xl border border-white/5 p-2.5 mt-1.5 space-y-2 overflow-hidden"
                    >
                      <span className="block text-[9.5px] text-gray-500 font-bold">حذف ارشد فعلی یا اضافه کردن جدید:</span>
                      
                      {/* List of current options to delete */}
                      <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto p-1 bg-black/20 rounded-lg">
                        {supervisorsList.length === 0 ? (
                          <span className="text-[10px] text-gray-500 italic p-1">لیست خالی است</span>
                        ) : (
                          supervisorsList.map(sup => (
                            <span 
                              key={sup} 
                              className="inline-flex items-center gap-1 text-[10px] bg-white/5 border border-white/10 rounded-full px-2 py-0.5 text-gray-300 font-medium"
                            >
                              <span>{sup}</span>
                              <button
                                type="button"
                                onClick={() => handleDeleteSupervisor(sup)}
                                className="text-neon-pink hover:text-white font-bold text-xs p-0.5 shrink-0 transition-colors"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))
                        )}
                      </div>

                      {/* Add input */}
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={newSupervisor}
                          onChange={(e) => setNewSupervisor(e.target.value)}
                          placeholder="نام ارشد جدید..."
                          className="flex-1 bg-gray-900 border border-white/10 rounded-lg px-2.5 py-1 text-[11px] text-white placeholder-gray-600 focus:outline-none focus:border-neon-purple"
                        />
                        <button
                          type="button"
                          onClick={handleAddSupervisor}
                          className="bg-neon-blue hover:bg-neon-blue/80 text-white p-1.5 rounded-lg transition-all shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <label className="block text-xs font-semibold text-gray-400">رئیس دستگاه</label>
                  <button
                    type="button"
                    onClick={() => setShowManageRigManagers(!showManageRigManagers)}
                    className="text-[10px] text-neon-blue hover:underline cursor-pointer font-bold"
                  >
                    {showManageRigManagers ? 'بستن مدیریت' : '⚙️ مدیریت لیست'}
                  </button>
                </div>
                
                <select
                  value={rigManager}
                  onChange={(e) => setRigManager(e.target.value)}
                  className="w-full bg-gray-950/70 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-neon-purple transition-all"
                >
                  {rigManagersList.map(mgr => (
                    <option key={mgr} value={mgr} className="bg-gray-950 text-white">
                      {mgr}
                    </option>
                  ))}
                  {rigManager && !rigManagersList.includes(rigManager) && (
                    <option value={rigManager} className="bg-gray-950 text-white">
                      {rigManager} (وارد شده دستی)
                    </option>
                  )}
                </select>

                <AnimatePresence>
                  {showManageRigManagers && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="bg-gray-950/50 rounded-xl border border-white/5 p-2.5 mt-1.5 space-y-2 overflow-hidden"
                    >
                      <span className="block text-[9.5px] text-gray-500 font-bold">حذف رئیس فعلی یا اضافه کردن جدید:</span>
                      
                      {/* List of current options to delete */}
                      <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto p-1 bg-black/20 rounded-lg">
                        {rigManagersList.length === 0 ? (
                          <span className="text-[10px] text-gray-500 italic p-1">لیست خالی است</span>
                        ) : (
                          rigManagersList.map(mgr => (
                            <span 
                              key={mgr} 
                              className="inline-flex items-center gap-1 text-[10px] bg-white/5 border border-white/10 rounded-full px-2 py-0.5 text-gray-300 font-medium"
                            >
                              <span>{mgr}</span>
                              <button
                                type="button"
                                onClick={() => handleDeleteRigManager(mgr)}
                                className="text-neon-pink hover:text-white font-bold text-xs p-0.5 shrink-0 transition-colors"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))
                        )}
                      </div>

                      {/* Add input */}
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={newRigManager}
                          onChange={(e) => setNewRigManager(e.target.value)}
                          placeholder="نام رئیس دستگاه جدید..."
                          className="flex-1 bg-gray-900 border border-white/10 rounded-lg px-2.5 py-1 text-[11px] text-white placeholder-gray-600 focus:outline-none focus:border-neon-purple"
                        />
                        <button
                          type="button"
                          onClick={handleAddRigManager}
                          className="bg-neon-blue hover:bg-neon-blue/80 text-white p-1.5 rounded-lg transition-all shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>

          {/* Section 2: Fulfillment Auto Calculation */}
          <div className="bg-gray-950/40 border border-white/5 rounded-xl p-4 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-bold text-gray-300">
                <span>محاسبه خودکار وضعیت بر اساس اقلام تحویل‌شده انبار</span>
                <span className="group relative cursor-help">
                  <HelpCircle className="w-3.5 h-3.5 text-gray-500 hover:text-gray-300" />
                  <span className="absolute bottom-full right-0 mb-2 w-56 p-2.5 bg-gray-900 border border-white/10 text-[10px] text-gray-300 rounded-lg shadow-xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 z-50 leading-relaxed font-normal">
                    اگر فعال باشد، وضعیت نهایی سفارش به‌طور اتوماتیک بر اساس موازنه بین مقادیر «درخواستی» و «تحویلی» تعیین می‌شود.
                  </span>
                </span>
              </div>

              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoCalculateStatus}
                  onChange={(e) => setAutoCalculateStatus(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-gray-800 peer-focus:outline-none rounded-full peer peer-checked:after:-translate-x-full peer-checked:after:content-[''] after:content-[''] after:absolute after:top-[2px] after:right-[2px] after:bg-gray-300 after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-neon-purple peer-checked:after:bg-white" />
              </label>
            </div>

            {/* Manual Status selection if auto-calculate is off */}
            {!autoCalculateStatus && (
              <div className="space-y-2 border-t border-white/5 pt-3">
                <label className="block text-xs font-semibold text-gray-400">تعیین وضعیت فیزیکی به صورت دستی:</label>
                <div className="grid grid-cols-3 gap-2.5">
                  {(['completed', 'partial', 'pending'] as RequestStatus[]).map((st) => {
                    const text = st === 'completed' ? 'تکمیل شده' : st === 'partial' ? 'تحویل ناقص' : 'در انتظار تأمین';
                    const activeStyle = 
                      st === 'completed' ? 'bg-neon-green/10 border-neon-green text-neon-green shadow-neon-green/15 shadow-sm' :
                      st === 'partial' ? 'bg-neon-blue/10 border-neon-blue text-neon-blue shadow-neon-blue/15 shadow-sm' :
                      'bg-neon-pink/10 border-neon-pink text-neon-pink shadow-neon-pink/15 shadow-sm';
                    
                    return (
                      <button
                        type="button"
                        key={st}
                        onClick={() => setStatus(st)}
                        className={`py-2 px-3 rounded-xl border text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
                          status === st ? activeStyle : 'bg-gray-900 border-white/5 text-gray-500 hover:text-white'
                        }`}
                      >
                        {status === st && <Check className="w-3.5 h-3.5" />}
                        {text}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Section 3: Advanced Material Items Grid */}
          <div className="space-y-3">
            <div className="flex justify-between items-center">
              <label className="block text-xs font-black text-white flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-neon-purple" />
                لیست مشخصات فنی اقلام متریال حفاری
              </label>
              
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowAiExtractor(!showAiExtractor)}
                  className="bg-neon-blue/15 text-neon-blue border border-neon-blue/30 hover:bg-neon-blue hover:text-white py-1.5 px-3 rounded-lg text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer shadow-sm hover:shadow-neon-blue/20"
                >
                  <UploadCloud className="w-3.5 h-3.5 text-neon-blue" />
                  استخراج اطلاعات از تصویر درخواست
                </button>
                <button
                  type="button"
                  onClick={handleAddItem}
                  className="bg-neon-purple/15 text-neon-purple border border-neon-purple/30 hover:bg-neon-purple hover:text-white py-1.5 px-3 rounded-lg text-xs font-black flex items-center gap-1 transition-all"
                >
                  <Plus className="w-4 h-4" />
                  افزودن کالا به لیست
                </button>
              </div>
            </div>

            {/* Image Item Extractor Panel */}
            <AnimatePresence>
              {showAiExtractor && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="bg-[#141524] border border-neon-blue/30 rounded-xl p-4 space-y-4 overflow-hidden"
                >
                  <div className="flex justify-between items-center border-b border-white/5 pb-2">
                    <span className="text-xs font-bold text-white flex items-center gap-2">
                      <UploadCloud className="w-4 h-4 text-neon-blue" />
                      استخراج مشخصات کالا و سند از تصویر درخواست
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAiExtractor(false)}
                      className="text-gray-400 hover:text-white text-xs transition-colors p-1"
                    >
                      بستن ×
                    </button>
                  </div>

                  <p className="text-[11px] text-gray-400 leading-relaxed">
                    با کشیدن و رها کردن یا کلیک بر روی کادر زیر، تصویر، عکس یا اسکن لیست درخواست خود را بارگذاری کنید. سیستم به طور خودکار <strong className="text-neon-blue">کد کالا</strong>، <strong className="text-neon-blue">شرح کالا</strong>، <strong className="text-neon-blue">تعداد درخواستی</strong>، <strong className="text-neon-blue">واحد شمارش</strong>، <strong className="text-neon-blue">شماره درخواست</strong> و <strong className="text-neon-blue">تاریخ</strong> را استخراج کرده و تنظیم خواهد کرد.
                  </p>

                  <div
                    onDragEnter={handleDrag}
                    onDragOver={handleDrag}
                    onDragLeave={handleDrag}
                    onDrop={handleDrop}
                    onClick={() => !isExtracting && document.getElementById('ai-image-input')?.click()}
                    className={`border-2 border-dashed rounded-xl p-6 text-center transition-all flex flex-col items-center justify-center space-y-2 ${
                      isExtracting ? 'cursor-not-allowed border-neon-blue/30' : 'cursor-pointer'
                    } ${
                      dragActive 
                        ? 'border-neon-blue bg-neon-blue/10 scale-[0.99]' 
                        : 'border-white/10 hover:border-neon-blue/40 hover:bg-white/5'
                    }`}
                  >
                    <input
                      id="ai-image-input"
                      type="file"
                      accept="image/*"
                      disabled={isExtracting}
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files && e.target.files[0]) {
                          handleImageExtract(e.target.files[0]);
                        }
                      }}
                    />
                    
                    {isExtracting ? (
                      <div className="flex flex-col items-center space-y-3 p-4">
                        <Loader2 className="w-10 h-10 text-neon-blue animate-spin" />
                        <span className="text-xs text-white font-bold animate-pulse">در حال استخراج اطلاعات...</span>
                        <span className="text-[10px] text-gray-500">استخراج داده‌های فنی و ردیف‌های کالا ممکن است چند ثانیه زمان ببرد.</span>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center space-y-2">
                        <UploadCloud className="w-10 h-10 text-neon-blue opacity-80 animate-bounce" />
                        <span className="text-xs text-gray-300 font-semibold">تصویر درخواست خود را به اینجا بکشید یا برای بارگذاری کلیک کنید</span>
                        <span className="text-[10px] text-gray-500 font-medium">پشتیبانی از انواع فرمت‌های تصاویر (PNG, JPG, JPEG, WEBP)</span>
                      </div>
                    )}
                  </div>

                  {extractionError && (
                    <div className="bg-neon-pink/10 border border-neon-pink/20 text-neon-pink rounded-lg p-2.5 text-xs font-bold">
                      ⚠️ {extractionError}
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            {/* Dynamic Items Table */}
            <div className="space-y-3 pr-1" id="modal-items-list">
              {items.map((item, index) => (
                <div
                  key={item.id}
                  className="bg-[#161726]/70 border border-white/5 p-4 rounded-xl items-center relative group space-y-3"
                >
                  {/* Title & Index & Delete */}
                  <div className="flex justify-between items-center border-b border-white/5 pb-2">
                    <span className="text-[11px] font-black text-gray-500">
                      ردیف {index + 1}#
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveItem(item.id)}
                      className="text-gray-500 hover:text-neon-pink p-1.5 rounded-lg hover:bg-white/5 transition-all flex items-center gap-1 text-[10px]"
                      title="حذف ردیف کالا"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>حذف ردیف</span>
                    </button>
                  </div>

                  {/* Input Fields Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                    
                    {/* Part Number */}
                    <div className="md:col-span-4 space-y-1 relative">
                      <div className="flex justify-between items-center">
                        <span className="block text-[10px] text-gray-500 font-bold">کد فنی (Part No)</span>
                        {inventoryList.length > 0 && (
                          <span className="text-[9px] text-neon-blue font-bold animate-pulse">🔍 هوشمند</span>
                        )}
                      </div>
                      <input
                        type="text"
                        value={item.partNumber || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          handleItemChange(item.id, 'partNumber', val);
                          setSuggestionFilter(val);
                          setActiveSuggestionRowId(item.id);
                        }}
                        onFocus={() => {
                          setActiveSuggestionRowId(item.id);
                          setSuggestionFilter(item.partNumber || '');
                        }}
                        onBlur={() => {
                          // Slight timeout to let onMouseDown register first
                          setTimeout(() => {
                            setActiveSuggestionRowId(null);
                          }, 200);
                        }}
                        placeholder="کد کالا را وارد کنید..."
                        dir="ltr"
                        className="w-full bg-gray-950/70 border border-white/5 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-gray-750 focus:outline-none focus:border-neon-purple transition-all font-mono"
                      />

                      {/* Dropdown Suggestions */}
                      {activeSuggestionRowId === item.id && suggestionFilter && (
                        <div className="absolute z-50 left-0 right-0 mt-1 bg-[#161726] border border-white/10 rounded-xl shadow-2xl max-h-56 overflow-y-auto divide-y divide-white/5">
                          {filteredSuggestions.length > 0 ? (
                            filteredSuggestions.map((inv) => (
                              <button
                                type="button"
                                key={inv.code}
                                onMouseDown={(e) => {
                                  e.preventDefault(); // prevent blur from closing first
                                  handleSelectSuggestion(item.id, inv);
                                }}
                                className="w-full text-right px-3 py-2 text-[11px] text-gray-300 hover:text-white hover:bg-neon-purple/20 flex flex-col gap-0.5 transition-all cursor-pointer"
                              >
                                <div className="flex justify-between items-center w-full">
                                  <span className="font-bold text-white truncate max-w-[130px]">{inv.name}</span>
                                  <code className="text-neon-blue font-mono font-bold shrink-0 text-[10px]">{inv.code}</code>
                                </div>
                                {inv.techSpec && (
                                  <span className="text-[9px] text-gray-500 font-medium truncate self-start font-sans">{inv.techSpec}</span>
                                )}
                              </button>
                            ))
                          ) : (
                            <div className="px-3 py-2 text-[10px] text-gray-500 italic">موردی یافت نشد</div>
                          )}
                          <div className="px-2 py-1 bg-gray-950/40 text-[8px] text-gray-500 text-left flex justify-between items-center">
                            <span>کلیک کنید تا خودکار پر شود</span>
                            <button 
                              type="button" 
                              onMouseDown={(e) => {
                                e.stopPropagation();
                                e.preventDefault();
                                setActiveSuggestionRowId(null);
                              }}
                              className="text-neon-pink font-semibold hover:underline"
                            >
                              بستن
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Item Name */}
                    <div className="md:col-span-4 space-y-1">
                      <span className="block text-[10px] text-gray-500 font-bold">نام کالا (شرح مهندسی)</span>
                      <input
                        type="text"
                        value={item.name}
                        onChange={(e) => handleItemChange(item.id, 'name', e.target.value)}
                        placeholder="مثلاً: مته سنگ حفاری دندانه‌ای"
                        className="w-full bg-gray-950/70 border border-white/5 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-gray-650 focus:outline-none focus:border-neon-purple transition-all"
                      />
                    </div>

                    {/* Requested Qty */}
                    <div className="md:col-span-1.5 space-y-1">
                      <span className="block text-[10px] text-gray-500 font-bold">درخواستی</span>
                      <input
                        type="number"
                        value={item.requested}
                        onChange={(e) => handleItemChange(item.id, 'requested', e.target.value)}
                        min={1}
                        className="w-full bg-gray-950/70 border border-white/5 rounded-lg px-2 py-1.5 text-xs text-center text-white focus:outline-none focus:border-neon-purple font-mono"
                      />
                    </div>

                    {/* Delivered Qty */}
                    <div className="md:col-span-1.5 space-y-1">
                      <span className="block text-[10px] text-gray-500 font-bold">تحویلی</span>
                      <input
                        type="number"
                        value={item.delivered}
                        onChange={(e) => handleItemChange(item.id, 'delivered', e.target.value)}
                        min={0}
                        className="w-full bg-gray-950/70 border border-white/5 rounded-lg px-2 py-1.5 text-xs text-center text-white focus:outline-none focus:border-neon-purple font-mono"
                      />
                    </div>

                    {/* Unit Input */}
                    <div className="md:col-span-1 space-y-1">
                      <span className="block text-[10px] text-gray-500 font-bold">واحد</span>
                      <input
                        type="text"
                        value={item.unit}
                        onChange={(e) => handleItemChange(item.id, 'unit', e.target.value)}
                        placeholder="عدد"
                        className="w-full bg-gray-950/70 border border-white/5 rounded-lg px-2 py-1.5 text-xs text-center text-white focus:outline-none focus:border-neon-purple"
                      />
                    </div>

                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Section 4: Notes and Description */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-gray-400">ملاحظات، یادداشت‌ها و علت کسری‌ها</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="توضیحات تکمیلی به همراه جزییات مغایرت بار، موقعیت دقیق جغرافیایی دکل حفاری یا زمان ترخیص احتمالی از گمرکات..."
              rows={3}
              className="w-full bg-gray-950/70 border border-white/10 rounded-xl px-3 py-2.5 text-xs text-white focus:outline-none focus:border-neon-purple transition-all leading-relaxed"
            />
          </div>
        </form>

        {/* Modal Footer */}
        <div className="px-6 py-4 bg-[#161726] border-t border-white/5 flex gap-3 justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 border border-white/10 text-gray-400 hover:text-white rounded-xl text-xs font-bold transition-all hover:bg-white/5"
          >
            انصراف
          </button>

          <button
            type="button"
            onClick={handleSubmit}
            className="bg-neon-purple hover:bg-neon-purple/95 text-white py-2 px-6 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-all shadow-neon-purple"
          >
            <Save className="w-4 h-4" />
            <span>ذخیره درخواست</span>
          </button>
        </div>
      </motion.div>
    </div>
  );
}
