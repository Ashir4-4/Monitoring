export type RequestStatus = 'completed' | 'partial' | 'pending';
export type RequestPriority = 'normal' | 'high' | 'critical'; // critical = Rig Down!

export interface AuditLog {
  id: string;
  timestamp: string;
  action: string;
  operator: string;
  details: string;
}

export interface MaterialItem {
  id: string;
  name: string;
  partNumber?: string;
  delivered: number;
  requested: number;
  unit: string;
}

export interface MaterialRequest {
  id: string;
  reqNo: string;
  poNo: string;
  date: string;
  status: RequestStatus;
  priority: RequestPriority;
  warehouse: string;
  items: MaterialItem[];
  notes?: string;
  operatorName: string;
  history: AuditLog[];
  requestingUnit?: string;
  seniorSupervisor?: string;
  rigManager?: string;
}

export interface TelegramConfig {
  botToken: string;
  chatId: string;
  enabled: boolean;
}

export interface InventoryItem {
  code: string;       // کد کالا
  name: string;       // شرح کالا
  unit: string;       // واحد شمارش کالا
  techSpec?: string;  // مشخصات فنی
  quantity?: number;  // موجودی فعلی انبار
}

