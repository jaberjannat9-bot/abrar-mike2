import type { HostBatteryState } from '../types';

interface BluetoothRemoteGATTCharacteristicLike {
  readValue(): Promise<DataView>;
  startNotifications(): Promise<void>;
  addEventListener(type: string, listener: (event: Event) => void): void;
  value?: DataView;
}

interface BluetoothRemoteGATTServiceLike {
  getCharacteristic(uuid: string): Promise<BluetoothRemoteGATTCharacteristicLike>;
}

interface BluetoothRemoteGATTServerLike {
  connected: boolean;
  connect(): Promise<BluetoothRemoteGATTServerLike>;
  disconnect(): void;
  getPrimaryService(uuid: string): Promise<BluetoothRemoteGATTServiceLike>;
}

export interface BluetoothDeviceLike {
  id: string;
  name?: string;
  gatt?: BluetoothRemoteGATTServerLike;
  addEventListener(type: string, listener: () => void): void;
}

interface NavigatorWithBluetooth extends Navigator {
  bluetooth?: {
    requestDevice(options: {
      acceptAllDevices?: boolean;
      optionalServices?: string[];
    }): Promise<BluetoothDeviceLike>;
  };
  getBattery?: () => Promise<{
    level: number;
    charging: boolean;
    addEventListener(type: string, listener: () => void): void;
    removeEventListener(type: string, listener: () => void): void;
  }>;
}

export function isWebBluetoothSupported(): boolean {
  return typeof navigator !== 'undefined' && 'bluetooth' in navigator && Boolean((navigator as NavigatorWithBluetooth).bluetooth);
}

export function isBluetoothBlockedByPolicy(error: unknown): boolean {
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error || '').toLowerCase();
  return (
    msg.includes('permissions policy') ||
    msg.includes('disallowed') ||
    msg.includes('not allowed') ||
    msg.includes('blocked') ||
    msg.includes('securityerror')
  );
}

export async function requestBluetoothHeadset(
  onBatteryUpdate: (level: number) => void,
  onDisconnect: () => void
): Promise<{
  device: BluetoothDeviceLike;
  batteryLevel: number | null;
  manufacturer?: string;
  model?: string;
}> {
  const nav = navigator as NavigatorWithBluetooth;
  if (!nav.bluetooth) {
    throw new Error('UNSUPPORTED_BLUETOOTH');
  }

  const device = await nav.bluetooth.requestDevice({
    acceptAllDevices: true,
    optionalServices: ['battery_service', 'device_information'],
  });

  device.addEventListener('gattserverdisconnected', onDisconnect);

  let batteryLevel: number | null = null;
  let manufacturer: string | undefined;
  let model: string | undefined;

  if (device.gatt) {
    const server = await device.gatt.connect();

    try {
      const batteryService = await server.getPrimaryService('battery_service');
      const batteryChar = await batteryService.getCharacteristic('battery_level');
      const val = await batteryChar.readValue();
      batteryLevel = val.getUint8(0);

      try {
        await batteryChar.startNotifications();
        batteryChar.addEventListener('characteristicvaluechanged', (ev: Event) => {
          const target = ev.target as unknown as BluetoothRemoteGATTCharacteristicLike;
          if (target?.value) {
            onBatteryUpdate(target.value.getUint8(0));
          }
        });
      } catch {
        // Optional notification support
      }
    } catch {
      // Classic Bluetooth headsets often do not expose GATT Battery Service
    }

    try {
      const infoService = await server.getPrimaryService('device_information');
      const decoder = new TextDecoder('utf-8');
      try {
        const mChar = await infoService.getCharacteristic('manufacturer_name_string');
        manufacturer = decoder.decode(await mChar.readValue()).trim();
      } catch {
        // Optional
      }
      try {
        const modelChar = await infoService.getCharacteristic('model_number_string');
        model = decoder.decode(await modelChar.readValue()).trim();
      } catch {
        // Optional
      }
    } catch {
      // Optional
    }
  }

  return { device, batteryLevel, manufacturer, model };
}

export interface AudioOutputOption {
  deviceId: string;
  label: string;
}

export async function listAudioOutputDevices(): Promise<AudioOutputOption[]> {
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.enumerateDevices !== 'function') {
    return [];
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((d) => d.kind === 'audiooutput' && d.deviceId)
      .map((d, idx) => ({
        deviceId: d.deviceId,
        label: d.label || (d.deviceId === 'default' ? 'ডিফল্ট অডিও আউটপুট' : `স্পিকার / হেডফোন ${idx + 1}`),
      }));
  } catch {
    return [];
  }
}

export async function subscribeHostBattery(
  callback: (state: HostBatteryState) => void
): Promise<() => void> {
  const nav = navigator as NavigatorWithBluetooth;
  if (typeof nav.getBattery !== 'function') {
    callback({ supported: false, level: null, charging: false });
    return () => undefined;
  }
  try {
    const battery = await nav.getBattery();
    const emit = () => {
      callback({
        supported: true,
        level: Math.round(battery.level * 100),
        charging: battery.charging,
      });
    };
    emit();
    battery.addEventListener('levelchange', emit);
    battery.addEventListener('chargingchange', emit);
    return () => {
      battery.removeEventListener('levelchange', emit);
      battery.removeEventListener('chargingchange', emit);
    };
  } catch {
    callback({ supported: false, level: null, charging: false });
    return () => undefined;
  }
}

export async function detectConnectedHeadsetOutput(): Promise<AudioOutputOption | null> {
  const outputs = await listAudioOutputDevices();
  const btKeywords = /bluetooth|headphone|headset|earbud|airpod|buds|airdopes|wireless|wh-|wf-|freebuds|jbl|sony|bose|boat|realme|redmi|oneplus|oraimo|mivi|hands-free/i;
  const match = outputs.find((d) => btKeywords.test(d.label));
  if (match) return match;
  const nonDefault = outputs.find((d) => d.deviceId !== 'default' && d.deviceId !== 'communications' && d.label);
  return nonDefault || null;
}
