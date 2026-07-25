import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { MaterialRequest, MaterialItem } from '../types';
import { 
  ArrowRight,
  Send, 
  Edit, 
  Trash2, 
  Calendar, 
  FileText, 
  CheckCircle2, 
  AlertTriangle, 
  Warehouse, 
  User, 
  History, 
  Clock, 
  Tag,
  Printer,
  ChevronDown,
  ChevronUp
} from 'lucide-react';

interface RequestDetailProps {
  request: MaterialRequest;
  onSendToTelegram: (request: MaterialRequest) => void | Promise<any>;
  onEdit: (request: MaterialRequest) => void;
  onDelete: (id: string) => void;
  onQuickUpdateQty: (requestId: string, itemId: string, newQty: number) => void;
  isSending: boolean;
  onBack: () => void;
}

export default function RequestDetail({
  request,
  onSendToTelegram,
  onEdit,
  onDelete,
  onQuickUpdateQty,
  isSending,
  onBack
}: RequestDetailProps) {
  const [showHistory, setShowHistory] = useState(true);

  const handlePrint = () => {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const itemsHtml = request.items.map((item, idx) => `
      <tr>
        <td style="border: 1px solid #000; padding: 6px; text-align: center;">${idx + 1}</td>
        <td style="border: 1px solid #000; padding: 6px; text-align: right;">${item.name}</td>
        <td style="border: 1px solid #000; padding: 6px; text-align: center; font-family: monospace;">${item.partNumber || '-'}</td>
        <td style="border: 1px solid #000; padding: 6px; text-align: center;">${item.requested}</td>
        <td style="border: 1px solid #000; padding: 6px; text-align: center;">${item.delivered}</td>
        <td style="border: 1px solid #000; padding: 6px; text-align: center;">${item.unit}</td>
        <td style="border: 1px solid #000; padding: 6px; text-align: center;">${item.requested - item.delivered === 0 ? 'تکمیل' : 'کسری کالا'}</td>
      </tr>
    `).join('');

    const htmlContent = `
      <!DOCTYPE html>
      <html lang="fa" dir="rtl">
      <head>
        <meta charset="UTF-8">
        <style>
          body { font-family: Tahoma, sans-serif; padding: 20px; background: #fff; color: #000; line-height: 1.4; }
          .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #000; padding-bottom: 10px; margin-bottom: 20px; }
          .details-table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 12px; }
          .details-table td { padding: 6px; border: 1px solid #ddd; }
          .items-table { width: 100%; border-collapse: collapse; margin-bottom: 40px; font-size: 11px; }
          .items-table th { background: #f2f2f2; border: 1px solid #000; padding: 8px; text-align: center; }
          .signatures { display: flex; justify-content: space-between; margin-top: 50px; font-size: 11px; }
          .sig-box { text-align: center; width: 30%; border-top: 1px dashed #000; padding-top: 10px; font-weight: bold; }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <h2 style="margin: 0; font-size: 16px;">شرکت خدمات حفاری استوان کیش</h2>
            <p style="margin: 3px 0 0 0; font-size: 10px; color: #555;">پورتال لجستیک و عملیات انبار دکل حفاری P21</p>
          </div>
          <div style="text-align: center;">
            <h1 style="margin: 0; font-size: 18px;">حواله تحویل متریال و کالا (انبار دکل P21)</h1>
          </div>
          <div style="text-align: left; font-size: 10px;">
            <p style="margin: 2px 0;"><b>شماره سند:</b> ${request.reqNo}</p>
            <p style="margin: 2px 0;"><b>تاریخ:</b> ${request.date}</p>
            <p style="margin: 2px 0;"><b>فوریت:</b> ${request.priority === 'critical' ? 'بحرانی (RIG DOWN)' : request.priority === 'high' ? 'فوری بالا' : 'عادی'}</p>
          </div>
        </div>

        <table class="details-table">
          <tr>
            <td><b>سفارش خرید (PO):</b> ${request.poNo}</td>
            <td><b>انبار مبدأ (یارد اهواز):</b> ${request.warehouse}</td>
          </tr>
          <tr>
            <td><b>مهندس مسئول:</b> ${request.operatorName}</td>
            <td><b>وضعیت تامین کلی:</b> ${request.status === 'completed' ? 'تکمیل شده' : request.status === 'partial' ? 'تحویل ناقص (کسری)' : 'در انتظار تامین'}</td>
          </tr>
          <tr>
            <td><b>واحد درخواست‌کننده:</b> ${request.requestingUnit || '-'}</td>
            <td><b>ارشد مربوطه:</b> ${request.seniorSupervisor || '-'}</td>
          </tr>
          <tr>
            <td colspan="2"><b>رئیس دستگاه:</b> ${request.rigManager || '-'}</td>
          </tr>
          ${request.notes ? `<tr><td colspan="2"><b>توضیحات انبار:</b> ${request.notes}</td></tr>` : ''}
        </table>

        <h3 style="font-size: 13px; margin-bottom: 10px;">لیست اقلام حواله شده</h3>
        <table class="items-table">
          <thead>
            <tr>
              <th style="width: 5%">ردیف</th>
              <th style="width: 45%">نام کالا و شرح مشخصات فنی</th>
              <th style="width: 15%">کد کالا / پارت نامبر</th>
              <th style="width: 10%">درخواستی</th>
              <th style="width: 10%">تحویلی</th>
              <th style="width: 8%">واحد</th>
              <th style="width: 12%">وضعیت</th>
            </tr>
          </thead>
          <tbody>
            ${itemsHtml}
          </tbody>
        </table>

        <div class="signatures">
          <div class="sig-box">امضای تحویل‌دهنده (انباردار یارد اهواز)</div>
          <div class="sig-box">امضای تایید تدارکات کالا</div>
          <div class="sig-box">امضای تحویل‌گیرنده (سرپرست دکل)</div>
        </div>
      </body>
      </html>
    `;

    iframe.contentDocument?.write(htmlContent);
    iframe.contentDocument?.close();

    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => {
        document.body.removeChild(iframe);
      }, 1000);
    }, 500);
  };

  const statusConfig = {
    completed: {
      border: 'border-neon-green/30',
      badgeClass: 'bg-neon-green/10 text-neon-green border-neon-green/30',
      text: 'تکمیل شده',
      glow: 'bg-neon-green',
    },
    partial: {
      border: 'border-neon-blue/30',
      badgeClass: 'bg-neon-blue/10 text-neon-blue border-neon-blue/30',
      text: 'تحویل ناقص',
      glow: 'bg-neon-blue',
    },
    pending: {
      border: 'border-neon-pink/30',
      badgeClass: 'bg-neon-pink/10 text-neon-pink border-neon-pink/30',
      text: 'در انتظار تأمین',
      glow: 'bg-neon-pink',
    },
  }[request.status];

  const priorityConfig = {
    normal: {
      text: 'عادی',
      badge: 'bg-gray-800 text-gray-300 border-white/5',
    },
    high: {
      text: 'فوری بالا',
      badge: 'bg-neon-blue/10 text-neon-blue border-neon-blue/20',
    },
    critical: {
      text: '⚠️ بحرانی (RIG DOWN!)',
      badge: 'bg-neon-pink/15 text-neon-pink border-neon-pink/30 animate-pulse font-black',
    },
  }[request.priority];

  return (
    <motion.div
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -15 }}
      className="bg-[#10111a]/95 border border-white/10 rounded-3xl p-6 sm:p-8 space-y-6 shadow-2xl relative overflow-hidden"
      id="request-detail-page"
    >
      {/* Glow highlight */}
      <div className={`absolute -top-24 -right-24 w-48 h-48 rounded-full filter blur-3xl opacity-15 pointer-events-none ${statusConfig.glow}`} />

      {/* Navigation and Top Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
        <button
          onClick={onBack}
          className="flex items-center gap-2 text-xs font-bold text-gray-400 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl px-4 py-2 transition-all"
        >
          <ArrowRight className="w-4 h-4" />
          <span>بازگشت به لیست درخواست‌ها</span>
        </button>

        <div className="flex items-center gap-2">
          <span className={`text-[11px] font-black px-3 py-1 rounded-full border ${statusConfig.badgeClass}`}>
            {statusConfig.text}
          </span>
          <span className={`text-[11px] font-black px-3 py-1 rounded-full border ${priorityConfig.badge}`}>
            {priorityConfig.text}
          </span>
        </div>
      </div>

      {/* Header Info */}
      <div className="space-y-2">
        <div className="text-[11px] text-gray-500 font-extrabold uppercase tracking-wider">سند اطلاعات کامل متریال</div>
        <h2 className="text-2xl font-black text-white flex items-center gap-2">
          <span>درخواست شماره:</span>
          <span className="font-mono text-neon-purple tracking-wide">{request.reqNo}</span>
        </h2>
      </div>

      {/* Info Grid Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* PO Number */}
        <div className="bg-gray-950/40 p-4 rounded-2xl border border-white/5 flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-neon-purple/10 border border-neon-purple/20 text-neon-purple">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[10px] text-gray-500 font-bold">سفارش خرید (PO)</div>
            <div className="text-sm font-black text-white font-mono mt-0.5">
              {request.poNo ? request.poNo : <span className="text-neon-pink/50 text-xs font-normal">ثبت نشده</span>}
            </div>
          </div>
        </div>

        {/* Date */}
        <div className="bg-gray-950/40 p-4 rounded-2xl border border-white/5 flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-neon-blue/10 border border-neon-blue/20 text-neon-blue">
            <Calendar className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[10px] text-gray-500 font-bold">تاریخ ثبت درخواست</div>
            <div className="text-sm font-black text-white font-mono mt-0.5">{request.date}</div>
          </div>
        </div>

        {/* Warehouse */}
        <div className="bg-gray-950/40 p-4 rounded-2xl border border-white/5 flex items-start gap-3 md:col-span-1">
          <div className="p-2.5 rounded-xl bg-neon-green/10 border border-neon-green/20 text-neon-green">
            <Warehouse className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[10px] text-gray-500 font-bold">انبار تحویل‌گیرنده</div>
            <div className="text-sm font-black text-white mt-0.5 truncate max-w-[220px]" title={request.warehouse}>
              {request.warehouse}
            </div>
          </div>
        </div>

        {/* Operator */}
        <div className="bg-gray-950/40 p-4 rounded-2xl border border-white/5 flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-gray-800 border border-white/10 text-gray-300">
            <User className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[10px] text-gray-500 font-bold">مسئول پیگیری انبار</div>
            <div className="text-sm font-bold text-gray-200 mt-0.5">{request.operatorName}</div>
          </div>
        </div>

        {/* Requesting Unit */}
        <div className="bg-gray-950/40 p-4 rounded-2xl border border-white/5 flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-neon-blue/10 border border-neon-blue/20 text-neon-blue">
            <Tag className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[10px] text-gray-500 font-bold">واحد درخواست‌کننده</div>
            <div className="text-sm font-bold text-gray-250 mt-0.5">{request.requestingUnit || '-'}</div>
          </div>
        </div>

        {/* Senior Supervisor */}
        <div className="bg-gray-950/40 p-4 rounded-2xl border border-white/5 flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-neon-pink/10 border border-neon-pink/20 text-neon-pink">
            <User className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[10px] text-gray-500 font-bold">ارشد مربوطه</div>
            <div className="text-sm font-bold text-gray-250 mt-0.5">{request.seniorSupervisor || '-'}</div>
          </div>
        </div>

        {/* Rig Manager */}
        {request.rigManager && (
          <div className="bg-gray-950/40 p-4 rounded-2xl border border-white/5 flex items-start gap-3 md:col-span-3">
            <div className="p-2.5 rounded-xl bg-neon-purple/10 border border-neon-purple/20 text-neon-purple">
              <User className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[10px] text-gray-500 font-bold">رئیس دستگاه دکل</div>
              <div className="text-sm font-bold text-gray-250 mt-0.5">{request.rigManager}</div>
            </div>
          </div>
        )}
      </div>

      {/* Notes */}
      {request.notes && (
        <div className="bg-neon-purple/5 border border-neon-purple/10 p-4 rounded-2xl space-y-1.5">
          <div className="text-xs font-extrabold text-neon-purple flex items-center gap-1.5">
            <Tag className="w-4 h-4" />
            <span>توضیحات تکمیلی انباردار:</span>
          </div>
          <p className="text-xs sm:text-sm text-gray-300 italic leading-relaxed">{request.notes}</p>
        </div>
      )}

      {/* Main Material Items List - Stylish and elegant table format */}
      <div className="space-y-3">
        <h3 className="text-sm font-black text-white flex items-center gap-2">
          <span className="w-1.5 h-4 bg-neon-purple rounded" />
          <span>اقلام و کالاهای فنی مهندسی حواله شده</span>
        </h3>

        <div className="overflow-x-auto border border-white/10 rounded-2xl bg-gray-950/40">
          <table className="w-full text-right border-collapse text-xs">
            <thead>
              <tr className="bg-gray-950/80 border-b border-white/10 text-gray-400 font-bold">
                <th className="p-4 text-center w-12">ردیف</th>
                <th className="p-4">شرح دقیق کالا و مشخصات فنی</th>
                <th className="p-4 text-center">کد کالا / پارت نامبر</th>
                <th className="p-4 text-center">واحد سنجش</th>
                <th className="p-4 text-center">تعداد درخواستی</th>
                <th className="p-4 text-center">مقدار تحویل شده</th>
                <th className="p-4 text-center w-[120px]">تنظیم سریع موجودی</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {request.items.map((item, index) => {
                const isCompleted = item.delivered === item.requested;
                const progressPct = item.requested > 0 ? (item.delivered / item.requested) * 100 : 0;
                
                return (
                  <tr key={item.id} className="hover:bg-white/2">
                    <td className="p-4 text-center font-bold text-gray-500 font-mono">{index + 1}</td>
                    <td className="p-4">
                      <div className="font-bold text-white text-[13px]">{item.name}</div>
                    </td>
                    <td className="p-4 text-center font-mono font-bold text-neon-purple">
                      {item.partNumber || '-'}
                    </td>
                    <td className="p-4 text-center text-gray-400 font-bold">{item.unit}</td>
                    <td className="p-4 text-center font-mono font-black text-gray-300">{item.requested}</td>
                    <td className="p-4 text-center">
                      <div className="flex flex-col items-center gap-1">
                        <span className={`font-mono font-black ${isCompleted ? 'text-neon-green' : progressPct > 0 ? 'text-neon-blue' : 'text-neon-pink'}`}>
                          {item.delivered}
                        </span>
                        {/* Progress visual mini bar */}
                        <div className="w-16 h-1.5 bg-gray-900 rounded-full overflow-hidden p-[1px] border border-white/5">
                          <div 
                            className={`h-full rounded-full ${isCompleted ? 'bg-neon-green' : 'bg-neon-blue'}`} 
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="p-4 text-center">
                      <div className="inline-flex items-center border border-white/10 rounded-lg overflow-hidden bg-gray-900">
                        <button
                          type="button"
                          onClick={() => onQuickUpdateQty(request.id, item.id, Math.max(0, item.delivered - 1))}
                          className="px-2.5 py-1.5 hover:bg-white/10 text-white font-bold text-sm border-l border-white/10 transition-colors"
                        >
                          -
                        </button>
                        <button
                          type="button"
                          onClick={() => onQuickUpdateQty(request.id, item.id, Math.min(item.requested, item.delivered + 1))}
                          className="px-2.5 py-1.5 hover:bg-white/10 text-white font-bold text-sm transition-colors"
                        >
                          +
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Collapsible History Audit logs (Always visible in Detail page) */}
      <div className="space-y-3">
        <button
          type="button"
          onClick={() => setShowHistory(!showHistory)}
          className="w-full flex items-center justify-between p-4 bg-gray-950/40 hover:bg-gray-950/70 border border-white/5 rounded-2xl transition-all"
        >
          <div className="flex items-center gap-2 text-sm font-black text-white">
            <History className="w-5 h-5 text-neon-blue" />
            <span>تاریخچه عملیات انبارداری و تغییرات حواله ({request.history.length})</span>
          </div>
          {showHistory ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
        </button>

        <AnimatePresence>
          {showHistory && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden bg-gray-950/80 rounded-2xl border border-white/5 p-4 space-y-3"
            >
              <div className="relative border-r-2 border-white/10 mr-2 pr-4 py-2 space-y-4">
                {request.history.map((log) => (
                  <div key={log.id} className="relative space-y-1">
                    {/* Circle icon marker */}
                    <div className="absolute -right-[23px] top-1.5 w-2.5 h-2.5 rounded-full bg-neon-blue border border-[#10111a]" />
                    
                    <div className="flex flex-wrap items-center justify-between text-xs font-semibold gap-1.5">
                      <span className="text-neon-blue font-black text-[11px] bg-neon-blue/5 border border-neon-blue/20 px-2 py-0.5 rounded">
                        {log.action}
                      </span>
                      <span className="font-mono text-[10px] text-gray-500">{log.timestamp}</span>
                    </div>
                    <p className="text-xs text-gray-300 leading-relaxed pr-1">{log.details}</p>
                    <div className="text-[10px] text-gray-400 font-medium pr-1">
                      اپراتور: <span className="text-gray-300 font-bold">{log.operator}</span>
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Action panel at the bottom */}
      <div className="border-t border-white/10 pt-6 flex flex-wrap gap-3">
        {/* Send to Telegram */}
        <button
          onClick={() => onSendToTelegram(request)}
          disabled={isSending}
          className="flex-1 min-w-[200px] bg-gradient-to-r from-neon-purple to-violet-600 hover:from-neon-purple hover:to-violet-500 text-white py-3 px-4 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-all shadow-md active:scale-98 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Send className="w-4 h-4 shrink-0" />
          <span>{isSending ? 'در حال ارسال به تلگرام...' : 'ارسال گزارش به تلگرام'}</span>
        </button>

        {/* Print slip */}
        <button
          onClick={handlePrint}
          className="bg-gray-900 border border-white/10 hover:border-neon-blue/30 text-gray-350 hover:text-neon-blue py-3 px-4 rounded-xl transition-all flex items-center justify-center gap-2 text-xs font-bold"
          title="چاپ حواله"
        >
          <Printer className="w-4.5 h-4.5" />
          <span>چاپ حواله کالا</span>
        </button>

        {/* Edit Request */}
        <button
          onClick={() => onEdit(request)}
          className="bg-gray-900 border border-white/10 hover:border-white/20 text-gray-300 hover:text-white py-3 px-4 rounded-xl transition-all flex items-center justify-center gap-2 text-xs font-bold"
          title="ویرایش درخواست"
        >
          <Edit className="w-4.5 h-4.5" />
          <span>ویرایش سند</span>
        </button>

        {/* Delete Request */}
        <button
          onClick={() => {
            onDelete(request.id);
            onBack();
          }}
          className="bg-gray-900 border border-white/10 hover:border-neon-pink/30 text-gray-300 hover:text-neon-pink py-3 px-4 rounded-xl transition-all flex items-center justify-center gap-2 text-xs font-bold"
          title="حذف کامل درخواست"
        >
          <Trash2 className="w-4.5 h-4.5" />
          <span>حذف درخواست</span>
        </button>
      </div>
    </motion.div>
  );
}
