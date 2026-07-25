import { motion } from 'motion/react';
import { MaterialRequest } from '../types';
import { 
  Calendar, 
  FileText, 
  Warehouse, 
  User, 
  ArrowLeft,
  Layers,
  Tag
} from 'lucide-react';

interface RequestCardProps {
  key?: string;
  request: MaterialRequest;
  onSelect: () => void;
}

export default function RequestCard({
  request,
  onSelect
}: RequestCardProps) {
  // Status visual configurations
  const statusConfig = {
    completed: {
      border: 'border-neon-green/20 hover:border-neon-green/60',
      shadow: 'hover:shadow-[0_0_15px_rgba(57,255,20,0.08)]',
      badgeClass: 'bg-neon-green/10 text-neon-green border-neon-green/20',
      text: 'تکمیل شده',
      glow: 'bg-neon-green',
    },
    partial: {
      border: 'border-neon-blue/20 hover:border-neon-blue/60',
      shadow: 'hover:shadow-[0_0_15px_rgba(0,240,255,0.08)]',
      badgeClass: 'bg-neon-blue/10 text-neon-blue border-neon-blue/20',
      text: 'تحویل ناقص',
      glow: 'bg-neon-blue',
    },
    pending: {
      border: 'border-neon-pink/20 hover:border-neon-pink/60',
      shadow: 'hover:shadow-[0_0_15px_rgba(255,0,127,0.08)]',
      badgeClass: 'bg-neon-pink/10 text-neon-pink border-neon-pink/20',
      text: 'در انتظار تأمین',
      glow: 'bg-neon-pink',
    },
  }[request.status];

  // Priority styling
  const priorityConfig = {
    normal: {
      text: 'عادی',
      badge: 'bg-gray-800/80 text-gray-400 border-white/5',
    },
    high: {
      text: 'فوری بالا',
      badge: 'bg-neon-blue/10 text-neon-blue border-neon-blue/20',
    },
    critical: {
      text: '⚠️ بحرانی (RIG DOWN)',
      badge: 'bg-neon-pink/15 text-neon-pink border-neon-pink/20 animate-pulse font-black',
    },
  }[request.priority];

  // Calculate overall progress of items
  const totalRequested = request.items.reduce((sum, item) => sum + item.requested, 0);
  const totalDelivered = request.items.reduce((sum, item) => sum + item.delivered, 0);
  const progressPercent = totalRequested > 0 ? (totalDelivered / totalRequested) * 100 : 0;

  return (
    <motion.div
      layout
      onClick={onSelect}
      whileHover={{ y: -4 }}
      className={`bg-[#141521]/90 backdrop-blur-md border rounded-2xl p-4 cursor-pointer transition-all duration-300 flex flex-col justify-between relative overflow-hidden select-none ${statusConfig.border} ${statusConfig.shadow}`}
      id={`request-card-${request.id}`}
    >
      {/* Background glow accent */}
      <div className={`absolute -top-12 -right-12 w-24 h-24 rounded-full filter blur-xl opacity-5 pointer-events-none ${statusConfig.glow}`} />

      <div className="space-y-3">
        {/* Card Header */}
        <div className="flex justify-between items-start border-b border-white/5 pb-2">
          <div className="flex flex-col gap-0.5">
            <span className="text-sm font-black text-white font-mono tracking-wide flex items-center gap-1.5">
              {request.reqNo}
              <span className={`text-[8px] px-1.5 py-0.5 rounded border leading-none ${priorityConfig.badge}`}>
                {priorityConfig.text}
              </span>
            </span>
          </div>
          
          <span className={`text-[9px] font-black px-2 py-0.5 rounded-full border ${statusConfig.badgeClass}`}>
            {statusConfig.text}
          </span>
        </div>

        {/* Info Grid (Compact) */}
        <div className="grid grid-cols-2 gap-2 text-[10px]">
          {/* PO */}
          <div className="flex items-center gap-1.5 bg-gray-950/20 px-2 py-1 rounded-lg border border-white/2">
            <FileText className="w-3.5 h-3.5 text-neon-purple shrink-0" />
            <span className="text-gray-500 font-bold">سفارش خرید:</span>
            <span className="text-white font-bold font-mono truncate">
              {request.poNo ? request.poNo : <span className="text-neon-pink/50 text-[9px] font-normal font-sans">ثبت نشده</span>}
            </span>
          </div>

          {/* Date */}
          <div className="flex items-center gap-1.5 bg-gray-950/20 px-2 py-1 rounded-lg border border-white/2">
            <Calendar className="w-3.5 h-3.5 text-neon-blue shrink-0" />
            <span className="text-gray-500 font-bold">تاریخ ثبت:</span>
            <span className="text-white font-bold font-mono truncate">{request.date}</span>
          </div>

          {/* Warehouse (Full spanning) */}
          <div className="flex items-center gap-1.5 bg-gray-950/20 px-2 py-1 rounded-lg border border-white/2 col-span-2">
            <Warehouse className="w-3.5 h-3.5 text-neon-green shrink-0" />
            <span className="text-gray-500 font-bold shrink-0">انبار مبدأ (یارد اهواز):</span>
            <span className="text-gray-300 font-extrabold truncate" title={request.warehouse}>{request.warehouse}</span>
          </div>

          {/* Operator */}
          <div className="flex items-center gap-1.5 bg-gray-950/20 px-2 py-1 rounded-lg border border-white/2 col-span-2">
            <User className="w-3.5 h-3.5 text-gray-400 shrink-0" />
            <span className="text-gray-500 font-bold shrink-0">مسئول پیگیری:</span>
            <span className="text-gray-300 font-bold truncate">{request.operatorName}</span>
          </div>

          {/* Requesting Unit (if exists) */}
          {request.requestingUnit && (
            <div className="flex items-center gap-1.5 bg-gray-950/20 px-2 py-1 rounded-lg border border-white/2 col-span-2">
              <Tag className="w-3.5 h-3.5 text-neon-blue shrink-0" />
              <span className="text-gray-500 font-bold shrink-0">واحد متقاضی:</span>
              <span className="text-gray-300 font-semibold truncate">{request.requestingUnit}</span>
            </div>
          )}
        </div>

        {/* Compact Items & Progress Summary */}
        <div className="pt-1.5 border-t border-white/5 flex items-center justify-between gap-3 text-[10px]">
          <div className="flex items-center gap-1 text-gray-400 font-bold">
            <Layers className="w-3.5 h-3.5 text-neon-purple shrink-0" />
            <span>تعداد اقلام:</span>
            <span className="text-white font-black">{request.items.length} ردیف کالا</span>
          </div>

          <div className="flex items-center gap-2 flex-1 justify-end max-w-[120px]">
            <span className="text-[9px] font-mono font-black text-gray-450 shrink-0">
              {Math.round(progressPercent)}%
            </span>
            <div className="w-full h-1.5 bg-gray-950 rounded-full overflow-hidden p-[1px] border border-white/5">
              <div 
                className={`h-full rounded-full ${progressPercent === 100 ? 'bg-neon-green' : 'bg-neon-blue'}`}
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Click suggestion badge */}
      <div className="mt-3 pt-1.5 border-t border-white/5 flex items-center justify-between text-[9px] text-neon-purple font-black group">
        <span>مشاهده جزئیات کامل و مدیریت</span>
        <ArrowLeft className="w-3 h-3 transition-transform duration-250 group-hover:-translate-x-0.5" />
      </div>
    </motion.div>
  );
}
