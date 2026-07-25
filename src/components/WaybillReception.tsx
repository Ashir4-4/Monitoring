import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { MaterialRequest, MaterialItem } from '../types';
import { 
  Truck, 
  Search, 
  CheckCircle2, 
  Clock, 
  FileText, 
  Calendar, 
  User, 
  AlertTriangle,
  Plus,
  Minus,
  ArrowLeftRight,
  ClipboardCheck,
  TrendingDown,
  FileCheck2
} from 'lucide-react';

interface WaybillReceptionProps {
  requests: MaterialRequest[];
  onUpdateRequest: (updatedRequest: MaterialRequest) => void;
  onLogAdd: (log: string) => void;
}

export default function WaybillReception({ requests, onUpdateRequest, onLogAdd }: WaybillReceptionProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRequest, setSelectedRequest] = useState<MaterialRequest | null>(null);
  
  // Waybill metadata
  const [waybillNo, setWaybillNo] = useState('');
  const [driverName, setDriverName] = useState('');
  const [vehiclePlate, setVehiclePlate] = useState('');
  const [receptionDate, setReceptionDate] = useState('1405/04/18');
  
  // Object holding the incoming quantities for each item in the active request
  // Key is itemId, value is the number of units arriving in this waybill
  const [incomingQtys, setIncomingQtys] = useState<Record<string, number>>({});
  const [receptionSuccess, setReceptionSuccess] = useState(false);

  // Auto-suggest requests that have pending items
  const eligibleRequests = requests.filter(req => 
    req.status !== 'completed' && 
    (req.reqNo.toLowerCase().includes(searchQuery.toLowerCase()) || 
     req.poNo.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  // Handle selecting a request to process
  const handleSelectRequest = (req: MaterialRequest) => {
    setSelectedRequest(req);
    setSearchQuery(req.reqNo);
    
    // Initialize incoming quantities to 0 or outstanding balance
    const initialQtys: Record<string, number> = {};
    req.items.forEach(item => {
      const outstanding = item.requested - item.delivered;
      initialQtys[item.id] = Math.max(0, outstanding); // Default to full outstanding for convenience, user can adjust
    });
    setIncomingQtys(initialQtys);
    setReceptionSuccess(false);
  };

  const handleQtyChange = (itemId: string, val: number, maxAllowed: number) => {
    const cleanVal = Math.max(0, Math.min(maxAllowed, val));
    setIncomingQtys(prev => ({
      ...prev,
      [itemId]: cleanVal
    }));
  };

  const handleSubmitReception = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRequest) return;
    if (!waybillNo.trim()) {
      alert('لطفاً شماره بارنامه را وارد کنید.');
      return;
    }

    // Process delivery update
    let hasArrivedItems = false;
    const updatedItems = selectedRequest.items.map(item => {
      const incoming = incomingQtys[item.id] || 0;
      if (incoming > 0) {
        hasArrivedItems = true;
      }
      return {
        ...item,
        delivered: Math.min(item.requested, item.delivered + incoming)
      };
    });

    if (!hasArrivedItems) {
      alert('هیچ کالایی برای تخلیه و وصول در این بارنامه مشخص نشده است (تعداد اقلام ورودی صفر است).');
      return;
    }

    // Determine new request status
    const allCompleted = updatedItems.every(item => item.delivered === item.requested);
    const anyDelivered = updatedItems.some(item => item.delivered > 0);
    const newStatus = allCompleted ? 'completed' : (anyDelivered ? 'partial' : 'pending');

    // Create detailed history log
    const now = new Date();
    const timeString = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    
    // Build descriptive details about what arrived
    const arrivedSummary = selectedRequest.items
      .map(item => {
        const incoming = incomingQtys[item.id] || 0;
        return incoming > 0 ? `${item.name} (${incoming} ${item.unit})` : '';
      })
      .filter(Boolean)
      .join('، ');

    const newHistoryEntry = {
      id: `history-wb-${Date.now()}`,
      timestamp: timeString,
      action: 'تخلیه و وصول بارنامه',
      operator: 'سرپرست انبار دکل P21',
      details: `وصول بارنامه شماره ${waybillNo} (راننده: ${driverName || 'نامشخص'}، پلاک: ${vehiclePlate || 'نامشخص'}) شامل: ${arrivedSummary}`
    };

    const updatedRequest: MaterialRequest = {
      ...selectedRequest,
      status: newStatus,
      items: updatedItems,
      history: [newHistoryEntry, ...selectedRequest.history]
    };

    onUpdateRequest(updatedRequest);
    onLogAdd(`RECEPTION: Processed Waybill #${waybillNo} for Request ${selectedRequest.reqNo}. Items updated.`);
    
    setReceptionSuccess(true);
    
    // Clear fields
    setTimeout(() => {
      setSelectedRequest(null);
      setSearchQuery('');
      setWaybillNo('');
      setDriverName('');
      setVehiclePlate('');
      setReceptionSuccess(false);
    }, 3000);
  };

  return (
    <div className="bg-[#141521]/80 backdrop-blur-md border border-white/10 p-6 rounded-2xl relative overflow-hidden shadow-2xl" id="waybill-reception-panel">
      {/* Top ambient color lines */}
      <div className="absolute top-0 left-0 w-full h-[2px] bg-gradient-to-r from-transparent via-neon-purple to-transparent opacity-50" />

      {/* Header */}
      <div className="flex items-center justify-between mb-4 border-b border-white/10 pb-3">
        <div className="flex items-center gap-2">
          <Truck className="w-5 h-5 text-neon-purple" />
          <h2 className="text-base font-bold text-white">سامانه هوشمند ثبت بارنامه و وصول متریال (انبار دکل P21)</h2>
        </div>
        <span className="text-[10px] bg-neon-purple/15 text-neon-purple border border-neon-purple/30 px-2.5 py-0.5 rounded font-bold">
          کنترل لجستیک ورودی
        </span>
      </div>

      <p className="text-[11px] text-gray-400 mb-4 leading-relaxed font-medium">
        زمانی که راننده تریلر به همراه <strong className="text-white">بارنامه</strong> وارد انبار دکل P21 می‌شود، کافیست شماره درخواست یا شماره سفارش درج شده روی بارنامه را وارد کنید تا لیست تدارکاتی کالا لود شده و به راحتی تعداد ورودی را تعیین و ثبت انبار نمایید.
      </p>

      {/* Waybill process form */}
      {!selectedRequest ? (
        <div className="space-y-4">
          <div className="relative">
            <span className="block text-[10px] text-gray-500 font-bold mb-1.5">جستجوی شماره درخواست یا PO روی برگه بارنامه:</span>
            <div className="relative">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="مثلاً REQ-1402/105 یا شماره PO..."
                className="w-full bg-gray-950/70 border border-white/10 rounded-xl pr-10 pl-3 py-2.5 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-neon-purple font-mono"
              />
              <Search className="w-4 h-4 text-gray-500 absolute right-3.5 top-1/2 -translate-y-1/2" />
            </div>
          </div>

          {/* Autocomplete / Select List */}
          <div className="bg-gray-950/40 rounded-xl border border-white/5 p-2 max-h-48 overflow-y-auto divide-y divide-white/5">
            {searchQuery.trim() === '' ? (
              <div className="p-3 text-center text-gray-500 text-[11px]">
                شماره درخواست بارنامه را تایپ کنید تا سند مربوطه بازیابی شود.
              </div>
            ) : eligibleRequests.length === 0 ? (
              <div className="p-3 text-center text-neon-pink text-[11px] font-bold">
                ⚠️ هیچ درخواست فعالی با این شماره دارای کسری در انبار نیست!
              </div>
            ) : (
              eligibleRequests.map(req => {
                const pendingCount = req.items.filter(i => i.requested - i.delivered > 0).length;
                return (
                  <button
                    key={req.id}
                    onClick={() => handleSelectRequest(req)}
                    className="w-full text-right p-2.5 hover:bg-neon-purple/15 text-[11px] text-gray-300 hover:text-white flex items-center justify-between transition-all"
                  >
                    <div>
                      <span className="font-bold text-white font-mono block">{req.reqNo}</span>
                      <span className="text-[9.5px] text-gray-400 mt-0.5 block">{req.warehouse} • {req.operatorName}</span>
                    </div>
                    <div className="text-left font-mono">
                      <span className="text-[9px] bg-yellow-500/10 text-yellow-500 border border-yellow-500/20 px-2 py-0.5 rounded block">
                        {pendingCount} ردیف کسری متریال
                      </span>
                      <span className="text-[8.5px] text-gray-500 mt-1 block">PO: {req.poNo}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <motion.form 
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          onSubmit={handleSubmitReception}
          className="space-y-4 bg-gray-950/40 border border-white/5 p-4 rounded-xl relative"
        >
          {receptionSuccess && (
            <div className="absolute inset-0 bg-[#11121d] z-20 flex flex-col items-center justify-center text-center p-4">
              <CheckCircle2 className="w-12 h-12 text-neon-green mb-2 animate-bounce" />
              <h3 className="text-sm font-black text-white">تحویل کالا با موفقیت ثبت شد</h3>
              <p className="text-[10px] text-gray-400 mt-1 leading-relaxed">
                تعدادی از اقلام متریال با بارنامه شماره <strong className="text-neon-purple">{waybillNo}</strong> در انبار دکل P21 تخلیه شده و در سیستم مانیتورینگ متریال و کاردکس‌ها ثبت گردید. گزارش پیشرفت به روز شد!
              </p>
            </div>
          )}

          {/* Quick Info Bar */}
          <div className="bg-[#141521] border border-white/5 p-3 rounded-xl flex flex-wrap justify-between items-center gap-3 text-[10.5px]">
            <div className="space-y-1">
              <div className="flex items-center gap-1">
                <FileText className="w-3.5 h-3.5 text-neon-blue" />
                <span className="text-gray-400 font-bold">درخواست:</span>
                <span className="font-mono text-white font-bold">{selectedRequest.reqNo}</span>
              </div>
              <div className="text-gray-500">
                انبار مبدأ: <strong className="text-white">{selectedRequest.warehouse}</strong>
              </div>
            </div>
            
            <button
              type="button"
              onClick={() => setSelectedRequest(null)}
              className="text-neon-pink hover:underline font-bold text-[10px]"
            >
              لغو و تغییر سند درخواست
            </button>
          </div>

          {/* Waybill Details Fields */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-white/5 p-3 rounded-xl border border-white/5">
            <div className="space-y-1">
              <label className="block text-[10px] text-gray-400 font-bold">شماره برگه بارنامه <span className="text-neon-pink">*</span></label>
              <input
                type="text"
                required
                value={waybillNo}
                onChange={(e) => setWaybillNo(e.target.value)}
                placeholder="مثلاً ۹۸۷۶۵"
                dir="ltr"
                className="w-full bg-gray-950/70 border border-white/5 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-neon-purple transition-all font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[10px] text-gray-400 font-bold">نام راننده تریلر</label>
              <input
                type="text"
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
                placeholder="نام راننده حمل کالا"
                className="w-full bg-gray-950/70 border border-white/5 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-neon-purple transition-all"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[10px] text-gray-400 font-bold">شماره پلاک تریلر</label>
              <input
                type="text"
                value={vehiclePlate}
                onChange={(e) => setVehiclePlate(e.target.value)}
                placeholder="مثلاً ایران ۲۴-۵۶۷ ج ۱۲"
                className="w-full bg-gray-950/70 border border-white/5 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-neon-purple transition-all"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[10px] text-gray-400 font-bold">تاریخ وصول به انبار دکل</label>
              <input
                type="text"
                value={receptionDate}
                onChange={(e) => setReceptionDate(e.target.value)}
                placeholder="۱۴۰۵/۰۴/۱۸"
                className="w-full bg-gray-950/70 border border-white/5 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-neon-purple transition-all text-center font-mono"
              />
            </div>
          </div>

          {/* List of items to specify arrival quantites */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-gray-300 flex items-center gap-1 border-b border-white/5 pb-1.5">
              <ClipboardCheck className="w-4 h-4 text-neon-green" />
              تعیین اقلام تحویلی بارنامه وارد شده به انبار دکل P21:
            </h4>

            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {selectedRequest.items.map((item) => {
                const outstanding = item.requested - item.delivered;
                const incoming = incomingQtys[item.id] || 0;
                
                return (
                  <div 
                    key={item.id}
                    className="bg-gray-900/60 border border-white/5 p-3 rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-black text-white">{item.name}</span>
                        {item.partNumber && (
                          <code className="text-[10px] bg-white/5 text-neon-blue px-1.5 py-0.2 rounded font-mono">{item.partNumber}</code>
                        )}
                      </div>
                      
                      <div className="flex items-center gap-4 text-[10px] text-gray-500 font-bold">
                        <span>کل درخواستی: <strong className="text-white font-mono">{item.requested} {item.unit}</strong></span>
                        <span>قبلاً رسیده: <strong className="text-neon-green font-mono">{item.delivered} {item.unit}</strong></span>
                        <span>باقیمانده کسری: <strong className="text-neon-pink font-mono">{outstanding} {item.unit}</strong></span>
                      </div>
                    </div>

                    {/* interactive incoming counter */}
                    <div className="flex items-center gap-2 border-t md:border-t-0 border-white/5 pt-2 md:pt-0 shrink-0">
                      <span className="text-[10px] text-gray-400 font-bold">ورودی این بارنامه:</span>
                      
                      <div className="flex items-center bg-gray-950 border border-white/15 rounded-lg overflow-hidden">
                        <button
                          type="button"
                          onClick={() => handleQtyChange(item.id, incoming - 1, outstanding)}
                          disabled={incoming <= 0}
                          className="px-2 py-1 text-gray-400 hover:text-white hover:bg-white/5 transition-all disabled:opacity-20 cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        
                        <input
                          type="number"
                          value={incoming}
                          onChange={(e) => handleQtyChange(item.id, parseInt(e.target.value) || 0, outstanding)}
                          className="w-12 bg-transparent text-center text-xs text-white font-mono font-bold focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        />

                        <button
                          type="button"
                          onClick={() => handleQtyChange(item.id, incoming + 1, outstanding)}
                          disabled={incoming >= outstanding}
                          className="px-2 py-1 text-gray-400 hover:text-white hover:bg-white/5 transition-all disabled:opacity-20 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleQtyChange(item.id, outstanding, outstanding)}
                        className="text-[9px] bg-neon-purple/10 border border-neon-purple/20 text-neon-purple hover:bg-neon-purple/20 px-2 py-1.5 rounded transition-all font-bold cursor-pointer"
                      >
                        وصول کامل کسری
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Form Actions */}
          <div className="flex justify-between items-center border-t border-white/5 pt-3 mt-1">
            <div className="text-[10px] text-gray-500 flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5 text-yellow-500" />
              <span>پس از وصول متریال، وضعیت و سوابق تراکنش این کالاها اتوماتیک آپدیت می‌شود.</span>
            </div>
            
            <button
              type="submit"
              className="bg-neon-purple hover:bg-neon-purple/90 text-white font-black text-xs px-5 py-2.5 rounded-xl shadow-lg shadow-neon-purple/10 hover:shadow-neon-purple/25 transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <FileCheck2 className="w-4 h-4" />
              <span>تایید نهایی تخلیه و ثبت وصول کالا</span>
            </button>
          </div>
        </motion.form>
      )}
    </div>
  );
}
