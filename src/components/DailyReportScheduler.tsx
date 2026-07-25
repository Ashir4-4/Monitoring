import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Clock, 
  Settings, 
  Send, 
  CheckCircle2, 
  AlertTriangle, 
  RefreshCw, 
  Eye, 
  ChevronDown, 
  ChevronUp, 
  ToggleLeft, 
  ToggleRight,
  Sparkles,
  Info
} from 'lucide-react';
import { MaterialRequest } from '../types';

interface DailyReportSchedulerProps {
  requests: MaterialRequest[];
  onLogAdd: (log: string) => void;
  onRefreshState: () => void;
}

export default function DailyReportScheduler({ 
  requests, 
  onLogAdd,
  onRefreshState
}: DailyReportSchedulerProps) {
  // Config States
  const [enabled, setEnabled] = useState(true);
  const [sendTime, setSendTime] = useState('07:00');
  const [timezone, setTimezone] = useState('Asia/Tehran');
  
  // Interaction States
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [sendResult, setSendResult] = useState<{ success: boolean; message: string } | null>(null);
  const [liveTehranTime, setLiveTehranTime] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [reportPreview, setReportPreview] = useState('');
  
  // Fetch settings on mount
  useEffect(() => {
    async function loadSchedulerSettings() {
      try {
        const res = await fetch('/api/state');
        if (res.ok) {
          const data = await res.json();
          if (data.dailyReportSettings) {
            setEnabled(data.dailyReportSettings.enabled ?? true);
            setSendTime(data.dailyReportSettings.sendTime ?? '07:00');
            setTimezone(data.dailyReportSettings.timezone ?? 'Asia/Tehran');
          }
        }
      } catch (err) {
        console.error('Failed to load scheduler settings from server:', err);
      }
    }
    loadSchedulerSettings();
  }, []);

  // Update live Tehran time clock
  useEffect(() => {
    const updateTime = () => {
      try {
        const now = new Date();
        const tehranString = now.toLocaleTimeString('fa-IR', {
          timeZone: 'Asia/Tehran',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit'
        });
        setLiveTehranTime(tehranString);
      } catch (e) {
        setLiveTehranTime(new Date().toLocaleTimeString('fa-IR'));
      }
    };
    
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  // Save Settings to Server
  const handleSaveSettings = async () => {
    try {
      const res = await fetch('/api/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dailyReportSettings: {
            enabled,
            sendTime,
            timezone
          }
        })
      });
      if (res.ok) {
        setSaveSuccess(true);
        onLogAdd(`SYSTEM: Daily 7:00 AM report scheduler settings updated. (Active: ${enabled ? 'YES' : 'NO'})`);
        setTimeout(() => setSaveSuccess(false), 3000);
        onRefreshState();
      } else {
        throw new Error('Server error');
      }
    } catch (error) {
      alert('خطا در ذخیره تنظیمات روی سرور');
    }
  };

  // Generate Report Live Preview
  const handleGeneratePreview = () => {
    // Generate preview client side based on standard format
    const now = new Date();
    const dateStr = now.toLocaleDateString('fa-IR', {
      timeZone: timezone,
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
    
    const pendingItemsByUnit: Record<string, any[]> = {};
    let totalDeficitLines = 0;
    let activeDeficitUnits = new Set<string>();
    let criticalSndCount = 0;

    requests.forEach(req => {
      const deficitItems = req.items.filter(item => item.requested - item.delivered > 0);
      if (deficitItems.length > 0) {
        const unitName = req.requestingUnit?.trim() || "عملیات عمومی و پشتیبانی";
        activeDeficitUnits.add(unitName);
        if (req.priority === 'critical') {
          criticalSndCount++;
        }

        deficitItems.forEach(item => {
          totalDeficitLines++;
          if (!pendingItemsByUnit[unitName]) {
            pendingItemsByUnit[unitName] = [];
          }
          pendingItemsByUnit[unitName].push({
            itemName: item.name,
            partNo: item.partNumber || '-',
            requested: item.requested,
            delivered: item.delivered,
            deficit: item.requested - item.delivered,
            unit: item.unit,
            reqNo: req.reqNo,
            priority: req.priority,
            warehouse: req.warehouse
          });
        });
      }
    });

    let msg = `🌅 گزارش روزانه اقلام تأمین‌نشده و کسری انبار\n`;
    msg += `📅 تاریخ: ${dateStr}\n`;
    msg += `⏱️ ساعت ارسال: ۰۷:۰۰ صبح\n`;
    msg += `🏢 شرکت خدمات حفاری استوان کیش (انبار دکل P21)\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━\n\n`;

    const units = Object.keys(pendingItemsByUnit);
    if (units.length === 0) {
      msg += `✨ تبریک! هیچ کسری کالا یا اقلام تأمین‌نشده‌ای در سیستم وجود ندارد و تمامی درخواست‌ها با موفقیت تحویل کامل شده‌اند. 🟢\n\n`;
    } else {
      msg += `⚠️ لیست کالاهای منتظر تأمین به تفکیک واحدهای متقاضی:\n\n`;
      
      units.forEach(unit => {
        const unitEmoji = 
          unit.includes('حفاری') ? '⚙️' :
          unit.includes('فنی') ? '⚡' :
          unit.includes('لجستیک') || unit.includes('تدارکات') ? '📦' :
          unit.includes('ترابری') ? '🚚' :
          '🔹';
          
        msg += `${unitEmoji} واحد ${unit}:\n`;
        msg += `──────────────────\n`;
        
        pendingItemsByUnit[unit].forEach(item => {
          const priorityLabel = 
            item.priority === 'critical' ? '🔥 بحرانی (RIG DOWN!)' :
            item.priority === 'high' ? '⚠️ فوری بالا' :
            '🔹 عادی';
            
          msg += `  📦 ${item.itemName}\n`;
          msg += `  ▫️ کد فنی: ${item.partNo}\n`;
          msg += `  ▫️ سند: ${item.reqNo} (${priorityLabel})\n`;
          msg += `  ▫️ انبار: ${item.warehouse}\n`;
          msg += `  ▫️ مقدار کسری: ${item.deficit} از ${item.requested} ${item.unit} (تحویل شده: ${item.delivered})\n\n`;
        });
      });
    }

    msg += `━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `📊 خلاصه وضعیت کسری‌های فعال:\n`;
    msg += `🔹 کل ردیف‌های دارای کسری: ${totalDeficitLines} کالا\n`;
    msg += `🔸 تعداد واحدهای درگیر کسری: ${activeDeficitUnits.size} واحد\n`;
    msg += `🔥 اسناد بحرانی فعال (RIG DOWN): ${criticalSndCount} سند\n\n`;
    msg += `⏱️ سیستم پایش خودکار لجستیک انبار دکل P21 - استوان کیش`;

    setReportPreview(msg);
    setShowPreview(!showPreview);
  };

  // Trigger Send Now (Instant Test Dispatch)
  const handleSendNow = async () => {
    setIsSending(true);
    setSendResult(null);
    onLogAdd(`TELEGRAM: Manually triggering daily 7:00 AM report dispatch sequence...`);
    
    try {
      const res = await fetch('/api/send-daily-now', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });
      const data = await res.json();
      
      if (res.ok && data.success) {
        setSendResult({ success: true, message: data.message });
        onLogAdd(`SUCCESS: Instant daily report sent. ${data.message}`);
        setTimeout(() => setSendResult(null), 5000);
        onRefreshState();
      } else {
        throw new Error(data.error || 'خطا در ارسال گزارش');
      }
    } catch (err: any) {
      setSendResult({ success: false, message: err.message || 'ارتباط با سرور برقرار نشد' });
      onLogAdd(`ERROR: Manual trigger of daily report failed.`);
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="bg-[#141521]/80 backdrop-blur-md border border-white/10 p-6 rounded-2xl relative overflow-hidden shadow-2xl" id="daily-scheduler-panel">
      {/* Background neon glow lines */}
      <div className="absolute top-0 left-0 w-full h-[2px] bg-gradient-to-r from-transparent via-neon-blue to-transparent opacity-50" />

      {/* Header section */}
      <div className="flex items-center justify-between mb-5 border-b border-white/10 pb-3">
        <div className="flex items-center gap-2">
          <Clock className="w-4.5 h-4.5 text-neon-blue animate-pulse" />
          <h2 className="text-base font-bold text-white">گزارش روزانه ۷ صبح (اتوماتیک)</h2>
        </div>
        <span className="text-[9px] bg-neon-blue/15 text-neon-blue border border-neon-blue/30 px-2 py-0.5 rounded font-black font-mono">
          CRON REPORT
        </span>
      </div>

      <div className="space-y-4">
        {/* Tehran Clock widget */}
        <div className="bg-gray-950/60 border border-white/5 rounded-xl p-3 flex items-center justify-between">
          <div className="space-y-0.5">
            <span className="text-[10px] text-gray-500 block font-bold">ساعت هماهنگ ایران (تهران):</span>
            <span className="text-[10px] text-gray-400 block font-medium">مبنای زمان ارسال گزارش روزانه</span>
          </div>
          <div className="text-right">
            <span className="text-base font-black font-mono text-neon-blue tracking-widest">{liveTehranTime || '--:--:--'}</span>
          </div>
        </div>

        {/* Form elements */}
        <div className="space-y-3">
          {/* Daily Report Toggle */}
          <div className="flex items-center justify-between bg-gray-950/20 p-2 rounded-lg border border-white/5">
            <span className="text-xs text-gray-300 font-bold">فعال‌سازی ارسال خودکار ۷ صبح</span>
            <button
              type="button"
              onClick={() => setEnabled(!enabled)}
              className="text-neon-blue focus:outline-none"
            >
              {enabled ? (
                <ToggleRight className="w-10 h-6 text-neon-blue" />
              ) : (
                <ToggleLeft className="w-10 h-6 text-gray-600" />
              )}
            </button>
          </div>

          {/* Locked Time indicator */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-gray-400">ساعت ارسال هوشمند:</label>
            <div className="relative">
              <input
                type="text"
                value="07:00 صبح (غیرقابل تغییر - درخواست کاربر)"
                disabled
                dir="rtl"
                className="w-full bg-gray-900/50 border border-white/5 rounded-xl px-3 py-2 text-xs text-gray-400 font-bold"
              />
              <Clock className="w-3.5 h-3.5 text-gray-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
            </div>
          </div>

          {/* Timezone description */}
          <div className="flex items-start gap-1.5 text-[10px] text-gray-400 bg-white/5 p-2.5 rounded-lg leading-relaxed border border-white/5">
            <Info className="w-3.5 h-3.5 text-neon-blue shrink-0 mt-0.5" />
            <span>گزارش شامل کالاهایی است که تا ساعت ۷ صبح در سیستم ثبت شده ولی هنوز وضعیت تحویل آن‌ها تکمیل نشده باشد (تحویل جزئی یا عدم تأمین کامل). اقلام به تفکیک واحدها گروه‌بندی می‌شوند.</span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="space-y-2 pt-2 border-t border-white/5">
          <div className="flex gap-2">
            {/* Save Button */}
            <button
              onClick={handleSaveSettings}
              className="flex-1 bg-gradient-to-r from-neon-blue to-blue-600 hover:from-neon-blue hover:to-blue-500 text-white py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-all shadow-neon-blue"
            >
              <Settings className="w-4 h-4" />
              <span>ذخیره زمان‌بندی</span>
            </button>

            {/* Live Preview Button */}
            <button
              onClick={handleGeneratePreview}
              className="bg-gray-900 border border-white/10 hover:bg-gray-850 text-white py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all"
              title="پیش‌نمایش قالب گزارش"
            >
              <Eye className="w-4 h-4 text-gray-400" />
              <span>{showPreview ? 'بستن پیش‌نمایش' : 'پیش‌نمایش'}</span>
            </button>
          </div>

          {/* Dispatch Now Button */}
          <button
            onClick={handleSendNow}
            disabled={isSending}
            className="w-full bg-gray-950 hover:bg-black text-neon-green border border-neon-green/30 hover:border-neon-green/50 py-2.5 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-all disabled:opacity-40"
          >
            {isSending ? (
              <RefreshCw className="w-4 h-4 animate-spin text-neon-green" />
            ) : (
              <Send className="w-4 h-4 text-neon-green animate-pulse" />
            )}
            <span>هم‌اکنون گزارش فرستاده شود (تست فوری)</span>
          </button>
        </div>

        {/* Success / Error Alerts */}
        <AnimatePresence>
          {saveSuccess && (
            <motion.div
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -5 }}
              className="flex items-center gap-2 text-[11px] text-neon-green bg-neon-green/10 border border-neon-green/20 p-2.5 rounded-xl"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>تنظیمات سیستم ارسال با موفقیت به‌روز شد!</span>
            </motion.div>
          )}

          {sendResult && (
            <motion.div
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -5 }}
              className={`flex items-start gap-2 text-[11px] p-2.5 rounded-xl ${
                sendResult.success 
                  ? 'text-neon-green bg-neon-green/10 border border-neon-green/20' 
                  : 'text-neon-pink bg-neon-pink/10 border border-neon-pink/20'
              }`}
            >
              {sendResult.success ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span className="leading-relaxed">{sendResult.message}</span>
            </motion.div>
          )}

          {showPreview && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="bg-gray-950 border border-white/5 p-3 rounded-xl space-y-2 overflow-hidden"
            >
              <div className="flex items-center justify-between text-[10px] text-gray-500 border-b border-white/5 pb-1">
                <span>پیش‌نمایش متنی پیام تلگرام (فونت مونو):</span>
                <span className="text-neon-blue flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-neon-blue" />
                  قالب هوشمند استوان کیش
                </span>
              </div>
              <pre className="font-mono text-[10px] text-gray-300 leading-relaxed overflow-x-auto whitespace-pre-wrap select-all max-h-[220px] scrollbar-thin pr-1 text-right" dir="rtl">
                {reportPreview}
              </pre>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
