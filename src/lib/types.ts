export const UNITS = ["unidade", "ml", "kg"] as const;
export const MEDICATION_STOCK_UNITS = ["unidade", "ml", "mg", "g", "gotas"] as const;

export type StockUnit = (typeof UNITS)[number] | (typeof MEDICATION_STOCK_UNITS)[number];
export type RecordKind = "item" | "medicamento";
export type StockEntryType = "purchase" | "adjustment";

export type DosageComponent = {
  ingredient?: string;
  amount: number;
  unit: string;
};

export type MedicationDetails = {
  otherNames?: string[];
  productForm?: string;
  // "tablet" uses amount alone. "same" retains a legacy mirror, "manual" an explicit loss.
  // A stock mapping alone never supplies an administered amount.
  intake?:
    | { amount: number; unit: "comprimido"; stockMode: "tablet" }
    | { amount: number; unit: string; stockMode: "same" | "manual" };
  posology:
    // Older medications may not have dose times until they are edited.
    | { type: "daily"; timesPerDay: number; times?: string[]; notes: string }
    | { type: "weekly"; timesPerDay: number; times?: string[]; daysOfWeek: number[]; notes: string }
    | { type: "free"; instructions: string };
  administrationRoute: string;
  customRoute: string;
  period: { type: "indefinite" } | { type: "range"; startDate: string; endDate: string };
  // Accept existing records; new saves use components, including single strengths.
  dosage?: { amount: number; unit: string } | { components: DosageComponent[] };
  // Only a legacy mapping or an explicit exception supplies a separate loss.
  stockPerDose?: number;
  // A form correction alone must never activate a previously conflicting mapping.
  stockReviewRequired?: true;
};

export type InventoryItem = {
  id: string;
  name: string;
  unit: StockUnit;
  kind: RecordKind;
  requiresSpecialControl: boolean;
  medication: MedicationDetails | null;
  total: number;
  averagePerDay: number | null;
  hasEntries: boolean;
  lastRestockedAt: string | null;
  stockReferenceAt?: string | null;
  scheduledStockAdjustment?: { quantity: number; effectiveAt: string };
  medicationHistory?: MedicationScheduleVersion[];
  archivedAt: string | null;
  createdAt: string;
};

export type MedicationScheduleVersion = {
  effectiveAt: string;
  medication: MedicationDetails | null;
  unit: StockUnit;
};

export type StockEntry = {
  entryType: StockEntryType;
  id: string;
  itemId: string;
  itemName: string;
  unit: StockUnit;
  kind: RecordKind;
  quantity: number;
  remainingQuantity: number | null;
  createdAt: string;
  scheduled: boolean;
};

export type InventoryData = {
  items: InventoryItem[];
  archivedItems: InventoryItem[];
  recentEntries: StockEntry[];
  nextScheduledEntryAt: string | null;
  configured: boolean;
  error: boolean;
};
