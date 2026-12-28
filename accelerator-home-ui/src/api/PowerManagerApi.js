/**
 * If not stated otherwise in this file or this component's LICENSE
 * file the following copyright and licenses apply:
 *
 * Copyright 2020 RDK Management
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 **/

import ThunderJS from 'ThunderJS';
import { CONFIG } from '../Config/Config'

export const PowerState = {
  POWER_STATE_ON:'ON',
  POWER_STATE_STANDBY:'STANDBY',
  POWER_STATE_LIGHT_SLEEP:'LIGHT_SLEEP',
  POWER_STATE_DEEP_SLEEP:'DEEP_SLEEP'
}

export const PowerManagerEvent = Object.freeze({
  DEEP_SLEEP_TIMEOUT: 'onDeepSleepTimeout',
  NETWORK_STANDBY_MODE_CHANGED: 'onNetworkStandbyModeChanged',
  POWER_MODE_CHANGED: 'onPowerModeChanged',
  POWER_MODE_PRE_CHANGE: 'onPowerModePreChange',
  REBOOT_BEGIN: 'onRebootBegin',
  THERMAL_MODE_CHANGED: 'onThermalModeChanged'
});

let instance = null
/**
 * Class for Power thunder plugin apis.
 */
export default class PowerManagerApi {
  constructor() {
    this.thunder = ThunderJS(CONFIG.thunderConfig);
    this.INFO = console.info;
    this.LOG = console.log;
    this.ERR = console.error;
    this.WARN = console.warn;
    this.callsign = "org.rdk.PowerManager";

    this.logtag = "PowerManagerApi: ";

    // eventName -> Set of listener callbacks
    this._eventCb = new Map();
    this._subscribed = false;
  }

  static get() {
    if (instance === null) {
      instance = new PowerManagerApi()
    }
    return instance;
  }

  /**
   * Subscribes to every PowerManager Thunder event and distributes each one to registered listeners.
   * @returns {Promise} - Resolves once subscribed; safe to call repeatedly.
   */
  subscribeToEvents() {
    if (this._subscribed) {
      return Promise.resolve(true);
    }
    return this.thunder.call('Controller', `status@${this.callsign}`).then(result => {
      if (!(result && result.length > 0 && result[0].state === 'activated')) {
        throw new Error(`${this.callsign} is not activated`);
      }
      Object.values(PowerManagerEvent).forEach(eventName => {
        this.thunder.on(this.callsign, eventName, notification => {
          this.LOG(`${eventName} received: ${JSON.stringify(notification)}`);
          this._dispatch(eventName, notification);
        });
      });
      this._subscribed = true;
      return true;
    });
  }

  _dispatch(eventName, notification) {
    const listeners = this._eventCb.get(eventName);
    if (!listeners) {
      return;
    }
    [...listeners].forEach(cb => {
      try {
        cb(eventName, notification);
      } catch (err) {
        this.ERR(`${eventName} listener failed: ${err}`);
      }
    });
  }

  /**
   * @param {function(string, object)} callback - invoked as callback(eventName, notification).
   * @param {string} eventName - one of PowerManagerEvent.
   */
  register(callback, eventName) {
    if (typeof callback !== 'function' || !Object.values(PowerManagerEvent).includes(eventName)) {
      this.WARN(`${this.logtag} register - invalid callback or event: ${eventName}`);
      return;
    }
    if (!this._eventCb.has(eventName)) {
      this._eventCb.set(eventName, new Set());
    }
    this._eventCb.get(eventName).add(callback);
  }

  unregister(callback, eventName) {
    if (callback && eventName) {
      const listeners = this._eventCb.get(eventName);
      if (listeners) {
        listeners.delete(callback);
      }
    } else {
      this.WARN(`${this.logtag} unregister - clearing all registered callbacks`);
      this._eventCb.clear();
    }
  }

  /**
   * Adds a client for power mode pre-change notifications.
   * @param {string} clientName - The name of the client to add.
   * @returns {Promise} - Resolves when the client is successfully added.
   */
  addPowerModePreChangeClient(clientName = '') {
    return new Promise((resolve, reject) => {
      if (!clientName || typeof clientName !== 'string' || clientName.trim() === '') {
        reject(new Error("Client name is required"));
        return;
      }
      this.thunder.call(this.callsign, 'addPowerModePreChangeClient', { "clientName": clientName })
        .then(result => {
          this.LOG("addPowerModePreChangeClient result:", JSON.stringify(result))
          resolve(result)
        })
        .catch(err => {
          this.ERR("addPowerModePreChangeClient error:", JSON.stringify(err))
          reject(err)
        })
    })
  }

  /**
   * @param {number} clientId - The ID of the client requesting the delay.
   * @param {number} transactionId - The transaction ID associated with the power mode change.
   * @param {number} delayPeriod - The delay period in milliseconds.
   * @returns {Promise} - Resolves when the delay is successfully applied.
   */
  delayPowerModeChangeBy(clientId, transactionId, delayPeriod) {
    return new Promise((resolve, reject) => {
      if (typeof clientId !== 'number' || typeof transactionId !== 'number' || typeof delayPeriod !== 'number') {
        reject(new Error("Invalid parameters"));
        return;
      }
      this.thunder.call(this.callsign, 'delayPowerModeChangeBy', { clientId, transactionId, delayPeriod })
        .then(result => {
          this.LOG("delayPowerModeChangeBy result:", JSON.stringify(result))
          resolve(result)
        })
        .catch(err => {
          this.ERR("delayPowerModeChangeBy error:", JSON.stringify(err))
          reject(err)
        })
    })
  }

  /**
   * @param {number} clientId
   * @param {number} transactionId
   * @returns {Promise} - Resolves when the power mode pre-change is successfully completed.
   */
  powerModePreChangeComplete(clientId, transactionId) {
    return new Promise((resolve, reject) => {
      if (typeof clientId !== 'number' || typeof transactionId !== 'number') {
        reject(new Error("Invalid parameters"));
        return;
      }
      this.thunder.call(this.callsign, 'powerModePreChangeComplete', { clientId, transactionId })
        .then(result => {
          this.LOG("powerModePreChangeComplete result:", JSON.stringify(result))
          resolve(result)
        })
        .catch(err => {
          this.ERR("powerModePreChangeComplete error:", JSON.stringify(err))
          reject(err)
        })
    })
  }

  setWakeupSourceConfig(params) {
      this.LOG("setWakeupSourceConfig params:", JSON.stringify(params));
      return new Promise((resolve, reject) => {
        this.thunder.call(this.callsign, 'setWakeupSourceConfig', params).then(result => {
          this.LOG(" setWakeupSourceConfig result:", JSON.stringify(result))
          resolve(result)
        }).catch(err => {
          this.ERR(" setWakeupSourceConfig error:", JSON.stringify(err))
          reject(err)
        })
      })
  }

  setPowerState(value) {
    return new Promise((resolve) => {
      this.thunder.call(this.callsign, 'setPowerState', { "powerState": value, "standbyReason": "SystemUI User Requested" })
        .then(result => {
          this.LOG("PowerManager setPowerState result:", JSON.stringify(result))
          if(result === null){
            resolve(true)
          } else {
            resolve(false)
          }
        })
        .catch(err => {
          this.ERR("PowerManager setPowerState failed: ", JSON.stringify(err));
          resolve(false)
        })
    })
  }

  getPowerStateBeforeReboot() {
    return new Promise((resolve, reject) => {
      this.thunder.call(this.callsign, 'getPowerStateBeforeReboot').then(result => {
        this.LOG("PowerManager getPowerStateBeforeReboot result:", JSON.stringify(result))
        resolve(result);
      }).catch(err => {
        this.ERR("PowerManager getPowerStateBeforeReboot failed: ", JSON.stringify(err));
        reject(err);
      });
    });
  }

  getPowerState() {
    return new Promise((resolve, reject) => {
      this.thunder.call(this.callsign, 'getPowerState')
        .then(result => {
          this.LOG("PowerManager getPowerState result:", JSON.stringify(result))
          resolve(result)
        })
        .catch(err => {
          this.ERR("PowerManager getPowerState failed: ", JSON.stringify(err));
          reject(err)
        })
    })
  }

  reboot(reason) {
    return new Promise((resolve) => {
      this.thunder.call(this.callsign, 'reboot', {
          "rebootReasonCustom": reason
        })
        .then(result => {
          this.LOG("PowerManager reboot result:", JSON.stringify(result))
          resolve(result)
        })
        .catch(err => {
          this.ERR("PowerManager reboot error:", JSON.stringify(err, 3, null))
          resolve(false)
        })
    })
  }
}
