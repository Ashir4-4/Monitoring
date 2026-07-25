import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { MaterialRequest, TelegramConfig, RequestPriority, RequestStatus, AuditLog } from './types';
import { initialRequests, demoRequests, formatTelegramMessage } from './data';
import MetricsSummary from './components/MetricsSummary';
import TelegramSettings from './components/TelegramSettings';
import MessagePreview from './components/MessagePreview';
import RequestCard from './components/RequestCard';
import RequestDetail from './components/RequestDetail';
import RequestModal from './components/RequestModal';
import InventoryManager from './components/InventoryManager';
import WaybillReception from './components/WaybillReception';
import DailyReportScheduler from './components/DailyReportScheduler';
import SmartInventoryAnalysis from './components/SmartInventoryAnalysis';
import * as XLSX from 'xlsx';
import { 
  Search, 
  Plus, 
  RotateCcw, 
  Clock, 
  Database,
  SlidersHorizontal,
  FolderSync,
  Sparkles,
  Terminal,
  Activity,
  AlertOctagon,
  TrendingUp,
  Sliders,
  FileSpreadsheet
} from 'lucide-react';

interface SimulatedMessage {
  id: string;
  sender: 'bot' | 'user';
  text: string;
  time: string;
}

export default function App() {
  // Live states
  const [requests, setRequests] = useState<MaterialRequest[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [selectedPriority, setSelectedPriority] = useState<string>('all');
  const [selectedWarehouse, setSelectedWarehouse] = useState<string>('all');
  const [sortBy, setSortBy] = useState<string>('newest'); // newest, priority, itemsCount
  
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingRequest, setEditingRequest] = useState<MaterialRequest | null>(null);
  const [viewingRequestId, setViewingRequestId] = useState<string | null>(null);
  
  // Real-time Console Logs
  const [consoleLogs, setConsoleLogs] = useState<string[]>([
    'SYSTEM: [OKD-MONITOR] initialized successfully.',
    'SECURITY: Authenticating server-side environment parameters.',
    'TELEMETRY: Listening on webhook callbacks... (Status: IDLE)',
    'WAR_ROOM: Warehouse data sync is operational.'
  ]);

  // Simulated Telegram Messages
  const [simulatedMessages, setSimulatedMessages] = useState<SimulatedMessage[]>([
    {
      id: 'init',
      sender: 'bot',
      text: '🤖 سامانه مانیتورینگ متریال و کالای حفاری استوان کیش فعال شد.\n\nجهت ارسال خودکار گزارش به این چت، روی دکمه «ارسال گزارش به تلگرام» در هر درخواست کلیک کنید.',
      time: new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })
    }
  ]);

  // Telegram Config
  const [tgConfig, setTgConfig] = useState<TelegramConfig & { useSimulation: boolean }>({
    botToken: '',
    chatId: '',
    enabled: true,
    useSimulation: true
  });

  // Sending status mapping for individual cards
  const [sendingMap, setSendingMap] = useState<Record<string, boolean>>({});
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [testStatus, setTestStatus] = useState<'idle' | 'success' | 'failed'>('idle');

  // Real-time Clock States
  const [liveTime, setLiveTime] = useState('');
  const [liveDate, setLiveDate] = useState('');
  const [isSimulatingCallback, setIsSimulatingCallback] = useState(false);

  // Inventory tracking state
  const [inventoryVersion, setInventoryVersion] = useState(0);
  const handleInventoryUpdate = () => {
    setInventoryVersion(prev => prev + 1);
  };

  // Load requests and sync on mount
  useEffect(() => {
    async function initAndSync() {
      try {
        const res = await fetch('/api/state');
        if (res.ok) {
          const serverState = await res.json();

          // Telegram settings: always trust the server once it has a saved config.
          // This is handled independently from the requests/messages sync below so that
          // clearing/resetting requests never wipes out the saved bot token/chat id.
          if (serverState?.tgConfig && (serverState.tgConfig.botToken || serverState.tgConfig.chatId)) {
            setTgConfig(prev => ({ ...prev, ...serverState.tgConfig }));
          } else {
            // Server has no Telegram config yet — fall back to this browser's local copy once, if any.
            const savedToken = localStorage.getItem('tg_bot_token') || '';
            const savedChatId = localStorage.getItem('tg_chat_id') || '';
            const savedEnabled = localStorage.getItem('tg_enabled') !== 'false';
            const savedSimulation = localStorage.getItem('tg_use_simulation') !== 'false';
            if (savedToken || savedChatId) {
              const seedConfig = {
                botToken: savedToken,
                chatId: savedChatId,
                enabled: savedEnabled,
                useSimulation: savedSimulation
              };
              setTgConfig(prev => ({ ...prev, ...seedConfig }));
              await fetch('/api/state', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ tgConfig: seedConfig })
              });
            }
          }

          if (serverState && (serverState.requests?.length > 0 || serverState.simulatedMessages?.length > 0)) {
            // Server has data, prioritize it!
            setRequests(serverState.requests || []);
            setSimulatedMessages(serverState.simulatedMessages || []);
            if (serverState.consoleLogs?.length > 0) {
              setConsoleLogs(serverState.consoleLogs);
            }
            addConsoleLog('SUCCESS: Synchronized material requests and chat telemetry with Cloud Server.');
            
            // Save to local storage as mirror/cache
            localStorage.setItem('warehouse_requests_advanced', JSON.stringify(serverState.requests || []));
            localStorage.setItem('simulated_messages_advanced', JSON.stringify(serverState.simulatedMessages || []));
          } else {
            // Server is empty. Initialize from client localStorage if available
            const savedRequests = localStorage.getItem('warehouse_requests_advanced');
            const savedMsgs = localStorage.getItem('simulated_messages_advanced');

            let requestsToSync = initialRequests;
            let msgsToSync = simulatedMessages;

            if (savedRequests) {
              try { requestsToSync = JSON.parse(savedRequests); } catch (e) {}
            }
            if (savedMsgs) {
              try { msgsToSync = JSON.parse(savedMsgs); } catch (e) {}
            }

            setRequests(requestsToSync);
            setSimulatedMessages(msgsToSync);

            // Seed empty server store with client data (tgConfig handled separately above)
            await fetch('/api/state', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                requests: requestsToSync,
                simulatedMessages: msgsToSync
              })
            });
            addConsoleLog('INFO: Uploaded offline local database to server storage.');
          }
        }
      } catch (err) {
        console.warn('Backend server state fetch failed, using local offline fallback:', err);
        const savedRequests = localStorage.getItem('warehouse_requests_advanced');
        if (savedRequests) {
          try { setRequests(JSON.parse(savedRequests)); } catch (e) {}
        }
        const savedMsgs = localStorage.getItem('simulated_messages_advanced');
        if (savedMsgs) {
          try { setSimulatedMessages(JSON.parse(savedMsgs)); } catch (e) {}
        }
      }
    }

    initAndSync();
  }, []);

  // Update real-time clock
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      setLiveTime(now.toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      setLiveDate(now.toLocaleDateString('fa-IR', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }));
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);

  // Add Terminal Log Helper
  const addConsoleLog = (text: string) => {
    const timestamp = new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setConsoleLogs(prev => {
      const newLogs = [`[${timestamp}] ${text}`, ...prev.slice(0, 49)];
      // Try to async sync logs to server
      fetch('/api/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ consoleLogs: newLogs })
      }).catch(() => {});
      return newLogs;
    });
  };

  // Sync requests helper
  const saveRequestsToStorage = async (updatedRequests: MaterialRequest[]) => {
    setRequests(updatedRequests);
    localStorage.setItem('warehouse_requests_advanced', JSON.stringify(updatedRequests));
    try {
      await fetch('/api/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requests: updatedRequests })
      });
    } catch (e) {
      console.warn('Server requests sync failed:', e);
    }
  };

  // Sync simulated messages helper
  const saveSimulatedMessages = async (msgs: SimulatedMessage[]) => {
    setSimulatedMessages(msgs);
    localStorage.setItem('simulated_messages_advanced', JSON.stringify(msgs));
    try {
      await fetch('/api/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ simulatedMessages: msgs })
      });
    } catch (e) {
      console.warn('Server messages sync failed:', e);
    }
  };

  // Helper to sync config change
  const handleConfigChange = async (cfg: TelegramConfig & { useSimulation: boolean }) => {
    setTgConfig(cfg);
    try {
      await fetch('/api/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tgConfig: cfg })
      });

      // If real Telegram is configured, automatically register webhook!
      if (cfg.enabled && cfg.botToken && !cfg.useSimulation) {
        fetch('/api/register-webhook', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ origin: window.location.origin })
        }).then(res => {
          if (res.ok) {
            addConsoleLog('SUCCESS: Telegram webhook automatically registered on Cloud Run instance.');
          }
        }).catch(() => {});
      }
    } catch (e) {
      console.warn('Config sync failed:', e);
    }
  };

  // Interactive Telegram Button click simulation handler
  const handleSimulatedCallback = async (callbackData: string) => {
    setIsSimulatingCallback(true);
    addConsoleLog(`TELEGRAM_BOT: Simulated click received for: ${callbackData}`);
    try {
      const res = await fetch('/api/simulate-callback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ callback_data: callbackData })
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.messages) {
          setSimulatedMessages(data.messages);
          localStorage.setItem('simulated_messages_advanced', JSON.stringify(data.messages));
          
          // Force scroll chat to bottom
          setTimeout(() => {
            const chatBody = document.getElementById('telegram-chat-body');
            if (chatBody) {
              chatBody.scrollTop = chatBody.scrollHeight;
            }
          }, 100);
        }
      }
    } catch (err) {
      console.error('Simulated callback query failed:', err);
    } finally {
      setIsSimulatingCallback(false);
    }
  };

  // Helper to reload state from server (for instant report update)
  const handleRefreshStateFromServer = async () => {
    try {
      const res = await fetch('/api/state');
      if (res.ok) {
        const serverState = await res.json();
        if (serverState.simulatedMessages) {
          setSimulatedMessages(serverState.simulatedMessages);
          localStorage.setItem('simulated_messages_advanced', JSON.stringify(serverState.simulatedMessages));
        }
        if (serverState.consoleLogs) {
          setConsoleLogs(serverState.consoleLogs);
        }
      }
    } catch (e) {
      console.error('Failed to reload state:', e);
    }
  };

  // Handle Load Advanced Demo Data
  const handleLoadDemoData = () => {
    saveRequestsToStorage(demoRequests);
    addConsoleLog('SUCCESS: Advanced drilling demo data loaded for simulation.');
    alert('دیتاهای نمونه مهندسی با موفقیت بارگذاری شدند. اکنون می‌توانید قابلیت‌های مانیتورینگ پیشرفته را تست کنید.');
  };

  // Handle Create / Edit save
  const handleSaveRequest = (request: MaterialRequest) => {
    let updated: MaterialRequest[];
    const isEdit = requests.some(r => r.id === request.id);
    
    if (isEdit) {
      // Add audit history log item
      const logItem: AuditLog = {
        id: `log-${Date.now()}`,
        timestamp: new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        action: 'به‌روزرسانی کل سند متریال',
        operator: request.operatorName,
        details: `اقلام و هدر سند REQ با موفقیت بازنویسی شد.`
      };
      const updatedRequest = {
        ...request,
        history: [logItem, ...(request.history || [])]
      };
      updated = requests.map(r => r.id === request.id ? updatedRequest : r);
      addConsoleLog(`UPDATE: Material request ${request.reqNo} updated by ${request.operatorName}.`);
    } else {
      updated = [request, ...requests];
      addConsoleLog(`CREATE: New request ${request.reqNo} compiled to ${request.warehouse} depot.`);
    }
    saveRequestsToStorage(updated);
  };

  // Handle single request update (e.g. from Waybill reception)
  const handleUpdateSingleRequest = (updatedRequest: MaterialRequest) => {
    const updatedList = requests.map(r => r.id === updatedRequest.id ? updatedRequest : r);
    saveRequestsToStorage(updatedList);
  };

  // Handle Delete
  const handleDeleteRequest = (id: string) => {
    const req = requests.find(r => r.id === id);
    if (!req) return;
    
    if (window.confirm(`آیا از حذف دائم درخواست ${req.reqNo} اطمینان دارید؟`)) {
      const updated = requests.filter(r => r.id !== id);
      saveRequestsToStorage(updated);
      addConsoleLog(`DELETE: Deleted material request document ${req.reqNo}.`);
      if (viewingRequestId === id) {
        setViewingRequestId(null);
      }
    }
  };

  // Handle Quick Qty Adjustment from Card (+ / - buttons)
  const handleQuickUpdateQty = (requestId: string, itemId: string, newQty: number) => {
    const updated = requests.map(req => {
      if (req.id === requestId) {
        let affectedItemName = '';
        const updatedItems = req.items.map(item => {
          if (item.id === itemId) {
            affectedItemName = item.name;
            return { ...item, delivered: newQty };
          }
          return item;
        });

        // Recalculate status
        let allCompleted = true;
        let allPending = true;
        updatedItems.forEach(item => {
          if (item.delivered < item.requested) allCompleted = false;
          if (item.delivered > 0) allPending = false;
        });

        const status: RequestStatus = allCompleted ? 'completed' : allPending ? 'pending' : 'partial';

        // Add to audit logs
        const logItem: AuditLog = {
          id: `log-${Date.now()}`,
          timestamp: new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          action: 'تنظیم سریع موجودی',
          operator: req.operatorName || 'سیستم خودکار انبار',
          details: `مقدار تحویل شده کالا «${affectedItemName}» به تعداد ${newQty} تغییر یافت.`
        };

        addConsoleLog(`INVENTORY: Qty update for ${req.reqNo} -> ${affectedItemName} to ${newQty}.`);

        return { 
          ...req, 
          items: updatedItems, 
          status,
          history: [logItem, ...(req.history || [])]
        };
      }
      return req;
    });

    saveRequestsToStorage(updated);
  };

  // Clear data back to empty
  const handleClearAllData = () => {
    if (window.confirm('آیا مایلید تمام داده‌های مانیتورینگ متریال را پاک کرده و به وضعیت بدون دیتا (خالی) برگردانید؟')) {
      saveRequestsToStorage([]);
      localStorage.removeItem('simulated_messages_advanced');
      setSimulatedMessages([
        {
          id: 'init-clear',
          sender: 'bot',
          text: '🤖 دیتابیس لوکال انبار کاملاً پاک شد. سیستم آماده دریافت اسناد تدارکاتی جدید است.',
          time: new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })
        }
      ]);
      addConsoleLog('DATABASE: Purged all material request records.');
    }
  };

  // Clear simulated telegram chat messages
  const handleClearChat = () => {
    const defaultInit = [
      {
        id: 'init-reset',
        sender: 'bot' as const,
        text: '🤖 تاریخچه چت شبیه‌ساز پاکسازی شد. سیستم آماده ارسال گزارشات جدید است.',
        time: new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })
      }
    ];
    saveSimulatedMessages(defaultInit);
    addConsoleLog('TELEGRAM: Purged simulated chat logs.');
  };

  // Format and send message
  const handleSendToTelegram = async (request: MaterialRequest) => {
    if (!tgConfig.enabled) {
      alert('ارسال پیام غیرفعال است. لطفا ابتدا کلید فعال‌سازی را در پنل تنظیمات بزنید.');
      return;
    }

    const reqId = request.id;
    setSendingMap(prev => ({ ...prev, [reqId]: true }));
    addConsoleLog(`TELEGRAM: Initiating report dispatch sequence for ${request.reqNo}...`);

    const formattedMessage = formatTelegramMessage(request);
    const nowTime = new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });

    if (tgConfig.useSimulation) {
      // Simulate API lag
      await new Promise(resolve => setTimeout(resolve, 800));
      
      const newMsg: SimulatedMessage = {
        id: `sim-${Date.now()}`,
        sender: 'bot',
        text: formattedMessage,
        time: nowTime
      };

      const updatedMsgs = [...simulatedMessages, newMsg];
      saveSimulatedMessages(updatedMsgs);
      setSendingMap(prev => ({ ...prev, [reqId]: false }));
      addConsoleLog(`SUCCESS: Simulated report dispatch for request ${request.reqNo}.`);
      
      // Auto-scroll chat mockup to bottom
      setTimeout(() => {
        const element = document.getElementById('telegram-chat-body');
        if (element) element.scrollTop = element.scrollHeight;
      }, 100);

    } else {
      // Real Telegram Send
      if (!tgConfig.botToken || !tgConfig.chatId) {
        alert('توکن بات و شناسه چت تنظیم نشده است. لطفا مقادیر را پر کنید یا حالت شبیه‌ساز را فعال نگه دارید.');
        setSendingMap(prev => ({ ...prev, [reqId]: false }));
        addConsoleLog(`ERROR: Telegram dispatch aborted due to missing bot credentials.`);
        return;
      }

      try {
        const url = `https://api.telegram.org/bot${tgConfig.botToken}/sendMessage`;
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            chat_id: tgConfig.chatId,
            text: formattedMessage,
            parse_mode: 'Markdown'
          })
        });

        const data = await response.json();

        if (response.ok && data.ok) {
          const newMsg: SimulatedMessage = {
            id: `real-${Date.now()}`,
            sender: 'bot',
            text: `✅ ارسال واقعی موفقیت‌آمیز به تلگرام:\n\n${formattedMessage}`,
            time: nowTime
          };
          saveSimulatedMessages([...simulatedMessages, newMsg]);
          addConsoleLog(`SUCCESS: Real Telegram report dispatched for ${request.reqNo}.`);
          alert('گزارش با موفقیت به چنل/گروه واقعی تلگرام ارسال شد!');
        } else {
          throw new Error(data.description || 'نامعلوم');
        }
      } catch (err: any) {
        const errMsg = err.message || err;
        const newMsg: SimulatedMessage = {
          id: `err-${Date.now()}`,
          sender: 'bot',
          text: `❌ خطا در ارسال واقعی به بات تلگرام:\n_${errMsg}_\n\nجهت برطرف کردن خطا:\n۱. صحت توکن ربات و شناسه چت را بررسی کنید.\n۲. مطمئن شوید بات تلگرام در گروه/کانال شما عضو و ادمین باشد.`,
          time: nowTime
        };
        saveSimulatedMessages([...simulatedMessages, newMsg]);
        addConsoleLog(`FAIL: Dispatch failed. Response error: ${errMsg}`);
        alert(`خطا در ارسال به تلگرام: ${errMsg}`);
      } finally {
        setSendingMap(prev => ({ ...prev, [reqId]: false }));
      }
    }
  };

  // Send Test message
  const handleSendTestMessage = async () => {
    setIsSendingTest(true);
    setTestStatus('idle');
    addConsoleLog('TELEGRAM: Sending system handshake request...');

    const testText = `🧪 *تست اتصال سیستم مانیتورینگ کالا*\n🏢 *حفاری استوان کیش*\n\nارتباط با سیستم ارسال گزارشات خودکار با موفقیت برقرار شد!\n⏱️ تاریخ تست: ${new Date().toLocaleDateString('fa-IR')} • ${liveTime}`;
    const nowTime = new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });

    if (tgConfig.useSimulation) {
      await new Promise(resolve => setTimeout(resolve, 600));
      const newMsg: SimulatedMessage = {
        id: `test-${Date.now()}`,
        sender: 'bot',
        text: testText,
        time: nowTime
      };
      saveSimulatedMessages([...simulatedMessages, newMsg]);
      setTestStatus('success');
      setIsSendingTest(false);
      addConsoleLog('TELEGRAM: Simulation handshake completed.');
      
      setTimeout(() => {
        const element = document.getElementById('telegram-chat-body');
        if (element) element.scrollTop = element.scrollHeight;
      }, 100);
    } else {
      try {
        const url = `https://api.telegram.org/bot${tgConfig.botToken}/sendMessage`;
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: tgConfig.chatId,
            text: testText,
            parse_mode: 'Markdown'
          })
        });
        const data = await response.json();
        if (response.ok && data.ok) {
          setTestStatus('success');
          addConsoleLog('TELEGRAM: Live server handshake verified.');
          saveSimulatedMessages([...simulatedMessages, {
            id: `test-real-${Date.now()}`,
            sender: 'bot',
            text: `🧪 پیام تست به تلگرام واقعی فرستاده شد:\n\n${testText}`,
            time: nowTime
          }]);
        } else {
          throw new Error(data.description);
        }
      } catch (err) {
        addConsoleLog('TELEGRAM: Server handshake failed.');
        setTestStatus('failed');
      } finally {
        setIsSendingTest(false);
      }
    }
  };

  // Extract unique warehouses present in current records to feed filter dropdown
  const uniqueWarehouses = Array.from(new Set(requests.map(r => r.warehouse)));

  // Filter & Search logic
  const filteredRequests = requests.filter(req => {
    const matchesSearch = 
      req.reqNo.toLowerCase().includes(searchQuery.toLowerCase()) ||
      req.poNo.toLowerCase().includes(searchQuery.toLowerCase()) ||
      req.warehouse.toLowerCase().includes(searchQuery.toLowerCase()) ||
      req.operatorName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (req.notes && req.notes.toLowerCase().includes(searchQuery.toLowerCase())) ||
      req.items.some(item => 
        item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.category.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (item.partNumber && item.partNumber.toLowerCase().includes(searchQuery.toLowerCase()))
      );
    
    const matchesStatus = selectedStatus === 'all' || req.status === selectedStatus;
    const matchesPriority = selectedPriority === 'all' || req.priority === selectedPriority;
    const matchesWarehouse = selectedWarehouse === 'all' || req.warehouse === selectedWarehouse;

    return matchesSearch && matchesStatus && matchesPriority && matchesWarehouse;
  });

  // Sort logic
  const sortedRequests = [...filteredRequests].sort((a, b) => {
    if (sortBy === 'newest') {
      return b.date.localeCompare(a.date) || b.id.localeCompare(a.id);
    }
    if (sortBy === 'priority') {
      const priorityWeights = { critical: 3, high: 2, normal: 1 };
      return (priorityWeights[b.priority] || 0) - (priorityWeights[a.priority] || 0);
    }
    if (sortBy === 'itemsCount') {
      return b.items.length - a.items.length;
    }
    return 0;
  });

  const activeViewingRequest = requests.find(r => r.id === viewingRequestId) || null;

  // Export currently filtered/sorted requests to an Excel file
  const handleExportExcel = () => {
    const rows = sortedRequests.flatMap(req =>
      req.items.map(item => ({
        'شماره درخواست': req.reqNo,
        'شماره سفارش خرید (PO)': req.poNo,
        'تاریخ': req.date,
        'وضعیت': req.status === 'completed' ? 'تکمیل شده' : req.status === 'partial' ? 'تحویل ناقص' : 'در انتظار تامین',
        'فوریت': req.priority === 'critical' ? 'بحرانی (RIG DOWN)' : req.priority === 'high' ? 'فوری بالا' : 'عادی',
        'انبار مبدأ (یارد اهواز)': req.warehouse,
        'واحد درخواست‌کننده': req.requestingUnit || '',
        'مهندس مسئول': req.operatorName,
        'ارشد مربوطه': req.seniorSupervisor || '',
        'نام کالا': item.name,
        'کد کالا / پارت‌نامبر': item.partNumber || '',
        'مقدار درخواستی': item.requested,
        'مقدار تحویلی': item.delivered,
        'واحد شمارش': item.unit,
        'توضیحات': req.notes || '',
      }))
    );

    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'درخواست‌ها');

    const todayStr = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(workbook, `گزارش-انبار-دکل-P21-${todayStr}.xlsx`);
  };

  return (
    <div className="max-w-[1440px] mx-auto p-4 sm:p-6 lg:p-8 space-y-6" style={{ direction: 'rtl' }} id="app-viewport">
      
      {/* Header Banner */}
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-[#141521]/70 backdrop-blur-md border border-white/10 p-5 rounded-3xl relative overflow-hidden shadow-2xl" id="header-panel">
        {/* Decorative cyber grid overlay */}
        <div className="absolute inset-0 bg-[radial-gradient(#9d00ff_1px,transparent_1px)] [background-size:24px_24px] opacity-10 pointer-events-none" />
        <div className="absolute -left-20 -top-20 w-44 h-44 bg-neon-purple/10 rounded-full blur-3xl pointer-events-none" />

        <div className="flex items-center gap-4 relative z-10">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-neon-purple via-violet-600 to-neon-blue p-[2px] shadow-neon-purple/20 shadow-lg shrink-0">
            <div className="w-full h-full bg-[#0d0e15] rounded-[14px] flex items-center justify-center font-black text-neon-purple text-lg tracking-wider">
              OKD
            </div>
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-black text-white tracking-wide">
                سامانه مانیتورینگ متریال و کالا
              </h1>
              <span className="text-[10px] bg-neon-pink/10 text-neon-pink border border-neon-pink/30 px-2.5 py-0.5 rounded font-black uppercase tracking-wider animate-pulse">
                پیشرفته صنعتی
              </span>
            </div>
            <p className="text-xs sm:text-sm text-gray-400 font-bold tracking-wider mt-0.5">پورتال پایش تدارک اقلام فنی شرکت خدمات حفاری استوان کیش</p>
          </div>
        </div>

        {/* Real-time Clock widget */}
        <div className="flex items-center gap-4 relative z-10 self-start md:self-auto bg-gray-950/40 border border-white/5 rounded-2xl px-4 py-2">
          <Clock className="w-5 h-5 text-neon-blue animate-pulse" />
          <div className="text-right">
            <p className="text-sm font-black font-mono text-white tracking-wider">{liveTime || '--:--:--'}</p>
            <p className="text-[10px] text-gray-500 font-bold">{liveDate || 'در حال دریافت...'}</p>
          </div>
        </div>
      </header>

      {activeViewingRequest ? (
        <RequestDetail
          request={activeViewingRequest}
          onSendToTelegram={handleSendToTelegram}
          onEdit={(req) => {
            setEditingRequest(req);
            setIsModalOpen(true);
          }}
          onDelete={handleDeleteRequest}
          onQuickUpdateQty={handleQuickUpdateQty}
          isSending={!!sendingMap[activeViewingRequest.id]}
          onBack={() => setViewingRequestId(null)}
        />
      ) : (
        <>
          {/* Advanced Stats Summary Widget */}
          <MetricsSummary requests={requests} />

          {/* Grid Layout of Controls + List */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            
            {/* Left Side: Sidebar controls (Telegram Settings & Simulation Mobile Mockup) */}
            <aside className="col-span-1 lg:col-span-4 space-y-6 lg:sticky lg:top-6" id="dashboard-sidebar">
              {/* Settings panel */}
              <TelegramSettings 
                config={tgConfig}
                onConfigChange={handleConfigChange}
                onSendTestMessage={handleSendTestMessage}
                isSendingTest={isSendingTest}
                testStatus={testStatus}
              />

              {/* Daily 7:00 AM Report Scheduler */}
              <DailyReportScheduler 
                requests={requests}
                onLogAdd={addConsoleLog}
                onRefreshState={handleRefreshStateFromServer}
              />

              {/* Excel Inventory Manager Database */}
              <InventoryManager 
                onInventoryUpdate={handleInventoryUpdate}
                onLogAdd={addConsoleLog}
              />

              {/* Telegram Previewer */}
              <MessagePreview 
                messages={simulatedMessages}
                onClearChat={handleClearChat}
                requests={requests}
                onCallbackClick={handleSimulatedCallback}
                isSimulating={isSimulatingCallback}
              />
            </aside>

            {/* Right Side: Requests monitoring list with search & filter */}
            <main className="col-span-1 lg:col-span-8 space-y-6" id="dashboard-main-content">
              
              {/* Waybill Cargo Reception Panel */}
              <WaybillReception 
                requests={requests}
                onUpdateRequest={handleUpdateSingleRequest}
                onLogAdd={addConsoleLog}
              />

              {/* Controls bar */}
              <div className="bg-[#141521]/80 backdrop-blur-md border border-white/10 p-5 rounded-2xl space-y-4 shadow-xl" id="controls-bar">
                
                {/* Row 1: Search and Action Buttons */}
                <div className="flex flex-col md:flex-row gap-3 items-center justify-between">
                  
                  {/* Search input field */}
                  <div className="relative w-full md:flex-1">
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="جستجو بر اساس REQ، پارت نامبر، رده کالا، نام مسئول، انبار یا شرح فنی..."
                      className="w-full bg-gray-950/60 border border-white/10 rounded-xl pr-10 pl-3 py-2.5 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-neon-purple transition-all"
                    />
                    <Search className="w-4.5 h-4.5 text-gray-500 absolute right-3.5 top-1/2 -translate-y-1/2" />
                  </div>

                  {/* Action utilities */}
                  <div className="flex items-center gap-2 w-full md:w-auto shrink-0 justify-end">
                    {/* Export to Excel Button */}
                    <button
                      onClick={handleExportExcel}
                      className="bg-gray-900 border border-white/10 hover:border-neon-green/30 hover:bg-neon-green/5 text-gray-400 hover:text-neon-green p-2.5 rounded-xl transition-all"
                      title="خروجی اکسل از لیست درخواست‌ها"
                    >
                      <FileSpreadsheet className="w-4 h-4" />
                    </button>

                    {/* Reset Database Button */}
                    <button
                      onClick={handleClearAllData}
                      className="bg-gray-900 border border-white/10 hover:border-neon-pink/30 hover:bg-neon-pink/5 text-gray-400 hover:text-neon-pink p-2.5 rounded-xl transition-all"
                      title="پاک کردن کل اطلاعات"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>

                    {/* Add New Request Button */}
                    <button
                      onClick={() => {
                        setEditingRequest(null);
                        setIsModalOpen(true);
                      }}
                      className="bg-gradient-to-r from-neon-purple to-violet-600 hover:from-neon-purple hover:to-violet-500 text-white py-2.5 px-4 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-all shadow-neon-purple/20 shadow-md shrink-0"
                    >
                      <Plus className="w-4.5 h-4.5" />
                      <span>ثبت درخواست جدید</span>
                    </button>
                  </div>

                </div>

                {/* Row 2: Advanced Multi-Filters Panel */}
                <div className="bg-gray-950/40 border border-white/5 p-3 rounded-xl flex flex-wrap gap-4 items-center text-xs">
                  
                  {/* Filter Section Indicator */}
                  <div className="flex items-center gap-1.5 text-neon-blue font-bold">
                    <Sliders className="w-3.5 h-3.5" />
                    <span>فیلترهای پیشرفته:</span>
                  </div>

                  {/* Status Filter */}
                  <div className="flex items-center gap-1.5">
                    <span className="text-gray-500 text-[10px] font-bold">وضعیت:</span>
                    <select
                      value={selectedStatus}
                      onChange={(e) => setSelectedStatus(e.target.value)}
                      className="bg-gray-900 border border-white/10 rounded-lg px-2 py-1 text-[11px] text-white focus:outline-none focus:border-neon-purple"
                    >
                      <option value="all">همه وضعیت‌ها</option>
                      <option value="completed">تکمیل شده</option>
                      <option value="partial">تحویل ناقص</option>
                      <option value="pending">در انتظار تأمین</option>
                    </select>
                  </div>

                  {/* Priority Filter */}
                  <div className="flex items-center gap-1.5">
                    <span className="text-gray-500 text-[10px] font-bold">فوریت تامین:</span>
                    <select
                      value={selectedPriority}
                      onChange={(e) => setSelectedPriority(e.target.value)}
                      className="bg-gray-900 border border-white/10 rounded-lg px-2 py-1 text-[11px] text-white focus:outline-none focus:border-neon-purple"
                    >
                      <option value="all">همه اولویت‌ها</option>
                      <option value="normal">عادی</option>
                      <option value="high">فوری بالا</option>
                      <option value="critical">بحرانی (Rig Down)</option>
                    </select>
                  </div>

                  {/* Warehouse Filter */}
                  <div className="flex items-center gap-1.5">
                    <span className="text-gray-500 text-[10px] font-bold">انبار مبدأ:</span>
                    <select
                      value={selectedWarehouse}
                      onChange={(e) => setSelectedWarehouse(e.target.value)}
                      className="bg-gray-900 border border-white/10 rounded-lg px-2 py-1 text-[11px] text-white focus:outline-none focus:border-neon-purple max-w-[130px]"
                    >
                      <option value="all">همه انبارها</option>
                      {uniqueWarehouses.map(wh => (
                        <option key={wh} value={wh}>{wh}</option>
                      ))}
                    </select>
                  </div>

                  {/* Sorting */}
                  <div className="flex items-center gap-1.5 mr-auto">
                    <span className="text-gray-500 text-[10px] font-bold">مرتب‌سازی:</span>
                    <select
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value)}
                      className="bg-gray-900 border border-white/10 rounded-lg px-2 py-1 text-[11px] text-white focus:outline-none focus:border-neon-purple"
                    >
                      <option value="newest">جدیدترین تاریخ ثبت</option>
                      <option value="priority">بحرانی‌ترین‌ها اول</option>
                      <option value="itemsCount">بیشترین تعداد اقلام</option>
                    </select>
                  </div>

                </div>
              </div>

              {/* Empty State Banner (Starts empty) with Load Demo Button */}
              {requests.length === 0 ? (
                <motion.div
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="bg-[#141521]/40 border border-white/10 rounded-3xl p-12 text-center flex flex-col items-center justify-center space-y-5 shadow-2xl"
                  id="empty-state-banner"
                >
                  <div className="w-16 h-16 rounded-full bg-neon-purple/10 border border-neon-purple/20 flex items-center justify-center text-neon-purple">
                    <Database className="w-7 h-7" />
                  </div>
                  
                  <div className="space-y-2">
                    <h3 className="text-base font-black text-white">سامانه فاقد دیتای فعال است</h3>
                    <p className="text-xs text-gray-400 max-w-md mx-auto leading-relaxed">
                      سیستم مانیتورینگ متریال انبار در وضعیت خالی و آماده به‌کار قرار دارد. شما می‌توانید سند جدید ثبت کنید یا با دکمه زیر دیتاهای دمو شرکت حفاری استوان کیش را بارگذاری نمایید.
                    </p>
                  </div>

                  <button
                    onClick={handleLoadDemoData}
                    className="bg-transparent hover:bg-neon-blue/20 text-neon-blue border border-neon-blue/40 px-6 py-2.5 rounded-xl text-xs font-black transition-all flex items-center gap-2"
                  >
                    <Sparkles className="w-4 h-4 text-neon-blue animate-pulse" />
                    <span>بارگذاری داده‌های فرضی نمونه جهت تست</span>
                  </button>
                </motion.div>
              ) : (
                /* Requests Cards Grid */
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6" id="cards-grid">
                  <AnimatePresence mode="popLayout">
                    {sortedRequests.length === 0 ? (
                      <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="col-span-full bg-[#141521]/40 border border-white/10 rounded-2xl p-12 text-center flex flex-col items-center justify-center space-y-3"
                        id="empty-list-indicator"
                      >
                        <div className="w-12 h-12 rounded-full bg-neon-purple/10 border border-neon-purple/20 flex items-center justify-center text-neon-purple mb-1">
                          <Search className="w-5 h-5" />
                        </div>
                        <h3 className="text-sm font-bold text-white">هیچ درخواستی با فیلترهای بالا مطابقت ندارد</h3>
                        <p className="text-xs text-gray-500 max-w-sm leading-relaxed">
                          جستجو یا فیلترهای فوق را تغییر دهید تا نتایج بهتری حاصل شود.
                        </p>
                      </motion.div>
                    ) : (
                      sortedRequests.map((request) => (
                        <RequestCard
                          key={request.id}
                          request={request}
                          onSelect={() => setViewingRequestId(request.id)}
                        />
                      ))
                    )}
                  </AnimatePresence>
                </div>
              )}

              {/* Cybernetic Audit Telemetry Console Log (Extremely Advanced Vibe) */}
              <div className="bg-black/80 border border-white/10 rounded-2xl p-4 overflow-hidden shadow-2xl" id="telemetry-log-console">
                <div className="flex items-center justify-between border-b border-white/10 pb-2 mb-3">
                  <div className="flex items-center gap-2">
                    <Terminal className="w-4 h-4 text-neon-green" />
                    <span className="text-[10px] font-black font-mono uppercase text-neon-green tracking-wider">
                      کنسول تله‌متری و پایش انبارداری (OKD Live Telemetry)
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-neon-green animate-ping" />
                    <span className="text-[9px] text-gray-500 font-mono">STATUS: STABLE</span>
                  </div>
                </div>

                <div className="font-mono text-[10px] text-gray-400 space-y-1.5 h-[100px] overflow-y-auto pr-1 select-text scrollbar-thin">
                  {consoleLogs.map((log, index) => (
                    <div key={index} className="flex gap-2">
                      <span className="text-gray-600 shrink-0 select-none">▸</span>
                      <span className={log.includes('SUCCESS') ? 'text-neon-green' : log.includes('ERROR') || log.includes('WARN') ? 'text-neon-pink' : 'text-gray-300'}>
                        {log}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

            </main>
          </div>
        </>
      )}

      {/* Create / Edit Modal popup */}
      <AnimatePresence>
        {isModalOpen && (
          <RequestModal
            isOpen={isModalOpen}
            onClose={() => {
              setIsModalOpen(false);
              setEditingRequest(null);
            }}
            onSave={handleSaveRequest}
            editingRequest={editingRequest}
          />
        )}
      </AnimatePresence>

      {/* Footer information bar */}
      <footer className="pt-8 border-t border-white/10 text-center space-y-2 pb-6 text-gray-500 text-xs font-medium" id="dashboard-footer">
        <p>© {new Date().getFullYear()} سامانه مانیتورینگ متریال انبار - شرکت خدمات حفاری استوان کیش</p>
        <p className="text-[10px] font-mono opacity-60">
          Powered by React • Tailwind CSS • Antigravity Telegram API
        </p>
      </footer>

      <SmartInventoryAnalysis />
    </div>
  );
}
