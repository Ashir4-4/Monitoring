import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { BrainCircuit, X, Lock, Loader2, AlertTriangle, Flame, Gauge, Snowflake } from 'lucide-react';

interface AnalysisResult {
  code: string;
  name: string;
  unit?: string;
  currentQuantity?: number | null;
  totalRequested: number;
  occurrences: number;
  lastDate?: string;
  usageLevel: string;
  needsRestock: boolean;
  reason: string;
  rigSection: string;
  workUnit: string;
}

const ADMIN_TOKEN_KEY = 'okdc_admin_token';

export default function SmartInventoryAnalysis() {
  const [showPasswordGate, setShowPasswordGate] = useState(false);
  const [password, setPassword] = useState('');
  const [gateError, setGateError] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);

  const [showResults, setShowResults] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState('');
  const [results, setResults] = useState<AnalysisResult[]>([]);
  const [zeroStock, setZeroStock] = useState<AnalysisResult[]>([]);

  const getStoredToken = (): string | null => {
    try {
      const raw = sessionStorage.getItem(ADMIN_TOKEN_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed.exp && Date.now() > parsed.exp) return null;
      return parsed.token;
    } catch {
      return null;
    }
  };

  const runAnalysis = async (token: string) => {
    setIsAnalyzing(true);
    setAnalysisError('');
    setShowResults(true);
    try {
      const res = await fetch('/api/analyze-inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-token': token }
      });

      // Parse defensively: if the platform's proxy times out the request before our
      // server responds, it can return a plain-text body (e.g. "upstream error")
      // instead of JSON. Reading as text first and parsing ourselves means a
      // malformed body gives a friendly message instead of crashing.
      const raw = await res.text();
      let data: any;
      try {
        data = raw ? JSON.parse(raw) : {};
      } catch {
        throw new Error('پاسخ سرور نامعتبر بود (احتمالاً به دلیل کندی پردازش). چند لحظه صبر کنید و دوباره تلاش کنید.');
      }

      if (!res.ok) {
        if (res.status === 403) {
          // Token expired/invalid — clear it and ask again
          sessionStorage.removeItem(ADMIN_TOKEN_KEY);
          setShowResults(false);
          setShowPasswordGate(true);
          setGateError('نشست مدیر منقضی شده است. لطفاً دوباره رمز را وارد کنید.');
          return;
        }
        throw new Error(data.error || 'خطا در تحلیل موجودی.');
      }
      setResults(data.results || []);
      setZeroStock(data.zeroStock || []);
    } catch (err: any) {
      setAnalysisError(err.message || 'خطا در ارتباط با سرور.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleButtonClick = () => {
    const existingToken = getStoredToken();
    if (existingToken) {
      runAnalysis(existingToken);
    } else {
      setPassword('');
      setGateError('');
      setShowPasswordGate(true);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsVerifying(true);
    setGateError('');
    try {
      const res = await fetch('/api/admin/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password })
      });
      const data = await res.json();
      if (!res.ok) {
        setGateError(data.error || 'رمز اشتباه است.');
        return;
      }
      sessionStorage.setItem(ADMIN_TOKEN_KEY, JSON.stringify({
        token: data.token,
        exp: Date.now() + 25 * 60 * 1000
      }));
      setShowPasswordGate(false);
      setPassword('');
      runAnalysis(data.token);
    } catch (err) {
      setGateError('خطا در ارتباط با سرور.');
    } finally {
      setIsVerifying(false);
    }
  };

  const usageBadge = (level: string) => {
    if (level?.includes('پر')) {
      return (
        <span className="flex items-center gap-1 text-[10px] bg-neon-pink/10 text-neon-pink border border-neon-pink/30 px-2 py-0.5 rounded font-black">
          <Flame className="w-3 h-3" /> پرمصرف
        </span>
      );
    }
    if (level?.includes('متوسط')) {
      return (
        <span className="flex items-center gap-1 text-[10px] bg-yellow-500/10 text-yellow-400 border border-yellow-500/30 px-2 py-0.5 rounded font-black">
          <Gauge className="w-3 h-3" /> متوسط
        </span>
      );
    }
    return (
      <span className="flex items-center gap-1 text-[10px] bg-neon-blue/10 text-neon-blue border border-neon-blue/30 px-2 py-0.5 rounded font-black">
        <Snowflake className="w-3 h-3" /> کم‌مصرف
      </span>
    );
  };

  const unitColors: Record<string, string> = {
    'عملیات': 'bg-purple-500/10 text-purple-400 border-purple-500/30',
    'مکانیک': 'bg-blue-500/10 text-blue-400 border-blue-500/30',
    'برق': 'bg-yellow-500/10 text-yellow-400 border-yellow-500/30',
    'سیالات': 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30',
    'سازندگی': 'bg-green-500/10 text-green-400 border-green-500/30',
    'پشتیبانی': 'bg-gray-500/10 text-gray-400 border-gray-500/30',
  };

  const renderCard = (r: AnalysisResult, isZero: boolean) => (
    <div key={r.code} className={`bg-gray-950/40 border rounded-xl p-3 ${isZero ? 'border-neon-pink/40' : 'border-white/5'}`}>
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <p className="text-white font-bold text-xs">{r.name}</p>
          <p className="text-[10px] text-gray-500 font-mono">{r.code}</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap justify-end">
          {usageBadge(r.usageLevel)}
          <span className={`text-[10px] px-2 py-0.5 rounded font-black border ${unitColors[r.workUnit] || unitColors['پشتیبانی']}`}>
            🏷️ واحد: {r.workUnit}
          </span>
          {isZero && (
            <span className="text-[10px] bg-neon-pink/10 text-neon-pink border border-neon-pink/30 px-2 py-0.5 rounded font-black">
              موجودی صفر
            </span>
          )}
        </div>
      </div>
      <p className="text-[11px] text-gray-400 mt-2">{r.reason}</p>
      <p className="text-[11px] text-neon-blue mt-1">
        📍 قسمت دکل که استفاده می‌شود: {r.rigSection}
      </p>
      {typeof r.currentQuantity === 'number' && (
        <p className="text-[10px] text-gray-500 mt-1">
          📦 موجودی فعلی ثبت‌شده: <span className={r.currentQuantity <= 0 ? 'text-neon-pink font-bold' : 'text-neon-green font-bold'}>{r.currentQuantity} {r.unit || ''}</span>
        </p>
      )}
      <p className="text-[10px] text-gray-600 mt-1">
        سابقه: {r.occurrences} بار درخواست، مجموع {r.totalRequested} {r.unit || ''}
        {r.lastDate ? ` — آخرین درخواست: ${r.lastDate}` : ''}
      </p>
    </div>
  );

  return (
    <>
      {/* Fixed floating button — always present across the dashboard */}
      <button
        onClick={handleButtonClick}
        className="fixed bottom-6 left-6 z-40 flex items-center gap-2 bg-gradient-to-r from-neon-purple to-violet-600 hover:from-violet-500 hover:to-neon-purple text-white px-4 py-3 rounded-2xl font-bold text-xs shadow-2xl shadow-neon-purple/30 transition-all"
        title="تحلیل هوشمند مصرف و نیاز شارژ انبار (فقط ادمین)"
      >
        <BrainCircuit className="w-4 h-4" />
        <span className="hidden sm:inline">تحلیل هوشمند موجودی</span>
        <Lock className="w-3 h-3 opacity-70" />
      </button>

      {/* Password gate modal */}
      <AnimatePresence>
        {showPasswordGate && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4"
            onClick={() => setShowPasswordGate(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
              className="bg-[#141521] border border-white/10 rounded-2xl p-6 w-full max-w-sm shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-2 mb-4">
                <Lock className="w-5 h-5 text-neon-purple" />
                <h3 className="text-white font-bold text-sm">ورود مدیر — تحلیل هوشمند موجودی</h3>
              </div>
              <p className="text-xs text-gray-400 mb-4">این بخش فقط برای مدیر سیستم در دسترس است. لطفاً رمز مدیر را وارد کنید.</p>
              <form onSubmit={handleVerify} className="space-y-3">
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="رمز مدیر"
                  autoFocus
                  className="w-full bg-gray-950/60 border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-neon-purple"
                />
                {gateError && (
                  <p className="text-[11px] text-neon-pink flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" /> {gateError}
                  </p>
                )}
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={isVerifying || !password}
                    className="flex-1 bg-neon-purple hover:bg-violet-600 disabled:opacity-50 text-white py-2 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5"
                  >
                    {isVerifying ? <Loader2 className="w-4 h-4 animate-spin" /> : 'تایید و ورود'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPasswordGate(false)}
                    className="px-4 bg-gray-800 hover:bg-gray-700 text-gray-300 py-2 rounded-xl font-bold text-xs"
                  >
                    انصراف
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Results modal */}
      <AnimatePresence>
        {showResults && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4"
            onClick={() => setShowResults(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
              className="bg-[#141521] border border-white/10 rounded-2xl p-6 w-full max-w-3xl max-h-[85vh] overflow-y-auto shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-4 border-b border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <BrainCircuit className="w-5 h-5 text-neon-purple" />
                  <h3 className="text-white font-bold text-sm">تحلیل هوشمند مصرف و نیاز شارژ انبار</h3>
                </div>
                <button onClick={() => setShowResults(false)} className="text-gray-500 hover:text-white">
                  <X className="w-5 h-5" />
                </button>
              </div>

              {isAnalyzing && (
                <div className="flex flex-col items-center justify-center py-16 gap-3 text-gray-400">
                  <Loader2 className="w-8 h-8 animate-spin text-neon-purple" />
                  <p className="text-xs">در حال تحلیل تاریخچه مصرف با هوش مصنوعی...</p>
                </div>
              )}

              {!isAnalyzing && analysisError && (
                <div className="bg-neon-pink/10 border border-neon-pink/30 rounded-xl p-4 text-neon-pink text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" /> {analysisError}
                </div>
              )}

              {!isAnalyzing && !analysisError && (results.length > 0 || zeroStock.length > 0) && (
                <div className="space-y-5">
                  <p className="text-[10px] text-gray-500 bg-gray-950/40 border border-white/5 rounded-lg p-2">
                    فقط کالاهایی که نیاز به شارژ دارند نمایش داده می‌شوند. اگر فایل اکسل آپلودی شامل ستون «موجودی» باشد، تحلیل بر اساس همان موجودی واقعی انجام می‌شود؛ در غیر این صورت، «نیاز به شارژ» صرفاً یک تخمین بر اساس الگوی درخواست‌های قبلی است.
                  </p>

                  {zeroStock.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-neon-pink font-bold text-xs flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5" /> موجودی صفر ({zeroStock.length} قلم)
                      </h4>
                      <div className="space-y-3">
                        {zeroStock.map((r) => renderCard(r, true))}
                      </div>
                    </div>
                  )}

                  {results.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-orange-400 font-bold text-xs flex items-center gap-1.5">
                        <Gauge className="w-3.5 h-3.5" /> نیاز به شارژ ({results.length} قلم)
                      </h4>
                      <div className="space-y-3">
                        {results.map((r) => renderCard(r, false))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {!isAnalyzing && !analysisError && results.length === 0 && zeroStock.length === 0 && (
                <p className="text-center text-gray-500 text-xs py-10">هیچ کالایی نیاز به شارژ ندارد. 👍</p>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
