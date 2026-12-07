import { StoreSettings, Transaction } from '../types/pos';
import { formatCurrency, formatDateTime } from '../utils/format';

export type PrinterConnectionType = 'usb' | 'bluetooth';
export type PrintMode = 'browser' | 'escpos';
export type PrinterSlot = 1 | 2;

export interface LocalPrinterPrefs {
  printMode: PrintMode;
  printerConnection: PrinterConnectionType;
  printer2Connection?: PrinterConnectionType;
  autoPrintReceipt: boolean;
  autoOpenCashDrawer: boolean;
  autoCutReceipt: boolean;
}

export interface EscPosStatus {
  connected: boolean;
  connectionType: PrinterConnectionType | null;
  printerName: string;
}

const PRINTER_PREFS_KEY = 'centpos_printer_prefs';

const DEFAULT_PRINTER_PREFS: LocalPrinterPrefs = {
  printMode: 'browser',
  printerConnection: 'usb',
  autoPrintReceipt: true,
  autoOpenCashDrawer: true,
  autoCutReceipt: true,
};

// Standard thermal printer BLE service UUIDs
const BLE_PRINTER_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  '0000ff00-0000-1000-8000-00805f9b34fb',
];

interface PrinterSlotState {
  usbDevice: any;
  usbInterfaceNumber: number;
  usbEndpointNumber: number;
  bleDevice: any;
  bleCharacteristic: any;
  printerName: string;
  connectionType: PrinterConnectionType | null;
}

const createEmptySlotState = (): PrinterSlotState => ({
  usbDevice: null,
  usbInterfaceNumber: 0,
  usbEndpointNumber: 1,
  bleDevice: null,
  bleCharacteristic: null,
  printerName: '',
  connectionType: null,
});

const printerSlots: Record<PrinterSlot, PrinterSlotState> = {
  1: createEmptySlotState(),
  2: createEmptySlotState(),
};

export function getLocalPrinterPrefs(): LocalPrinterPrefs {
  if (typeof window === 'undefined') return DEFAULT_PRINTER_PREFS;
  try {
    const raw = localStorage.getItem(PRINTER_PREFS_KEY);
    if (!raw) return DEFAULT_PRINTER_PREFS;
    const parsed = JSON.parse(raw) as Partial<LocalPrinterPrefs>;
    return {
      printMode: parsed.printMode === 'escpos' ? 'escpos' : 'browser',
      printerConnection: parsed.printerConnection === 'bluetooth' ? 'bluetooth' : 'usb',
      printer2Connection: parsed.printer2Connection === 'bluetooth' ? 'bluetooth' : 'usb',
      autoPrintReceipt:
        parsed.autoPrintReceipt === undefined ? true : Boolean(parsed.autoPrintReceipt),
      autoOpenCashDrawer:
        parsed.autoOpenCashDrawer === undefined ? true : Boolean(parsed.autoOpenCashDrawer),
      autoCutReceipt:
        parsed.autoCutReceipt === undefined ? true : Boolean(parsed.autoCutReceipt),
    };
  } catch {
    return DEFAULT_PRINTER_PREFS;
  }
}

export function saveLocalPrinterPrefs(prefs: LocalPrinterPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(PRINTER_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export function isWebUsbSupported(): boolean {
  return typeof navigator !== 'undefined' && 'usb' in navigator;
}

export function isWebBluetoothSupported(): boolean {
  return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
}

export function getEscPosPrinterStatus(slot: PrinterSlot = 1): EscPosStatus {
  const s = printerSlots[slot];
  const usbConnected = Boolean(s.usbDevice && s.usbDevice.opened);
  const bleConnected = Boolean(
    s.bleDevice?.gatt?.connected && s.bleCharacteristic
  );
  if (usbConnected) {
    return {
      connected: true,
      connectionType: 'usb',
      printerName: s.printerName || `Printer Thermal USB #${slot}`,
    };
  }
  if (bleConnected) {
    return {
      connected: true,
      connectionType: 'bluetooth',
      printerName: s.printerName || `Printer Thermal Bluetooth #${slot}`,
    };
  }
  return {
    connected: false,
    connectionType: s.connectionType,
    printerName: '',
  };
}

async function openUsbDevice(device: any, slot: PrinterSlot = 1): Promise<EscPosStatus> {
  if (!device.opened) {
    await device.open();
  }
  if (!device.configuration) {
    await device.selectConfiguration(1);
  }
  const interfaces = device.configuration?.interfaces || [];
  let chosenIface = interfaces[0];
  let chosenEp: any = null;

  for (const iface of interfaces) {
    const alt = iface.alternates?.[0];
    if (!alt) continue;
    const outEp = (alt.endpoints || []).find((ep: any) => ep.direction === 'out');
    if (outEp) {
      chosenIface = iface;
      chosenEp = outEp;
      break;
    }
  }

  if (!chosenIface || !chosenEp) {
    throw new Error('Endpoint output printer USB tidak ditemukan.');
  }

  await device.claimInterface(chosenIface.interfaceNumber);
  const s = printerSlots[slot];
  s.usbDevice = device;
  s.usbInterfaceNumber = chosenIface.interfaceNumber;
  s.usbEndpointNumber = chosenEp.endpointNumber;
  s.connectionType = 'usb';
  s.printerName =
    [device.manufacturerName, device.productName].filter(Boolean).join(' ').trim() ||
    `Printer Thermal USB #${slot}`;

  return getEscPosPrinterStatus(slot);
}

export async function reconnectPairedUsbPrinter(slot: PrinterSlot = 1): Promise<EscPosStatus> {
  if (!isWebUsbSupported()) return getEscPosPrinterStatus(slot);
  const current = getEscPosPrinterStatus(slot);
  if (current.connected) return current;
  try {
    const devices = await (navigator as any).usb.getDevices();
    if (Array.isArray(devices) && devices.length > 0) {
      const otherSlot: PrinterSlot = slot === 1 ? 2 : 1;
      const otherDev = printerSlots[otherSlot].usbDevice;
      const candidate = devices.find((d: any) => d !== otherDev);
      if (candidate) {
        return await openUsbDevice(candidate, slot);
      }
    }
  } catch {
    // ignore auto-reconnect errors
  }
  return getEscPosPrinterStatus(slot);
}

export async function connectEscPosPrinter(
  type: PrinterConnectionType,
  slot: PrinterSlot = 1
): Promise<EscPosStatus> {
  await disconnectEscPosPrinter(slot);

  if (type === 'usb') {
    if (!isWebUsbSupported()) {
      throw new Error(
        'Browser ini tidak mendukung WebUSB. Gunakan Google Chrome atau Microsoft Edge di PC/Android.'
      );
    }
    let device: any;
    try {
      device = await (navigator as any).usb.requestDevice({
        filters: [{ classCode: 7 }],
      });
    } catch (err: any) {
      if (err?.name === 'NotFoundError') {
        device = await (navigator as any).usb.requestDevice({ filters: [{}] });
      } else {
        throw err;
      }
    }
    return await openUsbDevice(device, slot);
  }

  if (!isWebBluetoothSupported()) {
    throw new Error(
      'Browser ini tidak mendukung Web Bluetooth. Gunakan Google Chrome di Android atau PC.'
    );
  }

  const bleDevice = await (navigator as any).bluetooth.requestDevice({
    acceptAllDevices: true,
    optionalServices: BLE_PRINTER_SERVICES,
  });

  const server = await bleDevice.gatt.connect();
  let writableChar: any = null;

  for (const serviceUuid of BLE_PRINTER_SERVICES) {
    try {
      const service = await server.getPrimaryService(serviceUuid);
      const chars = await service.getCharacteristics();
      const found = chars.find(
        (c: any) => c.properties?.writeWithoutResponse || c.properties?.write
      );
      if (found) {
        writableChar = found;
        break;
      }
    } catch {
      // try next UUID
    }
  }

  if (!writableChar) {
    try {
      const services = await server.getPrimaryServices();
      for (const service of services) {
        const chars = await service.getCharacteristics();
        const found = chars.find(
          (c: any) => c.properties?.writeWithoutResponse || c.properties?.write
        );
        if (found) {
          writableChar = found;
          break;
        }
      }
    } catch {
      // ignore
    }
  }

  if (!writableChar) {
    bleDevice.gatt?.disconnect();
    throw new Error('Karakteristik cetak GATT pada printer Bluetooth tidak ditemukan.');
  }

  const s = printerSlots[slot];
  s.bleDevice = bleDevice;
  s.bleCharacteristic = writableChar;
  s.connectionType = 'bluetooth';
  s.printerName = bleDevice.name || `Printer Thermal Bluetooth #${slot}`;

  return getEscPosPrinterStatus(slot);
}

export async function disconnectEscPosPrinter(slot: PrinterSlot = 1): Promise<void> {
  const s = printerSlots[slot];
  try {
    if (s.usbDevice?.opened) {
      await s.usbDevice.releaseInterface(s.usbInterfaceNumber).catch(() => {});
      await s.usbDevice.close().catch(() => {});
    }
  } catch {}
  try {
    if (s.bleDevice?.gatt?.connected) {
      s.bleDevice.gatt.disconnect();
    }
  } catch {}
  printerSlots[slot] = createEmptySlotState();
}

async function sendEscPosBytes(bytes: Uint8Array, slot: PrinterSlot = 1): Promise<void> {
  const status = getEscPosPrinterStatus(slot);
  if (!status.connected) {
    const reconnected = await reconnectPairedUsbPrinter(slot);
    if (!reconnected.connected) {
      throw new Error(`Printer thermal #${slot} belum terhubung.`);
    }
  }

  const s = printerSlots[slot];
  if (s.usbDevice?.opened) {
    const chunkSize = 512;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const chunk = bytes.slice(i, i + chunkSize);
      await s.usbDevice.transferOut(s.usbEndpointNumber, chunk);
    }
    return;
  }

  if (s.bleCharacteristic) {
    const chunkSize = 100;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const chunk = bytes.slice(i, i + chunkSize);
      if (s.bleCharacteristic.properties?.writeWithoutResponse) {
        await s.bleCharacteristic.writeValueWithoutResponse(chunk);
      } else {
        await s.bleCharacteristic.writeValue(chunk);
      }
    }
  }
}

class EscPosBuilder {
  private chunks: number[] = [];
  private encoder = new TextEncoder();

  raw(...bytes: number[]): this {
    this.chunks.push(...bytes);
    return this;
  }

  init(): this {
    return this.raw(0x1b, 0x40);
  }

  align(mode: 'left' | 'center' | 'right'): this {
    const n = mode === 'center' ? 1 : mode === 'right' ? 2 : 0;
    return this.raw(0x1b, 0x61, n);
  }

  bold(on: boolean): this {
    return this.raw(0x1b, 0x45, on ? 1 : 0);
  }

  text(str: string): this {
    const ascii = str
      .replace(/[^\x20-\x7E\n]/g, ' ')
      .replace(/\r/g, '');
    const encoded = this.encoder.encode(ascii);
    for (const b of encoded) this.chunks.push(b);
    return this;
  }

  line(str = ''): this {
    return this.text(str + '\n');
  }

  columns(left: string, right: string, width: number): this {
    const cleanLeft = left.trim();
    const cleanRight = right.trim();
    const spaces = Math.max(1, width - cleanLeft.length - cleanRight.length);
    if (cleanLeft.length + cleanRight.length + 1 > width) {
      const maxLeft = Math.max(4, width - cleanRight.length - 1);
      return this.line(`${cleanLeft.slice(0, maxLeft)} ${cleanRight}`);
    }
    return this.line(`${cleanLeft}${' '.repeat(spaces)}${cleanRight}`);
  }

  divider(width: number): this {
    return this.line('-'.repeat(width));
  }

  feed(lines = 3): this {
    return this.raw(0x1b, 0x64, lines);
  }

  cut(): this {
    return this.raw(0x1d, 0x56, 66, 0);
  }

  kickDrawer(): this {
    return this.raw(0x1b, 0x70, 0, 25, 250);
  }

  build(): Uint8Array {
    return new Uint8Array(this.chunks);
  }
}

export function buildEscPosReceiptBytes(
  transaction: Transaction,
  settings: StoreSettings,
  options?: { autoCut?: boolean; openDrawer?: boolean }
): Uint8Array {
  const width = settings.paperSize === '80mm' ? 48 : 32;
  const b = new EscPosBuilder();

  b.init()
    .align('center')
    .bold(true)
    .line((settings.storeName || 'CENTPOS STORE').toUpperCase())
    .bold(false);

  if (settings.address) b.line(settings.address);
  if (settings.phone) b.line(`Telp: ${settings.phone}`);

  b.divider(width)
    .align('left')
    .columns('Nota', transaction.invoiceNumber, width)
    .columns('Waktu', formatDateTime(transaction.createdAt), width)
    .columns('Kasir', transaction.cashierName || '-', width)
    .columns('Pelanggan', transaction.customerName || 'Pelanggan Umum', width)
    .divider(width);

  for (const item of transaction.items) {
    b.bold(true).line(item.productName).bold(false);
    b.columns(
      `  ${item.quantity} x ${formatCurrency(item.sellPrice)}`,
      formatCurrency(item.subtotal),
      width
    );
  }

  b.divider(width)
    .columns('Subtotal', formatCurrency(transaction.subtotal), width);

  if (transaction.discountAmount > 0) {
    b.columns('Diskon', `-${formatCurrency(transaction.discountAmount)}`, width);
  }
  if (transaction.taxAmount > 0) {
    b.columns(
      `Pajak (${settings.taxPercent}%)`,
      formatCurrency(transaction.taxAmount),
      width
    );
  }

  b.bold(true)
    .columns('TOTAL', formatCurrency(transaction.totalAmount), width)
    .bold(false)
    .divider(width)
    .columns('Metode', transaction.paymentMethod, width)
    .columns('Bayar', formatCurrency(transaction.amountPaid), width)
    .columns('Kembali', formatCurrency(transaction.changeAmount), width)
    .divider(width)
    .align('center');

  if (settings.receiptFooter) {
    for (const line of settings.receiptFooter.split('\n')) {
      b.line(line);
    }
  }

  b.feed(4);

  if (options?.openDrawer && transaction.paymentMethod === 'TUNAI') {
    b.kickDrawer();
  }
  if (options?.autoCut) {
    b.cut();
  }

  return b.build();
}

export async function printEscPosReceipt(
  transaction: Transaction,
  settings: StoreSettings,
  prefs?: Partial<LocalPrinterPrefs>,
  slot?: PrinterSlot
): Promise<{ printedTo: string[] }> {
  const effective = { ...getLocalPrinterPrefs(), ...prefs };
  const bytes = buildEscPosReceiptBytes(transaction, settings, {
    autoCut: effective.autoCutReceipt,
    openDrawer: effective.autoOpenCashDrawer,
  });

  if (slot) {
    await sendEscPosBytes(bytes, slot);
    return { printedTo: [getEscPosPrinterStatus(slot).printerName || `Printer #${slot}`] };
  }

  const targetSlots: PrinterSlot[] = [];
  if (getEscPosPrinterStatus(1).connected) targetSlots.push(1);
  if (getEscPosPrinterStatus(2).connected) targetSlots.push(2);
  if (targetSlots.length === 0) targetSlots.push(1);

  const printedTo: string[] = [];
  for (const s of targetSlots) {
    await sendEscPosBytes(bytes, s);
    printedTo.push(getEscPosPrinterStatus(s).printerName || `Printer #${s}`);
  }
  return { printedTo };
}

export async function printEscPosTestPage(
  settings: StoreSettings,
  prefs?: Partial<LocalPrinterPrefs>,
  slot: PrinterSlot = 1
): Promise<void> {
  const sampleTrx: Transaction = {
    id: 'test-print',
    invoiceNumber: 'TEST-ESC-POS',
    createdAt: new Date().toISOString(),
    cashierName: settings.cashierName || 'Kasir',
    customerName: `Tes Printer Thermal #${slot}`,
    items: [
      {
        productId: 'test-1',
        productName: 'Tes Cetak Item 1',
        sellPrice: 10000,
        quantity: 1,
        subtotal: 10000,
      },
    ],
    subtotal: 10000,
    taxAmount: 0,
    discountAmount: 0,
    totalAmount: 10000,
    paymentMethod: 'TUNAI',
    amountPaid: 10000,
    changeAmount: 0,
  };
  await printEscPosReceipt(sampleTrx, settings, prefs, slot);
}
