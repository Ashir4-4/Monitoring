import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { TelegramConfig } from '../types';
import { Send, Eye, EyeOff, Save, CheckCircle2, AlertTriangle, HelpCircle, RefreshCw } from 'lucide-react';

interface TelegramSettingsProps {
  config: TelegramConfig & { useSimulation: boolean };
  onConfigChange: (config: TelegramConfig & { useSimulation: boolean }) => void;
  onSendTestMessage: () => void;
  isSendingTest: boolean;
  testStatus: 'idle' | 'success' | 'failed';
}

export default function TelegramSettings({
  config,
  onConfigChange,
  onSendTestMessage,
  isSendingTest,
  testStatus
}: TelegramSettingsProps) {
  const [botToken, setBotToken] = useState('');
  const [chatId, setChatId] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [useSimulation, setUseSimulation] = useState(true);
  const [showToken, setShowToken] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const hasLoadedFromConfig = React.useRef(false);

  // Populate the form from the real synced config (server/DB-backed) the first time it
  // becomes available. We intentionally do NOT keep re-syncing on every prop change —
  // that used to overwrite the saved token whenever this panel re-rendered.
  useEffect(() => {
    if (hasLoadedFromConfig.current) return;
    if (!config) return;
    // Wait until the parent has actually finished loading config from the server
    // (an empty botToken + chatId + default flags is the "not loaded yet" shape).
    setBotToken(config.botToken || '');
    setChatId(config.chatId || '');
    setEnabled(config.enabled ?? true);
    setUseSimulation(config.useSimulation ?? true);
    if (config.botToken || config.chatId) {
      hasLoadedFromConfig.current = true;
    }
  }, [config]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onConfigChange({
      botToken,
      chatId,
      enabled,
      useSimulation
    });
    hasLoadedFromConfig.current = true;

    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 3000);
  };

  return (
    <div className="bg-[#141521]/80 backdrop-blur-md border border-white/10 p-6 rounded-2xl relative overflow-hidden shadow-2xl" id="telegram-settings-panel">
      {/* Background cyber accent lines */}
      <div className="absolute top-0 left-0 w-full h-[2px] bg-gradient-to-r from-transparent via-neon-purple to-transparent opacity-50" />
      
      <div className="flex items-center justify-between mb-5 border-b border-white/10 pb-3">
        <div className="flex items-center gap-2">
          <div className="w-2.5 h-2.5 rounded-full bg-neon-purple animate-ping" />
          <h2 className="text-base font-bold text-white">تنظیمات اتصال بات تلگرام</h2>
        </div>
        <span className="text-[10px] bg-neon-purple/15 text-neon-purple border border-neon-purple/30 px-2 py-0.5 rounded font-mono">
          Telegram API
        </span>
      </div>

      <form onSubmit={handleSave} className="space-y-4">
        {/* Toggle Mode: Simulation vs Real */}
        <div className="bg-gray-950/40 border border-white/5 rounded-xl p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-300 flex items-center gap-1">
              حالت شبیه‌ساز تلگرام (بدون نیاز به بات واقعی)
              <span className="group relative cursor-help">
                <HelpCircle className="w-3.5 h-3.5 text-gray-500 hover:text-gray-300" />
                <span className="absolute bottom-full right-0 mb-2 w-56 p-2 bg-gray-900 border border-white/10 text-[10px] text-gray-300 rounded-lg shadow-xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 z-50 leading-relaxed font-normal">
                  با فعال بودن این گزینه، گزارش‌ها در یک گوشی موبایل شبیه‌سازی‌شده در کنار صفحه نمایش داده می‌شوند.
                </span>
              </span>
            </span>
            <label className="relative inline-flex items-center cursor-pointer">
              <input 
                type="checkbox" 
                checked={useSimulation} 
                onChange={(e) => {
                  setUseSimulation(e.target.checked);
                  // Auto-save this particular value to state immediately so interaction is fluid
                  localStorage.setItem('tg_use_simulation', e.target.checked.toString());
                  onConfigChange({ botToken, chatId, enabled, useSimulation: e.target.checked });
                }}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-gray-800 peer-focus:outline-none rounded-full peer peer-checked:after:-translate-x-full peer-checked:after:content-[''] after:content-[''] after:absolute after:top-[2px] after:right-[2px] after:bg-gray-300 after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-neon-purple peer-checked:after:bg-white" />
            </label>
          </div>
        </div>

        {/* Real Bot Inputs - Collapsible or disabled visually based on simulation */}
        <div className={`space-y-3 transition-all duration-300 ${useSimulation ? 'opacity-50 hover:opacity-100' : 'opacity-100'}`}>
          {useSimulation && (
            <div className="flex items-center gap-1.5 text-[10px] text-yellow-400 bg-yellow-500/10 border border-yellow-500/20 p-2 rounded-lg">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>شبیه‌ساز فعال است. فیلدهای زیر اختیاری هستند و صرفاً در صورت تمایل به اتصال واقعی به تلگرام پر می‌شوند.</span>
            </div>
          )}

          {/* Token Input */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-gray-400">توکن بات تلگرام (Bot Token)</label>
            <div className="relative">
              <input
                type={showToken ? 'text' : 'password'}
                value={botToken}
                onChange={(e) => setBotToken(e.target.value)}
                placeholder="123456789:ABCdefGhIJKlmNoPQRsT..."
                dir="ltr"
                className="w-full bg-gray-950/70 border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder-gray-600 focus:outline-none focus:border-neon-purple transition-all font-mono"
              />
              <button
                type="button"
                onClick={() => setShowToken(!showToken)}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-500 hover:text-white transition-colors"
              >
                {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Chat ID Input */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-gray-400">شناسه چت (Chat ID)</label>
            <input
              type="text"
              value={chatId}
              onChange={(e) => setChatId(e.target.value)}
              placeholder="e.g. -100123456789 or 987654321"
              dir="ltr"
              className="w-full bg-gray-950/70 border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder-gray-600 focus:outline-none focus:border-neon-purple transition-all font-mono"
            />
          </div>
        </div>

        {/* Global Enabled status */}
        <div className="flex items-center justify-between border-t border-white/5 pt-3">
          <span className="text-xs text-gray-400">فعال بودن سیستم ارسال گزارش</span>
          <label className="relative inline-flex items-center cursor-pointer">
            <input 
              type="checkbox" 
              checked={enabled} 
              onChange={(e) => setEnabled(e.target.checked)}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-gray-800 peer-focus:outline-none rounded-full peer peer-checked:after:-translate-x-full peer-checked:after:content-[''] after:content-[''] after:absolute after:top-[2px] after:right-[2px] after:bg-gray-300 after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-neon-purple peer-checked:after:bg-white" />
          </label>
        </div>

        {/* Action Buttons */}
        <div className="flex gap-2 pt-2">
          <button
            type="submit"
            className="flex-1 bg-neon-purple hover:bg-neon-purple/95 text-white py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-all shadow-neon-purple"
          >
            <Save className="w-4 h-4" />
            <span>ذخیره تنظیمات</span>
          </button>

          <button
            type="button"
            onClick={onSendTestMessage}
            disabled={isSendingTest || (!useSimulation && (!botToken || !chatId))}
            className="bg-gray-900 border border-white/10 hover:bg-gray-850 text-white py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isSendingTest ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
            <span>ارسال تست</span>
          </button>
        </div>

        {/* Notifications and Alerts */}
        <AnimatePresence>
          {saveSuccess && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="flex items-center gap-2 text-xs text-neon-green bg-neon-green/10 border border-neon-green/20 p-2.5 rounded-xl"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>تنظیمات با موفقیت ذخیره شدند!</span>
            </motion.div>
          )}

          {testStatus === 'success' && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="flex items-center gap-2 text-xs text-neon-green bg-neon-green/10 border border-neon-green/20 p-2.5 rounded-xl"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>پیام تست با موفقیت ارسال شد! {useSimulation && '(شبیه‌ساز)'}</span>
            </motion.div>
          )}

          {testStatus === 'failed' && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="flex items-center gap-2 text-xs text-neon-pink bg-neon-pink/10 border border-neon-pink/20 p-2.5 rounded-xl"
            >
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>خطا در ارسال پیام! اتصال و مقادیر را بررسی کنید.</span>
            </motion.div>
          )}
        </AnimatePresence>
      </form>
    </div>
  );
}
