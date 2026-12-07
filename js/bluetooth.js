/**
 * 蓝牙浓度仪 (BLE Refractometer) 通讯模块
 *
 * 兼容设计：
 * 1. 原生桥接预留 (window.NativeBLEBridge)：未来打包 SwiftUI / Capacitor 原生 iOS App 时无需改动业务层
 * 2. Web Bluetooth API：
 *    - 原生完整解析 DiFluid R2 Extract 协议 (Service 0x00FF, Char 0xAA01, Header 0xDF 0xDF, 远程触发单次测样 + 温度/TDS实时解析)
 *    - 通用 BLE 文本/数值通知兼容（适用于透传 ASCII 浮点数的其他浓度仪）
 * 3. iOS Safari 智能环境识别（提示 Bluefy 蓝牙浏览器方案或一键模拟读数体验）
 */

const DIFLUID_SERVICE_UUID = 0x00ff;
const DIFLUID_SCALE_SERVICE_UUID = 0x00ee;
const DIFLUID_CHAR_UUID = 0xaa01;
const GENERIC_UART_SERVICE = "6e400001-b5a3-f393-e0a9-e50e24dcca9e";
const GENERIC_HM10_SERVICE = 0xffe0;

/**
 * 解析 DiFluid R2 Extract 二进制数据包 (纯函数，方便单元测试)
 * 帧结构: [0xDF, 0xDF, func, cmd, dataLen, ...data, checksum]
 */
export function parseDiFluidPacket(bytes) {
  if (!bytes || bytes.length < 6) return null;
  if (bytes[0] !== 0xdf || bytes[1] !== 0xdf) return null;

  const func = bytes[2];
  const cmd = bytes[3];
  const dataLen = bytes[4];

  if (bytes.length < 5 + dataLen + 1) return null;

  // 校验和检查: 前 5 + dataLen 个字节求和 & 0xFF
  let sum = 0;
  for (let i = 0; i < 5 + dataLen; i++) {
    sum = (sum + bytes[i]) & 0xff;
  }
  const checksum = bytes[5 + dataLen];
  if (sum !== checksum) {
    return { type: "checksum_error", expected: sum, actual: checksum };
  }

  // Func 3 为测量与测试数据返回
  if (func === 0x03 && dataLen >= 2) {
    const packType = bytes[5];
    if (packType === 0x00) {
      // 状态包: 0=测量完成, 11=测量开始, 3=无液体样本
      const statusCode = bytes[6];
      let statusText = "测量状态更新";
      if (statusCode === 0) statusText = "测样完成";
      else if (statusCode === 11) statusText = "正在测样...";
      else if (statusCode === 3) statusText = "样本槽无液体，请滴入咖啡液";
      return { type: "status", statusCode, statusText, cmd };
    }
    if (packType === 0x01 && dataLen >= 5) {
      // 温度包: 棱镜温度(uint16/10) + 样品槽温度(uint16/10)
      const prismTemp = ((bytes[6] << 8) | bytes[7]) / 10.0;
      const tankTemp = ((bytes[8] << 8) | bytes[9]) / 10.0;
      const avgTemp = Number(((prismTemp + tankTemp) / 2).toFixed(1));
      return { type: "temperature", prismTemp, tankTemp, avgTemp, cmd };
    }
    if (packType === 0x02 && dataLen >= 3) {
      // TDS 结果包: Data[1..2] 为 Big-Endian uint16, 除以 100 得到 TDS(%)
      const rawTds = (bytes[6] << 8) | bytes[7];
      const tdsPct = Number((rawTds / 100.0).toFixed(2));
      let refractiveIndex = null;
      if (dataLen >= 7) {
        const rawRi = ((bytes[8] << 24) >>> 0) + ((bytes[9] << 16) | (bytes[10] << 8) | bytes[11]);
        refractiveIndex = Number((rawRi / 100000.0).toFixed(5));
      }
      return { type: "tds", tdsPct, refractiveIndex, cmd };
    }
  }

  return { type: "other", func, cmd };
}

/**
 * 构造 DiFluid R2 触发单次测样指令: DF DF 03 00 00 C1
 */
export function buildDiFluidSingleTestCommand() {
  return new Uint8Array([0xdf, 0xdf, 0x03, 0x00, 0x00, 0xc1]);
}

/**
 * 尝试从通用 BLE 文本载荷中提取 TDS 数值 (如 "1.36" 或 "TDS:1.36%")
 */
export function parseGenericTdsPayload(bytes) {
  if (!bytes || bytes.length === 0) return null;
  try {
    const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes).trim();
    if (!text) return null;

    // 1. 优先匹配显式带 TDS 标签的数值（避免把 "TEMP:24.5,TDS:1.38%" 中的温度误判为 TDS）
    const labeled = text.match(/(?:^|[^a-zA-Z0-9])tds\s*[:=]?\s*(-?\d+(?:\.\d+)?)\s*%?/i);
    if (labeled) {
      const val = Number(labeled[1]);
      if (Number.isFinite(val) && val > 0 && val < 30) {
        return { type: "tds", tdsPct: Number(val.toFixed(2)), source: "ascii" };
      }
      return null;
    }

    // 2. 剔除常见温度/电量标签后再提取独立非负数值（防止 "100.5" 截断为 "00.5" 或 "-1.38" 误匹配）
    const stripped = text.replace(/(?:temp(?:erature)?|bat(?:tery)?)\s*[:=]?\s*-?\d+(?:\.\d+)?\s*[°℃cf%]?/gi, " ");
    const match = stripped.match(/(?:^|[^0-9.\-+])(\d{1,2}(?:\.\d{1,3})?)(?![0-9.])/);
    if (match) {
      const val = Number(match[1]);
      if (Number.isFinite(val) && val > 0 && val < 30) {
        return { type: "tds", tdsPct: Number(val.toFixed(2)), source: "ascii" };
      }
    }
  } catch (_) {
    // 忽略非文本解析错误
  }
  return null;
}

export class RefractometerBLE {
  constructor({ onTdsReading, onStatusChange }) {
    this.onTdsReading = onTdsReading || (() => {});
    this.onStatusChange = onStatusChange || (() => {});
    this.device = null;
    this.server = null;
    this.writeChar = null;
    this.notifyChars = [];
    this.connected = false;
    this.usingNativeBridge = false;
    this.lastTemp = null;
    this._onDisconnected = () => {
      this._cleanupListeners();
      this.connected = false;
      this.writeChar = null;
      this.onStatusChange({
        connected: false,
        deviceName: "浓度仪已断开",
        detail: "点击右侧按钮可重新连接",
        canRemoteTrigger: false,
      });
    };
    this._onCharChanged = (ev) => {
      this._handleNotification(ev?.target?.value);
    };
  }

  _cleanupListeners() {
    if (this.device && typeof this.device.removeEventListener === "function") {
      this.device.removeEventListener("gattserverdisconnected", this._onDisconnected);
    }
    for (const ch of this.notifyChars) {
      try {
        if (typeof ch.removeEventListener === "function") {
          ch.removeEventListener("characteristicvaluechanged", this._onCharChanged);
        }
      } catch (_) {
        // 忽略清理异常
      }
    }
    this.notifyChars = [];
  }

  getCapabilities() {
    const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
    const isIOS = /iPhone|iPad|iPod/i.test(ua);
    const hasNativeBridge = typeof window !== "undefined" && Boolean(window.NativeBLEBridge);
    const hasWebBluetooth = typeof navigator !== "undefined" && Boolean(navigator.bluetooth);
    return {
      isIOS,
      hasNativeBridge,
      hasWebBluetooth,
      canConnectDirectly: hasNativeBridge || hasWebBluetooth,
    };
  }

  async connect({ acceptAll = false } = {}) {
    const cap = this.getCapabilities();

    // 1. 若未来运行在原生 iOS App 壳内，优先走原生 CoreBluetooth 桥接
    if (cap.hasNativeBridge) {
      window.NativeBLEBridge.onReading = (tds, temp) => {
        const val = Number(tds);
        if (Number.isFinite(val) && val > 0 && val < 30) {
          this.onTdsReading({ tdsPct: Number(val.toFixed(2)), temp });
        }
      };
      await window.NativeBLEBridge.connect();
      this.connected = true;
      this.usingNativeBridge = true;
      this.onStatusChange({
        connected: true,
        deviceName: "原生蓝牙浓度仪",
        detail: "已通过 iOS CoreBluetooth 连接",
        canRemoteTrigger: typeof window.NativeBLEBridge.triggerMeasurement === "function",
      });
      return true;
    }

    if (!cap.hasWebBluetooth) {
      throw new Error("当前浏览器环境未开放 Web Bluetooth 接口");
    }

    // 若已有旧连接，先安全清理监听与连接避免回调倍增
    if (this.device || this.connected) {
      this.disconnect({ silent: true });
    }

    const optionalServices = [
      DIFLUID_SERVICE_UUID,
      DIFLUID_SCALE_SERVICE_UUID,
      GENERIC_UART_SERVICE,
      GENERIC_HM10_SERVICE,
    ];

    const requestOptions = acceptAll
      ? { acceptAllDevices: true, optionalServices }
      : {
          filters: [
            { namePrefix: "DiFluid" },
            { namePrefix: "R2" },
            { namePrefix: "TDS" },
            { services: [DIFLUID_SERVICE_UUID] },
            { services: [DIFLUID_SCALE_SERVICE_UUID] },
          ],
          optionalServices,
        };

    this.onStatusChange({
      connected: false,
      deviceName: "正在搜索蓝牙浓度仪...",
      detail: "请确保浓度仪已开机",
      canRemoteTrigger: false,
    });

    let device = null;
    try {
      device = await navigator.bluetooth.requestDevice(requestOptions);
      this.device = device;
      device.addEventListener("gattserverdisconnected", this._onDisconnected);

      this.server = await device.gatt.connect();

      // 遍历已授权服务并容错订阅支持 Notify/Indicate 的特征值
      const services = await this.server.getPrimaryServices();
      let subscribedCount = 0;

      for (const service of services) {
        let chars = [];
        try {
          chars = await service.getCharacteristics();
        } catch (_) {
          continue;
        }
        for (const ch of chars) {
          const uuidShort = (ch.uuid || "").toLowerCase();
          if (ch.properties?.write || ch.properties?.writeWithoutResponse) {
            if (!this.writeChar || uuidShort.includes("aa01")) {
              this.writeChar = ch;
            }
          }
          if (ch.properties?.notify || ch.properties?.indicate) {
            try {
              await ch.startNotifications();
              ch.addEventListener("characteristicvaluechanged", this._onCharChanged);
              this.notifyChars.push(ch);
              subscribedCount++;
            } catch (_) {
              // 跳过拒绝订阅的附加特征，避免中断主服务
            }
          }
        }
      }

      this.connected = true;
      this.usingNativeBridge = false;
      this.onStatusChange({
        connected: true,
        deviceName: device.name || "已连接浓度仪",
        detail: subscribedCount > 0 ? "按下浓度仪测样键将自动填入 TDS" : "已连接（未发现通知特征）",
        canRemoteTrigger: Boolean(this.writeChar),
      });
      return true;
    } catch (err) {
      this._cleanupListeners();
      if (device?.gatt?.connected) {
        try {
          device.gatt.disconnect();
        } catch (_) {
          // 忽略断开异常
        }
      }
      this.device = null;
      this.server = null;
      this.writeChar = null;
      this.connected = false;
      this.onStatusChange({
        connected: false,
        deviceName: "蓝牙浓度仪（可选连接）",
        detail: "支持 DiFluid R2 等 BLE 设备或手动输入",
        canRemoteTrigger: false,
      });
      throw err;
    }
  }

  _handleNotification(dataView) {
    if (!dataView) return;
    const bytes = new Uint8Array(dataView.buffer, dataView.byteOffset, dataView.byteLength);

    // 优先尝试 DiFluid R2 协议
    const df = parseDiFluidPacket(bytes);
    if (df) {
      if (df.type === "checksum_error") {
        this.onStatusChange({
          connected: this.connected,
          deviceName: this.device?.name || "DiFluid 浓度仪",
          detail: "收到校验失败的数据帧，已自动丢弃",
          canRemoteTrigger: Boolean(this.writeChar),
        });
        return;
      }
      if (df.type === "temperature") {
        this.lastTemp = df.avgTemp;
        this.onStatusChange({
          connected: true,
          deviceName: this.device?.name || "DiFluid 浓度仪",
          detail: `液温 ${df.avgTemp}°C · 等待读取 TDS`,
          canRemoteTrigger: Boolean(this.writeChar),
        });
      } else if (df.type === "status") {
        this.onStatusChange({
          connected: true,
          deviceName: this.device?.name || "DiFluid 浓度仪",
          detail: df.statusText,
          canRemoteTrigger: Boolean(this.writeChar),
        });
      } else if (df.type === "tds") {
        if (df.tdsPct > 0 && df.tdsPct < 30) {
          this.onTdsReading({
            tdsPct: df.tdsPct,
            temp: this.lastTemp,
            refractiveIndex: df.refractiveIndex,
            deviceName: this.device?.name || "DiFluid 浓度仪",
          });
        } else {
          this.onStatusChange({
            connected: this.connected,
            deviceName: this.device?.name || "DiFluid 浓度仪",
            detail: df.tdsPct === 0 ? "测得 0.00%（纯水/归零），未覆盖当前 TDS" : "收到异常 TDS 读数，已自动忽略",
            canRemoteTrigger: Boolean(this.writeChar),
          });
        }
      }
      return;
    }

    // 其次尝试通用 ASCII 文本协议
    const generic = parseGenericTdsPayload(bytes);
    if (generic && generic.type === "tds") {
      this.onTdsReading({
        tdsPct: generic.tdsPct,
        temp: null,
        deviceName: this.device?.name || "蓝牙浓度仪",
      });
    }
  }

  async triggerRemoteMeasurement() {
    if (this.usingNativeBridge && typeof window !== "undefined" && typeof window.NativeBLEBridge?.triggerMeasurement === "function") {
      await window.NativeBLEBridge.triggerMeasurement();
      return;
    }
    if (!this.connected || !this.writeChar) {
      throw new Error("当前设备不支持远程触发测样，请直接按仪器实体测样键");
    }
    const cmd = buildDiFluidSingleTestCommand();
    if (this.writeChar.properties?.writeWithoutResponse && typeof this.writeChar.writeValueWithoutResponse === "function") {
      await this.writeChar.writeValueWithoutResponse(cmd);
    } else if (typeof this.writeChar.writeValueWithResponse === "function") {
      await this.writeChar.writeValueWithResponse(cmd);
    } else {
      await this.writeChar.writeValue(cmd);
    }
  }

  disconnect({ silent = false } = {}) {
    this._cleanupListeners();
    if (this.usingNativeBridge && typeof window !== "undefined" && typeof window.NativeBLEBridge?.disconnect === "function") {
      try {
        window.NativeBLEBridge.disconnect();
      } catch (_) {
        // 忽略原生断开异常
      }
    }
    if (this.device && this.device.gatt && this.device.gatt.connected) {
      try {
        this.device.gatt.disconnect();
      } catch (_) {
        // 忽略断开异常
      }
    }
    this.device = null;
    this.server = null;
    this.writeChar = null;
    this.connected = false;
    this.usingNativeBridge = false;
    if (!silent) {
      this.onStatusChange({
        connected: false,
        deviceName: "蓝牙浓度仪（可选连接）",
        detail: "已断开连接 · 可随时重新连接或手动输入",
        canRemoteTrigger: false,
      });
    }
  }

  /**
   * 模拟一次蓝牙浓度仪测样回传（方便在 iOS Safari 下直接体验自动读数与金杯落点动画）
   */
  simulateReading(mode = "filter") {
    const base = mode === "espresso" ? 9.8 : 1.40;
    const jitter = mode === "espresso"
      ? (Math.random() * 0.8 - 0.4)
      : (Math.random() * 0.10 - 0.05);
    const tdsPct = Number((base + jitter).toFixed(2));
    const temp = Number((24.2 + Math.random() * 2.0).toFixed(1));

    this.onStatusChange({
      connected: this.connected,
      deviceName: this.connected ? (this.device?.name || "已连接浓度仪") : "模拟浓度仪读数",
      detail: `模拟测样完成 · 液温 ${temp}°C → TDS ${tdsPct}%`,
      canRemoteTrigger: Boolean(this.connected && this.writeChar),
      isSimulated: true,
    });

    this.onTdsReading({
      tdsPct,
      temp,
      deviceName: "模拟浓度仪",
      isSimulated: true,
    });
    return { tdsPct, temp };
  }
}
