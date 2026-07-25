import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Send, Smartphone, Trash2, CheckCheck, RefreshCw, BarChart2, Shield, Radio, Sparkles } from 'lucide-react';
import { MaterialRequest } from '../types';

interface SimulatedMessage {
  id: string;
  sender: 'bot' | 'user';
  text: string;
  time: string;
  reply_markup?: {
    inline_keyboard: Array<Array<{ text: string; callback_data: string }>>;
  };
}

interface MessagePreviewProps {
  messages: SimulatedMessage[];
  onClearChat: () => void;
  requests: MaterialRequest[];
  onCallbackClick: (callbackData: string) => void;
  isSimulating: boolean;
}

export default function MessagePreview({ 
  messages, 
  onClearChat, 
  requests, 
  onCallbackClick,
  isSimulating 
}: MessagePreviewProps) {
  
  // Extract unique active units dynamically from requests list
  const uniqueUnits = Array.from(
    new Set(requests.map((req) => (req.requestingUnit || '').trim()).filter(Boolean))
  );

  return (
    <div className="bg-[#141521]/80 backdrop-blur-md border border-white/10 rounded-2xl overflow-hidden shadow-2xl flex flex-col h-[640px] relative" id="telegram-preview-panel">
      {/* Phone/Client Header */}
      <div className="bg-[#181a2b] px-4 py-3 border-b border-white/5 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          {/* Bot Avatar */}
          <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-sky-400 to-blue-600 flex items-center justify-center font-bold text-white shadow-md text-xs">
            OK
          </div>
          <div>
            <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
              <span>بات مانیتورینگ کالا</span>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            </h3>
            <span className="text-[10px] text-sky-400 font-medium">bot • متصل</span>
          </div>
        </div>

        <div className="flex items-center gap-3 text-gray-400">
          <button 
            onClick={onClearChat} 
            title="پاک کردن تاریخچه چت"
            className="p-1 hover:text-white transition-colors hover:bg-white/5 rounded"
          >
            <Trash2 className="w-4 h-4 text-neon-pink" />
          </button>
          <Smartphone className="w-4 h-4 text-sky-400 animate-pulse" />
        </div>
      </div>

      {/* Chat Messages Body */}
      <div 
        className="flex-1 p-4 overflow-y-auto space-y-4 bg-[radial-gradient(#1a1b35_1px,transparent_1px)] [background-size:16px_16px] bg-[#0c0d16] scrollbar-thin"
        style={{ direction: 'rtl' }}
        id="telegram-chat-body"
      >
        <AnimatePresence initial={false}>
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-2">
              <div className="w-12 h-12 rounded-full bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-400 mb-2">
                <Send className="w-6 h-6 rotate-180" />
              </div>
              <p className="text-xs font-bold text-gray-400">تاریخچه پیام‌ها خالی است</p>
              <p className="text-[10px] text-gray-500 max-w-[200px]">
                روی دکمه‌های شیشه‌ای پنل زیر ضربه بزنید یا یکی از درخواست‌ها را ارسال کنید تا پاسخ هوشمند بات ظاهر شود.
              </p>
            </div>
          ) : (
            messages.map((msg) => (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, scale: 0.95, y: 15 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ duration: 0.25 }}
                className={`flex flex-col max-w-[90%] ${
                  msg.sender === 'user' ? 'mr-auto items-start' : 'ml-auto items-start'
                }`}
              >
                {/* Message Bubble */}
                <div 
                  className={`p-3 rounded-2xl text-[11px] leading-relaxed whitespace-pre-wrap select-text font-sans shadow-lg border relative group ${
                    msg.sender === 'user'
                      ? 'bg-neon-purple/15 border-neon-purple/30 text-white rounded-tl-none'
                      : 'bg-sky-950/40 border-sky-500/20 text-slate-100 rounded-tr-none'
                  }`}
                  style={{ textAlign: 'right' }}
                >
                  {msg.text}
                  
                  {/* Message Metadata */}
                  <div className="flex items-center justify-end gap-1 mt-2 text-[9px] text-gray-400">
                    <span>{msg.time}</span>
                    <CheckCheck className="w-3.5 h-3.5 text-sky-400" />
                  </div>
                </div>

                {/* Inline "glass" keyboard attached to this specific bot message (category
                    chooser, request-number list, or the back button on a detail view) */}
                {msg.sender === 'bot' && msg.reply_markup?.inline_keyboard && (
                  <div className="w-full mt-1.5 space-y-1">
                    {msg.reply_markup.inline_keyboard.map((row, rowIdx) => (
                      <div key={rowIdx} className="flex gap-1.5">
                        {row.map((btn, btnIdx) => (
                          <button
                            key={btnIdx}
                            disabled={isSimulating}
                            onClick={() => onCallbackClick(btn.callback_data)}
                            className="flex-1 bg-sky-500/10 border border-sky-400/25 hover:border-sky-400/50 hover:bg-sky-400/20 text-sky-300 font-bold py-1.5 px-2 rounded-xl text-[10px] transition-all hover:scale-[1.01] active:scale-[0.98] cursor-pointer disabled:opacity-50 truncate"
                          >
                            {btn.text}
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </motion.div>
            ))
          )}
        </AnimatePresence>
      </div>

      {/* Floating Glass Control Panel (پنل شیشه‌ای کیبورد تلگرام) */}
      <div className="bg-[#121323]/95 border-t border-white/10 p-3.5 space-y-2 relative overflow-hidden" style={{ direction: 'rtl' }}>
        {/* Decorative glass glow background */}
        <div className="absolute top-0 left-0 w-full h-[1px] bg-gradient-to-r from-transparent via-sky-500 to-transparent opacity-60" />

        {/* Panel Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Radio className="w-3.5 h-3.5 text-sky-400 animate-pulse" />
            <span className="text-[10px] font-bold text-slate-300">پنل شیشه‌ای کیبورد بات (نسل جدید)</span>
          </div>
          {isSimulating ? (
            <div className="flex items-center gap-1 text-[9px] text-sky-400">
              <RefreshCw className="w-3 h-3 animate-spin" />
              <span>در حال استعلام...</span>
            </div>
          ) : (
            <span className="text-[8px] bg-sky-500/10 text-sky-400 px-1.5 py-0.5 rounded font-black">
              LIVE CONFIG
            </span>
          )}
        </div>

        {/* Inline Glass Buttons Grid */}
        <div className="max-h-[110px] overflow-y-auto scrollbar-thin pr-1">
          {uniqueUnits.length === 0 ? (
            <div className="text-center py-2 text-[9px] text-gray-500 bg-white/2 rounded-lg border border-dashed border-white/5">
              هیچ واحد متقاضی در درخواست‌های انبار ثبت نشده است. دکمه‌ها پس از ثبت درخواست ظاهر می‌شوند.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-1.5">
              {uniqueUnits.map((unit) => (
                <button
                  key={unit}
                  disabled={isSimulating}
                  onClick={() => onCallbackClick(`unit_menu:${unit}`)}
                  className="bg-sky-500/10 border border-sky-400/20 hover:border-sky-400/40 hover:bg-sky-400/20 text-sky-400 font-bold py-1.5 px-2 rounded-xl text-[10px] transition-all hover:scale-[1.01] active:scale-[0.98] cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <Shield className="w-3.5 h-3.5 shrink-0 text-sky-400" />
                  <span className="truncate">🏢 واحد {unit}</span>
                </button>
              ))}

              {/* Overall Deficits Button */}
              <button
                disabled={isSimulating}
                onClick={() => onCallbackClick('global_deficit_report')}
                className="col-span-2 bg-indigo-500/10 border border-indigo-400/20 hover:border-indigo-400/40 hover:bg-indigo-400/20 text-indigo-400 font-extrabold py-2 px-3 rounded-xl text-[10px] transition-all hover:scale-[1.01] active:scale-[0.98] cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <BarChart2 className="w-4 h-4 text-indigo-400" />
                <span>دریافت آمار جامع کل کسری‌های انبار</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Simulated Bottom Input Bar */}
      <div className="bg-[#10111d] px-4 py-2.5 border-t border-white/5 flex items-center justify-between gap-2">
        <div className="flex-1 bg-[#181a2b] border border-white/10 rounded-xl px-3 py-1.5 text-gray-600 text-xs flex items-center justify-between">
          <span className="text-[10px] text-gray-400">پیش‌نمایش تعامل شبیه‌ساز...</span>
        </div>
        <div className="w-8 h-8 rounded-full bg-sky-500 flex items-center justify-center text-white shrink-0 shadow-lg shadow-sky-500/20 opacity-80">
          <Send className="w-3.5 h-3.5 -rotate-45 text-white" />
        </div>
      </div>
    </div>
  );
}
