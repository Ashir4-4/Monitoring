import { MaterialRequest } from './types';

// The system starts with completely empty data as requested ("دیتا نداشته باشه")
export const initialRequests: MaterialRequest[] = [];

// Advanced Demo Data for Rig P21's warehouse (انبار دکل حفاری P21)
// This can be loaded dynamically by the user using the "Load Demo Data" action button.
export const demoRequests: MaterialRequest[] = [
  {
    id: 'req-demo-1',
    reqNo: 'REQ-1402/105',
    poNo: 'PO-9822',
    date: '1405/04/10',
    status: 'partial',
    priority: 'critical', // Rig Down!
    warehouse: 'یارد اهواز - انبار لوله‌ها و تجهیزات جداری',
    operatorName: 'مهندس حسینی (رئیس دکل ۸۶)',
    notes: 'بخش دوم لوله‌های جداری در حال بارگیری از دپوی یارد اهواز است. دکل در وضعیت آماده‌باش حفاری لایه مخزنی قرار دارد.',
    items: [
      { 
        id: 'item-1-1', 
        name: 'مته حفاری PDC سایز 8.5 اینچ', 
        partNumber: 'PDC-85-M33',
        delivered: 2, 
        requested: 2, 
        unit: 'عدد' 
      },
      { 
        id: 'item-1-2', 
        name: 'لوله جداری (Casing) 9-5/8 Buttress', 
        partNumber: 'CSG-958-K55',
        delivered: 15, 
        requested: 40, 
        unit: 'شاخه' 
      }
    ],
    history: [
      {
        id: 'log-1-1',
        timestamp: '18:28:10',
        action: 'ایجاد درخواست مانیتورینگ',
        operator: 'سیستم',
        details: 'درخواست با فوریت بحرانی برای یارد اهواز ثبت شد.'
      },
      {
        id: 'log-1-2',
        timestamp: '18:30:15',
        action: 'تحویل جزئی کالا',
        operator: 'انباردار یارد اهواز',
        details: 'تعداد ۱۵ شاخه لوله جداری تحویل تریلر اعزامی به دکل شد.'
      }
    ]
  },
  {
    id: 'req-demo-2',
    reqNo: 'REQ-1402/106',
    poNo: 'PO-9825',
    date: '1405/04/12',
    status: 'completed',
    priority: 'normal',
    warehouse: 'یارد اهواز - انبار مواد شیمیایی و سیمان',
    operatorName: 'مهندس مهدوی (سرپرست تدارکات)',
    notes: 'کل محموله بنتونیت با موفقیت تحویل انبار دکل P21 شد و تاییدیه کیفی آزمایشگاه گل صادر گردید.',
    items: [
      { 
        id: 'item-2-1', 
        name: 'مواد گل حفاری (Bentonite Supergel)', 
        partNumber: 'BEN-SG-WY',
        delivered: 50, 
        requested: 50, 
        unit: 'کیسه' 
      }
    ],
    history: [
      {
        id: 'log-2-1',
        timestamp: '10:15:22',
        action: 'ایجاد درخواست',
        operator: 'تدارکات کالا',
        details: 'ثبت سفارش خرید انجام پذیرفت.'
      },
      {
        id: 'log-2-2',
        timestamp: '14:22:00',
        action: 'تکمیل نهایی تحویل',
        operator: 'انباردار یارد اهواز',
        details: '۵۰ کیسه تحویل انبار شد.'
      }
    ]
  },
  {
    id: 'req-demo-3',
    reqNo: 'REQ-1402/107',
    poNo: 'PO-9830',
    date: '1405/04/18',
    status: 'pending',
    priority: 'high',
    warehouse: 'یارد اهواز - انبار مرکزی کالا',
    operatorName: 'کمیته فنی کالا',
    notes: 'تامین‌کننده اعلام کرده که شیرها بارگیری شده و فردا به یارد اهواز می‌رسند.',
    items: [
      { 
        id: 'item-3-1', 
        name: 'شیرهای فشار قوی (Gate Valve 5000 PSI)', 
        partNumber: 'VLV-GT-5K',
        delivered: 0, 
        requested: 4, 
        unit: 'عدد' 
      }
    ],
    history: [
      {
        id: 'log-3-1',
        timestamp: '09:00:00',
        action: 'ثبت مغایرت عدم تامین',
        operator: 'سرپرست انبار',
        details: 'به دلیل عدم ارسال راننده، کالا هنوز وارد یارد اهواز نشده است.'
      }
    ]
  }
];

export function formatTelegramMessage(request: MaterialRequest): string {
  const statusEmoji = 
    request.status === 'completed' ? '🟢 تکمیل شده' :
    request.status === 'partial' ? '🟡 تحویل ناقص (دارای کسری)' :
    '🔴 در انتظار تأمین (کسری کل)';

  const priorityLabel = 
    request.priority === 'critical' ? '🔥 بحرانی (RIG DOWN!)' :
    request.priority === 'high' ? '⚠️ فوری بالا' :
    '🔹 عادی';

  let message = `🛰️ *گزارش پیشرفت تامین کالا و متریال*\n`;
  message += `🏢 *انبار دکل حفاری P21 - استوان کیش*\n`;
  message += `━━━━━━━━━━━━━━━━━━\n\n`;
  message += `🔹 *شماره درخواست:* \`${request.reqNo}\`\n`;
  message += `🔸 *شماره سفارش خرید (PO):* \`${request.poNo}\`\n`;
  message += `📍 *انبار مبدأ (یارد اهواز):* \`${request.warehouse}\`\n`;
  message += `🏁 *انبار مقصد:* انبار دکل P21\n`;
  message += `👤 *ثبت‌کننده:* ${request.operatorName}\n`;
  message += `📅 *تاریخ ثبتی:* ${request.date}\n`;
  message += `🚨 *اولویت تحویل:* *${priorityLabel}*\n`;
  message += `🚦 *آخرین وضعیت:* ${statusEmoji}\n\n`;
  
  message += `📋 *لیست اقلام مهندسی انبار:* \n`;
  request.items.forEach((item, index) => {
    const isItemCompleted = item.delivered === item.requested;
    const isItemEmpty = item.delivered === 0;
    
    let itemStatus = '⚠️ کسری متریال';
    if (isItemCompleted) itemStatus = '🟢 تحویل کامل';
    else if (isItemEmpty) itemStatus = '🔴 عدم تامین';

    const partInfo = item.partNumber ? ` [پارت: ${item.partNumber}]` : '';
    message += `  ${index + 1}. *${item.name}*${partInfo}\n`;
    message += `     📦 مقدار: *${item.delivered}* از *${item.requested}* ${item.unit} (${itemStatus})\n`;
  });

  if (request.notes) {
    message += `\n📝 *توضیحات سرپرست انبار:* \n_${request.notes}_\n`;
  }

  message += `\n━━━━━━━━━━━━━━━━━━\n`;
  message += `⏱️ _گزارش خودکار پورتال مانیتورینگ متریال انبار دکل P21_`;
  
  return message;
}
