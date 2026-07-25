import { motion } from 'motion/react';
import { MaterialRequest } from '../types';
import { 
  FileText, 
  CheckCircle2, 
  AlertCircle, 
  Clock, 
  Percent, 
  ShieldAlert
} from 'lucide-react';

interface MetricsSummaryProps {
  requests: MaterialRequest[];
}

export default function MetricsSummary({ requests }: MetricsSummaryProps) {
  const total = requests.length;
  const completed = requests.filter(r => r.status === 'completed').length;
  const partial = requests.filter(r => r.status === 'partial').length;
  const pending = requests.filter(r => r.status === 'pending').length;

  const criticalPriorityCount = requests.filter(r => r.priority === 'critical').length;

  // Calculate overall items fulfillment percentage
  let totalRequested = 0;
  let totalDelivered = 0;
  let totalItemLines = 0;

  requests.forEach(r => {
    r.items.forEach(item => {
      totalRequested += item.requested;
      totalDelivered += item.delivered;
      totalItemLines++;
    });
  });

  const overallProgress = totalRequested > 0 ? Math.round((totalDelivered / totalRequested) * 100) : 0;

  const statItems = [
    {
      id: 'stat-total',
      label: 'کل درخواست‌ها',
      value: total,
      icon: FileText,
      color: 'text-neon-purple',
      borderColor: 'border-neon-purple/20',
      bgGlow: 'bg-neon-purple/5',
      subText: 'کل پرونده‌های فعال'
    },
    {
      id: 'stat-completed',
      label: 'تحویل کامل',
      value: completed,
      icon: CheckCircle2,
      color: 'text-neon-green',
      borderColor: 'border-neon-green/30',
      bgGlow: 'bg-neon-green/5',
      subText: `${total > 0 ? Math.round((completed / total) * 100) : 0}% نرخ ترخیص کامل`
    },
    {
      id: 'stat-partial',
      label: 'تحویل ناقص',
      value: partial,
      icon: AlertCircle,
      color: 'text-neon-blue',
      borderColor: 'border-neon-blue/30',
      bgGlow: 'bg-neon-blue/5',
      subText: 'دارای کسری کالا'
    },
    {
      id: 'stat-pending',
      label: 'در انتظار تامین',
      value: pending,
      icon: Clock,
      color: 'text-neon-pink',
      borderColor: 'border-neon-pink/30',
      bgGlow: 'bg-neon-pink/5',
      subText: 'تامین نشده'
    },
  ];

  return (
    <div className="w-full space-y-6" id="metrics-summary-container">
      {/* Cards Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {statItems.map((stat, idx) => {
          const Icon = stat.icon;
          return (
            <motion.div
              key={stat.id}
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: idx * 0.08 }}
              className={`bg-[#141521]/80 backdrop-blur-md border ${stat.borderColor} p-4 rounded-2xl flex flex-col justify-between h-32 relative overflow-hidden group transition-all duration-300 hover:-translate-y-1`}
              id={`stat-card-${stat.id}`}
            >
              {/* Futuristic Background Glow Accent */}
              <div className={`absolute top-0 right-0 w-24 h-24 rounded-bl-full pointer-events-none transition-opacity duration-300 opacity-20 group-hover:opacity-40 ${stat.bgGlow}`} />
              
              <div className="flex justify-between items-start z-10">
                <span className="text-xs font-bold text-gray-400">{stat.label}</span>
                <div className={`p-1.5 rounded-xl bg-gray-950/50 border border-white/5 ${stat.color}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              
              <div className="mt-2 z-10">
                <div className="flex items-baseline gap-1">
                  <span className="text-3xl font-extrabold tracking-tight text-white group-hover:scale-105 transition-transform duration-300 font-mono">
                    {stat.value}
                  </span>
                  <span className="text-[10px] text-gray-500 font-bold">مورد</span>
                </div>
                <p className="text-[10px] text-gray-400 font-medium mt-1 border-t border-white/5 pt-1">
                  {stat.subText}
                </p>
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Advanced Double Insights Bar */}
      <div className="grid grid-cols-1 gap-6">
        
        {/* Progress & Integrity Bar */}
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.3 }}
          className="bg-[#141521]/60 backdrop-blur-md border border-white/10 p-5 rounded-2xl flex flex-col justify-between gap-4"
          id="global-progress-card"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-neon-blue/10 border border-neon-blue/20 text-neon-blue">
                <Percent className="w-5 h-5 animate-pulse" />
              </div>
              <div>
                <h3 className="text-sm font-black text-white">درصد تحقق تحویل کالا و متریال</h3>
                <p className="text-[11px] text-gray-400 mt-0.5">مجموع اقلام بارگیری‌شده نسبت به درخواستی دکل‌ها</p>
              </div>
            </div>
            {criticalPriorityCount > 0 && (
              <div className="flex items-center gap-1.5 bg-neon-pink/10 border border-neon-pink/30 text-neon-pink text-[10px] font-black px-2.5 py-1 rounded-full animate-bounce">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                <span>{criticalPriorityCount} دکل در وضعیت RIG DOWN!</span>
              </div>
            )}
          </div>

          <div className="space-y-2 pt-2">
            <div className="flex items-center gap-4">
              <div className="relative w-full h-4 bg-gray-950 rounded-full overflow-hidden border border-white/5 p-[2px]">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${overallProgress}%` }}
                  transition={{ duration: 1.2, ease: 'easeOut' }}
                  className="h-full bg-gradient-to-r from-neon-pink via-neon-blue to-neon-green rounded-full relative"
                >
                  <div className="absolute top-0 right-0 h-full w-4 bg-white/20 blur-xs animate-pulse" />
                </motion.div>
              </div>
              <span className="text-xl font-black font-mono text-neon-blue min-w-[55px] text-left">
                {overallProgress}%
              </span>
            </div>
            
            <div className="flex justify-between items-center text-[10px] text-gray-500 font-medium px-1">
              <span>تعداد کل ردیف اقلام: <strong className="text-gray-300 font-mono font-bold">{totalItemLines}</strong> ردیف کالا</span>
              <span>تأمین شده: <strong className="text-neon-green font-mono font-bold">{totalDelivered}</strong> از <strong className="text-white font-mono font-bold">{totalRequested}</strong> کل</span>
            </div>
          </div>
        </motion.div>

      </div>
    </div>
  );
}
